import { postContentType } from '../post';
import { ContentReaderPreview } from './content-reader';
import { isContentPreviewInput, type PreviewRendererProps } from './types';

/** The blog/news preview: the shared reader with its article row and back link. */
export function PostPreview({ input }: PreviewRendererProps) {
  if (!isContentPreviewInput(input) || input.previewKey !== postContentType.type) return null;
  return <ContentReaderPreview input={input} reader={postContentType.reader} />;
}
