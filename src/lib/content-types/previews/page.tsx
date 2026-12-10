import { pageContentType } from '../page';
import { ContentReaderPreview } from './content-reader';
import { isContentPreviewInput, type PreviewRendererProps } from './types';

/** A page preview: the shared reader, without article-only elements. */
export function PagePreview({ input }: PreviewRendererProps) {
  if (!isContentPreviewInput(input) || input.previewKey !== pageContentType.type) return null;
  return <ContentReaderPreview input={input} reader={pageContentType.reader} />;
}
