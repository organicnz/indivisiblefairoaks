# The editorial editor family

> The shared plain-text and email editor behind news summaries, ICE public
> summaries, civic copy and CRM email. The same `Editor.Document` boundary now
> backs the page, post and newsletter full-issue block editors; see
> [`content-editor.md`](./content-editor.md) for that model.

Issue [#210](https://github.com/indivisiblefairoaks/indivisiblefairoaks/issues/210)
asked for one componentized editorial family instead of a textarea copied onto
every surface. This documents the plain/email family and emoji picker, plus the
block document and inline-region boundaries now shared with the block surface;
the server schemas measure the same thing as the UI.

## Shape

| Piece | File | Job |
|---|---|---|
| Compound API | `src/components/editor/index.ts` | `Editor.Root`, `Document`, `InlineRegion`, `InlineToolbar`, `LinkDialog`, `Content`, `Toolbar`, `Field`, `Consumer`, `EmojiPicker` |
| Document | `src/components/editor/EditorDocument.tsx` | Block-list ownership, order, parse/serialize and `replaceHtml` for external replacement |
| Inline region | `src/components/editor/EditorInlineRegion.tsx` | Active contentEditable, remembered range, focus, inline command application and the shared selection `format` state from `useSelectionFormat`; no `value`/`onChange` |
| Selection format | `src/components/editor/useSelectionFormat.ts` | The one hook that subscribes to document `selectionchange` and each surface's gesture signals, reads `readSelectionFormat` and returns the equality-guarded inline `format`; consumed by `useInlineRegion`, the composer's `RichTextToolbar` and `EditorTableCell` |
| Inline format actions | `src/components/editor/useInlineFormatController.ts` | One controller for the composer toolbar and table cells: derives registry surface state, applies inline commands, routes link commands through the shared dialog with captured-range validation and cancel restore, inserts emoji at the captured editor, commits with the programmatic-edit intent and refreshes the surface format |
| ContentEditable binding | `src/components/editor/useContentEditableBinding.ts` | One DOM binding for the composer rich-text editor and table cells: external value sync, selection memory on focus/gestures/blur, link-click and drop suppression, the shared paste pipeline, Cmd/Ctrl format shortcut dispatch and Enter/Backspace/Tab hooks. Table cells add Tab and Shift+Tab between adjacent cells without skipping interleaved table controls, and F10 to focus the active cell toolbar |
| Link dialog | `src/components/editor/EditorLinkDialog.tsx` | The rich link controller and its block/inline/modal presentations; validates through `trusted-links.ts`, and takes quick routes from the caller rather than owning site navigation |
| Root/context | `src/components/editor/EditorRoot.tsx` | Grapheme limit, refusal, caret/selection preservation, insertion, replacement |
| Single line | `src/components/editor/EditorField.tsx` | The same contract for an `<input>` (email subjects) |
| Status | `src/components/editor/EditorStatus.tsx` | The one count markup (Toolbar, Field, summary header) and limit notice (EditorContent, Field) |
| Toolbar | `src/components/editor/EditorToolbar.tsx` | One authority for which actions the plain/email mode exposes |
| Rich toolbar | `src/components/editor/EditorInlineToolbar.tsx` | The one command vocabulary, button set, grouping, active state and roving focus for rich text; `pill`, `panel` and `block` variants |
| Command registry | `src/components/editor/inline-command-types.ts`, `inline-command-registry.ts`, `inline-command-capabilities.ts`, `inline-command-apply.ts` (public barrel: `inline-commands.ts`) | One typed command-id registry and its derived queries shared by the block toolbar, overlay, composer, table cells and slash menu. `inline-command-types.ts` owns the surface and capability vocabulary; `inline-command-registry.ts` owns the command table; `inline-command-capabilities.ts` derives per-surface placement, link/unlink/editLink ownership, toggle behavior, labels, available and pressed commands, the slash block list and `routeEditorCommand`; `inline-command-apply.ts` owns the DOM apply path. Keeps inline `code` distinct from slash `codeBlock`, refuses block ids in the region, routes inline ids to Range work and block ids to conversion, and re-exports the same public API through `inline-commands.ts`. |
| Picker | `src/components/editor/EditorEmojiPicker.tsx` | Search, categories, recents, keyboard/focus behavior, fixed-position portal |
| Catalogue | `src/lib/editor/emoji.ts` | Curated local dataset, search, device-local recents |
| Measurement | `src/lib/editor/graphemes.ts` | UAX #29 counting shared by client and server |
| Clipboard | `src/lib/blocks/paste.ts` | One clipboard-to-block or clipboard-to-inline conversion; the block editor, the visual composer and the in-page overlay's inline edit all call it |

`Editor.Root` is a controlled component: the parent owns the value and receives
the next value through `onChange`. `Editor.Content` is the only plain/email
textarea. It deliberately has no `maxLength`; the browser's counter is UTF-16
and would split a family emoji, flag or skin-tone sequence.

## The contract

### Refuse, never truncate

An over-limit edit is refused and announced with `role="status"`. Truncating a
middle insertion would keep the new character and silently delete the last
existing one. A value that is already over the limit (legacy data) can still be
reduced, because refusal must not trap an author in a row they cannot repair.

The count is `countPersistedGraphemes`, which trims exactly as the server
schemas trim. Trailing whitespace therefore does not spend the budget.

### Caret and selection survive

The selection is captured on keydown/select/click/paste, before the browser
moves it. A refused edit restores that selection in a microtask, after React
puts the controlled value back. Toolbar triggers use `onMouseDown` +
`preventDefault` so opening the picker does not steal the textarea's selection;
insertion uses the preserved range and returns focus to the textarea with the
caret after the inserted grapheme.

### Generated copy and tidy use the same rules

`Editor.Consumer` exposes the root's `replace(next)` to an action rendered
inside the editor. `NewsSummaryField` uses it for generated copy and for
“Tidy spacing”; neither path calls the parent setter directly. A generated
value over the limit is refused with the same notice as typing, and an accepted
replacement drops the caret captured from the old value. That invalidation does
not depend on a `noticeKey` change. Generated copy also gets its own undo step
in `ContentEditor`: the post-accept callback resets the edit intent after the
root has committed the value, so it does not coalesce with preceding typing.

### One toolbar authority

`Editor.InlineToolbar` owns the rich formatting presentation in one place. The
admin block toolbar, the composer's rich-text strip, table cells and the
in-page overlay's formatting pill all render it; the block surface supplies its
Ctrl-key titles, typographic marks and shared block link dialog. Command
availability and pressed state come from the registry's per-command capability
metadata in `inline-command-registry.ts`. Each entry declares its toggle behavior,
inactive label, link ownership, alias and a placement for every inline surface
(`block`, `overlay`, `composer`, `table`): the shared toolbar renders the mark,
highlight and clear commands everywhere, only the overlay toolbar offers block
conversions (`h2`, `h3`, `paragraph`, lists), the block surface exposes its
dedicated link control, and the dialog surfaces show `link` always plus
`unlink` only while the selection is linked. Link ownership is consumed at
runtime: `link` is owned by the `block-dialog` control on the block surface
(which opens the shared dialog's block presentation) and by the `dialog` on
the overlay, composer and table; `unlink` is owned by the `block-dialog` on
the block surface and by the `range` engine on the other three surfaces.
`editLink` is `aliasOf` `link` on every surface, so it has no second button:
its label becomes **Edit link** and it inherits the link command's owner,
giving the active link toggle/dialog its label and routing. `inlineCommandsForSurface`,
`activeInlineCommandsForSurface`, `inlineCommandSurfacePlacement` and
`inlineLinkCommandOwner` are the single derivations the surfaces call; no
surface keeps its own formatting, link or active-state filter.

The same `SelectionFormat` drives every toolbar: `useSelectionFormat` in
`src/components/editor/useSelectionFormat.ts` is the one owner of reading it.
It subscribes to document `selectionchange` and the gesture signals each
surface needs (element focus/keyup/mouseup/input for the overlay and table
cells, capture-phase document mouseup/keyup/input for the composer, and root
handlers calling `refresh` for the block region), calls `readSelectionFormat`
in `src/lib/rich-text-format.ts`, and returns the equality-guarded format.
`useInlineRegion` exposes that state as `format` for the block toolbar and
overlay; the composer toolbar and table cells consume the same hook, so no
surface keeps its own event subscription or format state. A toggleable command
renders pressed styling, `aria-pressed` and its active accessible label from
`activeInlineCommandsForSurface`, so the same selection cannot show different
pressed state on different surfaces; a command that is a no-op at a collapsed
caret, such as highlight, is not reported active there.

The same toolbar mounts the shared emoji picker when a surface passes
`onInsertEmoji`: the block editor (paragraphs, headings, quotes, callouts,
lists and table cells), the composer's rich-text blocks and lists, and the
in-page overlay all get it from one implementation. Selecting an emoji inserts
literal text at the selection the author made before the picker's search field
took focus. `Editor.InlineRegion.insertText` owns that insertion for the block
editor and the overlay (remembered range, foreign-selection refusal and the
`input` event the DOM-to-model bridge needs); the composer captures its target
editor when the picker opens so a list toolbar inserts into the active item,
not the first one. The table cell keeps its toolbar mounted while the
portalled picker has focus, because searching in the picker is still an edit in
that cell. The same toolbar renders Undo/Redo from `Editor.HistoryProvider`
whenever its surface supplies a history stack; programmatic insertions and
format commands announce themselves through `editor-events` so they stay
discrete from a typing burst, and opening the picker or running a command
flushes pending typing first. The same events let the block document cancel an
uncommitted debounce burst on undo and clear pending edits before a restore.
The shared `useEditorHistoryShortcuts` hook owns Cmd/Ctrl+Z, Shift+Z, Y and
optional S across the block document, bulletin modal and composer. The shared
`formatShortcutCommand` rule owns Cmd/Ctrl+B, I, U and K for every rich
surface: the block editor and list items apply marks through
`Editor.InlineRegion`, table cells and the composer route the chord through
the shared command dispatcher, and the in-page overlay calls the same rule.
Every rich surface supports all four commands now. Alt, Shift and
IME-composition chords are left to the browser; formatting is a discrete undo
step, not native `<b>`/`<i>` editing. The `EDITOR_FORMAT_SHORTCUTS` table is
also the one source for toolbar titles and `aria-keyshortcuts`.

The inline commands themselves are also one deterministic engine.
`src/lib/rich-text-format.ts` reads the selection's active marks (including a
selected range inside `<mark>`, so highlight reports pressed state; a caret is
not reported active because highlight is a selected-range mark) and applies
`strong`, `em`, `u`, `s`, `code`, highlight and clear formatting by Range;
`src/lib/rich-text-dom.ts` owns the range-based unlink path. `Editor.InlineRegion`,
the composer and table cells call them through `applyInlineFormatCommand`, and
no editor command uses `document.execCommand`. `src/components/editor/inline-command-types.ts` owns the surface and capability vocabulary, `inline-command-registry.ts` owns the one typed command-id table, and `inline-command-capabilities.ts` owns the derived queries, slash block list and router; `inline-command-apply.ts` owns the DOM apply path and `inline-commands.ts` is the public barrel. Each registry entry carries its per-surface capability metadata
(placement, link ownership, alias, toggle flag and label), the slash block
list and `isInlineFormatCommand` set are derived from it, `isBlockCommand`
refuses every block id in the region, and `routeEditorCommand` sends inline ids
to the range engine and block ids to model conversion. The four inline surfaces
call `inlineCommandsForSurface` and `activeInlineCommandsForSurface` (or
`inlineSurfaceState`) and route link-family commands through
`inlineLinkCommandOwner` instead of filtering command lists or hand-checking
link ids themselves. A
boundary split that nests formatting is pruned so missing tags never survive as
empty wrappers. `<mark>` is part of the shared inline allowlist, so a
highlight survives save and reloads as the same stored inline HTML; its surface
styling covers `.site-copy`, `.compose-canvas`, `.cw-editor-canvas`,
`.cw-inline-editor`, `.cw-inline-preview` and `.visual-inline-active`, and
`applyInlineHighlight` splits marks at selection
boundaries so a partial selection inside `<mark>Hello</mark>` leaves the
surrounding text marked. Block-type commands (`h2`, `h3`, `paragraph`, lists,
quote, callout, divider, `codeBlock`) are refused by the region: the in-page
overlay routes them through `useVisualEditInlineConversion`, which reads the
live block through the shared `readLiveInlineBlock` helper in
`visual-edit-overlay-helpers.ts` (the same reader used by
`useInlineEditCommit`), folds any live inline typing into the block model,
converts with `convertBlock`, closes the inline session, persists through the
shared acknowledged write path and rolls back on failure. A Range mutation does
not fire `input`, so the region dispatches one so the block editor's
DOM-to-model bridge commits the format change.

`Editor.Toolbar` takes `features` and remains the plain/email toolbar. A mode
only renders the actions it declares: for example the ICE public summary
declares `emoji` and `count`, while a news summary declares `emoji`. An email
subject does not invent a second button for the same picker. Neither toolbar
renders a formatting control the surface cannot serialize.

### Email stays plain text

`variant="email"` marks the semantic surface, but it does not turn HTML into the
value. Direct outreach and CRM campaign broadcast bodies remain plain text (with
blank lines as paragraphs, as before); the same picker inserts a Unicode glyph
into that text. The broadcast body still runs through `parseBodyToBlocks` after
every accepted edit.

The civic newsletter issue body is different: it is authored in the shared block
document editor and rendered by `src/lib/blocks/renderer.ts` for public web and
plain-text email. `buildBulletinBroadcast` uses that renderer's email text projection,
so every block type reaches the delivered bulletin copy from its one definition;
its PDF and archive lines use the reader-facing destinations from
`src/lib/newsletter-reader-files.ts`, and the CRM broadcast sender still wraps
that plain text in the brand shell.

### Emoji is local, small and honest

The dataset is curated in `src/lib/editor/emoji.ts`; there is no new emoji
dataset dependency, no shortcode expansion and no skin-tone variant UI. The names
and keywords are ours, so there is no third-party Unicode table to license or
pin. Recents are stored in `localStorage` under `if-editor-emoji-recents-v1`,
capped at eight, and storage faults are swallowed: recents are a convenience,
never data.

The picker is a dialog with a search field, category tabs, arrow-key navigation,
Escape-to-close and focus return. Tab is trapped inside the open panel. It is
usable without a mouse, which is the minimum for a toolbar action.

The panel is portalled to `document.body` and positioned `fixed` against the
trigger's viewport rect. That is deliberate: civic and direct-email forms put
the trigger inside `overflow-y-auto` and `overflow-hidden` dialog content, where
an absolutely positioned panel is clipped at the form edge. Opening above the
trigger when there is not enough room below keeps it visible near the bottom of
a dialog. The portalled node is registered as a branch of Radix's dialog focus
scope and dismissable layer, so the modal neither reclaims focus from the search
field nor treats choosing an emoji as an outside click. The panel also sets
`pointer-events: auto`: a modal Radix dialog disables pointer events on `body`
outside its layer, and an inherited `none` would make the visible panel inert.

Its layer is one constant, `EDITOR_EMOJI_PICKER_Z_INDEX = 10040`, above every
editor host: the row studio dialog (`10021`), the composer top bar (`10030`), the
composer and row sidebars (`10010`) and the overlay sidebar (`9998`). A picker
opened from any of those surfaces must paint and hit-test above its host, not
just exist in the DOM.

## Migrated surfaces

| Surface | Field | Limit |
|---|---|---|
| `NewsSummaryField` (news, civic bulletins, excerpts) | summary | 400 graphemes (server schema unchanged); the header shows the root count; generated and tidy actions commit through the root |
| `NewsletterReaderFields` | full issue body | 100,000 graphemes; builds the `EditorDocumentField` config that `EditorComposition` mounts over `BlockDocumentEditor`; a legacy plain-text row opens as paragraph blocks, and the measured count blocks save above the server ceiling |
| `IceReportModeration` | public summary | 30–400 graphemes; counts and enforces the same stripped text the server validates |
| `ContentSeoFields` | SEO meta description | 200-grapheme ceiling with the existing 155 warning; the meta title stays native |
| `NewsletterLinkField` | PDF and archive URLs | inline error from the same schema that blocks both the bulletin save and the test send; the field is marked invalid until the URL is absolute HTTP(S) |
| `ContentExcerptField` | card summary generated action | the generated text is committed through the root, so an over-limit candidate is refused |
| `ComposerBlockForm` | email text, quote, callout | no limit; email variant; block updates preserved |
| `CivicEventEditorModal` | description/agenda | no limit; shared picker |
| `CivicLinkEditorModal` | description | no limit; shared picker |
| `CRMContactEmailTab` | subject + body | no limit; email variant |
| `BroadcastMessageEditor` | subject + body | no limit; email variant, block parse preserved |
| Block document (pages, posts, news, bulletins) | text, heading, quote, callout, list items, table cells | rich HTML; shared picker through `Editor.InlineToolbar`; inserts at the remembered caret |
| Visual composer rich text | paragraph, heading, quote, callout, list items, table cells | rich HTML; same picker and target capture for lists; table cells use the shared cell editor |
| In-page overlay inline edit | selected page element | live DOM; same picker, remembered selection on the element |

`CivicNewsletterEditorModal` inherits the summary migration through
`NewsSummaryField`, and its full issue uses the shared block document field:
`newsletterDocumentFieldProps` supplies the field config, which
`EditorComposition` mounts through `EditorDocumentField`. It mounts the same
`EditorComposition` as the blog/news post `ContentEditor`: that composition owns
the workspace shell, action bar, alert stack, history scope, document field
mount and preview controller. The bulletin supplies `preview.mode: 'rail'` so
the archive card stays in the workspace rail; a saved post supplies
`preview.mode: 'dialog'`, while a new unsaved post supplies `preview: null`.
`EditorActionBar` derives its status readout, save spinner/lock and history lock
from one `EditorActionActivity` state (`idle`, `saving`, `working`) built by the
shared `editorActionBarState` helper, so the bulletin footer and content header
cannot pass contradictory flags. A stored plain-text issue is converted to paragraph
blocks on open (blank lines separate blocks, single newlines become `<br>`) and
still renders paragraph by paragraph on the public reader. The server contracts in
`src/lib/ice-report-intake.ts` and `src/lib/newsletters.ts` now use grapheme
counts for the public summary and full issue body, so a client and the server
cannot disagree about the same family emoji. The CRM bulletin send path uses the
same grapheme check before dispatch. Page titles, the SEO title and the public
`IceReportForm` stay native: issue #210 excludes metadata and inbound
constituent input from the editorial family.

## Deliberately not in this slice

- **The rest of the block editor.** `Editor.Document` owns the live `Block[]`,
  its order and the sanitized-HTML boundary; `Editor.InlineRegion` owns the
  inline half: which contentEditable is active, the range a toolbar, link
  dialog or slash dialog must restore, focus return and command application.
  It covers textual blocks and list items. `ContentEditor` composes
  both and keeps only the persisted `body` snapshot for autosave, undo and
  revisions. The in-page visual overlay uses the same `useInlineRegion`
  controller over its existing page element. `Editor.LinkDialog` owns the
  shared rich link controller and its block, inline and modal presentations, so
  the block editor, composer, table and overlay cannot validate or restore
  focus differently. The block link popover is gone: the block toolbar opens
  the shared dialog's block presentation, and a wiring guard pins that route
  while forbidding a second link URL field or validator in the block adapters.
  List items now render the same inline toolbar
  as textual blocks; its
  link action uses the block's region and writes back the changed item. The
  block toolbar and the overlay pill both render `Editor.InlineToolbar`, now
  including the shared emoji picker and pressed-state derivation from the
  shared selection format; their link controls both open the shared dialog,
  in its block presentation on the block toolbar and its modal presentation on
  the overlay pill. Both consume the same link ownership and active-toggle
  metadata as the composer and table cells.
- **Shortcodes, skin tones, custom emoji and uploads.** These need a product
  choice (Erin / #193), not another local table.
- **Browser-level admin verification.** The seeded Playwright suites
  (`e2e/auth.setup.ts`, `e2e/admin-authenticated.spec.ts`) are the browser gate;
  the focused component and schema tests here are not a substitute for them.

## Rollback

The migration is admin-only. To roll one surface back, restore its previous
plain `<textarea>`/`<input>`; the server schema remains grapheme-aware and will
continue to accept the same text. No data migration, new table or new
credential is involved.

## Tests

- `src/lib/blocks/__tests__/paste.test.ts` — clipboard HTML to blocks and to
  one inline run: paragraph splitting, a Google Docs wrapper, heading
  clamping, lists, quote/code/divider/image/table mapping, an inline image
  split out of a paragraph, script/style and attribute removal, the
  trusted-link rule with and without links, a nested list's item separators,
  plain-text fallback, empty input, the table row/column caps and the 100-block
  cap.
- `src/components/admin/content/__tests__/BlockEditor.paste.test.tsx` — the
  block editor's DOM path: a multi-block paste splits at the caret and focuses
  the last block, a selection is replaced rather than resurrected, one
  paragraph stays inline with its marks, a heading and a list item flatten, a
  script and an untrusted destination are dropped, a paste inside a heading's
  link does not nest a second anchor, an inline image becomes an image block,
  a paste ending in a divider focuses a new paragraph, and blank-line plain
  text splits.
- `src/components/editor/__tests__/useInlineFormatController.test.tsx` — the
  shared controller derives registry commands and pressed state for the
  composer and table surfaces, applies inline commands with null intent,
  validates/inserts/cancels links through the shared dialog, keeps the
  composer refusal open and closes the table dialog when the editor
  disconnects, and inserts emoji into the editor captured when the picker
  opened.
- `src/components/editor/__tests__/useContentEditableBinding.test.tsx` —
  the shared DOM binding renders the editable contract, syncs only external
  value changes, keeps each surface's stored-to-DOM and DOM-to-stored boundary,
  remembers selection across focus and gestures, suppresses link clicks and
  drops, pastes through the shared allowlist with one-line collapse, dispatches
  the shared format shortcuts, and routes Enter, Backspace and Tab to surface
  hooks.
- `src/components/editor/__tests__/content-editable-binding-wiring.test.ts` —
  guard that the composer rich-text editor and table cell both consume the
  shared `contentEditable` binding with no local paste, selection-memory,
  shortcut or drop/link-click copy.
- `src/components/editor/__tests__/table-cell-navigation.test.ts` — table-cell
  `Tab` and `Shift+Tab` move between adjacent cells in DOM reading order, ignore
  the current cell toolbar, refuse to jump across another keyboard control,
  place the caret at the end and return false at the edges or without a scope.
- `src/components/editor/__tests__/inline-format-controller-wiring.test.ts` —
  guard that the composer rich-text toolbar and table cell consume the shared
  controller without local link, emoji or command wiring, and that the
  composer rich-text toolbar, editable, and list/block modules stay separated.
- `src/components/visual-edit/__tests__/RichTextEditor.test.tsx` — the visual
  composer's paste path: formatting survives, an untrusted destination does
  not, and a paste inside an existing link does not nest a second anchor; the
  shared emoji picker inserts at the caret and into the active list item.
  Highlight reports pressed state for a selected mark range, not a caret, and
  toggles off; strikethrough, inline code, highlight and clear formatting route
  through the shared dispatcher.
- `src/components/visual-edit/__tests__/VisualEditOverlay.inline-text.test.tsx`
  — the in-page overlay's DOM paste: a multi-block clipboard becomes safe
  inline runs with no nested block markup, script/style/class attributes are
  dropped, a trusted link survives while an untrusted and a `javascript:`
  destination become words, the saved body keeps that shape, a code block
  takes literal text with no inline tags, a paste inside an existing link adds
  no second anchor whether the session starts on the link or on its paragraph,
  closing the edit removes the paste rule, and the shared emoji picker inserts
  at the remembered inline caret and updates the word count. It also proves
  highlight persistence through the real overlay save path: the saved row
  reopens the overlay with the mark intact, reloads through parse/serialize and
  renders `<mark>` inside the public reader's `.site-copy`, and removing
  highlight from a partial selection inside an existing mark keeps the
  surrounding marks through save and reload; slash `codeBlock` converts while
  inline `code` stays inline.
- `src/components/editor/__tests__/Editor.test.tsx` — selection and toolbar-first
  insertion, refusal/caret, transactional emoji refusal at the limit, picker
  search/Escape/Tab trap/outside click, the picker layer above editor chrome,
  external replacement without a notice key, single-line picker and grapheme
  ceiling, measured (markup-stripped) values.
- `src/components/editor/__tests__/EditorDocument.test.tsx` — initial block
  composition, ordering and serialization with undo intent, external `replaceHtml`
  without a spurious edit, and the transient-document boundary.
- `src/components/editor/__tests__/EditorInlineToolbar.test.tsx` — the shared
  rich shell's one-tab-stop roving focus, pill keyboard activation, the block
  variant's pointer activation and caller-supplied title, the emoji picker
  mounting when supported, and the link command's deliberate no-op without a
  dialog.
- `src/components/editor/__tests__/RovingToolbar.test.tsx` — one tab stop,
  Arrow/Home/End movement and disabled-control skipping.
- `src/components/admin/content/__tests__/InlineToolbar.test.tsx` — the admin
  block wrapper renders the shared shell, keeps its Ctrl-key titles, runs a
  format command by pointer and keyboard, exposes every registry-derived inline
  mark and clear command, reaches its shared block link dialog, and forwards the
  chosen emoji from the shared picker.
- `src/components/editor/__tests__/EditorInlineRegion.test.tsx` — command
  application to the remembered range after the toolbar takes focus, refusal of
  a foreign selection (including after the region has remembered a range),
  literal-text insertion at the remembered caret with its `input` event and
  refusal of another editable or ordinary page-text selection, range
  capture/restore, active-editable targeting, the external in-page adapter with
  its remembered range and link-command boundary, selection-scoped partial
  clear/bold/highlight inside formatting runs, partial clear inside nested marks
  and emphasis without empty wrappers, the shared selection format and its
  caret/command updates, and the shared contentEditable contract.
- `src/components/editor/__tests__/useSelectionFormat.test.tsx` — the shared
  hook reads the format on mount, follows document `selectionchange` with
  structural equality, observes document and element gestures, honors the
  `shouldSync` gate while explicit `refresh` bypasses it, clears foreign
  editables when configured, keeps caret highlight inactive, and removes every
  listener on disable and unmount.
- `src/components/editor/__tests__/selection-format-wiring.test.ts` — source
  guard that the hook owns `selectionchange`/`readSelectionFormat` and the block
  region, composer toolbar and table cell all consume it without their own
  format state or `selectionchange` listener.
- `src/components/editor/__tests__/inline-commands.test.ts` — the one typed
  registry exposes per-command surface placement, link ownership, alias, toggle
  and label metadata, resolves link ownership through the alias, derives each
  surface's available commands from it, derives identical pressed state for the
  same selection across all four surfaces, keeps inline `code` distinct from
  slash `codeBlock`, routes every block id only to conversion, and routes
  toolbar ids by kind.
- `src/components/editor/__tests__/inline-command-registry.test.ts` — the registry
  keeps one unique entry per command id, keeps inline `code` and slash-only
  `codeBlock` distinct, derives slash-only block commands without a toolbar
  flag, keeps those commands off every surface, and owns link ownership and the
  `editLink` alias.
- `src/components/editor/__tests__/inline-command-capabilities.test.ts` — the
  capability queries answer metadata, aliases, ownership, placement, surface
  command lists, pressed state, slash lookup, format membership and inline/block
  routing directly from the registry.
- `src/components/editor/__tests__/inline-command-apply.test.ts` — the DOM apply
  module applies tag marks, highlight and clear to an explicit editable, falls
  back to the editable owning the current selection, refuses link and block
  commands, and returns false when no editable owns the selection.
- `src/components/editor/__tests__/highlight-surfaces.test.ts` — source guard
  proving the stored `<mark>` rule covers reader, `.compose-canvas`, admin
  editor, inline editor, composer preview and live overlay surfaces, and that
  the shared inline editors and preview carry their mark context classes.
- `src/components/editor/__tests__/EditorLinkDialog.test.tsx` — inline refusal
  stays open, modal trimming/confirm, caller-supplied quick routes, shared
  cancel/Escape path, and the block presentation's validation, Apply/Enter,
  Remove link and Escape cancel.
- `src/components/admin/content/__tests__/BlockEditor.list.test.tsx` — stored
  list items render, the list toolbar targets the selected item, highlight,
  inline code and clear formatting target that item, link insert/update/remove
  changes only that item, Enter splits and focuses the new item, empty-item
  Backspace and exit remove the bullet, and cancel restores the item selection.
- `e2e/visual-editor-shell.spec.ts` — the overlay sidebar picker paints above
the sidebar, inserts an emoji at the remembered caret and cancels with Escape
without saving the draft.
- `src/components/admin/civic/__tests__/CivicEventEditorModal.test.tsx` — the
  picker is portalled outside the clipping form and dialog, computes
  `pointer-events: auto` while the modal body is `none`, is focused on its search
  field, anchors fixed above a low trigger, inserts the chosen emoji and returns
  focus to the description, choosing an emoji does not dismiss the dialog, and
  Escape closes only the picker and never calls the parent dialog's `onClose`.
- `src/components/admin/civic/__tests__/CivicLinkEditorModal.test.tsx` — the
  link dialog's scrolling content proves the same portal escape, fixed anchor,
  pointer-events override, insertion and focus return.
- `src/components/admin/crm/__tests__/CRMContactEmailTab.test.tsx` — the direct
  email picker escapes a clipping form, anchors fixed, and Enter in its search
  does not submit the email form.
- `src/components/admin/news/__tests__/NewsSummaryField.test.tsx` — the summary
  invariants through the shared root, plus over-limit generated copy refusal and
  stale-caret invalidation when generated text or tidy replaces the value.
- `src/components/admin/__tests__/IceReportModeration.test.tsx` — the displayed
  count and the enforced limit both use `stripReportHtml`; a raw markup draft
  shows the stripped count, 400 visible characters inside markup are accepted,
  and a 401st visible character is refused.
- `src/lib/editor/__tests__/emoji.test.ts` — catalogue integrity, search,
  bounded recents, corrupt storage.
- `src/lib/__tests__/editorial-body.test.ts` — block detection, plain-text
  reduction for email, entity decoding, and script/style removal.
- `src/components/editorial/__tests__/EditorialBody.test.tsx` — block HTML
  through the sanitized reader, legacy plain text as paragraphs, and the
  visual-edit root marker.
- `src/components/admin/editorial/__tests__/BlockDocumentEditor.test.tsx` — the
  shared document wrapper, caller-owned accessible name, serialized edits and
  external replacement.
- `src/components/admin/news/__tests__/NewsletterReaderFields.test.tsx` — the
  bulletin's field config opens the full issue in the shared document field and
  block editor, and its reader fields keep both optional links beside the
  composition-mounted field slot.
- `src/components/admin/editorial/__tests__/EditorComposition.test.tsx` — the
  shared action bar derives history, save status and save locks from one
  activity state; the alert stack reports errors, recovery and retry; the
  composition owns dialog/rail preview state and scopes history to the document
  column.
- `src/lib/__tests__/newsletters.test.ts` and
  `src/lib/__tests__/ice-report-intake.test.ts` — grapheme limits on the server
  contracts, plus block HTML round-tripping.
- `src/components/admin/content/__tests__/ContentEditor.seo.test.tsx` — the SEO
  description still renders, previews and saves through the shared root; the
  title remains the native metadata input.
- `src/components/admin/content/__tests__/ContentEditor.undo.test.tsx` — generated
  excerpt copy is recorded as its own undo step rather than coalesced with
  typing.
