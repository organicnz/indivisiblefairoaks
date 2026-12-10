import { eventContentType } from '../event';
import { ContentReaderPreview } from './content-reader';
import { isContentPreviewInput, type PreviewRendererProps } from './types';

/** An event preview: the shared reader, without article-only elements. */
export function EventPreview({ input }: PreviewRendererProps) {
  if (!isContentPreviewInput(input) || input.previewKey !== eventContentType.type) return null;
  return <ContentReaderPreview input={input} reader={eventContentType.reader} />;
}
