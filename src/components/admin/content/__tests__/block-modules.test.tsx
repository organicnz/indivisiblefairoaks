// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockBody } from '@/components/admin/content/BlockBody';
import { BLOCK_MODULES } from '@/components/editor/blocks/block-modules';
import { BlockContentStudio } from '@/components/visual-edit/composer/BlockContentStudio';
import { ImageBlockEditor } from '@/components/visual-edit/composer/content/ImageBlockEditor';
import { LeafContentStudio } from '@/components/visual-edit/composer/content/LeafContentStudio';
import {
  type Block,
  type ContentBlock,
  createContentBlock,
  type LeafBlockType,
  resetBlockIds,
} from '@/lib/blocks';
import { CONTENT_IMAGE_ACCEPT } from '@/lib/content-image';

const uploadContentImage = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
/** What the stand-in library listing reports for the chosen asset. */
const libraryDims = vi.hoisted(() => ({
  width: 1600 as number | null,
  height: 900 as number | null,
}));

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
vi.mock('@/components/admin/crm/composer/CRMMediaLibraryModal', () => ({
  // The library itself is another surface's tested concern. This stand-in
  // renders one asset so a test can choose it and assert what the block gets.
  CRMMediaLibraryModal: (props: {
    isOpen: boolean;
    onClose: () => void;
    onSelectMedia: (media: {
      url: string;
      name: string;
      alt?: string;
      width?: number | null;
      height?: number | null;
    }) => void;
  }) =>
    props.isOpen ? (
      <button
        type="button"
        data-testid="media-library-asset"
        onClick={() =>
          props.onSelectMedia({
            url: 'https://cdn.example/library.png',
            name: 'library.png',
            width: libraryDims.width,
            height: libraryDims.height,
          })
        }
      >
        Select library asset
      </button>
    ) : null,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * A stand-in for the DOM `Image` constructor, so a test decides when a probe
 * finishes instead of racing a real network load.
 */
class FakeImage {
  static instances: FakeImage[] = [];
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 0;
  naturalHeight = 0;
  src = '';
  constructor() {
    FakeImage.instances.push(this);
  }
  resolve(width: number, height: number) {
    this.naturalWidth = width;
    this.naturalHeight = height;
    this.onload?.();
  }
}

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

/** The frame preset each inline adapter declares, or `null` for a one-off layout. */
const INLINE_FRAME_PRESET: Partial<Record<LeafBlockType, 'card' | 'plain'>> = {
  paragraph: 'plain',
  heading: 'plain',
  bulletList: 'plain',
  orderedList: 'plain',
  quote: 'plain',
  callout: 'plain',
  image: 'card',
  code: 'card',
  table: 'card',
  button: 'card',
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
    libraryDims.width = 1600;
    libraryDims.height = 900;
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

  const setTextareaValue = (textarea: HTMLTextAreaElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value'
    )?.set;
    act(() => {
      setter?.call(textarea, value);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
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

    // Every adapter that has a shared frame renders it, with the preset it
    // declares. A surface that grew its own wrapper fails here.
    const preset = INLINE_FRAME_PRESET[block.type];
    const frame = container.querySelector<HTMLElement>('[data-testid="inline-block-frame"]');
    if (preset) {
      expect(frame?.dataset.preset).toBe(preset);
    } else {
      expect(frame).toBeNull();
    }
  });

  it.each(SAMPLE_BLOCKS)('renders the $type visual module through LeafContentStudio', (block) => {
    act(() => {
      root.render(<LeafContentStudio currentBlock={block} setCurrentBlock={vi.fn()} />);
    });

    expect(container.textContent).toContain(INSPECTOR_COPY[block.type]);
  });

  it('renders the one rich-text canvas in the inline and inspector surfaces', () => {
    renderBlock({ id: 'canvas-inline', type: 'paragraph', html: 'Canvas copy' });
    expect(
      container.querySelector('[data-testid="rich-text-canvas"][data-surface="inline"]')
    ).not.toBeNull();

    act(() => {
      root.render(
        <LeafContentStudio
          currentBlock={{ id: 'canvas-inspector', type: 'paragraph', html: 'Canvas copy' }}
          setCurrentBlock={vi.fn()}
        />
      );
    });
    expect(
      container.querySelector('[data-testid="rich-text-canvas"][data-surface="inspector"]')
    ).not.toBeNull();
  });

  it('renders the one rich-text canvas for a list in both surfaces', () => {
    const list: ContentBlock = {
      id: 'list-canvas',
      type: 'bulletList',
      items: ['Vote', 'Organize'],
    };
    renderBlock(list);
    expect(
      container.querySelector('[data-testid="rich-text-canvas"][data-surface="inline"]')
    ).not.toBeNull();

    act(() => {
      root.render(<LeafContentStudio currentBlock={list} setCurrentBlock={vi.fn()} />);
    });
    expect(
      container.querySelector('[data-testid="rich-text-canvas"][data-surface="inspector"]')
    ).not.toBeNull();
  });

  it('renders the shared preserved-markup fields in both surfaces', () => {
    const block: ContentBlock = {
      id: 'raw-shared',
      type: 'unsupported',
      html: '<dl><dt>Raw copy</dt></dl>',
    };

    renderBlock(block);
    expect(
      container.querySelector('[data-testid="unsupported-block-fields"][data-surface="inline"]')
    ).not.toBeNull();

    act(() => {
      root.render(<LeafContentStudio currentBlock={block} setCurrentBlock={vi.fn()} />);
    });
    expect(
      container.querySelector('[data-testid="unsupported-block-fields"][data-surface="inspector"]')
    ).not.toBeNull();
  });

  it('renders the shared row canvas and its nested leaf editor', () => {
    const row: Block = {
      id: 'row-shared',
      type: 'row',
      columns: [
        {
          id: 'row-col-1',
          blocks: [{ id: 'row-copy', type: 'paragraph', html: 'Left copy' }],
        },
        { id: 'row-col-2', blocks: [] },
      ],
    };

    act(() => {
      root.render(<BlockContentStudio currentBlock={row} setCurrentBlock={vi.fn()} />);
    });

    const canvas = container.querySelector<HTMLElement>('[data-testid="row-editor-canvas"]');
    expect(canvas?.dataset.surface).toBe('inspector');
    expect(container.querySelectorAll('[data-testid^="row-column-"]')).toHaveLength(2);

    // The nested block opens through the same leaf inspector as a page-level
    // block, so the row cannot grow a second copy of a block editor.
    act(() => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Edit Left copy content"]')
        ?.click();
    });
    expect(
      container.querySelector('[data-testid="rich-text-canvas"][data-surface="inspector"]')
    ).not.toBeNull();
  });

  it('renders the one table canvas in the inline and inspector surfaces', () => {
    const table: ContentBlock = {
      id: 'table-canvas',
      type: 'table',
      head: ['Name', 'Role'],
      rows: [['Erin', 'Lead']],
    };
    renderBlock(table);
    expect(
      container.querySelector('[data-testid="table-editor-canvas"][data-surface="inline"]')
    ).not.toBeNull();

    act(() => {
      root.render(<LeafContentStudio currentBlock={table} setCurrentBlock={vi.fn()} />);
    });
    expect(
      container.querySelector('[data-testid="table-editor-canvas"][data-surface="inspector"]')
    ).not.toBeNull();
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

  it('uses the one field shell in the inspector button editor', () => {
    const block: ContentBlock = {
      id: 'button-shell',
      type: 'button',
      label: 'Join us',
      href: '/contact',
    };
    act(() => {
      root.render(<LeafContentStudio currentBlock={block} setCurrentBlock={vi.fn()} />);
    });

    const fields = container.querySelectorAll<HTMLElement>('[data-testid="block-text-field"]');
    expect(fields).toHaveLength(2);
    expect(fields[0]?.dataset.surface).toBe('inspector');
    expect(fields[0]?.textContent).toContain('Button Label');
    expect(fields[1]?.textContent).toContain('Destination URL');
    expect(inputFor('button-label')?.value).toBe('Join us');
    expect(inputFor('button-destination')?.value).toBe('/contact');
  });

  it('uses the one field shell in the inspector image editor', () => {
    const block: ContentBlock = {
      id: 'image-shell',
      type: 'image',
      src: '/rally.jpg',
      alt: 'Rally photo',
      caption: 'Crowd at the rally',
      width: null,
      height: null,
    };
    act(() => {
      root.render(<LeafContentStudio currentBlock={block} setCurrentBlock={vi.fn()} />);
    });

    const fields = container.querySelectorAll<HTMLElement>('[data-testid="block-text-field"]');
    expect(fields).toHaveLength(2);
    expect(fields[0]?.dataset.surface).toBe('inspector');
    expect(fields[0]?.textContent).toContain('Alt Text');
    expect(fields[1]?.textContent).toContain('Caption');
    expect(inputFor('image-alt')?.value).toBe('Rally photo');
    expect(inputFor('image-caption')?.value).toBe('Crowd at the rally');
  });

  it('sends inspector button field edits as full block updates', () => {
    const block: ContentBlock = {
      id: 'button-edit',
      type: 'button',
      label: 'Join us',
      href: '/contact',
    };
    const setCurrentBlock = vi.fn();
    act(() => {
      root.render(<LeafContentStudio currentBlock={block} setCurrentBlock={setCurrentBlock} />);
    });

    const label = inputFor('button-label');
    const destination = inputFor('button-destination');
    if (!label || !destination) throw new Error('button fields did not render');

    setInputValue(label, 'Join the team');
    expect(setCurrentBlock).toHaveBeenLastCalledWith({ ...block, label: 'Join the team' });

    setInputValue(destination, '/join');
    expect(setCurrentBlock).toHaveBeenLastCalledWith({ ...block, href: '/join' });
  });

  it('sends inspector image field edits as full block updates', () => {
    const block: ContentBlock = {
      id: 'image-edit',
      type: 'image',
      src: '/rally.jpg',
      alt: 'Rally photo',
      caption: 'Crowd at the rally',
      width: null,
      height: null,
    };
    const setCurrentBlock = vi.fn();
    act(() => {
      root.render(<LeafContentStudio currentBlock={block} setCurrentBlock={setCurrentBlock} />);
    });

    const alt = inputFor('image-alt');
    const caption = inputFor('image-caption');
    if (!alt || !caption) throw new Error('image fields did not render');

    setInputValue(alt, 'Crowd holding signs');
    expect(setCurrentBlock).toHaveBeenLastCalledWith({ ...block, alt: 'Crowd holding signs' });

    setInputValue(caption, 'Fair Oaks rally');
    expect(setCurrentBlock).toHaveBeenLastCalledWith({ ...block, caption: 'Fair Oaks rally' });
  });

  it('edits code text through the shared field in both surfaces', () => {
    const block: ContentBlock = { id: 'code-edit', type: 'code', text: 'bun run test' };
    const onUpdate = renderBlock(block);
    const inlineArea = container.querySelector<HTMLTextAreaElement>('textarea');
    if (!inlineArea) throw new Error('inline code field did not render');

    setTextareaValue(inlineArea, 'bun run build');
    expect(onUpdate).toHaveBeenCalledWith(
      'code-edit',
      { text: 'bun run build' },
      'type:text:code-edit'
    );

    const setCurrentBlock = vi.fn();
    act(() => {
      root.render(<LeafContentStudio currentBlock={block} setCurrentBlock={setCurrentBlock} />);
    });
    const inspectorArea = container.querySelector<HTMLTextAreaElement>('textarea');
    if (!inspectorArea) throw new Error('inspector code field did not render');

    setTextareaValue(inspectorArea, 'bun run check');
    expect(setCurrentBlock).toHaveBeenLastCalledWith({ ...block, text: 'bun run check' });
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

    expect(container.querySelector('[data-testid="block-image-library"]')).not.toBeNull();

    act(() => {
      root.render(<LeafContentStudio currentBlock={image} setCurrentBlock={vi.fn()} />);
    });
    expect(container.querySelector('[data-testid="block-image-upload"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="block-image-library"]')).not.toBeNull();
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

  const imageBlock = {
    id: 'image-upload-action',
    type: 'image',
    src: '',
    alt: '',
    caption: '',
    width: null,
    height: null,
  } satisfies ContentBlock;

  const click = (selector: string) => {
    const element = container.querySelector<HTMLButtonElement>(selector);
    if (!element) throw new Error(`no element for ${selector}`);
    act(() => element.click());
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

  it('selects an existing library asset in the inline editor', () => {
    const onUpdate = renderBlock(imageBlock);

    click('[data-testid="block-image-library"]');
    click('[data-testid="media-library-asset"]');

    // The URL and the catalogue's own width/height land as one block update,
    // exactly like an upload's server-measured pair.
    expect(onUpdate).toHaveBeenCalledWith(
      imageBlock.id,
      { src: 'https://cdn.example/library.png', width: 1600, height: 900 },
      `type:src:${imageBlock.id}`
    );
  });

  it('selects an existing library asset in the visual inspector', () => {
    const setCurrentBlock = vi.fn();
    act(() => {
      root.render(
        <LeafContentStudio currentBlock={imageBlock} setCurrentBlock={setCurrentBlock} />
      );
    });

    click('[data-testid="block-image-library"]');
    click('[data-testid="media-library-asset"]');

    expect(setCurrentBlock).toHaveBeenCalledWith({
      ...imageBlock,
      src: 'https://cdn.example/library.png',
      width: 1600,
      height: 900,
    });
  });

  it('measures a library asset the catalogue has no size for', async () => {
    libraryDims.width = null;
    libraryDims.height = null;
    const originalImage = window.Image;
    FakeImage.instances = [];
    window.Image = FakeImage as unknown as typeof window.Image;

    try {
      const setCurrentBlock = vi.fn();
      act(() => {
        root.render(
          <LeafContentStudio currentBlock={imageBlock} setCurrentBlock={setCurrentBlock} />
        );
      });
      click('[data-testid="block-image-library"]');
      const asset = container.querySelector<HTMLButtonElement>(
        '[data-testid="media-library-asset"]'
      );
      if (!asset) throw new Error('the library stand-in did not render');
      await act(async () => {
        asset.click();
      });

      const probe = FakeImage.instances.at(-1);
      expect(probe?.src).toBe('https://cdn.example/library.png');

      await act(async () => {
        probe?.resolve(1200, 800);
        await Promise.resolve();
      });

      expect(setCurrentBlock).toHaveBeenCalledWith({
        ...imageBlock,
        src: 'https://cdn.example/library.png',
        width: 1200,
        height: 800,
      });
    } finally {
      window.Image = originalImage;
      libraryDims.width = 1600;
      libraryDims.height = 900;
    }
  });

  it('ignores a measured library pick that lands after the inspector unmounted', async () => {
    libraryDims.width = null;
    libraryDims.height = null;
    const originalImage = window.Image;
    FakeImage.instances = [];
    window.Image = FakeImage as unknown as typeof window.Image;

    try {
      const setCurrentBlock = vi.fn();
      act(() => {
        root.render(
          <LeafContentStudio currentBlock={imageBlock} setCurrentBlock={setCurrentBlock} />
        );
      });
      click('[data-testid="block-image-library"]');
      const asset = container.querySelector<HTMLButtonElement>(
        '[data-testid="media-library-asset"]'
      );
      if (!asset) throw new Error('the library stand-in did not render');
      await act(async () => {
        asset.click();
      });

      // The pick is still being measured when the inspector is replaced for
      // another block. The control unmounts, and the late result must not be
      // written anywhere.
      act(() => {
        root.render(
          <LeafContentStudio
            currentBlock={{ ...imageBlock, id: 'other-image' }}
            setCurrentBlock={setCurrentBlock}
          />
        );
      });
      await act(async () => {
        FakeImage.instances.at(-1)?.resolve(900, 600);
        await Promise.resolve();
      });

      expect(setCurrentBlock).not.toHaveBeenCalled();
    } finally {
      window.Image = originalImage;
      libraryDims.width = 1600;
      libraryDims.height = 900;
    }
  });

  it('ignores a library asset chosen after the inspector switched blocks', () => {
    const setCurrentBlock = vi.fn();
    act(() => {
      root.render(<ImageBlockEditor currentBlock={imageBlock} setCurrentBlock={setCurrentBlock} />);
    });
    click('[data-testid="block-image-library"]');

    // The pick was started for one block; the inspector now edits another. The
    // control stays mounted across a re-render, so this is the id guard and not
    // the unmount guard doing the work.
    act(() => {
      root.render(
        <ImageBlockEditor
          currentBlock={{ ...imageBlock, id: 'other-image' }}
          setCurrentBlock={setCurrentBlock}
        />
      );
    });
    click('[data-testid="media-library-asset"]');

    expect(setCurrentBlock).not.toHaveBeenCalled();
  });

  it('ignores an upload that finishes after the inspector switched blocks', async () => {
    uploadContentImage.mockReset();
    let finishUpload: ((value: { url: string; width: number; height: number }) => void) | undefined;
    uploadContentImage.mockReturnValueOnce(
      new Promise((resolve) => {
        finishUpload = resolve;
      })
    );

    const setCurrentBlock = vi.fn();
    act(() => {
      root.render(<ImageBlockEditor currentBlock={imageBlock} setCurrentBlock={setCurrentBlock} />);
    });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('the visual image inspector has no file input');
    await chooseFile(input, new File(['bytes'], 'slow.png', { type: 'image/png' }));

    act(() => {
      root.render(
        <ImageBlockEditor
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
    // The refusal is the shared field notice, not a second alert markup.
    expect(
      container.querySelector('[data-testid="block-image-upload-error"]')?.textContent
    ).toContain('SVG is not allowed');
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
