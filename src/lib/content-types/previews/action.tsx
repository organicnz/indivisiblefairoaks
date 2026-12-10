import { actionContentType } from '../action';
import { ContentReaderPreview } from './content-reader';
import { isContentPreviewInput, type PreviewRendererProps } from './types';

/** An action-item preview: the shared reader, without article-only elements. */
export function ActionPreview({ input }: PreviewRendererProps) {
  if (!isContentPreviewInput(input) || input.previewKey !== actionContentType.type) return null;
  return <ContentReaderPreview input={input} reader={actionContentType.reader} />;
}
