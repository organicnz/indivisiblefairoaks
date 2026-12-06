# The editorial editor family

> The shared plain-text and email editor behind news summaries, bulletin bodies,
> ICE public summaries, civic copy and CRM email. The rich block editor remains
> separate; see [`content-editor.md`](./content-editor.md) for that model.

Issue [#210](https://github.com/indivisiblefairoaks/indivisiblefairoaks/issues/210)
asked for one componentized editorial family instead of a textarea copied onto
every surface. This is the first shipping slice: the plain/email family and one
emoji picker, with the server schemas measuring the same thing as the UI.

## Shape

| Piece | File | Job |
|---|---|---|
| Compound API | `src/components/editor/index.ts` | `Editor.Root`, `Content`, `Toolbar`, `Field`, `EmojiPicker` |
| Root/context | `src/components/editor/EditorRoot.tsx` | Grapheme limit, refusal, caret/selection preservation, insertion |
| Single line | `src/components/editor/EditorField.tsx` | The same contract for an `<input>` (email subjects) |
| Toolbar | `src/components/editor/EditorToolbar.tsx` | One authority for which actions a mode exposes |
| Picker | `src/components/editor/EditorEmojiPicker.tsx` | Search, categories, recents, keyboard/focus behavior |
| Catalogue | `src/lib/editor/emoji.ts` | Curated local dataset, search, device-local recents |
| Measurement | `src/lib/editor/graphemes.ts` | UAX #29 counting shared by client and server |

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

### One toolbar authority

`Editor.Toolbar` takes `features`. A mode only renders the actions it declares;
plain prose currently declares `emoji` and `count`. An email subject does not
invent a second button for the same picker. The toolbar never renders a
formatting control the surface cannot serialize.

### Email stays plain text

`variant="email"` marks the semantic surface, but it does not turn HTML into the
value. Direct outreach and broadcast bodies remain plain text (with blank lines
as paragraphs, as before); the same picker inserts a Unicode glyph into that
text. The broadcast body still runs through `parseBodyToBlocks` after every
accepted edit.

### Emoji is local, small and honest

The dataset is curated in `src/lib/editor/emoji.ts`; there is no new dependency,
no shortcode expansion and no skin-tone variant UI. The names and keywords are
ours, so there is no third-party Unicode table to license or pin. Recents are
stored in `localStorage` under `if-editor-emoji-recents-v1`, capped at eight,
and storage faults are swallowed: recents are a convenience, never data.

The picker is a dialog with a search field, category tabs, arrow-key navigation,
Escape-to-close and focus return. Tab is trapped inside the open panel. It is
usable without a mouse, which is the minimum for a toolbar action.

## Migrated surfaces

| Surface | Field | Limit |
|---|---|---|
| `NewsSummaryField` (news, civic bulletins, excerpts) | summary | 400 graphemes (server schema unchanged) |
| `NewsletterBasicsFields` | bulletin title | 200 graphemes |
| `NewsletterReaderFields` | full issue body | 100,000 graphemes |
| `IceReportModeration` | public summary | 30–400 graphemes; counts and enforces the same stripped text the server validates |
| `IceReportForm` | public report summary | 30–600 graphemes on the stripped text; count-only, deliberately no emoji picker on a safety report |
| `ContentEditorSettingsPanel` | SEO title and meta description | 80-grapheme title ceiling with the existing 60 warning; 200-grapheme description ceiling with the 155 warning |
| `ComposerBlockForm` | email text, quote, callout | no limit; email variant; block updates preserved |
| `CivicEventEditorModal` | description/agenda | no limit; shared picker |
| `CivicLinkEditorModal` | description | no limit; shared picker |
| `CRMContactEmailTab` | subject + body | no limit; email variant |
| `BroadcastMessageEditor` | subject + body | no limit; email variant, block parse preserved |

`CivicNewsletterEditorModal` and `ContentExcerptField` inherit the migration
through `NewsSummaryField`. The server contracts in
`src/lib/ice-report-intake.ts` and `src/lib/newsletters.ts` now use grapheme
counts for the public summary, bulletin title and full issue body, so a client
and the server cannot disagree about the same family emoji. The CRM bulletin
send path uses the same grapheme check before dispatch.

## Deliberately not in this slice

- **The rich block editor.** `ContentEditor`/`BlockEditor` still own `Block[]`,
  sanitized HTML, autosave, undo and revisions. Migrating them to
  `Editor.Document` / `Editor.InlineRegion` requires an engine decision and a
  link dialog that follows the existing trusted-link policy. Issue #210 stays
  open for that work.
- **Shortcodes, skin tones, custom emoji and uploads.** These need a product
  choice (Erin / #193), not another local table.
- **Relative links and a rich link dialog.** The rule already exists in
  `src/lib/trusted-links.ts`; a rich surface must reuse it rather than grow a
  second allowlist.
- **Browser-level admin verification.** The focused component and schema tests
  are the gate here; no admin credentials are available in this workspace.

## Rollback

The migration is admin-only. To roll one surface back, restore its previous
plain `<textarea>`/`<input>`; the server schema remains grapheme-aware and will
continue to accept the same text. No data migration, new table or new
credential is involved.

## Tests

- `src/components/editor/__tests__/Editor.test.tsx` — selection and toolbar-first
  insertion, refusal/caret, transactional emoji refusal at the limit, picker
  search/Escape/Tab trap/outside click, external replacement without a notice
  key, single-line picker and grapheme ceiling.
- `src/components/admin/civic/__tests__/CivicEventEditorModal.test.tsx` — Escape
  closes the picker without calling the parent dialog's `onClose`.
- `src/components/admin/news/__tests__/NewsletterBasicsFields.test.tsx` — the
  title is a grapheme field and a family emoji counts as one character.
- `src/components/editor/__tests__/Editor.test.tsx` also covers measured
  (markup-stripped) values through the shared root.
- `src/lib/editor/__tests__/emoji.test.ts` — catalogue integrity, search,
  bounded recents, corrupt storage.
- `src/components/admin/news/__tests__/NewsSummaryField.test.tsx` — the original
  summary invariants, now through the shared root.
- `src/lib/__tests__/newsletters.test.ts` and
  `src/lib/__tests__/ice-report-intake.test.ts` — grapheme limits on the server
  contracts.
- `src/components/admin/content/__tests__/ContentEditor.seo.test.tsx` — the SEO
  title and description still render, preview and save through the shared root;
  the title accepts 80 reader-visible characters and refuses the 81st.
