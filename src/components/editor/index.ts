import { EditorDocument } from './EditorDocument';
import { EditorEmojiPicker } from './EditorEmojiPicker';
import { EditorField } from './EditorField';
import { EditorConsumer, EditorContent, EditorRoot } from './EditorRoot';
import { EditorCount } from './EditorStatus';
import { EditorToolbar } from './EditorToolbar';

export type {
  EditorDocumentApi,
  EditorDocumentChange,
  EditorDocumentHandle,
} from './EditorDocument';
export { canonicalDocumentHtml } from './EditorDocument';
export type { EditorFeature, EditorVariant } from './editor-context';
export {
  EditorConsumer,
  EditorContent,
  EditorCount,
  EditorDocument,
  EditorEmojiPicker,
  EditorField,
  EditorRoot,
  EditorToolbar,
};

/**
 * One compound family for the editorial text surfaces.
 *
 * `Editor.Document` owns the block document's state, order and HTML boundary;
 * `Editor.Root` owns the plain/email fields. `Editor.InlineRegion` and the
 * shared rich link dialog remain tracked in issue #210.
 */
export const Editor = {
  Document: EditorDocument,
  Root: EditorRoot,
  Content: EditorContent,
  Consumer: EditorConsumer,
  Count: EditorCount,
  Toolbar: EditorToolbar,
  Field: EditorField,
  EmojiPicker: EditorEmojiPicker,
} as const;
