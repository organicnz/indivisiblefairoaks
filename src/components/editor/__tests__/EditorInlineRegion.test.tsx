// @vitest-environment jsdom-same-realm
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EditorInlineRegion,
  type EditorInlineRegionApi,
  type EditorInlineRegionHandle,
  useInlineRegion,
} from '@/components/editor/EditorInlineRegion';
import { EDITOR_PROGRAMMATIC_EDIT_EVENT } from '@/components/editor/editor-events';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Select the first text node containing `needle` inside `root`. */
function selectText(root: HTMLElement, needle: string) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const index = node.textContent?.indexOf(needle) ?? -1;
    if (index >= 0) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + needle.length);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return range;
    }
    node = walker.nextNode();
  }
  throw new Error(`No text ${needle}`);
}

function installExecCommand() {
  const original = document.execCommand;
  const execCommand = vi.fn(() => true);
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    writable: true,
    value: execCommand,
  });
  return {
    execCommand,
    restore: () => {
      if (original) {
        Object.defineProperty(document, 'execCommand', {
          configurable: true,
          writable: true,
          value: original,
        });
      } else {
        Reflect.deleteProperty(document, 'execCommand');
      }
    },
  };
}

describe('Editor.InlineRegion', () => {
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
    window.getSelection()?.removeAllRanges();
    vi.restoreAllMocks();
  });

  const render = () => {
    const handle = createRef<EditorInlineRegionHandle>();
    act(() => {
      root.render(
        <EditorInlineRegion ref={handle}>
          {(region) => (
            <div {...region.getRegionProps()}>
              <button type="button" tabIndex={0}>
                toolbar
              </button>
              <p {...region.getEditableProps()} data-testid="editable">
                Hello world
              </p>
            </div>
          )}
        </EditorInlineRegion>
      );
    });
    const editable = container.querySelector('[data-testid="editable"]') as HTMLElement;
    // jsdom only focuses an element that is explicitly focusable.
    editable.tabIndex = 0;
    const toolbar = container.querySelector('button') as HTMLButtonElement;
    return { handle, editable, toolbar };
  };

  it('applies a command to the remembered selection after the toolbar takes focus', () => {
    const { execCommand, restore } = installExecCommand();
    try {
      const { handle, editable, toolbar } = render();
      const formatInput = vi.fn();
      editable.addEventListener('input', formatInput);
      act(() => editable.focus());
      selectText(editable, 'Hello');
      act(() => {
        editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });

      // The toolbar is a real focus target. The range is no longer the live
      // selection, so the region must restore the one it remembered.
      act(() => toolbar.focus());
      expect(document.activeElement).toBe(toolbar);

      act(() => {
        expect(handle.current?.apply('bold')).toBe(true);
      });

      expect(execCommand).not.toHaveBeenCalled();
      expect(editable.innerHTML).toBe('<strong>Hello</strong> world');
      // The block editor commits formatting through this event, not by reading
      // the DOM on the next keystroke.
      expect(formatInput).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(editable);
      expect(window.getSelection()?.toString()).toBe('Hello');
    } finally {
      restore();
    }
  });

  it('clears inline formatting across a selection with the Range engine', () => {
    const { execCommand, restore } = installExecCommand();
    try {
      const { handle, editable } = render();
      editable.innerHTML = '<strong>Hello</strong> <em>world</em>';
      act(() => editable.focus());
      const range = document.createRange();
      range.selectNodeContents(editable);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      act(() => {
        editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });

      act(() => {
        expect(handle.current?.apply('clear')).toBe(true);
      });

      expect(execCommand).not.toHaveBeenCalled();
      expect(editable.innerHTML).toBe('Hello world');
      expect(editable.textContent).toBe('Hello world');
    } finally {
      restore();
    }
  });

  it('clears only the selected slice of a formatting run', () => {
    const { handle, editable } = render();
    editable.innerHTML = '<strong>Hello</strong> <em>world</em>';
    act(() => editable.focus());
    selectText(editable, 'ell');
    act(() => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    act(() => {
      expect(handle.current?.apply('clear')).toBe(true);
    });

    expect(editable.innerHTML).toBe('<strong>H</strong>ell<strong>o</strong> <em>world</em>');
    expect(window.getSelection()?.toString()).toBe('ell');
  });

  it('clears a selected word inside nested marks without leaving empty wrappers', () => {
    const { handle, editable } = render();
    editable.innerHTML = '<mark><code>Organize now</code></mark>';
    act(() => editable.focus());
    selectText(editable, 'gani');
    act(() => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    act(() => {
      expect(handle.current?.apply('clear')).toBe(true);
    });

    expect(editable.innerHTML).toBe(
      '<mark><code>Or</code></mark>gani<mark><code>ze now</code></mark>'
    );
    expect(editable.querySelectorAll('mark code')).toHaveLength(2);
    expect(window.getSelection()?.toString()).toBe('gani');
  });

  it('clears nested emphasis inside strong without leaving empty wrappers', () => {
    const { handle, editable } = render();
    editable.innerHTML = '<strong>Hello <em>world</em> today</strong>';
    act(() => editable.focus());
    selectText(editable, 'world');
    act(() => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    act(() => {
      expect(handle.current?.apply('clear')).toBe(true);
    });

    expect(editable.innerHTML).toBe('<strong>Hello </strong>world<strong> today</strong>');
    expect(editable.querySelector('em')).toBeNull();
    expect(editable.querySelectorAll('strong')).toHaveLength(2);
    expect(window.getSelection()?.toString()).toBe('world');
  });

  it('turns bold off only on the selected slice of a strong run', () => {
    const { handle, editable } = render();
    editable.innerHTML = '<strong>Hello</strong>';
    act(() => editable.focus());
    selectText(editable, 'ell');
    act(() => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    act(() => {
      expect(handle.current?.apply('bold')).toBe(true);
    });

    expect(editable.innerHTML).toBe('<strong>H</strong>ell<strong>o</strong>');
    expect(window.getSelection()?.toString()).toBe('ell');
  });

  it('removes highlight only from the selected slice of a mark run', () => {
    const { handle, editable } = render();
    editable.innerHTML = '<mark>Hello</mark>';
    act(() => editable.focus());
    selectText(editable, 'ell');
    act(() => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    act(() => {
      expect(handle.current?.apply('highlight')).toBe(true);
    });

    expect(editable.innerHTML).toBe('<mark>H</mark>ell<mark>o</mark>');
    expect(window.getSelection()?.toString()).toBe('ell');
  });

  it('unwraps the formatting run when clearing at a caret', () => {
    const { handle, editable } = render();
    editable.innerHTML = '<strong>Hello</strong>';
    act(() => editable.focus());
    const text = editable.querySelector('strong')?.firstChild;
    if (!text) throw new Error('expected bold text');
    const range = document.createRange();
    range.setStart(text, 2);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    act(() => {
      expect(handle.current?.apply('clear')).toBe(true);
    });

    expect(editable.innerHTML).toBe('Hello');
    expect(editable.querySelector('strong')).toBeNull();
  });

  it('removes links deterministically instead of running execCommand', () => {
    const { execCommand, restore } = installExecCommand();
    try {
      const { handle, editable } = render();
      editable.innerHTML = 'Read <a href="/guide">the guide</a> today';
      act(() => editable.focus());
      selectText(editable, 'the guide');
      act(() => {
        editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });

      act(() => {
        expect(handle.current?.apply('unlink')).toBe(true);
      });

      expect(execCommand).not.toHaveBeenCalled();
      expect(editable.innerHTML).toBe('Read the guide today');
      expect(editable.querySelector('a')).toBeNull();
    } finally {
      restore();
    }
  });

  it('applies highlight through a Range and announces the input event', () => {
    const { execCommand, restore } = installExecCommand();
    try {
      const { handle, editable } = render();
      const input = vi.fn();
      editable.addEventListener('input', input);
      act(() => editable.focus());
      selectText(editable, 'Hello');
      act(() => {
        editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });

      act(() => {
        expect(handle.current?.apply('highlight')).toBe(true);
      });

      expect(execCommand).not.toHaveBeenCalled();
      expect(editable.innerHTML).toBe('<mark>Hello</mark> world');
      expect(input).toHaveBeenCalledTimes(1);
    } finally {
      restore();
    }
  });

  it('refuses block-type commands so the block model owns conversion', () => {
    const { execCommand, restore } = installExecCommand();
    try {
      const { handle, editable } = render();
      const input = vi.fn();
      editable.addEventListener('input', input);
      act(() => editable.focus());
      selectText(editable, 'Hello');
      act(() => {
        editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });

      act(() => {
        expect(handle.current?.apply('h2')).toBe(false);
        expect(handle.current?.apply('bulletList')).toBe(false);
      });

      expect(execCommand).not.toHaveBeenCalled();
      expect(editable.innerHTML).toBe('Hello world');
      expect(input).not.toHaveBeenCalled();
      expect(window.getSelection()?.toString()).toBe('Hello');
    } finally {
      restore();
    }
  });

  it('refuses a selection that belongs to another editable', () => {
    const { execCommand, restore } = installExecCommand();
    try {
      const { handle } = render();
      const outside = document.createElement('p');
      outside.tabIndex = 0;
      outside.contentEditable = 'true';
      outside.textContent = 'Outside';
      document.body.appendChild(outside);

      act(() => outside.focus());
      selectText(outside, 'Outside');
      act(() => {
        expect(handle.current?.apply('italic')).toBe(false);
      });

      expect(execCommand).not.toHaveBeenCalled();
      expect(window.getSelection()?.toString()).toBe('Outside');
    } finally {
      restore();
    }
  });

  it('still refuses a foreign selection after remembering one of its own', () => {
    const { execCommand, restore } = installExecCommand();
    try {
      const { handle, editable } = render();
      act(() => editable.focus());
      selectText(editable, 'Hello');
      act(() => {
        editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });

      const outside = document.createElement('p');
      outside.tabIndex = 0;
      outside.contentEditable = 'true';
      outside.textContent = 'Outside';
      document.body.appendChild(outside);
      act(() => outside.focus());
      selectText(outside, 'Outside');

      act(() => {
        expect(handle.current?.apply('italic')).toBe(false);
      });

      expect(execCommand).not.toHaveBeenCalled();
      expect(window.getSelection()?.toString()).toBe('Outside');
    } finally {
      restore();
    }
  });

  it('inserts literal text at the remembered caret and announces input', () => {
    const { handle, editable, toolbar } = render();
    const input = vi.fn();
    editable.addEventListener('input', input);
    act(() => editable.focus());
    selectText(editable, 'Hello');
    act(() => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    act(() => toolbar.focus());
    act(() => {
      expect(handle.current?.insertText('👋')).toBe(true);
    });

    expect(editable.textContent).toBe('👋 world');
    expect(input).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(editable);
  });

  it('refuses literal-text insertion for a foreign selection', () => {
    const { handle, editable } = render();
    const outside = document.createElement('p');
    outside.tabIndex = 0;
    outside.contentEditable = 'true';
    outside.textContent = 'Outside';
    document.body.appendChild(outside);

    act(() => outside.focus());
    selectText(outside, 'Outside');
    act(() => {
      expect(handle.current?.insertText('😀')).toBe(false);
    });

    expect(editable.textContent).toBe('Hello world');
    expect(window.getSelection()?.toString()).toBe('Outside');
  });

  it('refuses literal-text insertion when the live selection is ordinary page text', () => {
    const { handle, editable } = render();
    const outside = document.createElement('p');
    outside.textContent = 'Page copy';
    document.body.appendChild(outside);

    act(() => editable.focus());
    selectText(editable, 'Hello');
    act(() => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    act(() => {
      selectText(outside, 'Page');
    });
    act(() => {
      expect(handle.current?.insertText('😀')).toBe(false);
    });

    expect(editable.textContent).toBe('Hello world');
    expect(window.getSelection()?.toString()).toBe('Page');
  });

  it('captures and restores a range after focus moves away', () => {
    const { handle, editable, toolbar } = render();
    act(() => editable.focus());
    selectText(editable, 'world');
    act(() => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    const range = handle.current?.captureRange() ?? null;
    expect(range?.toString()).toBe('world');

    act(() => {
      toolbar.focus();
      window.getSelection()?.removeAllRanges();
    });

    act(() => {
      expect(handle.current?.restoreRange(range)).toBe(true);
    });
    expect(document.activeElement).toBe(editable);
    expect(window.getSelection()?.toString()).toBe('world');
  });

  it('focuses the active editable and places the caret at the end', () => {
    const { handle, editable, toolbar } = render();
    act(() => editable.focus());
    selectText(editable, 'Hello');
    act(() => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    act(() => toolbar.focus());

    act(() => {
      expect(handle.current?.focusEnd()).toBe(true);
    });
    expect(document.activeElement).toBe(editable);
    const selection = window.getSelection();
    expect(selection?.isCollapsed).toBe(true);
    expect(editable.contains(selection?.anchorNode ?? null)).toBe(true);
  });

  it('targets the editable the author used, not the first one in the region', () => {
    const { execCommand, restore } = installExecCommand();
    try {
      const handle = createRef<EditorInlineRegionHandle>();
      act(() => {
        root.render(
          <EditorInlineRegion ref={handle}>
            {(region) => (
              <div {...region.getRegionProps()}>
                <p {...region.getEditableProps()} data-testid="first">
                  First
                </p>
                <p {...region.getEditableProps()} data-testid="second">
                  Second
                </p>
              </div>
            )}
          </EditorInlineRegion>
        );
      });
      const first = container.querySelector('[data-testid="first"]') as HTMLElement;
      const second = container.querySelector('[data-testid="second"]') as HTMLElement;
      first.tabIndex = 0;
      second.tabIndex = 0;

      act(() => first.focus());
      selectText(first, 'First');
      act(() => first.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
      act(() => second.focus());
      selectText(second, 'Second');
      act(() => second.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));

      act(() => {
        expect(handle.current?.apply('underline')).toBe(true);
      });

      expect(execCommand).not.toHaveBeenCalled();
      expect(second.innerHTML).toBe('<u>Second</u>');
      expect(document.activeElement).toBe(second);
      expect(window.getSelection()?.toString()).toBe('Second');
    } finally {
      restore();
    }
  });

  it('adapts an existing in-page editable and leaves link commands to the dialog', () => {
    const { execCommand, restore } = installExecCommand();
    try {
      const pageElement = document.createElement('p');
      pageElement.tabIndex = 0;
      pageElement.contentEditable = 'true';
      pageElement.textContent = 'In-page copy';
      document.body.appendChild(pageElement);
      act(() => pageElement.focus());
      selectText(pageElement, 'In-page');

      let api: EditorInlineRegionApi | null = null;
      function ExternalRegionHarness() {
        api = useInlineRegion({ element: pageElement });
        return null;
      }
      act(() => {
        root.render(<ExternalRegionHarness />);
      });

      act(() => {
        expect(api?.apply('link')).toBe(false);
      });
      expect(execCommand).not.toHaveBeenCalled();

      act(() => {
        expect(api?.apply('bold')).toBe(true);
      });
      expect(execCommand).not.toHaveBeenCalled();
      expect(pageElement.innerHTML).toBe('<strong>In-page</strong> copy');
      expect(document.activeElement).toBe(pageElement);
    } finally {
      restore();
    }
  });

  it('inserts at the remembered range of an in-page element after focus moves away', () => {
    const pageElement = document.createElement('p');
    pageElement.tabIndex = 0;
    pageElement.contentEditable = 'true';
    pageElement.textContent = 'In-page copy';
    document.body.appendChild(pageElement);
    let api: EditorInlineRegionApi | null = null;
    function ExternalRegionHarness() {
      api = useInlineRegion({ element: pageElement });
      return null;
    }
    act(() => {
      root.render(<ExternalRegionHarness />);
    });

    const input = vi.fn();
    pageElement.addEventListener('input', input);
    act(() => pageElement.focus());
    selectText(pageElement, 'copy');
    act(() => {
      pageElement.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    act(() => {
      window.getSelection()?.removeAllRanges();
    });

    act(() => {
      expect(api?.insertText('→')).toBe(true);
    });

    expect(pageElement.textContent).toBe('In-page →');
    expect(input).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(pageElement);
  });

  it('announces a programmatic edit before the input event for toolbar commands and insertions', () => {
    const { execCommand, restore } = installExecCommand();
    try {
      const { handle, editable } = render();
      const events: string[] = [];
      let announcedIntent: string | null | undefined;
      editable.addEventListener(EDITOR_PROGRAMMATIC_EDIT_EVENT, (event) => {
        events.push('programmatic');
        announcedIntent = (event as CustomEvent<{ intent?: string | null }>).detail?.intent;
      });
      editable.addEventListener('input', () => events.push('input'));

      act(() => editable.focus());
      selectText(editable, 'Hello');
      act(() => {
        editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });
      act(() => {
        expect(handle.current?.apply('bold')).toBe(true);
      });
      expect(events).toEqual(['programmatic', 'input']);
      expect(announcedIntent).toBeNull();

      events.length = 0;
      selectText(editable, 'world');
      act(() => {
        editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });
      act(() => {
        expect(handle.current?.insertText('😀')).toBe(true);
      });
      expect(events).toEqual(['programmatic', 'input']);
      expect(announcedIntent).toBeNull();
      expect(editable.textContent).toBe('Hello 😀');
    } finally {
      restore();
    }
  });

  it('exposes the shared selection format and updates it after commands and caret moves', () => {
    const { handle, editable } = render();
    editable.innerHTML = '<mark>Hello</mark> world';
    act(() => editable.focus());

    selectText(editable, 'Hello');
    act(() => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    expect(handle.current?.format).toEqual({ commands: ['highlight'], link: false });

    // Highlight is a selected-range mark: a caret inside it is not active.
    const text = editable.querySelector('mark')?.firstChild;
    if (!text) throw new Error('expected highlighted text');
    const caret = document.createRange();
    caret.setStart(text, 2);
    caret.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(caret);
    act(() => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    expect(handle.current?.format).toEqual({ commands: [], link: false });

    selectText(editable, 'world');
    act(() => {
      expect(handle.current?.apply('bold')).toBe(true);
    });
    expect(handle.current?.format).toEqual({ commands: ['bold'], link: false });
  });

  it('exposes the shared contentEditable contract', () => {
    let props: ReturnType<EditorInlineRegionApi['getEditableProps']> | null = null;
    act(() => {
      root.render(
        <EditorInlineRegion>
          {(region) => {
            props = region.getEditableProps();
            return <p {...props} />;
          }}
        </EditorInlineRegion>
      );
    });
    expect(props).toMatchObject({
      contentEditable: true,
      suppressContentEditableWarning: true,
      role: 'textbox',
      'aria-multiline': true,
    });
  });
});
