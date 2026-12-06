import { EditorEmojiPicker } from './EditorEmojiPicker';
import { EditorField } from './EditorField';
import { EditorConsumer, EditorContent, EditorRoot } from './EditorRoot';
import { EditorCount } from './EditorStatus';
import { EditorToolbar } from './EditorToolbar';

export type { EditorFeature, EditorVariant } from './editor-context';
export {
  EditorConsumer,
  EditorContent,
  EditorCount,
  EditorEmojiPicker,
  EditorField,
  EditorRoot,
  EditorToolbar,
};

/**
 * One compound family for the editorial text surfaces.
 *
 * `Editor.Document`, `Editor.InlineRegion`, and the rich link dialog remain
 * tracked in issue #210; the plain/email family is deliberately complete on
 * its own so surfaces can migrate without waiting for the rich engine decision.
 */
export const Editor = {
  Root: EditorRoot,
  Content: EditorContent,
  Consumer: EditorConsumer,
  Count: EditorCount,
  Toolbar: EditorToolbar,
  Field: EditorField,
  EmojiPicker: EditorEmojiPicker,
} as const;
