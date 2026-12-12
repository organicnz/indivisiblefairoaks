// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockBody } from '@/components/admin/content/BlockBody';
import { BLOCK_MODULES } from '@/components/editor/blocks/block-modules';
import { LeafContentStudio } from '@/components/visual-edit/composer/content/LeafContentStudio';
import {
  type ContentBlock,
  createContentBlock,
  type LeafBlockType,
  resetBlockIds,
} from '@/lib/blocks';
import { CONTENT_IMAGE_ACCEPT } from '@/lib/content-image';

const uploadContentImage = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));

vi.mock('next/image', () => ({
  // A marker, not an image. This suite asserts which controls a module offers,
  // not how `next/image` draws a preview.
  default: ({ src, alt }: { src: string; alt: string }) => (
    <span data-testid="image-preview" data-src={src} data-alt={alt} />
  ),
}));
vi.mock('@/lib/actions/content', () => ({
  uploadContentImage,
  deleteContentImage: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIELD_LABEL_CLASS = 'block text-xs font-medium text-muted-foreground';
const FIELD_INPUT_CLASS =
  'mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary';

const LEAF_TYPES: readonly LeafBlockType[] = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'quote',
  'callout',
  'code',
  'image',
  'divider',
  'table',
  'button',
  'unsupported',
];

describe('content block module registries', () => {
  it('registers the one definition, inline editor and visual inspector for every leaf type', () => {
    expect(Object.keys(BLOCK_MODULES).sort()).toEqual([...LEAF_TYPES].sort());
    for (const type of LEAF_TYPES) {
      expect(BLOCK_MODULES[type].definition.type).toBe(type);
      expect(BLOCK_MODULES[type].preview).toBeTypeOf('function');
      expect(BLOCK_MODULES[type].inlineEditor).toBeTypeOf('function');
      expect(BLOCK_MODULES[type].inspectorEditor).toBeTypeOf('function');
    }
  });
});

const SAMPLE_BLOCKS: readonly ContentBlock[] = [
  { id: 'p', type: 'paragraph', html: 'Paragraph copy' },
  { id: 'h', type: 'heading', level: 2, html: 'Heading copy' },
  { id: 'ul', type: 'bulletList', items: ['Bullet copy'] },
  { id: 'ol', type: 'orderedList', items: ['Ordered copy'] },
  { id: 'q', type: 'quote', html: 'Quote copy' },
  { id: 'c', type: 'callout', tone: 'info', html: 'Callout copy' },
  { id: 'code', type: 'code', text: 'Code copy' },
  {
    id: 'img',
    type: 'image',
    src: '',
    alt: 'Image alt',
    caption: '',
    width: null,
    height: null,
  },
  { id: 'hr', type: 'divider' },
  { id: 'table', type: 'table', head: ['Table head'], rows: [['Cell copy']] },
  { id: 'button', type: 'button', label: 'Button copy', href: '/contact' },
  { id: 'raw', type: 'unsupported', html: '<dl><dt>Raw copy</dt></dl>' },
];

describe('shared preview renderers', () => {
  it.each(SAMPLE_BLOCKS)('$type renders a miniature preview', (block) => {
    const Preview = BLOCK_MODULES[block.type].preview;
    expect(renderToStaticMarkup(<Preview block={block} />)).toContain('composer-preview-body');
  });
});

/** Every module renders its block-type menu; a swapped entry shows the wrong label. */
const INLINE_LABEL: Record<LeafBlockType, string> = {
  paragraph: 'Text',
  heading: 'Heading',
  bulletList: 'Bulleted list',
  orderedList: 'Numbered list',
  quote: 'Quote',
  callout: 'Callout',
  code: 'Code',
  image: 'Image',
  divider: 'Divider',
  table: 'Table',
  button: 'Call to action',
  unsupported: 'Unsupported markup',
};

const INSPECTOR_COPY: Record<LeafBlockType, string> = {
  paragraph: 'Paragraph',
  heading: 'Heading Level',
  bulletList: 'List Items',
  orderedList: 'List Items',
  quote: 'Quote Content',
  callout: 'Callout Tone',
  code: 'Code Snippet',
  image: 'Image URL',
  divider: 'Horizontal Section Divider',
  table: 'Table Data Studio',
  button: 'Button Label',
  unsupported: 'Raw HTML Markup',
};

describe('content block module wiring', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = '';
  });

  const renderBlock = (block: ContentBlock, onUpdate = vi.fn()) => {
    act(() => {
      root.render(
        <BlockBody
          block={block}
          index={0}
          registerRef={() => () => undefined}
          onInput={vi.fn()}
          onKeyDown={vi.fn()}
          onPaste={vi.fn()}
          onUpdate={onUpdate}
          registerRegion={vi.fn()}
          onOpenLinkEditor={vi.fn()}
          onCloseLinkEditor={vi.fn()}
          onApplyLink={() => null}
          onRemoveLink={vi.fn()}
          linkEditorOpen={false}
          linkEditorHref=""
          onPickBlock={vi.fn()}
        />
      );
    });
    return onUpdate;
  };

  const fieldRoot = (field: string) =>
    container.querySelector<HTMLElement>(`[data-testid="block-text-field"][data-field="${field}"]`);

  const inputFor = (field: string) => fieldRoot(field)?.querySelector<HTMLInputElement>('input');

  const setInputValue = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setter?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  it.each(SAMPLE_BLOCKS)('renders the $type inline module through BlockBody', (block) => {
    act(() => {
      root.render(
        <BlockBody
          block={block}
          index={0}
          registerRef={() => () => undefined}
          onInput={vi.fn()}
          onKeyDown={vi.fn()}
          onPaste={vi.fn()}
          onUpdate={vi.fn()}
          registerRegion={vi.fn()}
          onOpenLinkEditor={vi.fn()}
          onCloseLinkEditor={vi.fn()}
          onApplyLink={() => null}
          onRemoveLink={vi.fn()}
          linkEditorOpen={false}
          linkEditorHref=""
          onPickBlock={vi.fn()}
        />
      );
    });

    if (block.type === 'divider') expect(container.querySelector('hr')).not.toBeNull();
    expect(container.textContent).toContain(INLINE_LABEL[block.type]);
  });

  it.each(SAMPLE_BLOCKS)('renders the $type visual module through LeafContentStudio', (block) => {
    act(() => {
      root.render(<LeafContentStudio currentBlock={block} setCurrentBlock={vi.fn()} />);
    });

    expect(container.textContent).toContain(INSPECTOR_COPY[block.type]);
  });

  it('renders both button text fields through the shared shell', () => {
    renderBlock({ id: 'button-text', type: 'button', label: 'Join us', href: '/contact' });

    const fields = container.querySelectorAll<HTMLElement>('[data-testid="block-text-field"]');
    expect(fields).toHaveLength(2);
    expect(container.querySelectorAll('input')).toHaveLength(2);

    const label = fieldRoot('button-label');
    const destination = fieldRoot('button-destination');
    expect(label?.firstChild?.textContent).toBe('Label');
    expect(destination?.firstChild?.textContent).toBe('Destination');
    expect(label?.className).toBe(FIELD_LABEL_CLASS);
    expect(destination?.className).toBe(FIELD_LABEL_CLASS);
    expect(inputFor('button-label')?.className).toBe(FIELD_INPUT_CLASS);
    expect(inputFor('button-destination')?.className).toBe(FIELD_INPUT_CLASS);
    expect(inputFor('button-label')?.value).toBe('Join us');
    expect(inputFor('button-destination')?.value).toBe('/contact');
    expect(inputFor('button-label')?.getAttribute('placeholder')).toBeNull();
    expect(inputFor('button-destination')?.placeholder).toBe('/contact');

    expect(container.textContent?.split('Label')).toHaveLength(2);
    expect(container.textContent?.split('Destination')).toHaveLength(2);
  });

  it('renders both image text fields through the shared shell', () => {
    renderBlock({
      id: 'image-text',
      type: 'image',
      src: '',
      alt: 'Rally photo',
      caption: 'Crowd at the rally',
      width: null,
      height: null,
    });

    const fields = container.querySelectorAll<HTMLElement>('[data-testid="block-text-field"]');
    expect(fields).toHaveLength(2);

    const alt = fieldRoot('image-alt');
    const caption = fieldRoot('image-caption');
    expect(alt?.firstChild?.textContent).toBe('Alt text');
    expect(caption?.firstChild?.textContent).toBe('Caption');
    expect(alt?.className).toBe(FIELD_LABEL_CLASS);
    expect(caption?.className).toBe(FIELD_LABEL_CLASS);
    expect(inputFor('image-alt')?.className).toBe(FIELD_INPUT_CLASS);
    expect(inputFor('image-caption')?.className).toBe(FIELD_INPUT_CLASS);
    expect(inputFor('image-alt')?.value).toBe('Rally photo');
    expect(inputFor('image-caption')?.value).toBe('Crowd at the rally');
    expect(inputFor('image-alt')?.placeholder).toBe('Describe the image for screen readers');
    expect(inputFor('image-caption')?.placeholder).toBe('Optional');

    expect(container.textContent?.split('Alt text')).toHaveLength(2);
    expect(container.textContent?.split('Caption')).toHaveLength(2);
  });

  it('sends each button text edit to its own block field', () => {
    const onUpdate = renderBlock({
      id: 'button-text',
      type: 'button',
      label: 'Join us',
      href: '/contact',
    });

    const label = inputFor('button-label');
    const destination = inputFor('button-destination');
    if (!label || !destination) throw new Error('button text fields did not render');

    setInputValue(label, 'New label');
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith(
      'button-text',
      { label: 'New label' },
      'type:label:button-text'
    );

    setInputValue(destination, '/new-destination');
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(onUpdate).toHaveBeenLastCalledWith(
      'button-text',
      { href: '/new-destination' },
      'type:href:button-text'
    );
    expect(onUpdate.mock.calls[0]?.[1]).toEqual({ label: 'New label' });
  });

  it('applies the shared link rule in both button editors', () => {
    const unsafe: ContentBlock = {
      id: 'button-warning',
      type: 'button',
      label: 'Join us',
      href: 'https://example.com/join',
    };

    renderBlock(unsafe);
    const inlineWarning = container.querySelector('[data-testid="block-link-warning"]');
    expect(inlineWarning?.textContent).toContain('removed when the page is published');

    act(() => {
      root.render(<LeafContentStudio currentBlock={unsafe} setCurrentBlock={vi.fn()} />);
    });
    const inspectorWarning = container.querySelector('[data-testid="block-link-warning"]');
    expect(inspectorWarning?.textContent).toBe(inlineWarning?.textContent);

    renderBlock({ ...unsafe, href: '/contact' });
    expect(container.querySelector('[data-testid="block-link-warning"]')).toBeNull();
  });

  it('applies the shared alt-text rule in both image editors', () => {
    const missingAlt: ContentBlock = {
      id: 'image-warning',
      type: 'image',
      src: '/rally.jpg',
      alt: '',
      caption: '',
      width: null,
      height: null,
    };

    renderBlock(missingAlt);
    const inlineWarning = container.querySelector('[data-testid="block-image-alt-warning"]');
    expect(inlineWarning?.textContent).toContain('Add alt text');

    act(() => {
      root.render(<LeafContentStudio currentBlock={missingAlt} setCurrentBlock={vi.fn()} />);
    });
    const inspectorWarning = container.querySelector('[data-testid="block-image-alt-warning"]');
    expect(inspectorWarning?.textContent).toBe(inlineWarning?.textContent);

    renderBlock({ ...missingAlt, alt: 'Rally at the park' });
    expect(container.querySelector('[data-testid="block-image-alt-warning"]')).toBeNull();
  });

  it('offers the shared upload rule in both image editors', () => {
    const image: ContentBlock = {
      id: 'image-upload',
      type: 'image',
      src: '/rally.jpg',
      alt: 'Rally at the park',
      caption: '',
      width: 1200,
      height: 800,
    };

    // The composer is the primary authoring path: it must be able to upload an
    // image, not only reference one that already exists at a URL.
    renderBlock(image);
    expect(container.querySelector('[data-testid="block-image-upload"]')).not.toBeNull();
    expect(container.querySelector('input[type="file"]')?.getAttribute('accept')).toBe(
      CONTENT_IMAGE_ACCEPT
    );

    act(() => {
      root.render(<LeafContentStudio currentBlock={image} setCurrentBlock={vi.fn()} />);
    });
    expect(container.querySelector('[data-testid="block-image-upload"]')).not.toBeNull();
    expect(container.querySelector('input[type="file"]')?.getAttribute('accept')).toBe(
      CONTENT_IMAGE_ACCEPT
    );
  });

  /** Choose a file in a file input the way the browser does. */
  const chooseFile = async (input: HTMLInputElement, file: File) => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };

  const imageBlock: ContentBlock = {
    id: 'image-upload-action',
    type: 'image',
    src: '',
    alt: '',
    caption: '',
    width: null,
    height: null,
  };

  it('uploads through the shared transaction in the inline editor', async () => {
    uploadContentImage.mockReset();
    uploadContentImage.mockResolvedValueOnce({
      url: 'https://cdn.example/rally.png',
      width: 640,
      height: 480,
    });

    const onUpdate = renderBlock(imageBlock);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('the inline image editor has no file input');

    await chooseFile(input, new File(['bytes'], 'rally.png', { type: 'image/png' }));

    expect(uploadContentImage).toHaveBeenCalledTimes(1);
    const formData = uploadContentImage.mock.calls[0]?.[0] as FormData;
    expect((formData.get('file') as File).name).toBe('rally.png');
    // The URL and the server-measured size land as one block update, so undo
    // treats them as one step and the image cannot arrive without its box.
    expect(onUpdate).toHaveBeenCalledWith(
      imageBlock.id,
      { src: 'https://cdn.example/rally.png', width: 640, height: 480 },
      `type:src:${imageBlock.id}`
    );
  });

  it('uploads through the same transaction in the visual inspector', async () => {
    uploadContentImage.mockReset();
    uploadContentImage.mockResolvedValueOnce({
      url: 'https://cdn.example/rally.png',
      width: 1024,
      height: 768,
    });

    const setCurrentBlock = vi.fn();
    act(() => {
      root.render(
        <LeafContentStudio currentBlock={imageBlock} setCurrentBlock={setCurrentBlock} />
      );
    });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('the visual image inspector has no file input');

    await chooseFile(input, new File(['bytes'], 'rally.png', { type: 'image/png' }));

    expect(uploadContentImage).toHaveBeenCalledTimes(1);
    expect(setCurrentBlock).toHaveBeenCalledWith({
      ...imageBlock,
      src: 'https://cdn.example/rally.png',
      width: 1024,
      height: 768,
    });
  });

  it('refuses an SVG in the inspector with the shared message and no upload', async () => {
    uploadContentImage.mockReset();
    const setCurrentBlock = vi.fn();
    act(() => {
      root.render(
        <LeafContentStudio currentBlock={imageBlock} setCurrentBlock={setCurrentBlock} />
      );
    });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('the visual image inspector has no file input');

    await chooseFile(input, new File(['<svg/>'], 'icon.svg', { type: 'image/svg+xml' }));

    expect(uploadContentImage).not.toHaveBeenCalled();
    expect(setCurrentBlock).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('SVG is not allowed');
  });

  it('does not write a finished upload onto the block selected after it started', async () => {
    uploadContentImage.mockReset();
    let finishUpload: ((value: { url: string; width: number; height: number }) => void) | undefined;
    uploadContentImage.mockReturnValueOnce(
      new Promise((resolve) => {
        finishUpload = resolve;
      })
    );

    const setCurrentBlock = vi.fn();
    act(() => {
      root.render(
        <LeafContentStudio currentBlock={imageBlock} setCurrentBlock={setCurrentBlock} />
      );
    });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('the visual image inspector has no file input');
    await chooseFile(input, new File(['bytes'], 'slow.png', { type: 'image/png' }));

    // The author switches to a different image block while the bytes are still
    // in flight. The inspector is keyed per block, so the old one unmounts.
    act(() => {
      root.render(
        <LeafContentStudio
          currentBlock={{ ...imageBlock, id: 'other-image' }}
          setCurrentBlock={setCurrentBlock}
        />
      );
    });
    await act(async () => {
      finishUpload?.({ url: 'https://cdn.example/slow.png', width: 10, height: 10 });
      await Promise.resolve();
    });

    expect(setCurrentBlock).not.toHaveBeenCalled();
  });

  it('sends each image text edit to its own block field', () => {
    const onUpdate = renderBlock({
      id: 'image-text',
      type: 'image',
      src: '',
      alt: 'Rally photo',
      caption: 'Crowd at the rally',
      width: null,
      height: null,
    });

    const alt = inputFor('image-alt');
    const caption = inputFor('image-caption');
    if (!alt || !caption) throw new Error('image text fields did not render');

    setInputValue(alt, 'New alt text');
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith(
      'image-text',
      { alt: 'New alt text' },
      'type:alt:image-text'
    );

    setInputValue(caption, 'New caption');
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(onUpdate).toHaveBeenLastCalledWith(
      'image-text',
      { caption: 'New caption' },
      'type:caption:image-text'
    );
    expect(onUpdate.mock.calls[0]?.[1]).toEqual({ alt: 'New alt text' });
  });
});

describe('shared content block factory', () => {
  it('starts inline blocks blank so the caret is the only placeholder', () => {
    resetBlockIds();
    expect(createContentBlock('paragraph', { id: 'p', seed: 'blank' })).toEqual({
      id: 'p',
      type: 'paragraph',
      html: '',
    });
    expect(createContentBlock('heading', { id: 'h', seed: 'blank' })).toMatchObject({ html: '' });
    expect(createContentBlock('bulletList', { id: 'ul', seed: 'blank' })).toMatchObject({
      items: [''],
    });
    expect(createContentBlock('image', { id: 'img', seed: 'blank' })).toMatchObject({ alt: '' });
  });

  it('keeps sample copy for the visual composer', () => {
    expect(createContentBlock('heading', { id: 'h' })).toMatchObject({
      html: 'New Section Heading',
    });
    expect(createContentBlock('button', { id: 'b' })).toMatchObject({
      label: 'Take Action',
      href: '/take-action',
    });
  });

  it('carries a chosen callout tone into a blank block', () => {
    expect(createContentBlock('callout', { id: 'c', seed: 'blank', tone: 'warning' })).toEqual({
      id: 'c',
      type: 'callout',
      tone: 'warning',
      html: '',
    });
  });
});
