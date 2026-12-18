# The content editor

> How `/admin/content` works, and the invariants that are easy to break.
> Full context in [`../AGENTS.md`](../AGENTS.md); the skills index is [`../SKILLS.md`](../SKILLS.md).

A block editor for pages and posts, replacing the textarea. Zero new
dependencies — everything is `src/lib/blocks` plus React.

Plain-text and outbound-email surfaces (news summaries, ICE public summaries,
civic copy and CRM email) use the smaller shared family in
[`editor.md`](./editor.md). It is not the block model and does not serialize
HTML; that separation is deliberate.

The newsletter full issue uses this same block model through
`BlockDocumentEditor`, and `EditorialBody` is the one public reader for pages,
posts, newsletters and the draft preview. A legacy plain-text newsletter is
converted to paragraph blocks on open by `editorialBodyToEditorHtml` (blank
lines separate blocks; single newlines become `<br>`) and still renders as
paragraphs. Public web and email output come from the one shared block
renderer in `src/lib/blocks/renderer.ts`: each block definition owns its persisted
web markup and its plain-text email projection, and the bulletin broadcast
reads the email text from that same renderer instead of a tag regex.

## Surface capability parity

The blog/news post editor and the newsletter editor mount the same
`BlockDocumentEditor` over the same block definitions. There is no block that
one surface can author and another cannot express.

| Capability | Blog / news post (`post`) | Newsletter issue (`newsletter`) | Decision |
|---|---|---|---|
| Content blocks | All 11 insertable leaf types, rows and preserved unsupported markup | Same | Shared through `BLOCK_DEFINITIONS` and `INSERTABLE_BLOCK_TYPES`; no surface excludes a type. |
| Slash menu, row studio, dialogs, escape layers | Shared component and behavior | Same | Shared through `BlockDocumentEditor` and the block runtime. |
| Legacy plain-text body | Opens as paragraph blocks | Opens as paragraph blocks | Shared `editorialBodyToEditorHtml` boundary; public reader still shows legacy text as paragraphs. |
| Visual composer link (`compose`) | Available on the post surface | Not available (`compose: false`) | Intentionally not added to the newsletter path: a bulletin has no composer route and is saved without a layout row; every block field and row edit is still available in the shared editor. |
| Undo/redo | Snapshot history (`useEditorHistory`) with Cmd/Ctrl+Z, Shift+Z and Y, plus shared rich-toolbar Undo/Redo | Same shared stack for the bulletin draft and its body document | One history hook and keyboard contract (`useEditorHistoryShortcuts`) serve the content editor, the bulletin modal, the visual composer and the block/rich toolbars (`Editor.HistoryProvider` → `EditorInlineToolbar`). Programmatic emoji, format and link edits carry `null` intent — including on list items and row-studio leaves — so they are their own steps, pending typing flushes before the command, and undoing inside the block debounce cancels the uncommitted burst. |
| Local draft recovery | Stored unsaved copy offered on reopen (`useDraftRecovery`, keyed by content id) | Same shared hook and `DraftRecoveryNotice` (scope `newsletter:<slug>` or `newsletter:new`) | Offered, never auto-applied; accepting is undoable, and saving or explicitly discarding clears the copy. The visual composer uses the same hook with scope `composer:<page scope>:<block id>`. |
| Autosave, revisions, publish status, SEO, hero, excerpt | Content editor workflow | Explicit save, bulletin metadata, PDF/archive links, topics, schedule and broadcast send | Workflow chrome stays per surface; the body model and renderer stay shared. |
| Email body | No direct post email | Bulletin broadcast uses the shared renderer's email target | One plain-text projection per block type; `buildBulletinBroadcast` uses it because the CRM broadcast sender delivers plain text. |

CRM campaign broadcasts (`/admin/crm/broadcasts`) remain the separate plain-text
email composer described in [`editor.md`](./editor.md); they are not a content
document and keep their own `ComposerBlock` fields deliberately.

## One admin editor surface, traced

There is one body-editor component, not a page editor plus a post editor plus a
bulletin editor. Every admin path that edits a stored body mounts the same
`BlockDocumentEditor`:

| Admin path | Content type | Editor shell | Mount | Surface |
|---|---|---|---|---|
| `/admin/content/new?type=post`, `/admin/content/[id]` | Blog / news post, including every news item | `ContentEditor` | `ContentEditorDocumentPanel` | `surfaceForContentType('post')` → `post` |
| `/admin/news` → New bulletin / Edit | Newsletter issue | `CivicNewsletterEditorModal` | `NewsletterReaderFields` | `newsletter` |

The blog/news post editor and the bulletin editor consume the same modular
editor composition, mounted once per surface as `EditorComposition`:

- `EditorComposition` (`src/components/admin/editorial/EditorComposition.tsx`)
owns the shared composition: it mounts the workspace shell, action bar, alert
stack, document field and preview controller. The preview controller owns the
open/close state, the modal trigger button in the action bar and the choice
between a dialog preview and an always-visible rail preview. A surface supplies
only its preview mode and live input (or `null` when a new unsaved document has
no preview): the content editor uses `mode: 'dialog'` with its settings rail for
saved rows; the bulletin uses `mode: 'rail'` with no separate rail prop.
- `EditorWorkspace` (`src/components/admin/editorial/EditorWorkspace.tsx`) owns
the two-column grid. Its `Editor.HistoryProvider` wraps only the document main
column, not the settings/preview rail or the surrounding page/modal chrome. The
`EditorWorkspaceHistory` contract lives in `editor-action-state.ts`; the action
bar and workspace both read it without importing each other.
- `EditorActionBar` (`src/components/admin/editorial/EditorActionBar.tsx`) owns
undo/redo, the `DocumentSaveStatus` readout and the primary save button. One
`EditorActionBarState` (`editor-action-state.ts`) drives it through a single
`EditorActionActivity` union — `idle` (`autoSaving`, `canSave`), `saving`
(`statusLabel`, `busyLabel`) or `working` (`statusLabel`) — so status, spinner,
save lock and history lock cannot contradict each other. Both surfaces build
that state through the shared `editorActionBarState({ dirty, failure, activity })`
helper. Its `header` placement serves the content editor and its `footer`
placement serves the bulletin modal; surface actions and the shared preview
trigger slot between history and save.
- `DocumentEditorAlerts` (`src/components/admin/editorial/DocumentEditorAlerts.tsx`)
owns the error, recovered-draft and failed-write banners, including retry and
the no-retry stale-version rule.
- `EditorDocumentField` (`src/components/admin/editorial/EditorDocumentField.tsx`)
owns the label, stats, keyboard hints or help, optional limit warning and the
shared `BlockDocumentEditor`. Only `EditorComposition` mounts it; each surface
passes its field config and places the mounted field through the composition's
main-column slot.

Each surface keeps only its genuinely distinct framing and fields: the content
editor supplies its page header, settings rail, revisions and autosave; the
bulletin supplies its dialog chrome, publication and topic fields and test
send. Both mount the shared `EditorPreview` renderer through
`EditorComposition`; neither surface mounts or controls `EditorPreview` itself.

`EditorDocumentField` is the only module that mounts `BlockDocumentEditor`, and
`BlockDocumentEditor` is the only module that renders `Editor.Document` and
`BlockEditor` together. `EditorComposition` is the only module that mounts
`EditorWorkspace`, `EditorActionBar`, `DocumentEditorAlerts`, `EditorPreview`
and `EditorDocumentField`. The guard in
`src/components/admin/editorial/__tests__/shared-editor-surface.test.ts` scans
the admin source and fails if another module mounts any of those, imports the
shared renderer or wrappers outside `EditorComposition` (only the
`EditorDocumentFieldProps` type is imported elsewhere), imports
`DocumentSaveStatus` or raw alert/undo icons, adds preview controller state or
`useState` preview state, renders raw preview trigger, alert, status,
workspace/action-bar or undo/redo markup in a surface, passes the old
contradictory action-bar props, adds a raw `contentEditable` in the news or
bulletin panels, or adds a post/newsletter branch inside the shared module.
A synthetic fork fixture proves the surface rules reject rebuilt markup. A new
surface passes by consuming `EditorComposition` and supplying its document
field config.

News items are not a second document type. The `post` module is labelled
"Blog / news post" and `/news` and the article route read the same rows; there is
no news-only editor to keep in sync. The one data adaptation is for legacy
plain-text bulletin rows: `editorialBodyToEditorHtml` opens them as paragraph
blocks on edit and `EditorialBody` still reads them as paragraphs. No type gets
a private HTML shape or a special-case save path.

## Shape

| Piece | File | Job |
|---|---|---|
| Model + parser | `src/lib/blocks/` | `Block[]` ↔ HTML. The only source of truth. |
| Block definitions | `src/lib/blocks/definitions.ts` | One entry per leaf type: schema shape, metadata, starter content, validation, persisted web renderer, plain-text email projection and text forms. The factory, serializer, renderer, parser text, slash menu and both editor registries read it. |
| Shared block renderer | `src/lib/blocks/renderer.ts` | One block-to-output pipeline for public web and email: canonical block HTML for the reader and plain-text copy for email. Web and email both dispatch from the same `BLOCK_DEFINITIONS` entries. |
| Server parse fallback | `src/lib/blocks/html-fallback.ts` | Read-only DOM fallback used when `DOMParser` is absent (server actions and node tests). It feeds the same `parseFragment` and block `parse` functions as the browser parser. |
| Document | `src/components/editor/EditorDocument.tsx` | Owns the live `Block[]`, its order, and parse/serialize. External replacement returns canonical HTML. |
| Inline region | `src/components/editor/EditorInlineRegion.tsx` | Owns the active contentEditable, remembered range, focus return, inline command application, literal-text (emoji) insertion and the shared `format` state from `useSelectionFormat` for block text, list items and the in-page overlay. |
| Selection format | `src/components/editor/useSelectionFormat.ts` | The one hook that owns subscribing to document `selectionchange` plus the document/element focus, key, mouse and input signals, reads `readSelectionFormat` and returns equality-guarded format; the block region calls `refresh` from its root capture handlers, while the composer toolbar and table cells consume the hook directly. |
| Editor commands | `src/components/editor/inline-command-types.ts`, `inline-command-registry.ts`, `inline-command-capabilities.ts`, `inline-command-apply.ts` (public barrel: `inline-commands.ts`) | `inline-command-types.ts` owns the inline surface and capability vocabulary; `inline-command-registry.ts` owns the one typed command-id table with per-command placement, link/unlink/editLink ownership, alias, toggle behavior and label metadata; `inline-command-capabilities.ts` derives each surface's command and pressed lists through `inlineSurfaceState`, resolves link routing through `inlineLinkCommandOwner` and routes inline ids to the Range engine and block ids to model conversion through `routeEditorCommand`; `inline-command-apply.ts` owns the DOM apply path. Keeps `codeBlock` distinct from inline `code` and refuses every block id in the region. `inline-commands.ts` keeps the existing public exports stable. |
| Inline format actions | `src/components/editor/useInlineFormatController.ts` | One controller for the composer toolbar and table cells: derives registry surface state, applies inline commands, routes link commands through the shared dialog with captured-range validation and cancel restore, inserts emoji at the captured editor, commits with the programmatic-edit intent and refreshes the surface format. |
| ContentEditable binding | `src/components/editor/useContentEditableBinding.ts` | The one DOM binding for the composer rich-text editor and table cells: uncontrolled value sync, selection memory, link-click and drop suppression, the shared paste pipeline, format shortcut dispatch, and Enter/Backspace/Tab hooks. `RichTextEditable` and `EditorTableCell` render its `editableProps` and keep only their surface behavior; table cells add adjacent-cell Tab navigation and F10 toolbar access. |
| Editor shell | `src/components/admin/content/ContentEditor.tsx` | Composition only: fields, session, save, history and actions wired into the shared `EditorComposition`, plus the panels below. |
| Document fields | `src/components/admin/content/useContentEditorFields.ts` | One `EditorFields` object, the block-document handle, external replacement and per-field edit handlers. |
| Content model | `src/components/admin/content/content-editor-model.ts` | Initial row shape, row-to-fields conversion and content save validation; the shared save-failure label is owned by `src/components/admin/editorial/editor-action-state.ts`. |
| Admin list query | `src/components/admin/content/content-list-params.ts` | The URL and query-param contract for `/admin/content`: parses `status`, `type`, trimmed `q`, `page` and the unreachable `hide` flag, and builds filter and pagination hrefs with the same defaults. Used by the admin content page and `ContentList`. It does not fetch rows, authorize, render the list, or own empty-state and pagination copy. |
| Admin list surfaces | `src/components/admin/content/ContentList.tsx` (composition), `ContentListFilters.tsx`, `ContentListTable.tsx`, `ContentListPagination.tsx`, `useContentListActions.ts` | `ContentList` keeps the URL-backed filter/pagination state and empty state; the filters, table and pagination components render their own controls; `useContentListActions` owns publish/delete busy state, toast copy, refresh and the Open page link for a link-refused publish. The table owns the status/type badges and Compose/View/Preview links through the shared content helpers. They do not own the params contract, list query, authorization or persistence. |
| Save + status | `src/components/admin/content/useContentEditorSave.ts` | Row payload, version precondition, autosave, guarded publish/draft change and the session write calls. |
| Content actions | `src/components/admin/content/ContentEditorActions.tsx` | The content-row secondary actions slotted into the shared action bar; Preview is supplied by `EditorComposition`. |
| Editor actions | `src/components/admin/content/useContentEditorActions.ts` | Duplicate, delete and revision load/restore. |
| Shortcuts | `src/components/admin/content/useContentEditorShortcuts.ts` | Window-level Cmd/Ctrl+S, Z, Shift+Z and Y, with fresh callbacks in refs. |
| Editor composition | `src/components/admin/editorial/EditorComposition.tsx` | The single composition root: workspace shell, action bar, alert stack, document field mount, preview controller and shared history passed to the document area. |
| Editor workspace | `src/components/admin/editorial/EditorWorkspace.tsx` | The shared two-column main/rail shell; its `Editor.HistoryProvider` wraps only the document main column. |
| Editor action bar | `src/components/admin/editorial/EditorActionBar.tsx` | The shared undo/redo controls, save-status readout and primary save action in `header` or `footer` placement; derived from `EditorActionBarState`. |
| Action bar state | `src/components/admin/editorial/editor-action-state.ts` | The `EditorActionActivity` union (`idle`, `saving`, `working`), `EditorActionBarState`, the `editorActionBarState` builder and the shared `EditorWorkspaceHistory` contract; status, spinner, save lock and history lock derive from one state. |
| Editor alerts | `src/components/admin/editorial/DocumentEditorAlerts.tsx` | Error, recovered draft and save-failure banners, including retry and the no-retry stale-version rule; shared by both surfaces. |
| Document field | `src/components/admin/editorial/EditorDocumentField.tsx` | The shared block-document composite: heading, stats/count, hints or help, optional warning and `BlockDocumentEditor`; mounted only by `EditorComposition`. |
| Document panel | `src/components/admin/content/ContentEditorDocumentPanel.tsx` | The post title field and the panel frame around the composition-mounted document field; the content editor supplies reading stats and keyboard hints in its field config. |
| Reading metrics | `src/lib/editorial-metrics.ts` | One word rule for the content editor, the news and bulletin summaries, the inline visual editor and the email composer; one reading-minute rule wherever a read time is shown. |
| Preview shell | `src/components/admin/editorial/EditorPreview.tsx` | One live-draft renderer: resolves the per-type renderer and opens the dialog chrome or renders the inline bulletin card. It is mounted only by `EditorComposition`, which owns the trigger, open/close state and presentation mode. `scripts/check-doc-drift.mjs` fails when the authored Markdown names a deleted preview component or a removed reader boolean; the list lives in the script, so this document does not repeat it. |
| Preview renderers | `src/lib/content-types/previews/` | One module per content type plus the bulletin, with an exhaustive key-to-renderer registry. |
| Save lifecycle | `src/components/admin/editorial/useDocumentSession.ts` | Owns document identity (the one serializer), dirty/saved state, manual and autosave state, failures, beforeunload, and the one debounce constant. Used by the content editor and the bulletin modal. |
| Undo/redo | `src/components/admin/editorial/useEditorHistory.ts`, `src/components/editor/EditorHistory.tsx`, `src/components/editor/useEditorHistoryShortcuts.ts` | Snapshot history, coalescing intent, external restore as one step and `recordOnlyNoted` mode for surfaces with programmatic state syncs. Pure stack logic stays in `src/lib/editor-history.ts`. `Editor.HistoryProvider` exposes the stack to every `Editor.InlineToolbar`; one keyboard hook owns Cmd/Ctrl+Z, Shift+Z, Y and optional S for all surfaces. |
| Draft recovery | `src/components/admin/editorial/useDraftRecovery.ts`, `src/components/admin/editorial/DraftRecoveryNotice.tsx` | Local copy read/write/offer for numeric content ids and string scopes (`newsletter:<slug>`, `newsletter:new`, `composer:<scope>:<block id>`). A pending offer keeps the stored copy until the author accepts or discards it; an inactive scope never reads, writes or clears. One shared notice renders the timestamp and the Discard/Restore choices. |
| Editor history events | `src/components/editor/editor-events.ts` | Announces programmatic DOM edits (emoji, format, link) so the block editor and table cells keep them discrete from typing, announces emoji-picker open so pending typing flushes before the insertion, and lets pending-edit holders cancel or flush before a history action (`EDITOR_HISTORY_PREPARE_EVENT`). |
| Shared block document | `src/components/admin/editorial/BlockDocumentEditor.tsx` | `Editor.Document` plus `BlockEditor`, with an optional ref and accessible name; mounted through `EditorDocumentField` by pages, posts and newsletter issues. |
| Block-module contract | `src/components/editor/blocks/block-module-registry.ts` | The shared, exhaustive `LeafBlockType` registry. A missing module is a type error, so a block cannot appear on one authoring surface and nowhere else. |
| Block surfaces | `src/lib/blocks/surfaces.ts` | The one per-surface composition: page, blog/news post, action, event and bulletin issue each declare the block types their menus offer and whether they can open the composer. A block added to `INSERTABLE_BLOCK_TYPES` reaches every surface without a second edit. |
| Block UI modules | `src/components/editor/blocks/block-modules.tsx` | One registry per leaf type. Each entry attaches the miniature preview, the inline editor used by pages, posts and bulletins, and the visual composer's inspector to that type's definition. |
| Block field presets | `src/components/editor/blocks/fields/` | One label, input, notice, code, callout-tone and preserved-markup control used by both presentations. `inline` and `inspector` presets choose classes and copy, not field behaviour. Button, image, code, callout and unsupported modules compose these fields, so neither surface carries a second copy. |
| Inline adapter frame | `src/components/admin/content/blocks/BlockFrame.tsx` | The one block-type menu and wrapper for the inline leaf adapters. `card` wraps image, button, code and table; `plain` wraps paragraph, heading, quote, callout and list, with optional controls beside the menu. An adapter supplies fields, a canvas and a model write only. |
| Rich-text canvas | `src/components/editor/blocks/rich-text/RichTextCanvas.tsx` | One header, frame, toolbar strip, edit body and footer for paragraphs, headings, quotes, callouts and lists. `inline` and `inspector` presets select the chrome. The inline adapter passes the document region and shared block link dialog; the inspector passes its raw-HTML toggle and form toolbar as explicit slots. |
| Table canvas | `src/components/editor/blocks/table/TableEditorCanvas.tsx` (composition and model writes), `TableGrid.tsx`, `TableDataStudio.tsx`, `TableRawCsvFields.tsx`, `table-editor-model.ts` | `TableEditorCanvas` owns normalization, add, delete, move and cell writes through `table-ops`; `TableGrid` renders the shared editable grid; `TableDataStudio` owns the inspector columns/rows sections, drag reorder and delete controls; `TableRawCsvFields` owns the raw CSV escape hatch; `table-editor-model.ts` owns delete-position options/clamping and the raw CSV parse/format rules. `inline` renders the compact toolbar and `TableGrid`; `inspector` adds the data studio and raw CSV mode. Both use `EditorTableCell`, the same `table-ops` calls and a shared `data-table-editor-scope` for adjacent-cell Tab/Shift+Tab navigation that leaves interleaved controls reachable. |
| Row canvas | `src/components/visual-edit/composer/content/RowEditorCanvas.tsx` | One owner for the editable row: column cards, column add, remove, reorder and the merge rule, the nested block rows with drag and arrow-key reorder, delete confirmation and the add-block menu. The menu labels come from the shared block definitions. `RowBlockEditor` passes the row and the studio's model writes; the content editor's `RowBlockCard` is a summary whose Edit row button opens the same studio in a modal. |
| Block icons | `src/components/editor/blocks/block-icons.ts` | One icon map shared by the slash menu and the visual navigator. |
| Inline block editors | `src/components/admin/content/blocks/` | The markup for each inline presentation. They are selected only through `BLOCK_MODULES`; a surface does not keep its own type list. |
| Visual block inspectors | `src/components/visual-edit/composer/content/` | The visual composer's inspector presentations, selected through the same `BLOCK_MODULES` entry as the inline editor. |
| Composer style updates | `src/components/visual-edit/composer/style-updates.ts` | The one owner for the immutable draft merge rules shared by the visual composer's leaf studio controls, `PresetStudio`, `SectionPresetsStudio`, `BoxModelDiagram` and `useComposerInspectorActions` (the composed wrapper studios delegate to their leaf studios). `patchComposerStyles` owns the shallow top-level patch (scalar fields and whole-group replacement, matching `{ ...styles, ...patch }`); `patchComposerStyleGroup` owns merging a partial patch into one nested group while preserving that group's siblings and every other draft field; `mergeComposerStyleGroups` owns a top-level patch followed by merging only the caller-named groups over the existing group, used by the section-template overlays (`['section']`), the section visibility presets (`['responsive', 'section']`) and the composer design JSON import in `composer-design-json.ts` (nine named groups, leaving `margin`/`padding` top-level replacement); `COMPOSER_STYLE_GROUPS` enumerates the eleven nested groups for callers that intend all of them. The helpers are pure and never mutate the draft or patch: missing fields and explicit `undefined` follow object-spread semantics, and absent optional groups such as `transform` merge as an empty object. It does not own the `VisualComposerStyles` shape or defaults, preset/option data, React state ownership or `setStyles`/`updateStyles` dispatch timing, the chosen patch each control applies, class-name compilation, block serialization, clipboard snapshots (`getStylesClipboard`/`setStylesClipboard` in `composer/constants.ts`), undo history, whole-style style transfer/reset and design JSON exchange (`composer-style-transfer.ts` and `composer-design-json.ts`), studio controls/markup/previews, preset side effects or toasts, persistence, saving, authorization, routes or navigation; those stay with the studios, `src/types/visual-composer.ts`, `composer/constants.ts`, `composer-style-model.ts`, `compiler.ts`, `useComposerDraftSession.ts`, `composer-style-transfer.ts` and `composer-design-json.ts`. |
| Composer style transfer | `src/components/visual-edit/composer-style-transfer.ts` | Owns the visual composer inspector's block-style transfer actions: `copyComposerStyles` snapshots the active styles into the shared clipboard, marks copied state through the caller callback and emits the copy toast; `pasteComposerStyles` applies a fresh top-level copy of the clipboard styles or emits the empty-clipboard error; `resetComposerStyles` restores `DEFAULT_VC_STYLES` while preserving only `anchorId` and emits the reset toast. It does not own clipboard storage or its shallow snapshot rule (`getStylesClipboard`/`setStylesClipboard` in `composer/constants.ts`), defaults or style shape, merge helpers, React state or history, preset apply, block JSON copy/paste, save/apply, button disabled state or markup, design JSON exchange, persistence, authorization, routes or navigation. |
| Composer design JSON | `src/components/visual-edit/composer-design-json.ts` | Owns the visual composer inspector's design JSON exchange: `exportComposerDesignJson` pretty-prints the active styles into the Code tab draft and tries the browser clipboard with copy-success and Code-tab fallback toasts; `importComposerDesignJson` prefers a string argument over the draft, rejects missing/blank input with `Please paste valid JSON configuration first`, rejects malformed JSON with `Invalid JSON design format`, silently ignores valid non-object JSON, and merges the nine named groups through `mergeComposerStyleGroups` while leaving `margin`/`padding` and scalar fields to top-level replacement. It does not own `jsonConfigDraft` state, the Code tab textarea/markup, the JSON copy-draft and format controls in `CodeJsonExchangeStudio`, merge implementations, defaults or style shape, block-style clipboard transfer, save/apply, persistence, authorization, routes or navigation. |
| Composer preset controls | `src/components/visual-edit/composer/ui/StudioPresets.tsx` | The one owner for the rich `StudioPresetPanel` used by the motion, section and typography studios and the compact `StudioPresetTile` used by the behavior, motion, section and typography studios. `StudioPresetPanel` owns its heading/hint row, two-column grid, card anatomy (name, badge and description), `data-testid` attributes built from `testIdPrefix`, the optional `cardClassName` focus-ring override and click wiring; `StudioPresetTile` owns the compact gold-badge two-span tile anatomy and click wiring. Preset definitions and option data, style state and the chosen update patch/dispatch timing (merge mechanics come from `composer/style-updates.ts`), compilation, serialization, persistence, toast copy/timing, reset buttons and surrounding headings/grids stay with callers: the caller supplies `presets`, `testIdPrefix` and optional `cardClassName`, keeps any surrounding reset or layout controls, and runs style updates and side effects inside `onApply`. It does not own the live preview panels, studio chrome or the composed editor surface. |
| Composer sub-tabs | `src/components/visual-edit/composer/ui/StudioSubTabs.tsx` | The shared active-tab contract and strip used by the six multi-section composer studios: Section, Typography, Layout & Dimensions, Box Model, Code and Advanced Motion. `useStudioSubTabs` owns only the uncontrolled active-tab state seeded by `initialTab` (`'all'` for every consumer), parent-controlled precedence (`activeTab ?? internalTab`) and click dispatch (call `onTabChange` when supplied, otherwise update the internal state). `StudioSubTabs` owns the `sticky` strip used by Typography, Dimensions, Box Model, Code and Motion and the `filter` strip used by Section, the exact button base and active/inactive classes, `type="button"` and click forwarding. It does not own tab definitions or labels, panel visibility or composition, studio controls, style state or the shared immutable update helpers in `composer/style-updates.ts`, presets, compilation, serialization, persistence, toast copy/timing, routes or query parameters, or `PresetStudio`'s separate Block Styles / Section Templates switcher, search, category state and saved-preset localStorage; each studio keeps its own `*_STUDIO_TABS` data, conditional panel branches and field props. |
| Composer rich text | `src/components/visual-edit/composer/content/rich-text/` | The composer's shared rich-text modules: `RichTextToolbar` owns the registry toolbar, link dialog and emoji capture; `RichTextEditable` composes the shared `useContentEditableBinding` with the composer placeholder and block callbacks; `RichTextBlockEditor` and `RichTextListEditor` compose those with `RichTextCanvas`; `RawModeToggle` and `richTextMetrics` are shared by both presentations. |
| Mini-preview | `src/components/visual-edit/composer/content/BlockPreview.tsx` | The block-shape renderer used by `DevicePreviewFrame`; the device chrome no longer owns every preview branch. |
| Shared reader | `src/components/editorial/EditorialBody.tsx` | One public/preview body renderer: shared block renderer web output through the sanitized surface, or legacy plain-text paragraphs. |
| Article reader | `src/components/content/ContentReader.tsx` | The title block, published date, share action, hero, body and back link for a public post/article and the draft preview. The preview supplies its own image element and omits the share action; it does not copy the reading layout. |
| Story card | `src/components/news/StoryCard.tsx` | The one blog/news story-card anatomy used by `LeadStory` and `PostCard`: optional featured-image frame, byline row, lead-story badge, linked title, excerpt paragraph, footer placement, class map and public story href derivation. `variant` selects the existing card/lead sizes and spacing. It delegates image loading/fallback to `GalleryImage`, post date display and the admin edit target to `NewsPostMeta` (which delegates date validation and formatting to `src/lib/news-date.ts`), query parsing/matching/snippet cropping to `lib/news-text` and the `HighlightedText`/`NewsSearchExcerpt` renderers, footer labels/share to `StoryCardFooter`/`ArchiveCardShare`, and route resolution/navigation to `next/link`. It does not own search state, URL sync, archive filtering, load-more or empty states, authorization (`isAdmin` is caller-supplied), data fetching or persistence. |
| News feed composition | `src/components/ui/InteractivePostsList.tsx`, `NewsFeedHeader.tsx`, `NewsLoadMore.tsx` | `InteractivePostsList` owns the `/news` query state, archive-wide filtering and visible-page count. `NewsFeedHeader` owns the heading, search field and chapter/admin actions; `NewsLoadMore` owns the older-story button and announced count. `NewsArchiveResults` keeps the lead/grid/empty branches and `StoryCard` owns the card anatomy. None of these owns data fetching, authorization or search URL sync (`useNewsSearch` and `lib/news-text`). |
| Meeting materials | `src/components/ui/MeetingMaterials.tsx`, `meeting-materials-data.ts`, `MeetingReviewsPanel.tsx`, `PrintableHandoutsPanel.tsx` | `MeetingMaterials` owns only the tab state and header; the static meeting and handout data lives in `meeting-materials-data.ts`. `MeetingReviewsPanel` renders the meeting selector and selected recap; `PrintableHandoutsPanel` renders the print notice, handout cards and archive card. Both share `ARCHIVE_HREF` from the data module. |
| Editor sidebar parts | `src/components/visual-edit/VisualEditorSidebar.tsx`, `VisualEditorSidebarHeader.tsx`, `VisualEditorSidebarCollapsed.tsx`, `sidebar-tabs.ts`, `DefaultContextZone.tsx`, `DefaultContextQuickActions.tsx`, `DefaultContextPageActions.tsx` | `VisualEditorSidebar` owns the expanded/collapsed switch, document status, tab state and the three tab panels. `VisualEditorSidebarHeader` renders the status, view tabs and window controls; `VisualEditorSidebarCollapsed` renders the icon strip; `sidebar-tabs.ts` owns the tab order and key resolution. `DefaultContextZone` composes the document panel, quick actions (command, audit, diff, HUD, theme, viewport, block jump), page actions (add block, page tools, publish, CRM) and the existing support and block lists. None of the parts owns edit state or persistence. |
| Editor emoji picker parts | `src/components/editor/EditorEmojiPicker.tsx`, `EmojiPickerPanel.tsx`, `useEmojiPickerPanel.ts`, `emoji-picker-panel.ts` | `EditorEmojiPicker` owns open state, search/category state and selection; `useEmojiPickerPanel` owns panel node registration, viewport placement and initial search focus; `EmojiPickerPanel` renders the portalled dialog markup; `emoji-picker-panel.ts` owns the z-index/selector constants and inside-picker predicate. The picker never owns the document selection or records refused emoji. |
| Section overlay parts | `src/components/visual-edit/SectionOverlayLayer.tsx`, `SectionOverlayItem.tsx` | `SectionOverlayLayer` positions the fixed overlay and maps each visible item; `SectionOverlayItem` renders one frame, add-after button and action pill (selection, edit, image, composer, styles, duplicate, reorder, move, convert, frame and delete). Neither owns section geometry, drag state or persistence. |
| DataPoint drawer parts | `src/components/visual-edit/DataPointDrawer.tsx`, `useDataPointDrawer.ts`, `DataPointCard.tsx` | `DataPointDrawer` renders the dialog shell, search, group pills, close prompt and batch footer. `useDataPointDrawer` owns DOM scanning, label lookup, filtering, dirty tracking, spotlight and save calls. `DataPointCard` renders one scanned field card and its local actions. |
| Canvas interaction parts | `src/components/visual-edit/useVisualEditCanvasInteractions.ts`, `visual-edit-canvas-click.ts` | `useVisualEditCanvasInteractions` owns the canvas pointer and inline-session effects; `visual-edit-canvas-click.ts` owns the click and context-menu checks (excluded targets, uncommitted-navigation refusal, composer block selection refusal, inline and image edit entry) and the shared `CanvasInteractionScope` type. Neither owns session commit, image editing or persistence. |
| Broadcast composer hooks | `src/components/admin/crm/composer/useBroadcastRecipientCount.ts`, `useBroadcastPreview.ts`, `useBroadcastProgressFeed.ts` | `useBroadcastRecipientCount` owns the debounced audience count and failure state; `useBroadcastPreview` owns preview mode, HTML and loading state; `useBroadcastProgressFeed` owns Realtime plus heartbeat progress, the in-flight resume effect and the resume handler. `CRMBroadcastComposer` keeps the form state, audience handlers, draft/enquiry/self-test/send actions and layout. |
| News and archive display dates | `src/lib/news-date.ts` | The one display-date format rule shared by `NewsPostMeta` (`PostDate`), `news-presentation` (`adminDate`), `search-data` (`resultDate`), `archive-format` (`dateLabel`), `ContentPageHeader`, `newsletter-editor-model` (new issue label), `RecentContent` and `ContentList`. It owns input validation (missing, empty or unparseable returns `null` instead of throwing or exposing `Invalid Date`), the `short` (`Oct 10, 2026`), `long` (`October 10, 2026`) and `month-year` (`July 2026`) shapes, default `en-US` locale, optional locale/time-zone selection (including host-locale preservation for the admin list) and formatter reuse. It does not own fallback copy (`No date`, `Date not recorded`, `N/A`, `—`, or the legacy `Invalid Date` text), Pacific-zone policy (news cards, admin-news rows and the bulletin editor pass `PACIFIC_TZ` from `src/lib/calendar-time.ts`; archive, search and article detail keep the host zone), timestamp/status selection (`NewsPostMeta`, `news-presentation`), `dateTime` attributes or markup, routes, data fetching, authorization or persistence; date-and-time formatting for event calendar links and revision/CRM history stays with those surfaces. |
| Archive empty-state panel | `src/components/ui/NewsEmptyStatePanel.tsx` | The shared public archive empty-state anatomy used by `NewsArchiveResults` (searched and archive-empty story branches) and `NewsletterEmptyState` (public archive and filtered bulletin branches): `civic-panel` shell, 48px (`size-12`) icon plate, centered stacking, headline typography, optional result-region `id` and caller `className`. It renders the caller-supplied icon, title, description and optional reset or authoring action verbatim, so all visible copy stays with the consuming surface. It does not own result-state selection, query or topic filtering, CMS data points (`NewsletterEmptyState` keeps the `news.empty.desc` DataPoint fallback), authorization, routes/navigation, data fetching, persistence, or the separate bulletin loading and admin dense empty treatments, which remain in `NewsletterEmptyState`. |
| Reader share action | `src/components/content/ShareLinkButton.tsx` | One share control for public articles, bulletin issues and archive cards: native Web Share when available, clipboard fallback with an announced copied or failed status, and no control in draft previews. |
| Archive card share | `src/components/content/ArchiveCardShare.tsx` | The shared card-action wrapper used by the news and bulletin footers: it derives the canonical URL from the card's public path through `siteUrl()` and renders `ShareLinkButton`, so drafts and previews omit it and archive cards cannot drift on URL building or placement. |
| Hero frame | `src/components/content/ContentHeroFrame.tsx` | The one reserved 16:9 frame shared by the public `next/image` hero and the preview's plain-image fallback. |
| Bulletin issue header | `src/components/newsletters/NewsletterIssueHeader.tsx` | One `IssueHeaderContent` renders the status row, title, 220-character summary crop and topics for both readers. `PageMasthead` supplies page chrome only; the preview variant wraps the same content in its compact column. |
| Bulletin issue presentation | `src/lib/newsletter-presentation.ts` — `newsletterIssuePresentation()` | The reader-facing layer, separate from the write schema in `src/lib/newsletters.ts`. The one derivation of readable body, full-issue state and the labels that follow: status, body label/heading and `/news` callout CTA. File presence is delegated to `newsletterFileDestinations()` in `src/lib/newsletter-reader-files.ts`; this module owns the readable-body rule and the label decisions. Surfaces compute it once and pass it down; no component calls a full-issue predicate. The archive card chooses its editable CTA copy from the same state. |
| Bulletin public row defaults | `src/lib/newsletter-public-row.ts` — `normalizeNewsletterPublicRow()` | The one public reader row normalizer shared by `getNewsletters()` / `getNewsletterBySlug()` in `src/lib/queries/civic.ts` and `GET /api/civic/newsletters`: preserves every unrelated column through a shallow copy, defaults a missing or non-string body to `''` without trimming, maps an absent, non-string or blank/whitespace-only PDF or archive URL to `null` while keeping a present string untrimmed, and defaults a non-array topic list to a fresh `[]` while keeping a present array. It does not own HTML sanitization (`sanitizeWPContent()` in the API route; readers sanitize on render), reader-facing URL trimming or presence (`newsletterFileDestinations()` in `src/lib/newsletter-reader-files.ts`), URL validation or scheme rules (`src/lib/newsletters.ts`), topic normalization (`normalizeNewsletterTopics()` in `src/lib/news-text/topics.ts`), editor-record conversion and its extra `sort_order` / `published_at` defaults (`newsletter-records.ts`), the visibility filter or caching/ordering policy (`buildNewsletterVisibilityFilter()` and the query functions in `src/lib/queries/civic.ts`), persistence, authorization, HTTP status codes or response envelopes (`/api/civic/newsletters`), rendering, navigation or fallback copy. |
| Bulletin reader file destinations | `src/lib/newsletter-reader-files.ts` — `newsletterFileDestinations()` | The one reader-facing PDF/archive destination rule shared by `newsletterIssuePresentation()`, `NewsletterCardFooter`, the `/newsletters/[slug]` detail page and `buildBulletinBroadcast`: trims surrounding whitespace from each URL independently, treats null/undefined/empty/whitespace-only as absent (`null`) and reports `hasFile` when either destination is present. It does not own URL validation or scheme rules (`src/lib/newsletters.ts` write schema), editor/write payload trimming (`newsletter-editor-model.ts`, `useNewsletterSave.ts`, `newsletters.ts`), link-gate inputs or override policy (`src/lib/newsletter-links.ts` passes raw URLs through so the gate keeps its own empty-destination handling), public reader row defaults (`src/lib/newsletter-public-row.ts`, used by `src/lib/queries/civic.ts` and `/api/civic/newsletters`) or editor-record defaults (`newsletter-records.ts`), persistence, authorization, rendering or link markup (`NewsletterCardFooter`, the detail page), email copy or ordering (`buildBulletinBroadcast`), routing/navigation, fallback copy or body/description/topic/date normalization. |
| Bulletin issue body | `src/components/newsletters/NewsletterIssueBody.tsx` | The article panel shared by the public bulletin page and the editor's Issue preview: the body label, heading, summary fallback and summary-only note come from the shared presentation. |
| Bulletin issue status | `src/components/newsletters/NewsletterIssueStatus.tsx` | The date label and Full issue / Issue summary row, shared by the public bulletin header, the editor's Issue preview and the `/news` latest-bulletin callout. It renders the presentation's label and does not recompute it. |
| Bulletin summary | `src/components/newsletters/NewsletterSummary.tsx` | The one rendered 220-character summary paragraph, shared by the archive card, the admin bulletin row, both issue headers and the `/news` callout. `buildNewsletterCardExcerpt` owns the crop; this component owns the paragraph, search highlight, `break-words` guard and a closed variant map for each surface's typography. A caller cannot add a visual clamp or choose a different length. |
| Body boundary | `src/lib/editorial-body.ts` | Block detection, legacy plain-text-to-block conversion for edit, and the plain-text helper that delegates to the shared block renderer's email target. |
| Shared panel | `src/components/admin/editorial/EditorialPanel.tsx` | The card and heading primitives used by the content and settings panels. |
| Content settings fields | `src/components/admin/content/ContentStatusField.tsx`, `ContentTypeField.tsx`, `ContentSlugField.tsx`, `ContentSeoFields.tsx`, `ContentSearchPreview.tsx` | One owner per field group: publish state, content type, URL segment, SEO title/description and the search preview. `ContentEditorSettingsPanel` only composes them. |
| Bulletin identity fields | `src/components/admin/news/NewsletterTitleField.tsx`, `NewsletterSlugField.tsx`, `NewsletterDateLabelField.tsx` | The title, public identifier and issue label render alone; `NewsletterBasicsFields` only lays them out. The slug field owns generation and normalisation. |
| Bulletin link fields | `src/components/admin/news/NewsletterLinkField.tsx` | One config-driven field owns the PDF and archive inputs, their ids, help text and inline URL error. The error is produced by `newsletterUrlError`, the same schema rule that blocks the save. |
| Auto slug | `src/components/admin/editorial/useAutoSlug.ts` | The shared title-to-slug rule. Derive until the author edits the field; a stored row starts touched, so a title edit never renames a live URL. The content editor and the bulletin modal both run it. |
| Save status | `src/components/admin/editorial/DocumentSaveStatus.tsx` | The one failure/saving/unsaved/saved readout, composed inside `EditorActionBar` for the content header and the bulletin footer. Only the wording is a prop. |
| Discard prompt | `src/components/admin/editorial/DiscardChangesPrompt.tsx` | The inline discard question, with the safe answer focused first. |
| Bulletin editor | `src/components/admin/civic/CivicNewsletterEditorModal.tsx` | Dialog chrome composed from `EditorComposition` (rail preview mode), which mounts the shared document field from the bulletin's `newsletterDocumentFieldProps` config. `useNewsletterEditor` owns the draft, its shared session and the derivation the preview reads; `useNewsletterSave` owns the save and the test send. |
| Bulletin dialog host | `src/components/newsletters/useNewsletterEditorDialog.ts`, `src/components/newsletters/newsletter-records.ts` | The one open/create/edit/close lifecycle shared by the public archive list and the admin bulletin manager. It remembers the launching control and returns focus after the controlled dialog unmounts. The record module owns the public archive's row-to-editor-record boundary and its defaults through one normalizer; the admin manager already receives `CivicNewsletterRecord` rows, so neither surface repeats field mapping or focus wiring. |
| Bulletin collection policy | `src/components/newsletters/newsletter-collection.ts` | The pure bulletin collection contract shared by the public archive and admin manager: surface row projection (`archive` normalizes through `newsletterRowFromRecord`; `admin` returns the saved record identity), the archive/admin toast copy profiles, delete outcome/message mapping and result-state classification. It also defines the injected delete/notification effects port. It imports only types from the action layer and has no runtime React, Sonner or server-action dependency; it does not fetch, filter, authorize, persist, render, navigate or own the editor dialog lifecycle, and rendered empty-state copy stays in `NewsletterEmptyState.tsx` / `NewsArchiveResults.tsx` while the shared public panel anatomy comes from `NewsEmptyStatePanel.tsx`. |
| Bulletin collection hook | `src/components/newsletters/useNewsletterCollection.ts`, `src/components/newsletters/newsletter-collection-effects.ts` | The one local bulletin list and its save/delete transitions shared by the public archive and admin manager: initial archive sort, replacement after a load, rename-safe merge after an editor save, and deletion through the injected effects port with removal only on success. The hook selects the surface projection and copy profile from the policy module; both lists call the policy's result-state rule. The effects adapter is the only place in the bulletin collection path that binds `deleteCivicNewsletter` and Sonner toasts. Callers keep their data source, loading UI, filters and callbacks; the hook does not fetch, filter, authorize, persist, render, navigate or own the editor dialog lifecycle. |
| Bulletin write core | `src/lib/newsletter-write.ts` | The one save/delete core shared by `saveCivicNewsletter` / `deleteCivicNewsletter` and `POST` / `DELETE /api/civic/newsletters`: validates with `newsletterInputSchema`, derives the slug and `original_slug` through `slugifyNewsletter`, reads the existing row, enforces the missing/conflict rules, runs `enforceContentLinks` with the bulletin's PDF/Archive destinations built by `src/lib/newsletter-links.ts`, builds and persists the row through the injected `writeClient`, maps `23505` / `PGRST116` errors, normalizes saved topics through `normalizeNewsletterTopics`, records create/update/delete audits through `recordAdminAudit` with the injected `adminClient` and actor, owns the shared `CivicNewsletterRecord` shape re-exported by the action module, and owns the shared cache invalidation sequence through `revalidateTag` / `revalidatePath`. It does not own authentication (`requireAdmin` / `requireAdminApi`), HTTP body parsing or the route's 120-character raw-slug slice, response envelopes or status codes, the server action result envelope, or UI. Callers pass the missing-lookup policy so the route keeps its 404-before-audit behavior while the action keeps its delete-then-audit behavior. |
| Inline shortcuts | `src/components/editor/inline-shortcuts.ts` | One Cmd/Ctrl+B, I, U and K resolver shared by the block editor, table cells, visual composer and in-page overlay, plus the toolbar's title and `aria-keyshortcuts` metadata. Alt/Shift and IME-composition chords stay with the browser. Every rich surface supports all four commands and routes them through the shared formatting path; recognized chords are consumed so native editing cannot insert tags. Block, composer and table formatting runs through the shared Range engine as a discrete history step. |
| Block UI | `.../BlockEditor.tsx` | The list chrome and keyboard grammar: one row per block, the shared formatting shortcuts, the Enter/Backspace rules, the clipboard handler, and the add button. The five modules below own the draft bridge, DOM sync, mutations, menu and row controls; the shell keeps the list markup, drag state and the one generic patch helper. |
| Clipboard | `src/lib/blocks/paste.ts` + `.../useBlockPaste.ts` | One conversion from clipboard HTML to the block model, or to one inline run, plus the DOM split and caret handoff. The inline editor, the visual composer and the in-page overlay's inline edit all call it through `pasteInlineAtSelection`. |
| Block draft bridge | `src/components/admin/content/useBlockDraftBridge.ts` | The DOM-to-model debounce: the live document, one flush per typing burst, and the one undo intent a structural operation carries. |
| Block DOM sync | `.../useBlockDomSync.ts` | Element registration, model-to-DOM writes and caret restoration after a structural change. |
| Block operations | `.../useBlockMutations.ts` | Insert, move, duplicate, remove and convert, all built from the live document. |
| Slash menu | `.../useBlockSlashMenu.ts` | Where `/` opens, what it lists, and convert-versus-insert when a row is picked. |
| Block row controls | `.../BlockToolbar.tsx` | The insert, drag, move, duplicate and delete controls, with their touch and keyboard reveal rule. |
| Rich toolbar | `src/components/editor/EditorInlineToolbar.tsx` | One formatting shell for the block editor, composer, table cells and overlay, with the shared emoji picker when a surface passes `onInsertEmoji` and Undo/Redo controls inherited from `Editor.HistoryProvider`. All four surfaces consume `inlineSurfaceState(surface, selectionFormat)` from the registry's capability metadata for available commands, pressed state, `aria-pressed` and active labels; block/composer/table formatting routes through `applyInlineFormatCommand` and the overlay's block conversions share the same registry. The block wrapper keeps the Ctrl-key titles, shared block link dialog control and pressed/active link state. |
| Media | `.../ContentImageInput.tsx` | Picker, drop, paste, upload and library pick. The trigger markup and the library are `MediaSelectionControl`; the rule and the upload transaction are shared with the composer's inspector through `src/lib/content-image.ts` and `use-image-upload.ts`. |
| Block inventory | `.../block-definitions.tsx` | The slash-menu view derived from the shared definitions: icons, labels, hints and search keywords. It does not keep a second block list. |
| Block factory | `src/lib/blocks/create.ts` | Thin dispatch to each definition's `create`; `blank` seeds the inline caret, `sample` seeds the visual composer. |
| Links — the UI | `src/components/admin/content/useBlockLinkEditor.ts`, `src/components/editor/EditorLinkDialog.tsx` | One shared rich link dialog and its open/confirm/cancel controller, used by the block editor (block presentation), composer (inline presentation), table cells and overlay (modal presentation). All call `validateLinkTarget`; the block hook owns selection capture, commit and refusal, while the dialog prefills, updates, validates and removes the anchor under the selection and `Editor.InlineRegion` owns focus return. |
| Links — **the rule** | `src/lib/trusted-links.ts` | `TRUSTED_DOMAINS`, `isTrustedHost`, `isTrustedLinkHref`, `untrustedLinkReason`. One source of truth. |
| Media — **the rule** | `src/lib/own-media.ts` | `isOwnImageHost`, `isOwnImageUrl`, `ownImageRemotePatterns`. Which hosts may serve an authored image. |
| Server actions | `src/lib/actions/content.ts` | Thin async server-action exports for CRUD, revisions, upload and delete: each wrapper authorizes through `requireAdmin` and delegates to `@/lib/content-admin-read`, `@/lib/content-admin-write` or `@/lib/content-admin-media`. |
| Content admin contracts | `src/lib/content-admin-types.ts` | Shared content row/list/revision types, `ActionResult`, `fail()` and `contentSlugTakenMessage()`, imported by the content actions and their cores. It does not own behavior beyond the failure envelope and slug-conflict copy. |
| Content write schema | `src/lib/content-admin-schema.ts` | The server-side content write schema: slug/title/excerpt/featured-image/published-date/version/metadata rules, `ContentInput`, and `parseContentInput()`, which reports the measured oversized-body message before the schema's own first issue. It does not own authorization, persistence, publish dates or UI. |
| Content publish rules | `src/lib/content-publish.ts` | One owner for the pure content publish/audit rules shared by save and status writes: `resolveSavedContentPublishedAt()` (copy-region body writes keep their date, explicit dates win, publish defaults to now, drafts keep none), `resolveStatusPublishedAt()` (unpublish keeps the original date), `isContentPublishTransition()` and `contentAuditSnapshot()`. It does not own the database writes, cache invalidation, authorization or audit storage. |
| Content read core | `src/lib/content-admin-read.ts` | The admin content reads behind the actions: `listContentRows()` owns the directory query, unreachable-slug exclusion and hidden count; `findContentForEdit()` / `findContentBySlugForEdit()` own the edit lookups; `listContentRevisions()` owns the bounded revision read. It takes the admin client from the action wrapper and does not authorize, mutate or revalidate. |
| Content write core | `src/lib/content-admin-write.ts` | The admin content writes behind the actions: `saveContentCore()`, `setContentStatusCore()`, `deleteContentCore()`, `duplicateContentCore()` and `restoreContentRevisionCore()` own slug availability, copy-region resolution, publish-date/audit rules, link enforcement, version preconditions and cache invalidation. It uses `content-admin-schema`, `content-publish`, `content-links` and the injected admin session; it does not call `requireAdmin` or touch Next action wiring. |
| Content image core | `src/lib/content-admin-media.ts` | The inline content-image upload and orphan cleanup behind the actions: `contentImageUploadFile()` validates through `src/lib/content-image.ts` before authorization, `uploadContentImageCore()` stores in the public `media` bucket and measures dimensions with the shared `IMAGE_HEADER_PROBE_BYTES`, and `deleteContentImageCore()` refuses foreign paths and still-referenced uploads across rows and revisions. It does not call `requireAdmin`. |
| Link rule | `src/lib/content-links.ts` | Which site links in a body point at a path that does not resolve. Pure, no imports. |
| Link check action | `src/lib/actions/content-links.ts` | The editor's entry point: the signed-in admin client plus the same report the server paths return. |
| Link check — **server authority** | `src/lib/link-check.ts` | Reads the published slugs and checks the body plus the bulletin's internal PDF/archive URLs. `enforceContentLinks` is **the one gate**: it owns draft-unchecked, live-checked, unreadable-refused and literal-override, and every path calls it — `saveContent` and `setContentStatus`, `saveNewsletter` in the shared bulletin write core (used by both the bulletin server action and `POST /api/civic/newsletters`), and both broadcast send actions. The only bypass is a literal `allowBrokenLinks: true` (`allow_broken_links: true` in the bulletin API body). The helper's `kind` separates a refusal from a check that could not run; the bulletin write core maps them to 422 and 500 for the API route. |
| Redirects — **renamed pages** | `supabase/migrations/20261213150000_content_redirects.sql`, `src/lib/content-redirects.ts`, `src/lib/content-redirect-cache.ts`, `middleware.ts` | The trigger records an old slug when a page is renamed; middleware sends a 308 to a live destination before the PPR shell; the server link check applies the same source and destination policy. |
| Link gate — **the gate** | `src/components/admin/editorial/useLinkGate.ts` | The one check, in-flight guard, held write, escape hatch and fail-open rule. Every editor drives it; none keeps a copy. |
| Link gate — the banner | `src/components/admin/editorial/LinkGateWarning.tsx` | The destinations that stopped the write, with **Publish anyway** / **Save anyway** / **Send anyway**. |
| Link gate — content editor policy | `.../usePublishLinkCheck.ts` | Which content-editor writes are checked: publish, and a manual save of a live row. The action checks the stored body again, so a direct call gets the same answer. |
| Link gate — bulletin destinations | `src/lib/newsletter-links.ts` | Builds the bulletin's PDF and Archive destinations once, in that order, and the input shapes for both gates: `bulletinLinkGateInput` for the editor and broadcast dialog's `useLinkGate`, and `bulletinLinkCheckInput` for the server `enforceContentLinks` options (publish status, empty own slug, override flag and default `save` / explicit `send` verb). It delegates the link rule, slug/upload lookup, override decision, refusal copy and gate result to `src/lib/content-links.ts`, `src/lib/link-check.ts` and `src/lib/actions/content-links.ts` (through `useLinkGate`), and passes URLs through without trimming so those gates keep their own empty-destination handling; reader-facing trimming and presence stay in `src/lib/newsletter-reader-files.ts`. It does not own authorization, validation, persistence, audit, email copy, sending, routing or rendering. |
| Link gate — bulletin policy | `.../CivicNewsletterEditorModal.tsx`, `.../NewsletterBroadcastDialog.tsx` | Every bulletin save, including a future schedule, plus the test email and the subscriber send, with the internal PDF and archive URLs. The editor and broadcast dialog supply their `useLinkGate` input through `bulletinLinkGateInput`; the shared bulletin write core and the shared bulletin broadcast preparation (`src/lib/newsletter-broadcast.ts`, used by both broadcast actions) supply their server `enforceContentLinks` options through `bulletinLinkCheckInput` (both from `src/lib/newsletter-links.ts`). The write core runs the server gate for both the bulletin server action and `POST /api/civic/newsletters`; the broadcast actions run it for the test and subscriber sends through that shared preparation. A scheduled issue publishes unattended; an email cannot be recalled. |
| Bulletin broadcast dialog | `src/components/admin/news/NewsletterBroadcastDialog.tsx` (composition), `useNewsletterBroadcastDialog.ts`, `newsletter-broadcast-types.ts`, `NewsletterBroadcastAudienceCard.tsx`, `NewsletterBroadcastSentPanel.tsx` | The dialog composes the hook and two panels; `useNewsletterBroadcastDialog` owns the audience count load, review/confirm/sent step, send request, error/toast handling and the shared `useLinkGate` hold for PDF/archive/body links; `newsletter-broadcast-types.ts` holds the shared step/audience view types; the audience card renders who receives it plus the scheduled warning, and the sent panel renders the queued result and campaign-log link. It does not own the send action, link checking, audience query, newsletter validation or campaign log. |
| Bulletin broadcast preparation | `src/lib/newsletter-broadcast.ts` | The ordered gate-and-build preparation shared by `sendCivicNewsletterTest` and `sendCivicNewsletterBroadcast`: builds the bulletin link-gate input through `bulletinLinkCheckInput()` with the `send` verb, the source's raw body and PDF/Archive destinations, an empty own slug and the caller's literal override; awaits `enforceContentLinks()`; returns a refusal or unreadable error unchanged; then builds the email subject and body through `buildBulletinBroadcast()`. The gate runs before email construction, so a refused or unreadable check never builds an email. It delegates the link rule, slug/upload lookup, override decision and refusal copy to `src/lib/content-links.ts` and `src/lib/link-check.ts`, the destination list and gate input shape to `src/lib/newsletter-links.ts`, and email copy, ordering and the public reader link to `buildBulletinBroadcast` in `src/lib/newsletter-subscription.ts`. It does not own authorization, the E2E send block, draft validation, slug derivation, the saved-row read or scheduled-state check, audience counting, CRM/Resend delivery, newsletter-confirmed targeting, campaign idempotency, action result envelopes or UI. |
| Link gate — overlay policy | `src/components/visual-edit/visual-edit-link-gate.ts` | Which overlay writes are checked: publication, save of a live row, page settings that publish, and Connect creating the document's first row. Pure; the action checks every live write again. |
| Link gate — overlay execution | `src/components/visual-edit/visual-edit-gated-write.ts` | The shared busy guard, intent-resolution order, clear-and-run path and request-with-override path for the overlay's four gated writes. It delegates intent policy to `visual-edit-link-gate.ts` and link checking/banner state to `useLinkGate`; it does not own the write itself, authorization, persistence, toasts or rendering. |
| CRM panel mutations | `src/components/visual-edit/crm-mutation.ts` | The shared success/failure branch, success toast, optional audit warning, server-error fallback, thrown-error fallback and finally hook for the CRM panel's twelve mutation handlers in `useCrmPanelContactDetail.ts` and `useCrmPanelBulk.ts`. It delegates toast presentation to `sonner` and the mutation to the caller's action; the hooks own the CRM actions, payload construction, local state updates and reloads. It does not own authorization, persistence or rendering. |

The bulletin runs the same gate at three moments: every save, the test email,
and the subscriber send. A scheduled save is checked because the issue will go
live with no author present; a test email is checked because it is the copy the
list will receive. The banner names the write — **Save anyway** or **Send
anyway** — and the override runs the held write.

The editors are the preview; `src/lib/link-check.ts` is the authority.
`saveContent` and `setContentStatus` run it whenever a write leaves a content
row published, so a direct action call, the visual-edit API or a future surface
cannot put a dead link live. The bulletin save, test email and subscriber send
run it too, with the internal PDF and archive URLs, even when a caller bypasses
the dialog. A broken destination is refused with the same named paths. The one
override is `allowBrokenLinks: true` from **Save anyway** / **Publish anyway**
/ **Send anyway**, or `allow_broken_links: true` in the bulletin API body; an
omitted value never bypasses. A check that cannot read the slugs or verify an
internal upload fails closed on the server: the write is refused and the author
retries. The browser gate still fails open and says so; the server is the
backstop that does not.

### In-page visual editor modules

The overlay is a consumer of the same block model, not a second editor. Its
large concerns live beside it and keep the overlay as composition:

| Piece | File | Job |
|---|---|---|
| Overlay shell | `src/components/visual-edit/VisualEditOverlay.tsx` | 36-line composition root: guards access and passes the surface its slices. |
| Shell composition | `src/components/visual-edit/useVisualEditOverlayShell.tsx` | 30-line composition root: calls the nine concern modules in dependency order and returns the panel scope. |
| Shell context | `useVisualEditShellContext.ts` | Route, admin/edit mode, theme and the shell's initial identity. |
| Shell document | `useVisualEditShellDocument.ts` | Loaded row, blocks, page fields, selection and section state. |
| Shell dialogs | `useVisualEditShellDialogs.ts` | Settings, media, revisions, CRM, shortcuts, diagnostics, palette, drawer and diff-dialog state. |
| Shell composer | `useVisualEditShellComposer.ts` | Composer lifecycle, batch targets, preview, document-mutation/replacement refusal flow and its session refs; open-session precedence and refusal copy come from the shared session guard. |
| Shell load | `useVisualEditShellLoad.ts` | Document load lifecycle, section pairing/overlays, navigation and history/data-point wiring. |
| Shell authoring | `useVisualEditShellAuthoring.ts` | Page persist, image editing, copy-region and block writes, inline commit and autosave; Connect, publication and save run through the shared gated-write helper. |
| Shell sections | `useVisualEditShellSections.ts` | Section transforms, move/delete/reorder, page settings and save actions. |
| Shell actions | `useVisualEditShellActions.ts` | Action availability, command palette inputs and the core/workspace composer scope builders. |
| CRM panel shell | `src/components/visual-edit/CRMPanel.tsx` | The visual editor's CRM dialog composition: tab state, selected-contact state, editor/task modal visibility, markup and wiring. Directory state lives in `useCrmPanelDirectory.ts`; selected-contact detail and mutations in `useCrmPanelContactDetail.ts`; bulk selection, preflight and writes in `useCrmPanelBulk.ts`; query and segment rules in `crm-panel-query.ts`; the shared contact save payload in `crm-contact-save-payload.ts`. |
| CRM panel query and segments | `src/components/visual-edit/crm-panel-query.ts` | Pure directory query arguments, active-filter check, JSON filter key, page size (25), segment summary and segment-application replacement including the multi-value combined message and exact copy. It delegates segment parsing and value splitting to `src/lib/crm-filters.ts`; it does not own React state, actions, toasts or rendering. |
| CRM panel directory | `src/components/visual-edit/useCrmPanelDirectory.ts` | Contact directory reads and pagination (page size from `crm-panel-query.ts`), filter handlers that return to page 1 and are shared by the list and contact overview, shared query args for the read and CSV export, segment/tag metadata loading, `/` focus shortcut, segment apply/clear and the CSV download/export toasts. It does not own selected-contact detail, bulk selection/preflight/writes, modal visibility, markup, authorization or persistence. |
| CRM panel contact detail | `src/components/visual-edit/useCrmPanelContactDetail.ts` | Selected-contact tasks/timeline reads and filters, clipboard copy feedback timeout, and contact mutations (delete, status, consent, add/remove tag, add/update note) with payloads through `crm-contact-save-payload.ts`, state adoption, reloads and finally wiring. Result presentation and ordering delegate to `crm-mutation.ts`; selected-contact selection state stays in `CRMPanel.tsx`. It does not own directory reads/filters, bulk actions, modal visibility, markup, authorization or persistence. |
| CRM contact save payload | `src/components/visual-edit/crm-contact-save-payload.ts` | The pure full-row payload builder shared by the status, add-tag and remove-tag mutations: field selection, nullable district fallback and explicit status/tags overrides. It does not call the action, authorize, persist, present toasts or decide state updates. |
| CRM panel bulk actions | `src/components/visual-edit/useCrmPanelBulk.ts` | Bulk selection (cleared by filter key through `useClearSelectionOnKeyChange`, kept across paging), tag/district inputs, preflight through `useBulkUpdatePreflight`, and bulk status/consent/tag/district/delete actions with counts and fallbacks, selection clearing, reloads and finally wiring. Result presentation delegates to `crm-mutation.ts`; it does not own directory reads, contact detail, modal visibility, markup, authorization or persistence. |
| Command palette catalog | `src/components/visual-edit/command-palette-catalog.ts`, `command-palette-query.ts`, `command-palette-dom.ts` | The command palette's data and browser-effect helpers, consumed by `CommandPalette.tsx`, which keeps the dialog chrome, query/selection state, keyboard navigation, selected-row scrolling and action callbacks. `command-palette-catalog.ts` owns the command list for Actions, Viewports, shared Add Block options, Sections and live Data Points, including conditional inclusion (`undo`/`redo` only when available, optional tools only when their callback is supplied), labels, subtitles, shortcuts, category order and icon descriptors (glyph or block type plus colour class). `command-palette-query.ts` owns case-insensitive title/subtitle/category filtering over the raw query (empty or whitespace-only returns every command; shortcut and id are not searched) and first-seen category grouping. `command-palette-dom.ts` owns scanning `[data-data-point]` nodes into one entry per key with a trimmed 48-character preview and the 300 ms spotlight scroll/click effect. The catalog also owns close ordering: most commands call `onOpenChange(false)` after their action, `cycle-theme` leaves the palette open, and a DataPoint command closes before the spotlight callback; it exports the shared palette prop contract that `CommandPaletteProps` extends. It does not own React icon components, dialog chrome or list markup, query/selection state, keyboard handling, action effects, persistence, authorization, routing or styling. |
| Shell panels | `useVisualEditShellPanels.ts` | Sidebar, inspector, chrome, dialog and composer panel props; page-settings save runs through the shared gated-write helper. |
| Session types | `src/components/visual-edit/visual-edit-types.ts` | `InlineEditSession`, `ImageEditSession`, `LinkModalRequest`; re-exported from the overlay so existing imports do not move. |
| Session guard | `src/components/visual-edit/visual-edit-session-guard.ts` | Pure open-session blocker rule and every refusal sentence: inline text edit, then image edit, then composer draft, default copy with a trailing-period option for disabled titles, and named `VISUAL_COMPOSER_REFUSALS` compatibility copy. It owns no document-read, unsaveable-document, dirty-state or action effects; callers present the message and keep their own flows. |
| Document mapping | `src/components/visual-edit/visual-edit-document-mapping.ts` | Pure fallback identity and page-write payload mapping: root lookup slug (`/` and empty → `home`, otherwise null), pathname → fallback slug (`/` and empty → `home`; otherwise strip the leading slash, lowercase and replace non-slug characters with `-`), slug → human title, and the shared `ContentInput` row defaults (`id`, `excerpt`, `type`, `publishedAt`, `expectedUpdatedAt`, `metadata`). It does not own saved-row precedence, CMS slug eligibility (`cmsSlugForPath`), reserved-slug conflicts (`describeSlugConflict`), copy-region slugs, Connect's `documentSlug ?? 'home'` fallback, the export snapshot's `page` fallback, the settings dialog's display path, authorization, persistence, saved-row adoption, rendering, navigation or toasts; callers keep their own title/slug order and write lifecycle. |
| Row adoption | `src/components/visual-edit/visual-edit-row-adoption.ts` | Pure saved-row construction and post-write updates shared by page persist, page settings, copy-region writes and publication status toggles: owns the first-save `VisualContentRow` shape, field patching, version/publication timestamp fallbacks and whether a null `updated_at` falls back. It does not own server writes, authorization, toast copy, which fields a caller changes, saved-body baselines or React state setters; callers pass the saved acknowledgement and keep their own write lifecycle. |
| Document state | `src/components/visual-edit/useVisualEditDocumentState.ts` | Owns the loaded row, blocks, page fields, saved baseline, load state, history and recovered draft. |
| Document load | `src/components/visual-edit/useVisualEditDocumentLoad.ts` | Guard order, row/slug reads, DOM fallback (fallback slug/title from `visual-edit-document-mapping.ts`), generation/epoch stamps and the load timeout. |
| Block persistence | `src/components/visual-edit/useVisualEditPersist.ts` | Write gates, oversize pre-check and the acknowledged write payload (payload defaults and fallback identity from `visual-edit-document-mapping.ts`); the overlay adopts it. |
| Composer | `src/components/visual-edit/useVisualEditComposer.ts` | Open/close, active block, batch targets, close requests, preview and composer save paths. |
| Composer surface | `src/components/visual-edit/VisualEditComposerSurface.tsx` | Sidebar, inspector, media, revisions, CRM, palette, drawer and diff-modal composition. It takes eleven explicit slice props, and each child builder receives only the slices it uses. |
| CRM composer block canvas | `src/components/admin/crm/composer/VisualComposerCanvas.tsx` (composition), `canvas-model.ts`, `useComposerCanvasHistory.ts`, `ComposerCanvasBlock.tsx` | `VisualComposerCanvas` composes the toolbar, block list, palette and media modal; `useComposerCanvasHistory` owns the undo/redo stack and keyboard shortcuts; `canvas-model.ts` owns block creation defaults, prose extraction, duplication, adjacent moves, text-block morphing, merge-token insertion and media alt fallback; `ComposerCanvasBlock` renders one block's badge, conversion menu, preview/reorder/duplicate/collapse/delete controls and form/preview body. Media validation and accept/limit constants come from `src/lib/content-image.ts`, and the media library modal uses the same alt fallback. The canvas does not own block form fields, parsing/serialization, persistence or the media bucket. |
| CRM composer block forms | `src/components/admin/crm/composer/ComposerBlockForm.tsx` (dispatcher), `forms/types.ts`, `forms/HeaderComposerBlockForm.tsx`, `TextComposerBlockForm.tsx`, `ImageComposerBlockForm.tsx`, `QuoteComposerBlockForm.tsx`, `StatComposerBlockForm.tsx`, `ListComposerBlockForm.tsx`, `SocialComposerBlockForm.tsx`, `CalloutComposerBlockForm.tsx`, `ButtonComposerBlockForm.tsx`, `EventComposerBlockForm.tsx`, `SignoffComposerBlockForm.tsx` | `ComposerBlockForm` narrows one block by type and delegates to a single-form component with no branching; each form owns its own labels, fields, item/channel add/remove handlers and `updateBlock` payloads. The text form owns the merge-tag menu and `MERGE_TAGS`; the image form uses the shared `CONTENT_IMAGE_ACCEPT` and delegates browse/upload actions to the canvas; the divider affordance stays in the dispatcher. They do not own canvas state, history, media uploads or parsing. |
| Composer inspector | `src/components/visual-edit/VisualComposerInspector.tsx` (composition), `composer-inspector-contract.ts`, `composer-inspector-model.ts`, `useComposerInspectorUi.ts`, `useComposerInspectorDraft.ts`, `useComposerInspectorActions.ts`, `composer-inspector-panel-keyboard.ts`, `ComposerInspectorNotices.tsx` | `VisualComposerInspector` is now composition only and keeps the existing public props/types and style-helper re-exports. `composer-inspector-contract.ts` owns the public prop and save-result types; `composer-inspector-model.ts` owns pure margin/padding cycles, tab exclusion/fallback, removed-target and anchor-conflict rules; `useComposerInspectorUi.ts` owns mode/tab/device/theme/keep-open/code-draft state and tab coherence; `useComposerInspectorDraft.ts` wires the draft session, compiled classes, live preview, readiness flags and labels; `useComposerInspectorActions.ts` owns apply/save, delete, preset, style transfer and design JSON handlers plus shortcut refs; `composer-inspector-panel-keyboard.ts` owns panel-local Tab containment and Cmd/Ctrl+Enter; `ComposerInspectorNotices.tsx` owns the live-preview, recovery, shortened-batch and batch-scope banners. Style copy/paste/reset and design JSON export/import/validation remain in `composer-style-transfer.ts` and `composer-design-json.ts`; preset apply merges drafts through `composer/style-updates.ts`; leaving and document shortcuts remain in `useComposerInspectorGuards` and `useComposerInspectorShortcuts`; panels remain in `ComposerInspectorPanels`. The four design tabs share the design slice on purpose — they edit one style object — so a new design control widens one contract rather than being copied into four. |
| Inline/link sessions | `src/components/visual-edit/useVisualEditLinkController.ts` | Link dialog range capture, confirm/cancel, slash selection and link writes. |
| Page dialogs | `src/components/visual-edit/useVisualEditPageDialogs.ts` | Revisions list/restore and page-settings open/save flows; document-read refusal stays local while open-session refusal checks delegate to the shared session guard. |
| Navigation | `src/components/visual-edit/useVisualEditNavigationActions.ts` | Region switch, route leave and the visual-edit exit guard; open-session refusals come from the shared session guard while composer close requests and dirty-state confirmation stay local. |
| Writer | `src/components/visual-edit/useVisualEditPersistDocument.ts` | The acknowledged page write and baseline adoption. |
| Image editing | `src/components/visual-edit/useVisualEditImageEditing.ts` | Optimistic image write, rollback, failed-image history repair, alt text and direct upload. |
| Composer contract | `src/components/visual-edit/buildVisualComposerProps.ts` | Maps the active block or batch selection to the inspector's controlled contract. |
| Selection | `src/components/visual-edit/useVisualEditSelection.ts` | Active block and id-based multi-selection. |
| Overlay DOM helpers | `src/components/visual-edit/visual-edit-overlay-helpers.ts` | Paste listener, inline-close cleanup, content-root resolution and the one `readLiveInlineBlock` reader shared by inline commit and block conversion: strips editor state, reads textual/list/code/button shapes and refuses layout wrappers. |
| Inline text commit | `src/components/visual-edit/useInlineEditCommit.ts` | Commit, cancel and rollback for the live `contentEditable` element, including the data-point, copy-region and block write shapes through the shared `readLiveInlineBlock` reader. |
| Inline block conversion | `src/components/visual-edit/useVisualEditInlineConversion.ts` | Model-backed block-type commands from the overlay toolbar and slash menu: reads the live DOM edit through `readLiveInlineBlock`, converts with `convertBlock`, closes the inline session, persists and rolls back on failure. |
| Autosave | `src/components/visual-edit/useVisualEditAutosave.ts` | Quiet-period write, failed-snapshot identity and the stop-after-failure rule. |
| Publication | `src/components/visual-edit/useVisualEditPublication.ts` | Clean status-only write versus publishing the dirty document. |
| Media selection | `src/components/visual-edit/useVisualEditMediaSelection.ts` | Featured image, image-block replace, new image block and open image session. |
| Keyboard | `src/components/visual-edit/useVisualEditKeyboardShortcuts.ts` | Save, undo/redo, section shortcuts, navigation and panel toggles. |
| Context menu | `src/components/visual-edit/useVisualEditContextMenu.ts` | Position, focus, keyboard navigation and every dismissal route. |
| Section overlay | `src/components/visual-edit/SectionOverlayLayer.tsx` | Section action pills and their disabled titles; composer-owned titles read the shared `VISUAL_COMPOSER_REFUSALS` copy. |
| Recovered draft | `src/components/visual-edit/RecoveredDraftBanner.tsx` | The offer to restore or discard a local copy. |

`visual-edit-session-guard.ts` owns only the rule that an open inline text
edit, image edit or composer draft blocks a shell action, and every refusal
sentence for that rule (including the no-period title form and the named
`VISUAL_COMPOSER_REFUSALS` compatibility copy for replacing an open draft,
changing the page image from a block inspector, selecting a block while the
composer owns the draft, and the section-overlay disabled titles). It is pure:
it has no React or toast dependency, and callers keep document-read or
unsaveable-document refusals, dirty-state confirmations, composer close
requests and every action effect. Region switching while the composer owns
the draft still uses the composer close-request flow rather than a refusal.

`visual-edit-document-mapping.ts` owns only the pure fallback identity and
page-write payload defaults: document load uses the root lookup slug, fallback
slug and fallback title; the shell document guard uses the fallback slug; page
persist uses both fallback helpers and the payload defaults; page settings uses
the fallback slug and payload defaults; and Connect uses the fallback title.
Connect's `documentSlug ?? 'home'` slug fallback stays local because it is not
the pathname rule. It is not a slug validator: `cmsSlugForPath` still decides
whether a route can address a CMS row, and `describeSlugConflict` still decides
whether a fallback slug is reserved. The export snapshot's `page` fallback and
the settings dialog's display path stay local because they are different rules.

`visual-edit-row-adoption.ts` owns only the pure `VisualContentRow` shape after
a write: first-save construction, field patching and the version/publication
timestamp fallbacks. Page persist, page settings, copy-region writes and
publication status toggles call it with their own field choices and saved
acknowledgement; it does not write to the server, authorize, render, toast or
decide which fields change.

The image session object stays in the fixed-order shell wiring because panel
rendering reads it directly. The write, rollback and history repair that mutate
it live in `useVisualEditImageEditing`; the hook receives the session ref so
retries keep the same identity.

The composer session lives in `useVisualEditComposer`; the inspector contract
is mapped in `buildVisualComposerProps`. The sidebar and dialog JSX live in
`VisualEditComposerSurface`, and the overlay hands that surface the document,
composer, selection, section, inline, link, dialog, chrome, context, drag and
action slices. No single options object crosses that boundary.

Inside the inspector, each module owns one question, and the shell keeps only
the surface and the write. The draft hook holds the draft (`styles` +
`currentBlock`), the baseline the page last agreed to, and the undo stack, so
the dirty flag, the footer's changed groups and undo read one pair. The preview
hook splits design from copy, so an untouched design stays off the page. The
guard hook routes Close, Escape, ⌘E and block navigation through one question,
and its prompt is keyed on the draft session the draft hook names. The shortcut
hook owns the capture-phase document keys and the focus in/out pair.

`Editor.Document` owns the block model and is the only serializer. The content
editor keeps `body`, the exact HTML column the server stores, because autosave,
dirty-state, undo snapshots and revisions all need a stable persisted value.
Undo, redo, draft recovery and revision restore call the document's
`replaceHtml`; it returns the canonical HTML the shell stores, so the save path
and the preview cannot drift from the blocks on screen. Pages, posts and news
all render this shell; the bulletin modal consumes `useDocumentSession` for the
same dirty/saved/failure contract without gaining block undo or autosave.

The shared session receives the document object and owns the snapshot. Neither
surface calls `JSON.stringify` to decide whether its document changed, and a
save returns the exact document the server stored. That is what keeps dirty
tracking, undo and the save baseline on one definition of document identity.

`Editor.InlineRegion` owns the DOM half of inline editing. Each textual block
attaches its `getRegionProps()` to the existing wrapper and
`getEditableProps()` to the existing contentEditable, so the rendered markup
and classes do not change. The region remembers the active editable and range,
restores them when the toolbar or the block link dialog takes focus, and applies
the shared command vocabulary. The in-page visual overlay uses the same
`useInlineRegion` controller over its existing page element; `Editor.LinkDialog`
owns the link controller and its block, inline and modal presentations. List
items attach the same region contract and render the same inline toolbar as a
paragraph; the toolbar applies to the selected `<li>`, and the link editor
writes the changed item back through the list model. That toolbar and the
overlay's formatting pill are both `Editor.InlineToolbar`, so their command
labels, grouping and roving focus cannot drift. Every inline surface — block
toolbar, overlay context zone, composer strip and table cell toolbar — derives
its available commands and pressed state from the capability metadata in
`inline-command-registry.ts` through `inlineSurfaceState` (`inlineCommandsForSurface`
and `activeInlineCommandsForSurface`). The metadata owns which surface may
render each command, that the block surface's dedicated link control opens the
shared block dialog and owns `link`/`unlink` there while the overlay, composer
and table render `link` via the shared dialog and `unlink` only when the
selection is linked, let the Range engine own it, and that `editLink` is an alias of `link` on every
surface rather than a separate button (its label supplies the active **Edit
link** state and it inherits the link owner). The block toolbar and
overlay read the selection through `Editor.InlineRegion`'s exposed `format`,
which comes from the shared `useSelectionFormat` hook; the composer toolbar and
table cells consume the same hook instead of subscribing to events or calling
`readSelectionFormat` themselves. The hook reads `readSelectionFormat`, keeps
the format with structural equality, and removes every selection, focus, key,
mouse and input listener when a surface disables or unmounts. The composer
toolbar and table cell also share `useInlineFormatController`
(`src/components/editor/useInlineFormatController.ts`) for inline command
application, link-dialog ownership/captured ranges and emoji insertion, and the
shared `useContentEditableBinding` (`src/components/editor/useContentEditableBinding.ts`)
for value sync, selection memory, paste, link/drop suppression, shortcut
dispatch and key hooks, so their action and DOM paths cannot drift; each keeps
its own selection-format subscription. Pressed styling,
`aria-pressed` and active labels therefore cannot differ between surfaces for
the same selection, and a no-op caret command such as highlight is not
reported active. The block
surface opens the shared link dialog in its block presentation, and the overlay
owns the same dialog in its modal presentation. All three also mount the one shared emoji picker through
`Editor.InlineToolbar`: `Editor.InlineRegion.insertText` inserts at the
remembered range and refuses a foreign selection, the composer captures its
active editor when the picker opens so a list targets the right item, and the
table cell keeps its toolbar up while the portalled picker has focus. The overlay's block-level slash commands and toolbar conversions (`h2`, `h3`,
`paragraph`, lists, quote, callout, divider, `codeBlock`) route through the one
typed `routeEditorCommand` dispatcher in `inline-command-capabilities.ts` (re-exported by the `inline-commands.ts` barrel). Inline ids go to
the region and block ids go to `useVisualEditInlineConversion`; no surface
maintains its own block-command list, and `codeBlock` remains distinct from
the inline `code` mark. The region restores the selection, then the conversion
reads the live DOM edit through `readLiveInlineBlock` (the same reader
`useInlineEditCommit` uses) into the block model, converts it with
`convertBlock`, closes the inline session before the persist guard, and writes
through the shared persist-and-rollback path. The region owns selection
restoration; the block model owns the converted tag.

### Paste is one pipeline

A contentEditable's default paste inserts the clipboard's markup directly at
the caret. From a word processor or a web page that means `<div>`, `<h1>`,
`<table>`, `class`, `style` and event attributes *inside* the current block: a
paragraph holding a table, a heading holding a list, and DOM the browser
re-shapes on its next read. The published sanitizer removes the dangerous
parts, but the editor has already shown the author a structure it cannot save.

`src/lib/blocks/paste.ts` is the one conversion, and every rich-text surface
calls it:

- **A paragraph target splits.** The blocks the clipboard describes become
  real blocks, the current paragraph keeps the words before the caret, and the
  words after it move to a new trailing paragraph. The change is one undo step
  computed from the live document, so it cannot lose a pending keystroke.
- **A heading, quote, callout, list item, the visual composer, or the in-page
  overlay's inline edit flattens.** These surfaces are one inline run, so block
  boundaries become `<br><br>` instead of nested markup. The overlay edits live
  page DOM, so its native paste listener flattens there too; the persisted
  shape does not change.
- **A code block takes literal text.** Its model is a text string, so a paste
  in the block editor or the overlay inserts the clipboard's text and keeps
  inline tags out of the `<pre>`. Inside an existing anchor, links become their
  words: a nested `<a>` is invalid markup and cannot be saved.
- **The rules are the model's.** Paragraphs, headings (clamped to H2–H4),
  lists, quotes, code, dividers, images and tables map to their block types; a
  table's first row becomes its header. Text and
  `strong`/`em`/`u`/`s`/`code`/`mark` survive, and a link keeps its destination
  only when
  `isTrustedLinkHref` accepts it — the same predicate the publish sanitizer
  uses. Every `class`, `style`, `id` and `on*` attribute is dropped. An image
  inside a pasted paragraph, span or link becomes an image block, and the
  words on each side stay paragraphs.
- **Plain text is read as Markdown when it has Markdown structure.** A pasted
  `## Heading`, `- item`, `1. item`, `> quote`, fenced block or `---` becomes
  its block type, and `**bold**`, `*italic*`, `~~struck~~`, `` `code` `` and
  `[text](/path)` become the inline marks the model stores. A Markdown link
  obeys the same trusted-destination rule. Prose that merely contains `#` or
  `*` stays prose: detection needs a line-start marker or an inline mark that
  prose does not write, and there is one parser (`looksLikeMarkdown` +
  `blocksFromMarkdown`) behind the block and inline paths.
- **The caret always has a home.** A paste that ends in a block with no
  editable — a divider, image, table, button, code block or list — gets one
  empty paragraph after it and focus moves there. Without that paragraph the
  next keystroke would go nowhere.
- **A huge paste stays finite.** More than 100 blocks are merged into one
  trailing paragraph rather than creating thousands of blocks, and a pasted
  table keeps its first 100 rows and 20 columns. The caps are guards against
  pathological clipboard data, not normal authoring.

`insertHtmlAtSelection` in `src/lib/rich-text-dom.ts` is the DOM half: it
replaces the selection with already-sanitized HTML and leaves the caret after
the insertion. `insertTextAtSelection` is its plain-text sibling for a code
block. Neither accepts raw clipboard data from a caller, so the sanitizer
boundary is the paste module rather than each surface.

`pasteInlineAtSelection` is the shared handler above both: it reads the two
clipboard representations, converts once, applies the link rule at the caret
and inserts. The block editor, the visual composer and the overlay's inline
edit all call it, so the policy cannot drift between them. The link rule is
range-aware: when the caret is inside an existing anchor, the pasted links
become their words on every surface, because a nested `<a>` is invalid and the
publish sanitizer would split it into two destinations. A button or data point
is a single-line value, so its block boundaries become one space.

The overlay's native `paste` listener is installed and removed with its inline
session in `visual-edit-overlay-helpers.ts`, so closing or cancelling an edit
cannot leave a stale handler on the page.

### One definition per block

A block type is defined once in `src/lib/blocks/definitions.ts`. That entry owns
its insertable metadata, starter content, structural validation, persisted HTML
renderer, parser, converter, structural classes, summary, plain text and
conversion text. `serializeBlocks`, `createContentBlock`, `parseHtml`,
`convertBlock`, `structuralClassesForBlock`, `blockText` and
`extractBlockContentText` use it, and the inline editor shows its validation
result; none of them keeps a second per-type switch or factory list. The visual
Add menu order, converter order and the row option are configuration exports
from the same module, not copies of the type table. `wrapsMarkup`, `list`,
`code`, `button` and `textual` are definition flags: callers ask the definition
instead of naming types for classification, so save-shape and image-history stay
type-agnostic. The inline-commit hook still builds each type's own field patch
(`items`, `text`, `label`, `html`); the flags decide which patch applies.

`src/components/editor/blocks/block-modules.tsx` is the matching UI registry. It
attaches the miniature preview, the inline editor used by pages, posts and
bulletins, and the visual composer's inspector to the same definition. `BlockBody`,
`LeafContentStudio` and `BlockPreview` select from that one registry, and the
slash menu gets its labels and icons from the same metadata. A block type cannot
exist in one surface and be missing from another without a type error.

The registry has two presentations of one block model.
`src/components/editor/blocks/fields/` owns the controls they share: text
fields, the link and alt-text notices, the code textarea and the callout tone
control. A surface preset selects the classes and label wording; the field name
still selects the copy and rule from `block-field-specs.ts`. The inline and
inspector button, image, code and callout modules therefore compose the same
components. The inspector adds a media picker and quick civic routes as
presets, not as a second field set.

The rich-text canvas and table studio are shared too.
`RichTextCanvas` owns the header, frame, toolbar strip, edit body and footer;
the preset selects the chrome. The inline adapter supplies the document region
and shared block link dialog, while the inspector supplies its raw-HTML toggle and
form toolbar. Those are explicit slots, not a second copy of the frame. Lists
render through the same canvas.

Every card and writing inline adapter delegates its chrome to
`InlineBlockFrame`. The frame owns the block-type menu and the card or writing
layout; an adapter passes its fields or canvas, its preset and its model write.
Two layouts stay outside it and both say why: the divider is one `<hr>` and a
menu, and preserved markup delegates to `UnsupportedBlockFields`, which owns
both presentations — the inline read-only card and the inspector textarea — so
neither adapter describes the block on its own. The image inspector's upload
refusal is `BlockFieldNotice`, the same alert the inline image field renders,
and both source controls share `MediaSelectionControl`.

`TableEditorCanvas` owns normalization, add, delete, move and cell writes for
both surfaces. The inline preset keeps the compact toolbar and grid; the
inspector preset adds the column and row studios, drag reorder and raw CSV
mode. Both call the same `table-ops` and use `EditorTableCell`. Tab and Shift+Tab move
between adjacent cells in reading order when no other keyboard control lies
between them: every cell in the inline grid and the data cells within one
studio row. When a cell is followed by the studio's reorder/delete buttons,
Tab keeps normal browser order so those controls stay reachable; at the first or
last cell the browser handles Tab the same way. The destination receives the
caret at its end. Pressing F10 in a cell focuses its formatting toolbar
directly, so keyboard formatting never depends on the skipped tab stop. The
per-surface files are adapters that pass a preset and the model write.

`RowEditorCanvas` is the same shape for a row. It owns the section, the column
add button, the focus handoff after a removal, and the column/block drag state.
`RowColumnCard` owns one column's header, reorder, remove and add-block menu;
`RowBlockRow` owns one nested block's handle, reorder, delete confirmation and
leaf disclosure. `addRowColumn`, `removeRowColumn`, `addRowLeaf`,
`reorderRowLeaf`, `removeRowLeaf`, `moveRowColumn` and `updateRowLeaf` are pure
transforms in `src/lib/blocks/create.ts`, beside `rowColumnRemovalTarget`;
`BlockContentStudio` binds all seven to the selected row. The menu's labels
come from `blockDefinitionView`, the same definitions the slash menu and the
type menu read. `RowBlockEditor` is a thin adapter over the row and the studio's
writes. The content editor's `RowBlockCard` is a summary with an Edit row
button; it opens the same `BlockContentStudio` row editor in a modal, so the
admin document editor and the composer share one row implementation. The
composer link remains a secondary route on a surface that has one.

The admin document editor's footer offers both row starters from
`ROW_TEMPLATES`; the visual editor's generic Add Row action reads the
two-column starter through `rowStarterTemplate`; `materializeTemplate` gives
each a fresh outer id and fresh column ids, the same path the element library
uses. The admin row editor is a top-level Radix dialog, so it portals above the
bulletin editor when the shared document is opened there instead of clipping
inside that dialog's transformed panel. Escape belongs to the innermost layer:
the row dialog, slash menu, block link dialog, table cell, confirmations and inline
focus traps claim it before a surrounding dialog can close.

Table rows and columns are edited through one module too.
`src/lib/blocks/table-ops.ts` owns add, delete and move for both axes, including
the ragged-row padding the serializer applies. `TableEditorCanvas` calls it for
every structural edit on both surfaces; both can
delete any column but the last, and any row, so a writer never has to blank a row
or rebuild a table to remove one cell. The inline editor renders the normalized
table, so a short header cannot hide a real cell from its controls. The composer
adds reorder on top of the same operations.

Cell text is edited as rich text in both surfaces through
`src/components/editor/EditorTableCell.tsx`. A cell stores the same inline HTML
the parser and serializer use, so every allowed mark (bold, italic, underline,
strikethrough, inline code and highlight) and a trusted link survive opening,
editing and saving; the old plain-text input flattened them to text on the first
keystroke. Column headings are cells too and take the same editor. The cell
value is normalized by `inlineHtmlFromStored` and the edited DOM by
`inlineHtmlFromElement` in `src/lib/blocks/inline-html.ts` (re-exported from
`paste.ts`), so a cell cannot keep a tag, attribute or untrusted destination the
publish sanitizer would remove. Its editable DOM binding — external value sync,
selection memory, paste, shortcut dispatch and Enter/Tab behavior — comes from
`useContentEditableBinding`, the same hook the composer rich-text editor uses,
so the two surfaces cannot drift on paste or keyboard handling. Tab and
Shift+Tab move to the next or previous adjacent cell without skipping a table
control; F10 focuses the cell formatting toolbar, Enter commits the single-line
cell and Escape returns to the page. Its toolbar and commands come from the shared
registry and `applyInlineFormatCommand`; the link command updates the anchor
under the caret in place. A paste inside an existing link keeps its words and
drops the destination, because a cell cannot hold nested anchors. A pasted block
boundary becomes one space, because a cell is one inline run. The composer's
mini preview renders each stored cell through the same allowlist, so every
allowed mark and a trusted link appear in the preview pane instead of being
stripped to text. The same allowlist renderer draws paragraphs, headings, quotes,
callouts and list items in that preview, so every block that stores inline HTML
shows its marks in the pane. The allowlist lives in its own module so the
preview does not pull the clipboard pipeline or the full publish sanitizer into
the client bundle.

A callout stores inline HTML like a paragraph, so its composer inspector uses
the same `RichTextBlockEditor` as paragraphs, headings and quotes instead of a
textarea that showed the stored tags. The tone selector stays beside it, and the
editor's raw-HTML toggle is still the escape hatch for markup the visual
surface does not model.

Column names and confirmations outside the cell go through `tableColumnLabel`
in `src/lib/blocks/table-ops.ts`, so a bold heading never leaks its tags into a
row label or an accessible name. The composer's Raw CSV mode is the plain-text
escape hatch: it shows and saves cell words without inline marks, and says so
on the field.

The three authoring surfaces share the same body model, editor component and
renderer and differ only in configuration and the workflow chrome listed above:
the content editor serves page and post rows, the bulletin editor serves
newsletter rows, and the legacy plain-text body is converted before the shared
document opens. The reader
is one path for all of them: `EditorialBody` renders the sanitized HTML that the
definition's renderer produced, and `NewsletterIssueBody` wraps the same reader
for a bulletin. `block-surface-editor-save.test.tsx` authors every leaf type
plus a row through the real `ContentEditor` for the shared blog/news `post` row,
and through `CivicNewsletterEditorModal` for the bulletin. It compares the saved
body to the expected model with block ids removed, so lost text, list items,
table cells, image metadata or row children fail the test, then renders the
saved body and checks the reader output. The blog/news claim comes from the
module object: there is one `post` route, and the test asserts
`contentTypeModule('post')` is `CONTENT_TYPE_MODULES.post` rather than comparing
two labels.

### Content-type modules

`src/lib/content-types/` is the one place a content type's behaviour lives.
`CONTENT_TYPE_MODULES` is an exhaustive registry: `page.ts`, `post.ts`,
`action.ts` and `event.ts` each supply the admin label, badge label and badge
classes, validation noun, and one `reader` field. `reader: 'article'` means the
row emits Article metadata, prints the created-at date, renders the news back
link and marks the hero as the priority image; `reader: 'standard'` means none
of those. That one field replaces four booleans that always moved together.

The settings select, the admin list, the public page and the metadata builder
ask `contentTypeModule()` rather than compare against `'post'`. The blog and the
news feed deliberately share the `post` module: they read the same rows.

`src/lib/content-types/previews/` holds the matching preview renderers. The
registry is keyed by every content type plus `newsletter`, so a preview never
falls back to a hardcoded card. A new type is one module, one renderer and one
registry entry; a missing entry is a type error.

### One save session and one validation boundary

`useDocumentSession` owns the state machine for every document surface: dirty,
saving, save failure, beforeunload, and the save outcome. A surface supplies
its payload and its readiness rule through `validate`. The content editor and
the bulletin modal both run validation through `runSave`, before the spinner or
the server; a refusal is `kind: 'validation'` and never becomes a failed-write
toast.

The readout of that state is one component, `DocumentSaveStatus`. A surface may
say different words for a clean document — "Not saved yet" in the page header,
"Ready to add" in the bulletin footer — but the failure/saving/unsaved order and
the announcement are shared, so "saved" cannot mean two things.

The bulletin modal no longer keeps a second copy of its required fields and
limits. `src/components/admin/news/newsletter-editor-model.ts` builds the
document and validates it with the same `newsletterInputSchema` the action and
JSON route use. The content editor's rule is
`describeContentSaveValidation()` in `content-editor-model.ts`, whose noun comes
from the type module.

Previews have one entry point: `EditorComposition` owns the preview controller
and mounts `EditorPreview` from `src/components/admin/editorial/EditorPreview.tsx`.
The composition receives only the surface's live draft and presentation mode,
resolves the per-type renderer from `src/lib/content-types/previews/`, and uses
the chrome that renderer declares. In `dialog` mode (page, post, action and
event) the composition renders the Preview trigger beside the surface actions
and owns the dialog's open and close state; a new content row without a saved id
supplies `preview: null` and keeps the prior no-preview control set. In `rail`
mode (bulletin) it renders the archive card, with its Issue view, always visible
in the workspace rail and renders no trigger. The visual output stays type-specific and no preview renders
unsaved work at a shareable URL.

## Invariants

### Autosave never changes a page's publish state

Autosave calls `persist(status)` — the document's *current* status.

An earlier version passed `'draft'` unconditionally, so editing a live page and
pausing for 2.5 seconds quietly unpublished it. The one failure mode a feature
whose entire purpose is to be uneventful must not have.

Taking a page down stays deliberate, named through `handleSetStatus` — the
Publish button or the Status dropdown. Pinned by
`ContentEditor.autosave.test.tsx`.

**And neither may the Publish button.** The same bug in a worse place.
`setContentStatus` writes `status` and `published_at` and nothing else, so
toggling it with unsaved edits on screen published the *last saved* version and
dropped the rest — and then set the saved snapshot over the whole field set, which
marked the editor clean. That short-circuited the autosave effect, stopped the
`beforeunload` warning, and left the indicator reading **"All changes saved"**. A
publish that discards an afternoon of writing and reports success, on the button
most likely to be pressed at the end of a writing session, is the worst failure
this editor can produce.

When anything is unsaved, `handleSetStatus` now calls `handleSave(next)` — the
same guarded path as the button and Cmd+S, so the title and body rules apply there
too. Pinned by `__tests__/ContentEditor.publish.test.tsx`: the whole document goes
out at the new status; a body edit is flushed, not just a title; a clean document
still takes the narrow status-only path; and a failed publish leaves the unsaved
indicator up.

**And neither may the Status dropdown.** It is the same state change behind a
second control, and for a long time it did not go through the guard at all. It
called `setStatus`, which is local state — but `status` is part of the document
snapshot, so `dirty` flipped and the autosave effect above fired
`persist(status)` 2.5 seconds later. Choosing "Draft" on a live page took it off
the site with no confirmation, no toast, and nothing on screen saying it had
happened.

It could not call the guarded function because the guarded function was a
no-argument *toggle*, and a toggle cannot express "the author picked Draft". It is
now `handleSetStatus(next)`, which takes the target state, and both controls call
it. **The rule for the next control that names a publish state: it goes through
`handleSetStatus`, and the write must be observable.** A snapshot write with no
immediate feedback reads as a broken control even when it is merely late.

Pinned by `__tests__/ContentEditor.safety.test.tsx`.

### Publishing checks that its links go somewhere

A root-relative `href` is kept by the sanitizer whatever it says, and the
`[slug]` route renders whatever the row holds. So a page could ship with a link
to a page that was renamed, deleted or never published, and nothing in the editor
noticed: every reader who followed it got the soft 404 and the author never saw
it.

Every write that can reach a live page now asks `checkContentLinks` first:
**Publish** (the header button and the Status dropdown, because they are the same
state change), and a **manual save of a document that is already published** —
editing a live post is a publish, not a private edit. A site link in the body
that points at no published row, no coded route and no legacy redirect stops the
write, and the banner names each destination with the words the reader clicks. A
path alone does not say which sentence is wrong in a long document. The author
fixes the link, or chooses **Publish anyway** / **Save anyway** — the label
answers the control they pressed. A link to a page a colleague is still writing
is a legitimate state, and a hard block would be a feature people work around.
There is no dismiss: the banner also holds autosave, so hiding it would resume
the idle timer and write the body it just refused. That is the same argument as
the stale-version banner's missing dismiss — a control that only re-arms the
write it stopped.

Autosave is deliberately outside the interactive gate — the author is not asked
a question on an idle pause. But it is **held** while a banner is up: a stopped
save leaves the document dirty, so the idle timer would otherwise write the same
body two seconds later behind a banner that says "Not saved".
`useContentEditorSave` takes that pending flag and drops out of `useAutosave`'s
`enabled`, which also cancels a timer already scheduled. The server rule still
applies to a live row, so an autosave that introduces a dead link is refused and
surfaces as a failed save, not as a live page.

The Save button, Cmd/Ctrl+S and both publish controls all reach the gate. No
control can be the one that skips it — that is the same rule the Status dropdown
learned. Taking a page down never checks anything, and a revision restore writes
with the explicit override: recovering an older version must not depend on the
links inside it. The server repeats the rule on every live write, so a caller
that never mounts an editor still cannot bypass it.

**One gate, three editors.** The check, the in-flight guard, the held write and
the banner live in `useLinkGate` and `LinkGateWarning`, and the content editor,
the bulletin modal and the in-page visual editor all drive them. A fix to the
banner copy or the double-press rule reaches every surface at once, and a new
editor that skips the gate is a visible import, not a second implementation.
Each surface keeps only the policy about *which* writes are checked:

- **Bulletin modal.** A save is live unless the publication time is in the
  future: a blank date means "publish now", so every save except a scheduled
  one is checked. Cmd/Ctrl+Enter submits through the same path as the button;
  there is no autosave to hold.
- **In-page visual editor.** The status toggle publishes through the shared
  gate (taking a page down is not checked), a manual save of a published page
  is checked, and the page-settings dialog — which writes the body and the
  status together — is checked when it saves a published status. **Connect to
  Supabase** is checked too: it creates the page's first row with `publish`,
  so the write makes the URL live even though there is no row yet. A
  page-settings save that publishes a page with no row is checked for the same
  reason: both are the write that creates the first live row. Autosave is held
  while the banner is up, exactly as the content editor holds it.

The rule (`src/lib/content-links.ts`) is pure and separate from the action:

- **Only one segment counts.** `/<slug>` is the CMS surface. A deeper path
  belongs to a coded route with its own rules, so it is left alone rather than
  guessed at.
- **The case must match.** The public route compares `content.slug` with an
  equality filter, so `/About` is the soft 404 even when `about` exists, and it
  is reported.
- **Only this site counts.** An absolute URL is parsed with `URL` and compared
  by host, with `www.` and a trailing dot normalized. An external host is a
  different question and is not answered here. A relative path that does not
  start with `/` resolves against the current page, so it is left alone too.
- **One destination is one line to fix.** Duplicate links collapse to their
  first occurrence.
- **`knownSlugs` is supplied, not inferred.** The action combines the published
  rows with `unreachableContentSlugs()`, so every real route and legacy path is
  known. Rows are read regardless of their publication date: a link to a
  scheduled post is not called broken.
- **The document's own slug is known.** The check runs before the write, so a
  page that links to itself would otherwise be reported against the slug it is
  about to take. The form's slug is added to the set; every other draft slug
  stays missing, because a link to a page with no live URL is broken. A copy
  region's `copy-…` slug is not a public page, so it is not added.

The gate fails open, and says which happened. If the read fails or the action
throws, the publish goes ahead and a toast says the check did not run. Refusing
to publish because a *check* failed would block the author for a reason that has
nothing to do with their document, and an empty report would claim the links are
fine when nothing was compared. The write itself is unchanged: a clean document
still takes the status-only path, and an edited one still goes out whole through
`handleSave`.

The write the author asked for is held while the banner is up, and both write
callbacks are reached through refs, not the closures the hook was created in.
The author can type while the check is in flight, and calling the pre-await
closure would write the document as it was before those keystrokes. Pinned by
`ContentEditor.links.test.tsx` and `content-links.test.ts`.

Scope: every write that can reach a live page runs the same rule — the content
editor, the in-page visual editor (including Connect, which publishes a row
that did not exist) and the bulletin modal. Each surface keeps only the policy
for *which* writes are checked; the rule, the in-flight guard, the held
autosave and the banner are shared. `saveContent` and `setContentStatus` repeat
the rule on the server for any write that leaves a row published. The content
list's Publish has no body to check, so a refusal there offers **Open page** and
lands on the editor's banner, where the override lives. Taking a page down and a
revision restore are the deliberate exceptions listed above.

### A renamed page keeps its old URL alive

Changing a slug changes a public address. Every bookmark, email, printed flyer
and search result written against the old one becomes a soft 404, and the
editor's link check cannot help: it runs before the write and only sees links
inside bodies, so it cannot see a URL that was never in the document.

The record belongs to the database, not to the save action. A trigger on
`content.slug` writes `content_redirects` in the same transaction as the rename,
so the editor, an API route, a SQL fix and any future surface all record it.
The rule is small:

- **A rename records the old slug.** Moving `plan` to `new-plan` writes
  `plan -> new-plan`; the proxy answers `308 Permanent Redirect`.
- **A second rename repoints the earlier aliases.** `A -> B` followed by
  `B -> C` leaves `A -> C` and `B -> C`, so every old address is one hop from
  the live page. There is no chain for the route to follow.
- **A live page wins an old address.** Creating a page at `A`, or moving one
  there, deletes the alias, so a redirect can never shadow a real page or point
  at its own source.
- **Deleting the page deletes its aliases.** The foreign key cascades; a
  redirect never points at a row that no longer exists.
- **Only a live destination is followed.** `resolve_content_redirect()` returns
  the current slug only when the row is `publish` and its embargo has lifted. A
  redirect to a draft, a future post or a removed row renders Not Found, not a
  page the reader is not allowed to see.
- **Only a renderable destination is followed.** `redirectDestinationFor()`
  rejects a coded route, a legacy path and a copy-region slice even if one is
  in `content.slug`; those are not pages this route can render.

The redirect is decided in `middleware.ts`, before the PPR shell is sent. A
redirect thrown from the page body was measured as a `200`: this route is
prerendered, so the shell's status is flushed before the body runs, and the body
cannot change it. The proxy asks about only a one-segment path that is not
already a route, legacy path or copy region — the same rule the public route
uses to decide what can render. It does not touch auth on those paths: the
session check still runs only for `/account`, `/admin`, `/login` and
`/auth/mfa`.

The lookup is one PostgREST call to `resolve_content_redirect()`, and the answer
— including "no redirect" — is cached per Edge instance for two seconds. That
bounds the cost on a warm instance and keeps a rename visible almost immediately,
without a rebuild. A failed lookup is not cached; the normal Not Found is the
fallback until the next request can read the table.

A destination is validated as one safe path segment before a location is built.
Without that check `//evil.example` would become a protocol-relative URL and
`../admin` a different path: the database would be able to author an open
redirect. The editor's slug rule already forbids both, but the trigger also
serves SQL fixes and imports, so the renderer does not rely on the writer.

The server link check reads the mapping with the admin client. It adds a source
to its known set only when the destination is already a published slug, so an
author who links an old URL is not told it is broken — and a redirect to a draft
is still reported, because following it lands on the same dead end the reader
would see. A redirect-read failure fails the check closed, exactly as a content
read does. The one exception is a database that predates the table: that is
read as having no aliases, so the additive migration never turns a deploy window
into a publishing outage.

To reclaim an old address, create a page at that slug; the trigger removes the
alias for you. There is no separate redirect editor to forget.

### A rejected save must not strand the editor

`saveContent` returning `{ success: false }` is a handled branch, and every call
site reports it. A **rejected** promise is a different animal: the request never
produced an answer — a dropped connection, an expired session (`requireAdmin`
redirects), a proxy that closed the socket.

Neither `handleSave` nor the autosave effect handled that. `handleSave` awaited
`persist` and set `saving = false` on the next line, which is not a guaranteed
statement — a rejection skips it — and `saving` is what disables the Save button.
One unreachable save left the editor permanently unable to save itself, and the
only recovery was a reload, which discards the document. The autosave path was
`void persist(...).then(...)` with no `.catch()` at all, so its indicator sat on
"Saving…" for the rest of the session while nothing was written, and
`activeSaveFailure` was never set, so the banner explaining why stayed hidden too.

Both are caught now by `useDocumentSession`, and both report through the same
save-failure state + toast path as a returned failure. The wording does the work a status code cannot: it
says the change is **not saved**, that the text is **still on screen**, and to
**copy it before reloading** — because the reflex on seeing a failed save is to
reload, and reload is what loses the work. Pinned by
`__tests__/ContentEditor.safety.test.tsx`.

### A failed save names its source; a stale version offers only reload

The same banner serves manual saves and autosave, but a failed Cmd+S is not an
autosave failure. The shared session therefore records whether the write came
`via: 'manual'` or `via: 'autosave'`, and both the status indicator and the
banner use that source in their wording.

A stale optimistic-concurrency refusal is a different failure from a validation
or connectivity failure. It is recognised by `STALE_SAVE_CONFLICT_PREFIX`, and
its banner:

- explains that another editor saved first;
- tells the author to copy unsaved text before reloading;
- offers **Reload onto their version**, not **Try again**;
- has no dismiss control that would simply re-arm the same failed write.

Another edit naturally changes the document snapshot and can trigger another
save attempt, but the UI never invites an immediate retry against a version it
already knows is outdated. Pinned by `ContentEditor.autosave.test.tsx` and
`ContentEditor.safety.test.tsx`.

### A successful save records what it wrote, not what was on screen

`persist` snapshots the document *as written*, including the status it just set.
It used to snapshot `fields`, whose `status` is the value from *before* the write,
so `dirty` stayed true after a successful publish. In order: the toast said
"Published", the indicator immediately contradicted it in red, `beforeunload`
started warning about work that was already stored, and 2.5s later the autosave
effect wrote the identical document again — a second `content_revisions` row for
a revision that changed nothing, on every publish. `handleSetStatus` got this
right at its own `setSavedSnapshot`; `persist` did not.

The general rule: the snapshot a save adopts must be the same one the write
produced. Two snapshots of one document that disagree is a whole class of bug.

### Autosave backs off, and stops on failure

`EDITOR_AUTOSAVE_DELAY_MS` (2.5s) debounced, existing pages only, never creates
a row from a half-typed title. A failed write is recorded against the
*snapshot* that produced it, so the next keystroke clears it — no clearing
effect, and a stale error can never be showing against text that has since
changed. The delay and the pending-offer draft write are named constants, not
per-surface literals.

`Cmd/Ctrl+S` reaches the same guarded path as the button.

### Images: public `media` bucket, raster only

`uploadContentImage` accepts JPEG/PNG/WebP/GIF, ≤5 MB. **SVG is stored XSS** —
once it is served from the bucket it executes in the site's origin. Paths are
`content/<slug>-<8 hex>.<ext>`: random rather than timestamped, so two organizers
uploading `rally.jpg` in the same second cannot collide.

The allowlist, the 5 MB limit, the stored extension, the type/size checks and
both refusal-message profiles live in `src/lib/content-image.ts`. The shared
`contentImageFileError(file, profile)` rule is used by the inline image field,
`VisualComposerCanvas.tsx` quick upload, `CRMMediaLibraryModal.tsx` and the CRM
media action (`src/lib/actions/crm/media.ts`); the visual-edit media route
(`src/app/api/visual-edit/media/route.ts`) consumes the shared `crm` size copy
for over-limit request bodies while delegating file validation to that action.
The default `content` profile keeps
`SVG is not allowed.` and the trailing period on `Image must be 5MB or smaller.`,
while the `crm` profile keeps `SVG is prohibited to prevent stored XSS.` and
`Image must be 5MB or smaller`. The two editor surfaces
also share `useImageUpload` and one `MediaSelectionControl`, so each offers the
same upload and the same media-library pick, writes the URL with its width and
height in one block update, and cannot describe a refusal differently. The size
comes from the upload's own bytes, the catalogue row, or a probe of the library
URL when the listing carries none. The inline field adds drop and paste around that control;
the composer's inspector has the control itself. A selection is scoped to the
block it started on: an upload or a library pick that arrives after another
block is selected is ignored. The stored extension comes from the MIME type,
never the file name: a PNG called `photo.svg` is written as `.png`.

### An image is measured, or the frame is fixed — never neither

A content image is emitted as `<img src alt width height loading>` and the block
model has carried `width` / `height` since the editor was written. **Nothing
populated them**, so every content image on the site shipped with no intrinsic
size — a guaranteed layout shift as the bytes arrive, and a direct violation of
`AGENTS.md` coding rule 5.

The dimensions come from the bytes, never from the author and never from the
browser's own report at render time. An author-supplied width is a number nobody
verifies. `measureImageSize` in `src/lib/image-size.ts` reads the header each
format already stores its size in — PNG's IHDR, GIF's logical screen, WebP's
first chunk, JPEG's SOFn — from the bytes just written to the bucket, and returns
`null` for anything it does not recognise rather than guessing. **A wrong
dimension is worse than no dimension**: the browser reserves the wrong box, so
the shift is still there and the image is now distorted too.

Every route that carries a `File` is measured, because they all reach the same
`upload()`: the picker, the drop target, and the clipboard paste. A hand-typed
or pasted *URL* has no bytes, so `ContentImageInput` and the visual composer's
image inspector share `useImageDimensionsProbe`
(`src/components/editor/blocks/use-image-dimensions-probe.ts`). It probes the
URL with a detached `window.Image` after a 600 ms settle and emits the
measurement once; the inline field re-emits the same `src` with `width` /
`height` attached, and the inspector writes both onto the block. Three
properties of that probe are load-bearing:

- **It re-emits the same `src` rather than setting the size alone.** The consumer
  replaces the whole image block, so a dimensions-only update would be a second,
  separate change to the same field — and the intent key is unchanged from the
  keystrokes, so the whole thing coalesces into the single edit the author was
  already making.
- **It skips our own hosts** (`isOwnImageUrl`), which the server already measured
  from the bytes. Re-probing would spend a request to re-learn what we know.
- **It never resolves twice, and never blocks the URL.** A 404 still commits the
  URL — the author may be mid-fix — and writes no dimensions, because the block
  already holds `null` and re-emitting `null` is a no-op the author would have to
  undo. The single settlement is guaranteed by the promise, not by detaching the
  handlers; detaching them releases two closures and nothing more.

Where no measurement is possible, the fallback is a **fixed frame**, never an
unreserved box. That is what the hero does (§ below), and it is why an
unmeasured hero is acceptable while an unmeasured content image was not.

The serializer omits `width` / `height` entirely when they are `null`, rather
than emitting `width="0"` — a zero reserves nothing and renders nothing. The
sanitizer's `img` allowlist (`src, alt, width, height, loading`) is what carries
them to the reader, so it is load-bearing: narrowing it fails the round-trip
property test at the boundary rather than as a slow, invisible regression.

The mini preview in the composer is a real `<img>` carrying the block's own
`width` / `height`, not a background image: the pair the author sees before
saving is the pair the saved renderer emits. A library pick starts with no
catalogue size (storage's listing does not report dimensions), so the browser
probe supplies it and the preview is the visible proof that the measurement
landed.

**The media-bucket migration's comment is frozen with its old pointer.**
`supabase/migrations/20261101050000_media_bucket_rejects_svg.sql` names
`src/lib/actions/content-media.ts` as the home of `CONTENT_IMAGE_TYPES`. The
allowlist has since moved to `src/lib/content-image.ts`, which
`content-media.ts` re-uses; its docblock answers the historical pointer. The
file cannot be corrected: `scripts/check-migration-immutability.mjs` compares
every merged migration byte-for-byte against the trusted base and has no
allowlist, cutoff or hash-update mode — by design, because `schema_migrations`
records a version, not a file. A comment-only edit would fail the schema gate,
so the migration stays byte-identical and the resolution lives in the code it
points at.

**Not done: backfilling existing content.** The CMS was migrated from Google
Sites, so legacy `content.body` images sit on external hosts that are largely
dead. A backfill would rewrite every content row — and mint a revision per row —
for what would mostly be no-op measurements, and it is a production data change
that belongs to the chapter rather than to a deploy. New and edited images are
all measured; the pre-existing ones keep their shift until an author touches
them. Deliberate, not overlooked.

### The hero is an image, and it is on the page

`featured_image` is a hero, not an attachment. It renders at the top of
`src/app/[slug]/page.tsx` in an `aspect-[16/9]` frame via `next/image` with
`fill` — a fixed frame rather than `width`/`height` because the CMS accepts an
arbitrary upload and the hero is deliberately cropped to 16/9, so an intrinsic
size would describe a shape the page does not render. The frame is what prevents
layout shift here, and it holds whether or not the upload was measured. It is
also the `og:image` (through `pageMetadata`'s `images`) and the Article JSON-LD
`image`.

Three things used to be true at once, and each one is a control that did not do
what it said:

1. **The field was rendered by no public route.** Stored, revision-tracked,
   reference-checked on delete, and shown in the editor's preview — and invisible
   to readers. So the preview was showing an image the published page would not
   have, which is the opposite of what a preview is for.
2. **It was a bare URL field, and its only acceptable values were the site's own
   hosts.** The CMS's own uploader writes to the `media` bucket on the Supabase
   project and returns a `*.supabase.co` URL, so a hero could not be set from the
   CMS at all in production. A control the author could fill in and watch come
   back as an error.
3. **`saveContent` compared that host against `NEXT_PUBLIC_SITE_URL` alone**,
   which is the same exclusion.

So the hero now uses the same `ContentImageInput` uploader as an image block, and
host validation is `isOwnImageUrl` from `src/lib/own-media.ts` — the site origin,
the Supabase project host, or any `*.supabase.co`, **derived from configuration**
so it follows the apex cutover without a code sweep. It is absolute http(s)
only: a `data:` URL would break the crawler that reads the OG tag, and a relative
one would resolve against whatever host rendered it.

Next *replaces* rather than merges `openGraph`, so a page that declares its own
`images` discards the `opengraph-image` file convention's output entirely. That
is why the hero is passed through `pageMetadata` rather than left to the
convention.

### One block registry, one factory, many surfaces

`src/components/editor/blocks/block-module-registry.ts` defines the exhaustive
`LeafBlockType` registry contract. Pages, posts and newsletter issues render the
inline modules in `src/components/admin/content/blocks/`; the visual composer
renders its own modules through `LeafContentStudio.tsx`. Both registries are
exhaustive records, so adding a leaf type without an editor fails typecheck
instead of falling through to a silent `unsupported` or blank panel on one
surface.

`src/lib/blocks/surfaces.ts` is the per-surface composition. It declares five
surfaces — page, blog/news post, action, event and bulletin issue — each with
the block types its menus offer and whether it can open the composer. Every
surface derives its list from `INSERTABLE_BLOCK_TYPES`, so a block added to the
registry is offered on all of them without a second edit. The insert menu and
the slash menu read the surface from
`src/components/editor/blocks/block-surface-context.tsx`, which
`BlockDocumentEditor` provides once per document; neither menu keeps a type
list of its own.

Blog and news share one `post` surface on purpose. The site has one post row,
and `/news` and the article route read it; a separate blog surface would be a
second document type, not a second label. The bulletin keeps every block but
never receives a composer link, because an issue has no layout row and no
composer route.

The surface tests are the propagation proof.
`src/lib/__tests__/block-surfaces.test.ts` requires every surface to enable
exactly the insertable registry and round-trips every enabled block through
serialize, parse and render again.
`src/components/admin/content/__tests__/block-surface-composition.test.tsx`
narrows a surface and fails if either menu still lists a block the surface does
not enable.

The two presentations are not two implementations of the block rules.
`src/components/editor/blocks/block-field-specs.ts` owns the field labels,
placeholders and the validation both surfaces apply: `buttonHrefWarning` is the
one publish-time link check, built on `untrustedLinkReason`, and
`imageAltWarning` is the one alt-text nudge. A per-surface difference is a
label or a control, not a rule. `useImageDimensionsProbe` is shared the same
way, so a URL typed in either editor produces the same intrinsic size.

`createContentBlock` in `src/lib/blocks/create.ts` is the one starting-content
factory. The inline editor asks for a `blank` seed because the caret lands in
the new block; the composer asks for `sample` copy so the added block's shape is
visible beside existing layout. The type, fields and serializer are identical.

Rows are the one container. Their seven edits — add, remove or move a column,
and add, update, reorder or remove a leaf — are pure functions beside the
factory; `BlockContentStudio` only binds the selected row to them. The element
library, the visual editor's generic Add Row action and the admin document
editor's footer read `ROW_TEMPLATES` through `materializeTemplate`: the library
and footer offer both starters, and the generic action uses the two-column
default. The column count is chosen at insertion, and the row editor can add or
remove columns afterward.

### The block inventory, and the two rules the sanitizer imposes on it

Twelve types exist; **eleven are insertable** from the slash menu. The
inventory is `BLOCK_DEFINITIONS` in `src/lib/blocks/definitions.ts` — schema,
validation, renderer, labels, hints, search keywords, heading levels and
callout tones. `.../block-definitions.tsx` derives the menu view (icons and
ordering) from it and keeps no second list. `unsupported` is the twelfth and is
deliberately *not* insertable: it is markup the model has no editor for (a
definition list, something the migration left behind), preserved verbatim and
rendered read-only, so that opening a page in the editor and saving it does not
delete content it cannot represent. The parser preserves the wrapper; the
render-time sanitizer has no allowlist entry for it, so its text survives and
the wrapper is flattened. Copy is never lost, but unknown structure is not
promised. Rows are containers, not leaves: the admin document editor offers the
two row starters from the same registry, and the visual composer offers them in
the element library.

### Adding a block, or a surface

The rule is one definition, one module entry, and no menu edit.

**A new block type:**

1. Add its shape to the `ContentBlock` union in `src/lib/blocks/types.ts`.
   `LEAF_BLOCK_TYPES` derives its value from the insertable list in step 4.
2. Add one `BLOCK_DEFINITIONS` entry in `src/lib/blocks/definitions.ts`: the
   factory, the structural validator, the persisted renderer, the parser, the
   text forms and the menu labels. A list of fields is not a second registry —
   the shape is the union, and shared field copy stays in
   `src/components/editor/blocks/block-field-specs.ts`.
3. Add one `BLOCK_MODULES` entry in
   `src/components/editor/blocks/block-modules.tsx`: the miniature preview, the
   inline editor and the composer inspector. Compose shared controls from
   `src/components/editor/blocks/fields/` where both presentations need them;
   keep only surface-specific controls in the module. A missing entry is a type
   error.
4. Add it to `INSERTABLE_BLOCK_TYPES` if authors may insert it. That one edit
   enables it on every text-document surface in `BLOCK_SURFACES`; do not add it
   to a menu. The visual composer keeps its own order in
   `VISUAL_BLOCK_TYPE_ORDER`, so it needs one line there as well.
5. The tests pick it up by iteration: `block-definitions.test.ts` checks the
   definition and its round-trip, and `block-surfaces.test.ts` checks it on
   every surface. A new module also needs its row in the explicit lists in
   `src/components/admin/content/__tests__/block-modules.test.tsx`.

**A new surface:**

1. Add its id and label to `BLOCK_SURFACES` in `src/lib/blocks/surfaces.ts`.
   List only the blocks it enables; start from `INSERTABLE_BLOCK_TYPES` unless
   the surface has a measured reason to exclude a type.
2. If it is a new `content.type`, add its content-type module and map it in
   `surfaceForContentType`; the fallback for an unknown row stays `page`, so the
   editor and the reader agree.
3. Pass `surface="<id>"` to `BlockDocumentEditor` in that surface's panel. That
   is the only wiring: the menus, previews and validation follow from it.
4. Add its reader path to the surface round-trip test if it stores HTML in a
   different column or renders through a different component. The newsletter
   issue is the existing example: same blocks, `NewsletterIssueBody` reader, no
   composer.

Two sanitizer constraints shape every type, and both are silent when violated:

- **`data-*` is not in the allowlist**, so block identity and variant travel in
  `class` under the `cw-` prefix. That also dodges every prefix the sanitizer
  strips (`wp-`, `elementor-`, `freshio-`, `woocommerce`, `yith-`). Renaming a
  class orphans every stored block.
- **Three or more directly adjacent anchors are deleted as link spam**, which is
  why every `button` block carries a `BUTTON_WRAPPER_CLASS` wrapper. A row of
  calls to action written without knowing this is eaten on publish, and looks
  fine in the editor.

### Deleting an image checks every reference first

`deleteContentImage` was an unconditional `storage.remove()`, which made a
careless click a data-loss event. The same upload is routinely used twice — two
blocks on a page, a hero reused across pages, a revision that would then
restore an image that no longer exists.

It now refuses when `content.body`, `content.featured_image` **or
`content_revisions.body`** still references it, and the UI says which. The
failure direction is deliberate: declining leaves an orphan (garbage), while
deleting a referenced file is broken content on a live page.

### The block editor must produce markup the sanitizer preserves

`sanitize(serialize(blocks)) === serialize(blocks)` is asserted as a property
test. It is the only thing between a new block type and silently vanishing on
publish.

The exemption is content that genuinely contains a spam keyword — deleting that
is the filter working, so those cases are skipped rather than asserted. See
`AGENTS.md` § Sanitization layer.

### Between a keystroke and the model there are two documents

A keystroke reaches the DOM instantly and the model on a 120 ms debounce. **In
that window there are two candidate documents**, and only one of them is the
model: `committed` is what `content.blocks` holds, `pendingHtml` is every
keystroke not yet folded into it.

The old code shared one `setTimeout` across all blocks and closed over the
`blocks` array captured when the keystroke was *rendered*. It failed three ways
at once, and all three are silent:

- **Two blocks in one window lost the first block's text.** The shared timer
  flushed only the block that scheduled it last, so the first block's pending
  characters never reached the model.
- **Enter inside the window deleted the paragraph it had just created.** The
  insert fired, and the pending flush then wrote the pre-Enter array back through
  `onChange` — so the caret moved into a block that the next render removed.
- **Convert, duplicate, split and move read the stale `html`** and carried across
  the words last *saved* rather than the words on screen. Converting is what makes
  that loss permanent.

Type-then-Enter is the single most common action in a block editor, so this was
the most common way to lose a sentence.

The rule that prevents all four: **every structural operation reads
`liveBlocks()`, never the `blocks` prop.** `liveBlocks()` is
`committed + pendingHtml`; `structural()` folds the pending edits into the base
*without* a second `onChange`, because they are not a separate render — React
batches the whole event, so from the model's point of view it is one atomic
transition. Emitting them separately would produce two `onChange` calls whose
second argument is a single ref, and the last writer would silently relabel the
other's undo entry.

Two consequences worth knowing:

- **One shared timer is correct; flushing only the last block was the bug.** The
  flush commits *every* pending block in a single `onChange`, so a burst spanning
  two blocks is one transition and one undo step.
- **The undo intent is field-scoped and sorted.** `burstIntent` builds
  `type:<sorted, comma-joined ids>`, so a run of typing in one block still yields
  the byte-identical key `type:<id>` it always did, two bursts over the same pair
  of blocks coalesce regardless of the order they were clicked in, and two
  different blocks never merge into one step. An insertion-ordered key would split
  one run of typing into two undo steps purely because of click order.

A pending flush is cancelled on unmount rather than committed: calling `onChange`
on a parent that has already dropped the document could resurrect a block the
author deleted on the way out.

Lists have several contentEditables behind one block, so they have no single
`html` value to write. React renders the `<li>` shells and `writeListDom` fills
each item from `block.items` on mount, after an item is added or removed, and
after undo or revision restore. The same equality guard as a textual block is
what keeps the caret: while the author is typing, the DOM already holds the
next item, so the effect writes nothing.

Enter splits the item at the caret, keeps the HTML on both sides, and focuses
the new item after the model renders. Enter on the last empty item removes that
item and exits to a paragraph; Backspace on an empty item removes it and
focuses the previous item, turning a one-item list back into a paragraph. Those
are the same list actions the toolbar now exposes, so the keyboard path and the
pointer path cannot disagree about which item they change.

`useBlockDraftBridge` is that rule as a module. The bridge owns `committed`,
`pendingHtml` and the one timer, and every surface that renders `BlockEditor` —
pages, posts and newsletter issues — gets it unchanged. `BlockEditor.debounce.test.tsx`
is the regression suite. **It needs two blocks inside one window to fail** — with one block, one timer and one flush, the stale
closure is correct by accident, which is why this shipped.

### Undo/redo is snapshot-based, and grouped by intent

`src/lib/editor-history.ts`. The stack holds only `past` and `future`; the live
fields stay the present, so there is no second copy of the document to drift from
what the author sees.

Snapshots are the *same string* that decides whether the page is dirty. Two
things comparing snapshots differently is how "undo restored a document" and
"the page is clean" end up meaning different things.

Inverse operations are not used because the editor's operations are not
invertible in any useful sense — "merge these paragraphs" and "convert this
heading to a quote" have no inverse that restores what the author had. Storing
the state *before* each change sidesteps that, and every entry is a document that
really existed.

**Grouping is why undo feels like undo.** A block editor emits a model change per
character. Every handler therefore declares an intent: `type:<field>` for typing,
`null` for a discrete change like deleting a block. Undoing one letter at a time
is not undo, it is a way to make an editor feel broken.

The claim is only as good as its enforcement, and it had none. Four typing paths —
the image `src`, table headers, table cells and list items — omitted the argument
entirely, so undo recorded one step per character in exactly those blocks while
every other field behaved. Nothing caught it, because the grouping is invisible
from the DOM.

Two rules make the declaration mean something. **Every `onUpdate` / `setBlocks`
call passes an intent or an explicit `null`** — omitting the argument is the bug,
and it reads as tidier code, not riskier. And **the key must be field- and
position-scoped**: `type:cell:${block.id}:${rowIndex}:${colIndex}`, not
`type:cell:${block.id}`. Coalescing on the block alone merges edits to two
different cells into one undo step, which is a quieter failure than
one-undo-per-character and harder to notice.

Two bugs in this wiring are worth knowing about, because both present as "undo
silently does nothing":

- **A functional `setState` updater must not read a ref the same effect mutates.**
  The updater runs later, during the re-render, by which point the effect has
  already advanced the ref — so it compares the new snapshot with itself, sees no
  change, and records nothing. Read both refs into locals first.
- **A snapshot that does not round-trip to an identical string is recorded as an
  edit.** A draft written by an older version of the code is a real case, so
  restores, undos and redos set an `appliedByUs` flag and the recording effect
  skips them. Without it, one restore appears as two undo steps.

Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z (plus Cmd/Y) are intercepted rather than left to
the browser by `useEditorHistoryShortcuts`. Inside a `contenteditable` the native
version walks the DOM's own edit history, which knows nothing about the block
model: it would undo a character the model no longer has. Undo and redo are also
buttons, because a keyboard-only feature is a feature nobody discovers.

**One shared stack, three surfaces.** The content editor, the bulletin modal and
the visual composer all mount `useEditorHistory`; none keeps a private stack.
`EditorWorkspace` wraps only the document main column in `Editor.HistoryProvider`,
so the block editor's rich toolbars, the composer's rich-text strips and the
newsletter body toolbar get the same Undo/Redo controls without putting the
settings/preview rail or dialog chrome inside that context. The shared
`EditorActionBar` receives the same history object explicitly for its
header/footer Undo/Redo buttons. The newsletter modal and composer pass
`recordOnlyNoted: true` so prop sync and session resets never become undo steps:

- **Newsletter modal.** The snapshot is the whole `NewsletterDraft` (title, slug,
  metadata, body, topics, schedule). Restoring a snapshot parses it, replaces the
  shared block document through `documentRef.replaceHtml`, and adopts the same
  draft value so history targets compare byte-for-byte. The shared footer action
  bar renders its Undo/Redo buttons from the same history object, alongside the
  form's Cmd/Ctrl+Enter.
- **Visual composer.** The snapshot is `{ styles, block }`: design controls and
  copy share one undo step. A typing burst coalesces on `type:composer-content`;
  toolbar commands, emoji, links, table cell actions and row operations pass
  `null` intent so each is one step. The inspector's capture-phase shortcut hook
  delegates to the shared keyboard hook; contenteditables address the composer
  stack while plain inputs keep native undo.
- **Block editor, list items, row leaves and table cells.** `useBlockDraftBridge`
  flushes pending typing when the emoji picker opens and before a programmatic
  command mutates the DOM, so the earlier typing burst stays its own step. Every
  toolbar command, emoji insertion and link apply records a `null` intent —
  including list items, whose commits run through the same `handleInput` path,
  and row-studio leaves, whose adapter forwards the explicit intent instead of
  deriving one. Plain typing in a list item stays keyed by item and row-studio
  typing falls back to the leaf-scoped `type:<leafId>` key. `EditorInlineRegion`
  announces toolbar commands and text insertion before the DOM mutation and
  `input` event, and history actions clear any leftover intent. If undo is
  pressed while a typing burst is still inside the 120 ms debounce, the burst is
  cancelled and the committed model is rewritten into the DOM without popping
  earlier history; redo, undo-after-commit and external restores cancel any
  pending block timer before the replacement snapshot lands.

An accepted recovery is applied with `applyWithHistory`, so it is a normal
undoable step rather than an irreversible jump. A surface whose
`restoreSnapshot` rejects a malformed snapshot returns `false`; the step is not
recorded, no restore flag is armed, and the recovery offer and stored copy stay
until a snapshot actually applies.

### A local draft survives the gap before autosave

`src/lib/draft-recovery.ts` and `useDraftRecovery`, keyed in `localStorage` by a
numeric content id or a string scope. The newsletter modal uses
`newsletter:<slug>` for a row and `newsletter:new` for a new bulletin; the visual
composer uses `composer:<page draft scope>:<block id>`, and content rows use
their numeric id (`ifo:content-draft:<id>`). An inactive scope (a closed modal
or panel) neither reads, writes nor clears its stored copy, including through
its accept, discard or clear callbacks, so closing a dialog cannot discard the
copy a reload needs.

Autosave is 2.5 seconds from durable storage, and a crash, a closed laptop or a
mis-click in another tab all land inside that window. `content_revisions` cannot
help — it records persisted states, so anything never written is gone.

**It is offered, never applied.** A local copy silently replacing the page someone
came back to is how an editor loses an author's trust permanently. The one shared
`DraftRecoveryNotice` shows the timestamp and the author chooses "Restore them"
or "Discard"; an accepted restore is itself undoable. The bulletin modal renders
it above its fields, and the composer inspector renders it in its dark tone above
the panel tabs.

It is also conservative about freshness: a draft identical to what the server or
page gave the editor is not offered (the author typed and undid their way back),
and one older than a week is discarded rather than offered as archaeology. The
local copy is cleared once the work is saved or explicitly discarded — including
a bulletin save, a bulletin close-discard, a composer save and a composer
discard — so it cannot offer a recovery for text already durable or thrown away.
Pending write timers are cancelled on those clears, so a late timer cannot
resurrect a discarded copy.

Storage failures are swallowed. A full quota must not break editing; the draft is
a nicety and the editor is the product.

### A save carries the version it was based on

`saveContent` takes an optional `expectedUpdatedAt` and turns it into a
precondition on the UPDATE. Two organizers on one page is the normal case for a
volunteer group, and the editor was **last-write-wins with no signal** — the
second save discarded the first one's afternoon, on the one surface whose entire
purpose is to look after written work. `content_revisions` made it *recoverable*,
which is a poor consolation for an author who never learns they overwrote anyone.

The rule is the optimistic-concurrency one, and four details decide whether it
works. Each is silent when wrong, so each has its own test.

**The precondition rides on the same UPDATE, not a SELECT-then-UPDATE.** Checking
the version first leaves a window between the two statements in which a
colleague's save lands and is then overwritten — the guard passes and still loses
their work. And the write must ask for the row back with `.select(...)`: an
UPDATE that matches nothing returns `error: null` and `data: null`, which is
indistinguishable from success. That is the whole reason
`.update().eq().select().maybeSingle()` is the correct call and a bare
`.update().eq()` is not.

**The version returned is the one the trigger wrote.** `content` has a
`BEFORE UPDATE` trigger (`touch_content_updated_at`) that sets
`updated_at = now()`. `saveContent` returns that value rather than generating a
timestamp in JavaScript: a second clock disagrees with the database's, and the
author's very next autosave — 2.5s later — would conflict with the author's own
work. A guard that made the second save fail would be worse than no guard,
because it would block the person who is *not* in conflict.

**A null claim uses `.is()`, never `.eq()`.** `content.updated_at` is nullable, so
a row that predates the trigger has none. `.eq('updated_at', null)` is
`updated_at=eq.null` in PostgREST and matches **nothing**, so the guard would
report a conflict for a page nobody had touched. Omitted, `null` and a string are
three distinct states, and conflating the first two silently disables the check
for exactly the pages with the least history.

**Only a write updates the version.** The editor holds it in a ref — a ref, not
state, because it changes on every autosave and must not re-render the editor. A
revision restore adopts the version it re-reads, because it wrote the row. Undo,
redo and draft recovery deliberately do **not**: they only rearrange a document
already in hand. And it is re-seeded from props only when `initial.id` changes —
adopting it every render would defeat the whole mechanism, because
`router.refresh()` runs after each save, so a colleague's newer timestamp would be
picked up and then overwritten having first agreed it was fine.

A conflict is reported as a failure, which is already the path that stops
autosave (`activeSaveFailure`) and offers the author their snapshot back. The
message names the cause and the action; it does not say which of the two things
happened, because distinguishing "a colleague saved" from "the page was deleted"
costs a round trip on a path that fires once per conflict and both are answered by
the same instruction: reload, look, decide what to keep.

`src/lib/__tests__/content-concurrency.test.ts` covers all of it.

### A revision preserves the hero *and* the publish date

`content_revisions` has a `featured_image` column (migration `20260930000000`;
the trigger stores `OLD.featured_image`, and `restoreContentRevision` writes it
back instead of `null`) **and** a `published_at` column (migration
`20260930120000`; the rewritten trigger stores `OLD.published_at`, treats a date
change as revision-worthy, and the restore passes it through as `publishedAt`).

The date is the same failure as the hero, in a place nobody was looking.
`saveContent` re-stamps `published_at = now()` whenever a published page is
written without one, so restoring a March revision of a post re-dated it to today
and **jumped it to the top of `/news`** — the exact reordering `setContentStatus`
was written to prevent, three functions away in the same file. A restore must
restore the *document*, not just its text.

Pre-migration rows have `NULL` in both columns and restore as before: no hero, and
the re-dating. `content_revisions` is allowlisted in `scripts/gen-types.mjs`, so
regeneration keeps it.

**`src/types/supabase.ts` will not have either column until the migrations are
applied** — it is generated from the *live* project, not from the files. That is
why both read sites use intersection casts
(`as ContentRevision & { featured_image?: … }`). Do not "fix" a cast by editing
the generated file; run `bun run types:generate` after the push.

The trigger already treated a hero change as revision-worthy, but the table had
nowhere to store it — so a restore silently cleared the hero. Rows written
before the migration still have `NULL` and restore as before; only newer
revisions carry the image. `content_revisions` is allowlisted in
`scripts/gen-types.mjs` so regeneration keeps it; regenerate after the
migration lands and never hand-edit `src/types/supabase.ts`.

### A restore is never blind

Each history row shows its status and type, a field-level diff against the
document on screen (title, slug, status, type, excerpt, hero, body size), and
an inline confirm step. The native `confirm()` is gone from the restore path:
it asks a second, blinder question on top of an informed one, and it cannot be
automated — so the restore path would go untested. The diff reads from the same
`fields` object the dirty check compares, so "what would change" and "unsaved
changes" can never disagree about what "current" means.

### SEO meta fields win over derived values

The editor exposes meta title and meta description, stored in
`content.metadata` as `meta_title` / `meta_description`. `generateMetadata`
uses them when present and falls back to the derived title / body excerpt when
not — so pages authored before SEO existed still get a sensible snippet.

The character counts are Google's SERP budgets: a title past ~60 is truncated
in the results, a description past ~155 is cut mid-sentence. The search preview
shows the meta fields when set, because that is what Google will actually use.

- `__tests__/ContentEditor.seo.test.tsx` — inputs render, preview shows them, save persists them

### A preview is honest, or it is not a preview

`EditorComposition` owns the preview controller and renders
`EditorPreview` (`src/components/admin/editorial/EditorPreview.tsx`), the one
preview entry point. It takes a live `PreviewInput` from the editor, resolves
`src/lib/content-types/previews/` by `previewKey`, and renders the per-type
module; the composition owns the dialog trigger/state or the rail presentation. `previews/page.tsx`, `post.tsx`, `action.tsx` and `event.tsx` each own
their type's renderer and delegate to `ContentReaderPreview`, which renders
those drafts through the same `sanitizeWPContent` and the same `cw` +
`site-copy` reader surface as `src/app/[slug]/page.tsx`; `previews/newsletter.tsx` owns both the
public archive card and the Issue view, which delegates to
`NewsletterIssueBody`, the same article panel the detail page uses. A preview
that styled itself differently would be a lie the author ships on.

A content-row preview is a modal, not a route: the document may be unsaved,
and a URL that renders unsaved work is a URL that can be shared by accident.
The bulletin preview is inline because it previews the public archive card in
the editor. The preview card, the public archive card, the admin bulletin
row, the public masthead, the editor's Issue preview and the `/news` callout all
render `NewsletterSummary`, and the editor preview receives the archive's active
search. For the same search state, a summary over 220 characters ends at the
same word on every surface. The crop is `buildNewsletterCardExcerpt` and no
surface adds a visual clamp: a clamp would cut the same summary at a different
word when the column width changes. It also
offers an Issue view,
which renders `NewsletterIssueBody`, the same article panel the public detail
page uses, so an author can read the full issue before publishing. The panel
carries its own `.civic-page` scope, so its 11px/700 label, cream plate and body
typography come from the public stylesheet rather than a preview-only variant.
Its only compact rule is the panel padding, for the narrow editor column.

The reader's ink is one adaptive token, `--foreground`: the block quote, the
legacy bare blockquote and every callout paragraph draw from it. Callout and
table surfaces mix their tint into `--surface-card` rather than white, so the
dark palette gets dark surfaces under the light ink. The E2E gate measures each
path's contrast, not just the token's presence.

Content-row previews are built on `@radix-ui/react-dialog` rather than a hand-rolled
`role="dialog"`. That version declared `aria-modal="true"` and moved focus to the
close button but **trapped nothing**, so Tab walked out of the preview and into
the editor behind it, and a keyboard user landed in the body of a document they
believed they had left. Radix gives the trap, the focus restore on close, and
Escape — which is why every other modal in this repo already is one. A
`Dialog.Title` is present, so it is announced as a dialog rather than as an
unnamed region. A "Draft preview — not published" banner keeps it from being
mistaken for the live page.

The hero renders in the same 16/9 frame the public page uses, via a plain `<img>`
rather than `next/image` — the frame reserves the space, which is the property
the two layouts actually have to agree on. Broken-image state stores *which URL
failed* rather than a boolean, so picking a different image cannot leave a stale
"broken" marker.

The date it prints is `createdAt`, the same field the public page prints as
"Published". It used to pass `publishedAt` — a different column, and `NULL` for
anything never explicitly published, so the preview showed **no date at all** for
those pages.

- `src/lib/content-types/previews/__tests__/previews.test.tsx` — blog and news both resolve the post renderer, the bulletin resolves the inline archive card and the Issue view through `NewsletterIssueBody`, and every standard type omits the post-only date and back link
- `__tests__/ContentEditor.preview.test.tsx` — modal opens with sanitized body, close button works, prints the created-at date, holds focus inside the dialog, is announced as a dialog
- `src/lib/__tests__/trusted-links-parity.test.ts` — the sanitizer's allowlist and the editor's cannot diverge, for any host
- `src/lib/__tests__/own-media.test.ts` — which hosts may serve an authored image, which may not, and what happens when the env is unconfigured

### Destructive actions confirm inline, never natively

`ConfirmAction` (`src/components/admin/ConfirmAction.tsx`) is the one shape for
"delete this", "merge these", "opt this person out". The idle control says what
it is; clicking it replaces it with the consequence and a Confirm/Cancel pair.

`window.confirm()` is gone from every destructive path. It asks a blind
question — "are you sure?" about something the dialog never names — and it
cannot be automated, so every path behind one went untested. The component is
unmount-safe (state lives in the button, not a portal), keyboard accessible
(`fieldset`/`legend`, not `role="group"`), and `busy` disables the whole step
while an async action is in flight.

- `__tests__/ConfirmAction.test.tsx` — idle label, confirm-only fire, cancel backs out, busy disables

### A status control has to reach the guard, and a snapshot has to match the write

Both halves of this one are the same mistake wearing different clothes: something
looked like it reported what it did, and did not.

The **Status `<select>`** sat next to the Publish button and called `setStatus` —
local state. `status` is part of the document snapshot, so `dirty` flipped and the
autosave effect fired `persist(status)` 2.5 seconds later. Choosing "Draft" on a
live page took it off the site with no confirmation and no toast. It could not
call the guarded path because that path was a no-argument *toggle*, and a toggle
cannot express "the author picked Draft". Hence `handleSetStatus(next)`: two
controls naming one state take one path, and the write is observable at the moment
of the click.

The **snapshot** `persist` adopted recorded `fields`, whose `status` is the value
from before the write. `dirty` therefore stayed true after a successful publish:
toast "Published", indicator contradicting it in red, `beforeunload` warning about
stored work, and 2.5s later a second write of the identical document — a second
`content_revisions` row for a revision that changed nothing, on every publish.
`handleSetStatus` already got this right at its own snapshot; `persist` did not.

Pinned by `__tests__/ContentEditor.safety.test.tsx` (16 tests, 15 of which fail
against the code that shipped with these two bugs).

### A control must name the state it will actually reach

The directory's row action is **View** for a published page and **Preview** for
a draft. A draft has no public page — `getPublishedContent` filters to published
rows — so a View link on a draft landed on an HTTP 200 "Page Not Found" that the
author could not tell apart from a typo'd slug.

That is the AGENTS.md "no fake controls" failure, and it is worth restating
because the live example is so mild: nothing crashed, no console error, the page
rendered. The only symptom was an author unable to tell a typo from an
unpublished draft, which is precisely the question the editor exists to answer.

The fix is not a better error page. It is a control that says what it does.
`Publish` stays on both states — the fix must not hide the way out of the
situation it reports.

- `__tests__/ContentList.publish-state.test.tsx` — View only when live, no draft URL, Preview says why, Publish still reachable

### One trusted-domain rule, in one module

`src/lib/trusted-links.ts` owns `TRUSTED_DOMAINS`, `isTrustedHost`,
`isTrustedLinkHref` and `untrustedLinkReason`. `sanitize.ts` re-exports
`TRUSTED_DOMAINS` from it; the editor calls `validateLinkTarget` directly,
`BlockEditor.isSafeHref` is a one-line wrapper, and the inline and visual button
editors both call `buttonHrefWarning` from `block-field-specs`. **Nothing else
may hold its own list.**

It was three lists, and they had already drifted. The sanitizer allowed twelve
domains, the block link editor allowed one, and `isSafeHref` carried a hardcoded second
copy of that one. So an author could not link to `indivisible.org`,
`actblue.com` or `mobilize.us` — all of which the sanitizer would have kept — and
the editor told them the link "is removed when the page is published", which was
false for eleven of the twelve. The failure mode of a duplicated allowlist is not
a build error; it is a volunteer quietly believing the site is more restrictive
than it is.

Everything in that module is a pure function over a string, so the editor can
import it without pulling `sanitize-html` into a client bundle, and
`untrustedLinkReason` is what the link dialog shows, so the **wording** cannot drift
from the rule either. `src/lib/__tests__/trusted-links-parity.test.ts` asserts
the two agree for every domain on the list, which is what makes adding one safe.

The block editor, composer, table cells and visual overlay consume one shared
`Editor.LinkDialog` and `useLinkEntryDialog` from
`src/components/editor/EditorLinkDialog.tsx`. The controller owns the open,
draft, refusal and confirm/cancel lifecycle; the component owns the block,
inline and modal markup. The block presentation renders the compact toolbar
field used by the block editor, including **Remove link** when an anchor
exists; the modal's quick-route list is passed by the caller, so the generic
editor does not hardcode this site's navigation. The rich composer and overlay
previously used a host-unaware `normalizeLinkTarget`, which accepted any
`http(s)` host, so an author could insert a link to an untrusted site, see it
live in the editor, and have the publish sanitizer silently delete it. Now the
shared dialog refuses that host at entry with the shared reason and stays open.
`EditorLinkDialog.test.tsx`, `RichTextEditor.test.tsx` and
`VisualEditOverlay.inline-text.test.tsx` pin the refusal and the no-save rule.

The block editor's inline link editor is the third surface, and it had the
least honest control: its link button always opened blank regardless of the
selection and its trash icon only closed the dialog, so an inserted link
could never be changed or removed from this editor. It now reads the anchor under the
selection with `currentLinkHref`, prefills its href, updates that anchor in
place, offers **Remove link** only when there is one, and links the URL as its
own text when the caret is collapsed — the Ctrl/Cmd+K case that previously did
nothing. The DOM half lives in `src/lib/rich-text-dom.ts`, shared with the
composer: wrapping, updating and unwrapping an anchor are one Range-based
implementation instead of `execCommand('createLink')`, whose result varies by
browser and cannot edit in place. A link is committed with a `null` undo
intent, so it is one step and cannot be lost in the typing debounce.

Two range rules keep that honest. A selection **wholly inside one anchor** is an
edit and updates it in place; any **wider selection is a wrap**, so ordinary
anchors in the extracted fragment are unwrapped before the new one is inserted.
Without that, wrapping a selection that ran through an existing link nested
`<a>` inside `<a>`, and the publish sanitizer then split it into two
destinations the author never chose. Empty markers — named/id targets,
icon-only anchors, an empty link that was already there — have no text to
unwrap, so they are lifted out intact instead. A named/id anchor with its own
text is refused with a visible reason: moving it would reorder the author's
words and deleting it would break the destination. Cleanup is bounded the same
way — only anchors this operation emptied are removed, so an empty anchor that
was already in the block survives even when the selection covers it. And a
range captured in **another block** is refused rather than falling back to the
end of this one, which used to append the link as text in the wrong block; the
toolbar says where to put the cursor instead of doing nothing, and clears that
notice once the author focuses the block again. Cancel restores focus and the
original selection to the block through `Editor.InlineRegion`;
`useBlockLinkEditor` owns only selection capture, refusal and commit; its
toolbar renders the shared dialog's block presentation, so the draft,
validation and confirm/cancel lifecycle live in the same controller as the
composer, table and overlay. All surfaces share the same refusal and stay open
when a selection crosses a named target with text.

The predicate rejects lookalike hosts
(`evil-indivisiblefairoaks.org`), protocol-relative `//evil.com`, and
non-http schemes. `mailto:`, `tel:` and `#anchor` are allowed.

### The header button is the master switch, and nothing else

The header's editorial control is one icon button that turns visual editing on
and off. It used to be two controls of two sizes — the icon plus a chevron
opening a menu of regions and per-section switches — which gave one intent two
hit areas and duplicated a section list the overlay already publishes.

Per-section editing was never really in that menu, so removing it loses
nothing. It lives in two places that each own their half: **on the page**,
where every framed section carries its own action pill (frame, jump, edit,
duplicate, move, add below, hide, delete), and **in the drawer**, where
`EditorialDrawerRow` keeps the full editorial card with regions and every
per-section control for the small screens that need it most. The header never
derives a section list of its own — a second list agreed only while nothing had
been sanitized out of the page, and then offered to edit an element that was a
different section.

- `__tests__/EditorialButton.test.tsx` — one button and no menu however many
  sections publish; the drawer keeps regions, CRUD dispatches, Frame-all
  semantics, inert undescribed rows and region-scoped adoption

### A hidden frame is recoverable per section, from the sidebar

The in-page pill's EyeOff hides a frame, and a hidden frame has no pill — so
the control that hid it cannot bring it back. The only recovery was the
drawer's "Frame all", which reframes every section to recover one.

Every block in the sidebar's block bar now carries its own frame switch
(Eye/EyeOff with `aria-pressed`), addressing the block by index through the
same `toggleSectionFrame` the pill uses. A block with no measured section —
unpaired with any element — gets no switch rather than a switch that guesses.
The chip names the block with `sectionLabelForBlock`, the same label the pill
and the drawer show, not the raw `block.type`.

### Editor chrome opens on click, never on hover

The sidebar's Add Block menu was `group-hover:block`: invisible to every keyboard
and touch user, and in no tab order at all. It is a Radix `DropdownMenu` now —
click-to-open, arrows to move, Escape to dismiss — the same primitive and the
same rationale as `NavDropdown`. It opens to the left because the sidebar sits
at the viewport right, and its options come from one `ADD_BLOCK_OPTIONS` list
so a creatable block and a convertible block cannot drift apart.

### Editor dialogs follow the reader's palette

The section editor, settings and revisions dialogs were hardcoded light
(`bg-white`, `text-slate-700`, `border-slate-300`), so in dark mode an admin
got a blinding white modal over a dark page. Every light-surface class is now
a token (`bg-surface-card`, `text-foreground`, `border-border`,
`bg-surface-muted`, `text-muted-foreground`) — identical paint in light mode,
adaptive in dark. The sidebar, pills and frames stay deliberately dark chrome on
opaque `bg-secondary`, like the site header: they are dark because they say so,
not because the reader is in dark mode.

- `__tests__/design-tokens.test.ts` — scans every `.tsx` under
  `components/visual-edit`, `components/admin` and `app/admin` for
  light-surface text, hairlines, fills, slate hovers and bare `bg-white`, with
  the deliberate dark-chrome classes documented as the exception list. Modelled
  on `commerce-no-nzd.test.ts`: a ratchet, not a wall.

### One name per shape, in one module

Cross-domain types live in `src/types/unified.ts`; CRM row types live in
`src/types/crm.ts`. There is no third copy of either: the duplicate
`VISUAL_EDIT_EVENTS` literal, the conflicting `ContentRevision`, the
`VisualSave*` / `MediaTarget` / admin / theme / utility dead weight, the ten
`VisualSection*Detail` aliases and the seven `CRM*` aliases are all gone, and
`src/types/visual-edit.ts` (zero importers) is deleted. The event bus
(`lib/visual-edit-events.ts`) speaks the canonical `ToggleSectionDetail` /
`FocusSectionDetail` / … names, and client components import types from
`@/types/crm` / `@/types/unified` directly — the `'use server'` actions module
no longer re-exports types, so a field added to one side cannot silently stop
reaching the other.

## Shortcuts

| Key | Action |
|---|---|
| `/` on an empty line | Insert block |
| `Cmd/Ctrl+K` | Add a link to the focused block |
| `Cmd/Ctrl+S` | Save now |
| `Alt+↑` / `Alt+↓` on a handle | Move a block |
| `Cmd/Ctrl+Z` | Undo |
| `Cmd/Ctrl+Shift+Z` or `Cmd+Y` | Redo |

Every pointer affordance has a keyboard equivalent, and every one of them is
tested — a claim that was false for as long as it was written here. The slash
menu, the editor's primary insertion affordance and the one the shortcut table
above advertises, was mouse-only: it autofocused its own search input while
Arrow / Enter / Tab were bound to the block it had been opened **from**, so no key
ever reached a handler and the only way to pick a block was a click. It is now a
combobox with `aria-activedescendant`, the keys on the dialog (plus Home/End and
Tab-as-accept), and options that are `role="option"` at `tabIndex={-1}` so focus
stays in the field.

Two rules generalise it, and both are easy to get wrong again:

- **A menu that moves focus must own its own key handling.** Do not bind the keys
  on the element the menu was opened from. Every key an author needs inside a
  floating surface has to be handled on the surface, or it will not fire.
- **A reveal gated on `group-hover` is invisible on touch.** Tailwind v4's
  `group-hover` *is* `@media (hover: hover)`, so the block chrome — drag, move,
  duplicate, delete — sat at `opacity: 0` on a phone while remaining clickable
  and still in the tab order. Gate with `hover-capable:` and add
  `focus-within:opacity-100`, per AGENTS.md § Reveal-on-hover.

A control that only looks like it works is worse than a visible button — the drag
handle used to be a decorative `<span>`.

## Testing

- `src/components/editor/__tests__/EditorDocument.test.tsx` — initial composition, order + serialization with undo intent, external replacement and the transient-document boundary
- `src/components/editor/__tests__/EditorInlineRegion.test.tsx` — command application after toolbar focus, foreign-selection refusal, literal-text (emoji) insertion at the remembered caret and its `input` event, range capture/restore, active-editable targeting, the in-page adapter with its remembered range and link-command boundary, selection-scoped partial clear/bold/highlight, partial clear inside nested marks and emphasis without empty wrappers, shared selection format updates, and refusal of block-type commands
- `src/components/editor/__tests__/useSelectionFormat.test.tsx` — the shared selection-format hook reads on mount, follows document `selectionchange` with structural equality, observes document and element gestures, honors the `shouldSync` gate while explicit refresh bypasses it, clears foreign editables when configured, keeps caret highlight inactive, and removes all listeners on disable and unmount
- `src/components/editor/__tests__/selection-format-wiring.test.ts` — source guard that `useSelectionFormat` owns selection/focus/key/mouse/input subscriptions and `readSelectionFormat`, and that `EditorInlineRegion`, the composer toolbar and `EditorTableCell` consume it without local format state or `selectionchange` wiring
- `src/components/editor/__tests__/useInlineFormatController.test.tsx` — the shared dialog-surface controller derives registry state, applies inline commands with null intent, validates and cancels links, preserves each surface's disconnected-editor refusal, and inserts emoji into the editor captured when the picker opened
- `src/components/editor/__tests__/inline-format-controller-wiring.test.ts` — source guard that the composer rich-text toolbar and table cell consume the shared controller without local link, emoji or command wiring, and that the composer rich-text toolbar, editable, and list/block modules stay separated
- `src/components/editor/__tests__/useContentEditableBinding.test.tsx` — the shared contentEditable binding syncs external values without resetting the caret, keeps each surface's stored/DOM normalization, remembers selection across focus, gestures, blur and paste, calls surface focus/blur hooks, exposes shortcut metadata, suppresses link clicks and drops, runs the shared paste allowlist and one-line collapse, dispatches format shortcuts, and routes Enter/Backspace/Tab to surface hooks
- `src/components/editor/__tests__/content-editable-binding-wiring.test.ts` — source guard that the composer rich-text editor and table cell consume `useContentEditableBinding` and keep no local paste, selection-memory, shortcut or link-click/drop copy; both table surfaces carry the navigation scope
- `src/components/editor/__tests__/table-cell-navigation.test.ts` — Tab and Shift+Tab move between adjacent table cells in DOM reading order, ignore the current cell toolbar, refuse to jump across another keyboard control, place the caret at the end and return false at the first/last cell or outside a table scope
- `src/components/editor/__tests__/inline-commands.test.ts` — the one registry exposes per-command surface placement, link ownership, alias, toggle and label metadata, resolves link ownership through the alias, derives each surface's command list and identical pressed state for the same selection across all four surfaces, keeps slash block menu order, routes every slash block id (including `codeBlock`) only to conversion, and never treats inline `code` as a block command
- `src/components/editor/__tests__/inline-command-registry.test.ts` — the extracted registry keeps unique ids, keeps inline `code` and slash-only `codeBlock` distinct, keeps slash-only block commands off every surface, and owns link ownership and the `editLink` alias
- `src/components/editor/__tests__/inline-command-capabilities.test.ts` — the extracted capability queries answer metadata, aliases, ownership, placement, surface command lists, pressed state, slash lookup, format membership and inline/block routing directly from the registry
- `src/components/editor/__tests__/inline-command-apply.test.ts` — the extracted DOM apply module applies tag marks, highlight and clear, falls back to the selection's editable, refuses link and block commands, and returns false without an editable
- `src/components/visual-edit/__tests__/command-palette-catalog.test.ts` — the palette catalog: stable action/viewport/add-block/section/DataPoint order, full static metadata and icon-descriptor parity for every core action, viewport and shared Add Block option, conditional undo/redo and optional-tool inclusion, clean/blocked/ready/empty-reason save branches, every direct action callback with action-before-close order, viewport/rotate/block/section arguments, close-before-spotlight DataPoint ordering, toggle/theme/viewport/orientation labels and icons, and theme cycling that leaves the palette open
- `src/components/visual-edit/__tests__/command-palette-query.test.ts` — the palette query model: empty and whitespace-only queries return all commands in order, case-insensitive title/subtitle/category matches, shortcut and id are not searched, non-empty query spacing is preserved, and grouping keeps first-seen category and item order with an empty-list branch
- `src/components/visual-edit/__tests__/command-palette-dom.test.ts` — the palette DOM helpers: DataPoint scan dedupe/first-occurrence/blank-key/trim/48-character clip/empty-preview branches, spotlight scroll arguments, the 299 ms/300 ms click boundary with bubble/cancelable flags, missing-element no-op and supplied-root isolation
- `src/components/visual-edit/__tests__/CommandPalette.test.tsx` — the palette component over the shared catalog/query/DOM helpers: search and filtering, clean and blocked save, section and block commands, keyboard Enter, optional composer command wiring, theme cycling without closing, and live DataPoint spotlight timing
- `src/components/visual-edit/__tests__/visual-edit-session-guard.test.ts` — the shared open-session guard: inline, image and composer precedence, exact toast/title wording with optional trailing period, and no blocker when no session is open
- `src/components/visual-edit/__tests__/visual-edit-session-guard-wiring.test.ts` — source guard that every visual-editor blocker consumer calls the shared guard, the section overlay reads its disabled titles from the shared copy, and no consumer keeps its own inline/image/composer refusal copy
- `src/components/visual-edit/__tests__/useVisualEditHistory.test.tsx` — undo and redo refuse inline/image sessions with the shared copy while a document-read refusal still runs first
- `src/components/visual-edit/__tests__/VisualEditOverlay.helpers.test.tsx` — the one live-block reader reads clean paragraph/quote/list/code/button DOM, preserves marks, strips editor attributes and refuses layout wrappers
- `src/components/visual-edit/__tests__/VisualEditOverlay.inline-text.test.tsx` — highlight persistence end to end: a toolbar highlight saves a clean body, reopens the overlay from the saved row, reloads through the block parser/serializer and renders a `<mark>` on the public reader's `.site-copy`; removing highlight from a partial selection inside an existing mark keeps the surrounding marks through save and reload
- `src/components/editor/__tests__/highlight-surfaces.test.ts` — guard for stored `<mark>` styling on the public reader, CRM canvas, admin/inline editors, composer preview and live overlay surfaces
- `__tests__/BlockEditor.test.tsx` — one editable per block, list items share the inline-region contract, the type menu, conversion keeps the words, `unsupported` stays read-only and serializable
- `__tests__/useBlockDraftBridge.test.tsx` — a burst across two blocks is one change with one sorted intent, a structural operation folds the pending words without a second change, `liveBlocks()` sees what the model has not, and unmount never commits a flush
- `src/components/admin/editorial/__tests__/useAutoSlug.test.tsx` — derives until the author touches the field, a stored row starts touched, and a new document derives again
- `src/components/admin/editorial/__tests__/DocumentSaveStatus.test.tsx` — failure wins over saving and unsaved, saving wins over unsaved, and each surface supplies only its clean wording
- `src/components/admin/editorial/__tests__/EditorComposition.test.tsx` — the shared action bar renders history, status, primary save and surface actions in either placement and derives its status/save/history locks from one activity state (`idle` with autosave/readiness, `saving`, `working`); the shared alert stack reports errors, failed writes and retry; `EditorComposition` mounts the shared document field, owns dialog preview open/close and rail preview rendering; `Editor.HistoryProvider` wraps only the document column, not the rail
- `src/components/admin/editorial/__tests__/shared-editor-surface.test.ts` — source guard for one block-document mount, one composition-mounted document field and one editor composition across content and newsletter surfaces, one shared bulletin dialog host between the public archive and admin manager, including a synthetic rebuilt-markup fixture that proves surface-local shell/preview/alert/action markup is rejected
- `src/components/admin/content/__tests__/content-list-params.test.ts` — the `/admin/content` URL contract: defaults, filter validation, trimmed search, page clamping, unreachable fallback and deterministic href parameter order
- `src/app/admin/content/__tests__/page.test.tsx`, `src/components/admin/content/__tests__/ContentList.publish-state.test.tsx` — the server page and client filter/pagination controls consume the shared list contract with unchanged query strings and copy
- `e2e/admin-authenticated.spec.ts` — the admin content list applies, reloads and clears filters through the shared URL contract
- `src/components/newsletters/__tests__/useNewsletterEditorDialog.test.tsx` — create/edit session state, focus return to the launching control after close, and safe handling of a disconnected opener
- `src/components/newsletters/__tests__/newsletter-records.test.ts` — row-to-editor-record conversion, missing-field defaults and the saved-record projection back to the archive row shape
- `src/components/newsletters/__tests__/newsletter-collection.test.ts` — surface row projection identity/normalization, exact archive/admin toast copy profiles, delete outcome mapping and result-state precedence
- `src/components/newsletters/__tests__/newsletter-collection-effects.test.ts` — the default effects adapter binds the delete action and Sonner toast methods
- `src/components/newsletters/__tests__/useNewsletterCollection.test.tsx` — archive sorting, replacement loads, rename-safe save merge through the record boundary, admin identity projection, injected effects boundary, delete success/error/rejection paths, optional save toast and surface callbacks
- `src/lib/__tests__/newsletter-links.test.ts` — the shared bulletin link-gate input builder: PDF/Archive order and labels, each destination independently, raw URL pass-through without trimming, missing-body normalization, empty own slug, publish status, default save vs explicit send verb and literal override flag
- `src/lib/__tests__/newsletter-public-row.test.ts` — shared public bulletin row defaults: unrelated columns preserved through a fresh shallow copy, missing/null/non-string/empty/whitespace/padded body branches, each URL independently absent/blank/non-string/padded/present, topics missing/non-array/present-array branches, and non-sanitizing/non-validating pass-through; `src/lib/__tests__/civic-newsletters-query.test.ts` pins `getNewsletters()` and `getNewsletterBySlug()` wiring, raw-body preservation, visibility filter, caching tags and null/error fallbacks; `src/lib/__tests__/civic-edge-routes.test.ts` pins the API route's independent field normalization, body-only sanitization, cache header, empty result and query-error/thrown-error 500 branches
- `src/lib/__tests__/newsletter-reader-files.test.ts` — shared reader file destinations: missing/null/empty/whitespace-only PDF and archive fields independently, padded URL trimming, presence flag and non-validating pass-through for non-empty values; plus `newsletter-presentation.test.ts`, `NewsletterCardFooter.test.tsx`, `newsletter-detail-page.test.tsx`, `NewslettersCallout.test.tsx`, `previews.test.tsx` and `newsletter-subscription.test.ts` pin each consumer's padded, blank, independent and combined destination branches
- `src/lib/__tests__/news-date.test.ts` — shared display-date formatter: `short`/`long`/`month-year` shapes, UTC/Pacific day and year boundaries, default/override/host locale, valid `Date` input and null for missing/empty/invalid values
- `src/components/news/__tests__/NewsPostMeta.test.tsx` — `PostDate` wiring: Pacific rollover, `created_at` fallback only when `published_at` is missing, invalid `published_at` does not fall back, and empty/invalid `created_at` renders nothing
- `src/components/admin/news/__tests__/news-presentation.test.ts`, `RecentNewsSection.test.tsx` — Draft/Scheduled/Published status labels, badges, public links and date text for missing, empty, invalid and future timestamps; admin News section empty and populated rows
- `src/components/search/__tests__/SearchResults.test.tsx` — search result dates present/absent/invalid, singular/plural counts and the Page type fallback
- `src/components/archive/__tests__/archive-format.test.ts`, `ArchiveDateLabels.test.tsx` — long archive date labels with `Date not recorded` fallback and ArchiveMasthead/ArchiveArticle wiring
- `src/components/content/__tests__/ContentPageHeader.test.tsx` — published date and actions toggled independently, missing/empty dates and the legacy invalid-date label
- `src/components/admin/dashboard/__tests__/RecentContent.test.tsx`, `src/components/admin/content/__tests__/ContentList.publish-state.test.tsx` — dashboard/content-list dates, host-locale preservation and missing/invalid fallback copy
- `src/lib/__tests__/newsletter-write.test.ts` — the shared bulletin write core: validation, slug/original-slug/rename rules, slug conflicts, missing targets, lookup failures, link-gate body/PDF-only/Archive-only/both-attachment refusal, unreadable checks and literal override, row building, topic normalization, audit payloads, write-error mapping, cache invalidation and both missing-lookup delete policies, with row writes and audit/link checks proved to use their injected clients
- `src/lib/__tests__/civic-actions.test.ts` — the bulletin server action consumes the shared write core across creates, renames, link refusal and unreadable checks, conflicts, invalid input, missing targets, write failures and delete success/failure audit branches
- `src/lib/__tests__/newsletter-broadcast.test.ts` — the shared bulletin broadcast preparation used by both send actions: send-verb gate input with raw body/PDF/Archive and empty own slug, omitted/false/true override forwarding, gate refusal and unreadable errors returned unchanged, gate rejection propagation, PDF-only/Archive-only/no-attachment and null-body branches, reader-facing URL trimming in the email, and subject/body/reader-link output through `buildBulletinBroadcast`
- `src/lib/actions/__tests__/civic-newsletter-broadcast.test.ts` — the bulletin test-send and subscriber-send actions wired through the shared preparation: draft validation, audience count through the confirmed-subscriber gate, link refusal and explicit `allowBrokenLinks: false` refusal / `true` override for a broken body, PDF-only, Archive-only and both destinations, a saved PDF-only null-body send, scheduled/read/missing/source-slug-error branches and unexpected sender faults
- `src/lib/__tests__/civic-edge-routes.test.ts` — the bulletin Edge route maps shared write-core outcomes to auth, schema, missing, conflict, link-refusal and server-error statuses, keeps the route's no-audit missing-delete policy and routes row writes through the session client while auditing through the admin client
- `src/components/editorial/__tests__/shared-block-renderer.test.tsx` — one document built from every insertable leaf type plus a row renders identical block markup through the blog post reader, the news item reader and the bulletin preview
- `src/components/editorial/__tests__/block-surface-editor-save.test.tsx` — one document built from every leaf type, preserved markup, a stored `<mark>` highlight and a row round-trips through the real blog/news `ContentEditor`, the bulletin modal save/reload and both public readers, with the button link and image dimensions intact
- `src/lib/__tests__/block-renderer.test.ts` — every insertable block type renders for web and plain-text email from its definition, with node fallback parsing, named entities, ragged table cells, migrated wrappers and script/style stripping
- `e2e/admin-authenticated.spec.ts` — a real browser paste creates a table; typing inside a bold/italic cell keeps both marks and the neighbouring cell unchanged, the cell toolbar adds a validated link, the block editor inserts an emoji at the caret from the shared picker, the overlay sidebar picker paints above the sidebar and inserts at the remembered caret, the blog/news post and bulletin edit, undo/redo and save through the shared composition (a new unsaved post has no preview until it is saved; the saved post opens and closes its modal preview; the bulletin keeps its rail preview; the in-flight saving state is asserted on both the post header and bulletin footer; the save server action is fulfilled with a synthetic success so the real save path, toast and post-save navigation/close run without writing the shared database), the bulletin rich editor inserts an emoji at the remembered caret and undoes/redoes it by keyboard and shared toolbar, its unsaved draft is offered (not applied) after a reload, restores on **Restore them** and clears on explicit discard, and the bulletin's live issue preview renders all three marks from the serialized body
- `src/components/admin/content/__tests__/TableBlockEditor.test.tsx` — a cell keeps bold, italic and link through edit/save, supports the shared bold, italic, underline and link shortcuts, derives pressed state and link availability from the shared selection format, applies highlight, inline code and clear formatting through the shared toolbar and serializer, inserts an emoji from the shared picker, keeps the toolbar mounted while its search field has focus, moves between inline table cells with Tab/Shift+Tab while leaving the edges to normal focus order, and focuses the cell toolbar with F10
- `e2e/visual-editor-shell.spec.ts` — a table inserted from the library into the composer studio moves between adjacent row cells with Tab/Shift+Tab, focuses the cell toolbar with F10, leaves a final-cell Tab to browser focus order without adding text, and keeps bold, italic and a link through typing and two tab remounts; the mini preview renders all three with the neighbouring cell unchanged, and the latest autosave body parsed from the wire carries the same marks in the edited cell
- `src/lib/__tests__/block-definitions.test.ts` — every definition validates its own sample, rejects a malformed one, creates blank and sample content, renders its persisted HTML, and round-trips through parse/serialize
- `__tests__/BlockEditor.list.test.tsx` — stored list items render, the toolbar targets the selected item and records a `null`-intent step, highlight, inline code and clear formatting target that item, emoji insertion is a discrete `null`-intent step, link insert/update/remove changes only that item, Enter splits and focuses the new item, empty-item Backspace and exit remove the bullet, a foreign caret is refused, and cancel restores its selection
- `__tests__/BlockEditor.debounce.test.tsx` — **needs two blocks inside one window to fail**; keeps both edits, Enter's new paragraph survives, conversion carries just-typed words, one intent per burst, and the key is order-independent
- `__tests__/ContentImageInput.probe.test.tsx` — a typed URL is measured and re-emitted atomically; no probe for our own uploads, a half-typed URL, or a repeat; a failed probe changes nothing
- `__tests__/BlockEditor.reorder.test.tsx` — drag, keyboard reorder, and link prefill/update/removal/Ctrl+K insertion, cross-block refusal with its self-clearing inline reason, mixed-selection normalization, named-target refusal, focus and selection return after cancel, keyboard activation
- `src/lib/__tests__/rich-text-dom.test.ts` — prefill, wrap, in-place update, collapsed-caret insertion, mixed-selection normalization and its sanitizer round-trip, selected empty/icon/named-target preservation, content-bearing target refusal, multi-link removal, stale and foreign ranges, remembered selections
- `__tests__/BlockEditor.slash-menu.test.tsx` — opens and focuses; Arrow/Home/End; Enter and Tab accept with no mouse event; Escape and backdrop close; query narrowing; `aria-activedescendant`; the viewport-covering backdrop stays out of the tab order
- `__tests__/ContentEditor.autosave.test.tsx` — the autosave contract
- `__tests__/ContentEditor.undo.test.tsx` — undo grouping, whole-document restore
- `__tests__/ContentEditor.draft.test.tsx` — recovery offered, not applied
- `src/components/admin/editorial/__tests__/useEditorHistory.test.tsx` — coalescing, recovery as one step, reset and `recordOnlyNoted` mode
- `src/components/admin/editorial/__tests__/useDraftRecovery.test.tsx` — numeric and string scopes, inactive-scope preservation, offer/accept/discard/clear and delayed writes
- `src/components/editor/__tests__/EditorInlineToolbar.test.tsx` — roving focus, pointer/keyboard activation, Undo/Redo inherited from `EditorHistoryProvider`, and no-op link command boundary
- `src/components/editor/__tests__/EditorInlineRegion.test.tsx` — programmatic-edit announcements precede the DOM `input` event for toolbar commands and insertions
- `src/components/admin/civic/__tests__/CivicNewsletterEditorModal.history.test.tsx` — title/body undo-redo by keyboard, footer and shared toolbar; discrete emoji step at the remembered caret; recovery offered, restored, saved and discarded
- `src/components/visual-edit/__tests__/VisualComposerInspector.recovery.test.tsx` — shared toolbar/keyboard history with discrete emoji, composer recovery offered and restored through history, save/discard clears
- `src/components/visual-edit/__tests__/composer-inspector-model.test.ts` — pure inspector helpers: margin/padding cycle order and wrap, batch tab exclusion/filtering/fallback, removed-target count and case-insensitive anchor conflicts
- `src/components/visual-edit/__tests__/ComposerInspectorNotices.test.tsx` — live-preview status gate, recovery notice actions, singular/plural shortened-batch copy, batch scope chips and `+N more` remainder
- `src/components/visual-edit/__tests__/composer-inspector-panel-keyboard.test.ts` — panel-local Tab/Shift+Tab containment and Cmd/Ctrl+Enter apply with text-field refusal
- `src/components/visual-edit/__tests__/useComposerInspectorUi.test.tsx` — initial UI state and setters, initialMode sync, batch tab fallback/visibility and copied-style badge detection
- `src/components/visual-edit/__tests__/useComposerInspectorDraft.test.tsx` — clean/edited readiness, blocked writes, anchor-conflict flag, compiled vs batch classes and removed-target count
- `src/components/visual-edit/__tests__/useComposerInspectorActions.test.tsx` — single/batch apply, refusal and keep-open behavior, adopted draft targets, guarded shortcut refs, delete paths, style copy/paste, design JSON export/import, preset apply and design reset
- `src/components/visual-edit/__tests__/composer-style-updates.test.ts` — the shared style-update helpers: all eleven nested groups merge their patch while preserving siblings and references, absent optional `transform`, explicit `undefined` and empty patches, top-level scalar/group replacement, explicit named-group merges, absent listed groups, partial top-level replacement for unlisted groups, and no input mutation
- `src/components/visual-edit/__tests__/composer-style-updates-consumers.test.tsx` — every leaf composer studio, `PresetStudio`, `SectionPresetsStudio`, `BoxModelDiagram` and `VisualComposerInspector` consumer wires one immutable draft update and preserves untouched fields; margin and padding select updates with linked and unlinked sides, all eight box-model directional handlers with linked and unlinked sides, section template callback/merge/fallback branches, section and motion visibility/sticky/compiled-classes branches, section block flags toggled independently, inspector preset apply, valid object/blank/non-object/invalid JSON branches
- `src/components/visual-edit/__tests__/composer-style-transfer.test.ts` — the block-style transfer module: copied state callback, empty clipboard error, shared clipboard snapshot independence and contents, paste fresh top-level copy, reset to defaults with anchor preserved or empty and custom fields cleared, exact toast copy and update-before-toast order
- `src/components/visual-edit/__tests__/composer-design-json.test.ts` — the design JSON module: pretty export and draft update, missing-navigator, missing-clipboard and missing-writeText fallback, clipboard resolve/reject success and fallback toasts, missing/blank/whitespace draft errors, raw-string precedence and non-string draft fallback, malformed JSON error, silent non-object values, nine-group merge with margin/padding replacement and untouched siblings, empty-array handling, and update-before-toast order
- `src/components/visual-edit/__tests__/VisualComposerInspector.style-transfer.test.tsx` — inspector component flows: copy, reset and paste through header/footer with Code tab fields and paste-enabled state; export, import and re-export design JSON through the Code tab with clipboard copy, nine-group merge and unchanged defaults
- `src/lib/__tests__/editor-history.test.ts`, `draft-recovery.test.ts` — the two modules
- `src/lib/__tests__/content-image.test.ts` — the shared upload rule: raster allowlist, SVG refusal, size boundary, stored extension and unchanged `content`/`crm` error-copy profiles
- `src/lib/__tests__/content-media.test.ts` — upload rules, reference-safe delete
- `src/lib/__tests__/content-revisions.test.ts` — restore writes the revision hero **and** the revision publish date back
- `src/lib/__tests__/supabase-mock.ts` — the shared row-based builder every action test should use. Not a database: no joins, RLS or transactions. It models the *builder's* semantics, which is where a hand-rolled stub diverges from the API and either fails on correct code or passes on code that would 4xx
- `__tests__/ContentEditor.publish.test.tsx` — unsaved work goes out with the publish; a clean document still takes the status-only path
- `__tests__/ContentEditor.revisions.test.tsx` — row labels, the diff, confirm-only restore, cancel backs out
- `__tests__/ConfirmAction.test.tsx` — the shared destructive-action contract
- `__tests__/ContentEditor.preview.test.tsx` — modal opens with sanitized body, close button works
- `__tests__/ContentEditor.seo.test.tsx` — inputs render, preview shows them, save persists them
- `__tests__/ContentList.publish-state.test.tsx` — View only when live, no draft URL, Preview says why
- `src/lib/__tests__/content-links.test.ts` — the publish link rule: what counts as a site link, what is left alone, and what is reported
- `src/lib/__tests__/content-actions.test.ts`, `content-concurrency.test.ts` — the server rule: a published body with a dead link is refused by `saveContent` and by `setContentStatus`, a draft is unchecked, a self-link resolves, and only the literal override writes the broken body
- `src/lib/__tests__/visual-edit-edge-routes.test.ts` — the overlay's API forwards a literal `true` override and turns a string into no override
- `__tests__/ContentList.publish-state.test.tsx` — a refused list publish offers **Open page**, so the editor's link override is reachable
- `__tests__/ContentEditor.links.test.tsx` — the gate stops the write, names the page, resumes on **Publish anyway**, holds autosave, gates Cmd/Ctrl+S, and runs once for a double press
- `src/components/admin/editorial/__tests__/useLinkGate.test.tsx` — the shared gate: holds the write and names the link, writes at once when links resolve, fails open with a toast, runs once for a double press, drops a held write on clear
- `src/components/visual-edit/__tests__/visual-edit-link-gate.test.ts` — the overlay's pure policy: a draft publishes through the gate, Connect is always checked because it publishes the first row, taking a page down and a draft save do not, settings are checked when they publish
- `src/components/visual-edit/__tests__/visual-edit-gated-write.test.ts` — the shared execution path: busy returns before intent resolution, no intent clears and writes immediately, an intent requests the gate with both write paths, and an absent override passes through as undefined
- `src/components/visual-edit/__tests__/VisualEditOverlay.gated-writes.test.tsx` — the four overlay consumers: Connect, publication, page settings and Cmd+S save each run one check for a double press; page settings and Cmd+S save skip the check when the write is not live; the broken-link override paths are covered here for Cmd+S save and in `VisualEditOverlay.persistence.test.tsx` / `VisualEditOverlay.page-settings.test.tsx` for Connect, publication and page settings
- `src/components/visual-edit/__tests__/crm-mutation.test.ts` — the shared CRM mutation result path: success copy, computed success copy, audit warning order, before/after-toast callbacks, finally, server error, fallback error, thrown Error and non-Error rejection
- `src/components/visual-edit/__tests__/crm-panel-query.test.ts` — the CRMPanel query and segment rules: page size, segment summary copy and truncation, active-filter checks, manual versus applied-segment query args, JSON filter keys, and full-replacement segment application with combined multi-value message
- `src/components/visual-edit/__tests__/crm-contact-save-payload.test.ts` — the shared contact save payload: full field mapping, status/tags overrides, nullable district fallback and untouched null fields
- `src/components/visual-edit/__tests__/useCrmPanelDirectory.test.tsx` — the directory hook: reads and metadata lifecycle, loading and error branches, filter page resets, page-independent filter key, reset, segment apply/clear, `/` focus shortcut scoping, and CSV export success, truncation, warning and failure branches
- `src/components/visual-edit/__tests__/useCrmPanelContactDetail.test.tsx` — the contact-detail hook: task/timeline loads, 50-activity cap, filters, clipboard feedback timeout, delete/status/consent/tag mutations, note add/update payloads and state adoption, and error/fallback branches
- `src/components/visual-edit/__tests__/useCrmPanelBulk.test.tsx` — the bulk hook: filter-key selection clearing, empty-input guards, preflight begin/cancel/confirm for every field, fallback copy, bulk delete selection/contact clearing, and error/fallback branches
- `src/components/visual-edit/__tests__/CRMPanel.test.tsx` — the CRM panel's component flows keep action, copy and state wiring across filters, segments, CSV export, bulk preflight/actions, copy feedback, note add/update and the server-error branch for status, tags, consent, bulk status/consent/tag/district/delete, notes and contact deletion
- `src/components/visual-edit/__tests__/VisualEditOverlay.persistence.test.tsx`, `VisualEditOverlay.page-settings.test.tsx` — a page with no row and a dead link: Connect and a page-settings publish both run the check, hold the write, and **Publish anyway** writes the row
- `src/components/admin/civic/__tests__/CivicNewsletterEditorModal.links.test.tsx` — a live bulletin save is held and named, **Save anyway** writes it, a scheduled bulletin is checked too, PDF-only and Archive-only destinations are checked independently, and a double submit runs once
- `e2e/link-gate.spec.ts` — the banner in a real browser: a bulletin save with a dead link, plus the content editor's Publish and the overlay's publish toggle behind the opt-in page write; **Publish anyway** is the only path that writes, because the server refuses the unchecked body
- `src/lib/__tests__/image-size.test.ts` — header parsing against **real encodings** (fixtures produced with `sips` / `cwebp`, expected values taken from the OS decoder, so a hand-written header cannot agree with a mistaken idea of the format), plus the marker walk and the WebP container's rejection paths
- `src/lib/__tests__/blocks.test.ts` — the sanitizer-parity property, and that an image's measured dimensions survive sanitize and parse back
- `src/lib/__tests__/content-concurrency.test.ts` — the `updated_at` precondition: refuses without writing, returns the version the trigger wrote, three consecutive saves all succeed, and a null claim uses `.is()`
- `src/lib/__tests__/content-media.test.ts` — upload rules, reference-safe delete. Row-based, so the **query** is under test: mutating the reference check's column, or removing its filter, fails here

## Known limitations

- **No embed block.** `sanitizeWPContent` strips iframes and oEmbed markup, so
  offering one would be a control that does nothing. Add the sanitizer support
  and the block together, or not at all.
- **Undo does not survive a reload.** The stack is in memory. `content_revisions`
  covers a bad publish (BEFORE UPDATE, so the pre-image) and the local draft
  covers an unsaved crash, but there is no per-session undo across a page load.
- **A missing `[slug]` returns HTTP 200 with `noindex`.** Under PPR the response
  commits before `notFound()` can change the status. The status code is still
  wrong for crawlers, but the editor-facing consequence is fixed: a draft row no
  longer links to a URL that cannot resolve, so an author is told which state
  they are in rather than discovering it by clicking.
- **Scrollable regions have to be told to be focusable, and that is easy to
  forget.** An `overflow-x-auto` container stopped being focusable by default in
  Chrome and Firefox, so one without `tabIndex={0}` cannot be scrolled by a
  keyboard user at all. The directory table and the table block are both
  `<section aria-label="…" tabIndex={0}>` now, per the WAI-ARIA Scrollable
  Region pattern. Biome's `noNoninteractiveTabindex` does not model the pattern;
  it is suppressed per element with the reason, not for the file, because
  `BlockEditor` has thirty blocks and a file-scope suppression would hide a real
  regression on any of them.
- **A large broadcast's progress view gives up after a bounded number of polls.**
  The CRM composer's poll is derived from the recipient ceiling rather than a
  fixed count, then stops and says the *view* has stopped updating. That is a
  statement about the tab, not the send; **Resume updates** starts a fresh read
  loop without reloading the page or re-dispatching the campaign. See
  [`crm-operations.md`](./crm-operations.md) § Recovery.
