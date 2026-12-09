import { EditorDocument } from './EditorDocument';
import { EditorEmojiPicker } from './EditorEmojiPicker';
import { EditorField } from './EditorField';
import { EditorInlineRegion, useInlineRegion } from './EditorInlineRegion';
import { LinkEntryDialog as EditorLinkDialog, useLinkEntryDialog } from './EditorLinkDialog';
import { EditorConsumer, EditorContent, EditorRoot } from './EditorRoot';
import { EditorCount } from './EditorStatus';
import { EditorToolbar } from './EditorToolbar';

export type {
  EditorDocumentApi,
  EditorDocumentChange,
  EditorDocumentHandle,
} from './EditorDocument';
export { canonicalDocumentHtml } from './EditorDocument';
export type {
  EditorInlineRegionApi,
  EditorInlineRegionHandle,
} from './EditorInlineRegion';
export type {
  LinkEntryConfirmResult,
  LinkEntryController,
  LinkEntryTarget,
} from './EditorLinkDialog';
export type { EditorFeature, EditorVariant } from './editor-context';
export {
  EditorConsumer,
  EditorContent,
  EditorCount,
  EditorDocument,
  EditorEmojiPicker,
  EditorField,
  EditorInlineRegion,
  EditorLinkDialog,
  EditorRoot,
  EditorToolbar,
  useInlineRegion,
  useLinkEntryDialog,
};

/**
 * One compound family for the editorial text surfaces.
 *
 * `Editor.Document` owns the block document's state, order and HTML boundary;
 * `Editor.InlineRegion` owns inline selection, focus and command application;
 * `Editor.LinkDialog` owns the rich link entry lifecycle shared by the
 * composer and the in-page overlay; `Editor.Root` owns the plain/email fields.
 * The shared rich formatting toolbar remains tracked in issue #210.
 */
export const Editor = {
  Document: EditorDocument,
  InlineRegion: EditorInlineRegion,
  LinkDialog: EditorLinkDialog,
  Root: EditorRoot,
  Content: EditorContent,
  Consumer: EditorConsumer,
  Count: EditorCount,
  Toolbar: EditorToolbar,
  Field: EditorField,
  EmojiPicker: EditorEmojiPicker,
} as const;
