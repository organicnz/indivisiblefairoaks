import { EditorDocument } from './EditorDocument';
import { EditorEmojiPicker } from './EditorEmojiPicker';
import { EditorField } from './EditorField';
import { EditorHistoryProvider } from './EditorHistory';
import { EditorInlineRegion, useInlineRegion } from './EditorInlineRegion';
import { EditorInlineToolbar } from './EditorInlineToolbar';
import { LinkEntryDialog as EditorLinkDialog, useLinkEntryDialog } from './EditorLinkDialog';
import { EditorConsumer, EditorContent, EditorRoot } from './EditorRoot';
import { EditorCount } from './EditorStatus';
import { EditorTableCell } from './EditorTableCell';
import { EditorToolbar } from './EditorToolbar';
import { RovingToolbar } from './RovingToolbar';

export type {
  EditorDocumentApi,
  EditorDocumentChange,
  EditorDocumentHandle,
} from './EditorDocument';
export { canonicalDocumentHtml } from './EditorDocument';
export type { EditorHistoryControls } from './EditorHistory';
export { EditorHistoryProvider, useEditorHistoryControls } from './EditorHistory';
export type {
  EditorInlineRegionApi,
  EditorInlineRegionHandle,
} from './EditorInlineRegion';
export type { EditorInlineToolbarProps } from './EditorInlineToolbar';
export type {
  LinkEntryConfirmResult,
  LinkEntryController,
  LinkEntryTarget,
} from './EditorLinkDialog';
export type { EditorTableCellProps } from './EditorTableCell';
export type { EditorFeature, EditorVariant } from './editor-context';
export type {
  EditorFormatShortcut,
  EditorFormatShortcutEvent,
  EditorFormatShortcutSpec,
} from './inline-shortcuts';
export {
  EDITOR_FORMAT_SHORTCUTS,
  formatShortcutCommand,
  formatShortcutSpec,
} from './inline-shortcuts';
export { useEditorHistoryShortcuts } from './useEditorHistoryShortcuts';
export type {
  InlineDialogSurface,
  InlineFormatController,
  InlineLinkTarget,
  InlineUnavailablePolicy,
  UseInlineFormatControllerOptions,
} from './useInlineFormatController';
export { useInlineFormatController } from './useInlineFormatController';
export type {
  SelectionFormatController,
  SelectionFormatSignalMode,
  UseSelectionFormatOptions,
} from './useSelectionFormat';
export { useSelectionFormat } from './useSelectionFormat';
export {
  EditorConsumer,
  EditorContent,
  EditorCount,
  EditorDocument,
  EditorEmojiPicker,
  EditorField,
  EditorInlineRegion,
  EditorInlineToolbar,
  EditorLinkDialog,
  EditorRoot,
  EditorTableCell,
  EditorToolbar,
  RovingToolbar,
  useInlineRegion,
  useLinkEntryDialog,
};

/**
 * One compound family for the editorial text surfaces.
 *
 * `Editor.Document` owns the block document's state, order and HTML boundary;
 * `Editor.HistoryProvider` exposes the document's undo/redo stack to every
 * shared rich control inside it; `Editor.InlineRegion` owns inline selection,
 * focus and command application; `Editor.InlineToolbar` owns the rich
 * formatting button set and its pill/panel/block presentations;
 * `Editor.LinkDialog` owns the rich link entry lifecycle shared by the composer
 * and the in-page overlay; `Editor.Root` owns the plain/email fields.
 */
export const Editor = {
  Document: EditorDocument,
  HistoryProvider: EditorHistoryProvider,
  InlineRegion: EditorInlineRegion,
  InlineToolbar: EditorInlineToolbar,
  LinkDialog: EditorLinkDialog,
  TableCell: EditorTableCell,
  Root: EditorRoot,
  Content: EditorContent,
  Consumer: EditorConsumer,
  Count: EditorCount,
  Toolbar: EditorToolbar,
  Field: EditorField,
  EmojiPicker: EditorEmojiPicker,
} as const;
