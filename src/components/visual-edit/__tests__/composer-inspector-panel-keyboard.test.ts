// @vitest-environment jsdom-same-realm
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleComposerInspectorPanelKeyDown } from '@/components/visual-edit/composer-inspector-panel-keyboard';

function keyEvent(
  target: HTMLElement,
  init: Partial<Pick<KeyboardEvent, 'key' | 'shiftKey' | 'metaKey' | 'ctrlKey'>> = {}
) {
  return {
    key: 'Tab',
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    target,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    ...init,
  } as unknown as ReactKeyboardEvent;
}

describe('composer inspector panel keyboard', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('wraps Tab and Shift+Tab inside the panel', () => {
    const aside = document.createElement('aside');
    const first = document.createElement('button');
    const last = document.createElement('button');
    aside.append(first, last);
    document.body.appendChild(aside);
    const asideRef = { current: aside };
    const onApply = vi.fn();

    last.focus();
    const forward = keyEvent(last);
    handleComposerInspectorPanelKeyDown(forward, asideRef, onApply);
    expect(forward.preventDefault).toHaveBeenCalled();
    expect(document.activeElement).toBe(first);

    first.focus();
    const backward = keyEvent(first, { shiftKey: true });
    handleComposerInspectorPanelKeyDown(backward, asideRef, onApply);
    expect(backward.preventDefault).toHaveBeenCalled();
    expect(document.activeElement).toBe(last);

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    const fromOutside = keyEvent(outside, { shiftKey: true });
    handleComposerInspectorPanelKeyDown(fromOutside, asideRef, onApply);
    expect(fromOutside.preventDefault).toHaveBeenCalled();
    expect(document.activeElement).toBe(last);
  });

  it('applies on Cmd/Ctrl+Enter unless the target is a text field', () => {
    const aside = document.createElement('aside');
    const button = document.createElement('button');
    const input = document.createElement('input');
    aside.append(button, input);
    document.body.appendChild(aside);
    const asideRef = { current: aside };
    const onApply = vi.fn();

    const metaEnter = keyEvent(button, { key: 'Enter', metaKey: true });
    handleComposerInspectorPanelKeyDown(metaEnter, asideRef, onApply);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(metaEnter.preventDefault).toHaveBeenCalled();
    expect(metaEnter.stopPropagation).toHaveBeenCalled();

    const ctrlEnter = keyEvent(button, { key: 'Enter', ctrlKey: true });
    handleComposerInspectorPanelKeyDown(ctrlEnter, asideRef, onApply);
    expect(onApply).toHaveBeenCalledTimes(2);

    handleComposerInspectorPanelKeyDown(
      keyEvent(input, { key: 'Enter', metaKey: true }),
      asideRef,
      onApply
    );
    handleComposerInspectorPanelKeyDown(keyEvent(button, { key: 'Enter' }), asideRef, onApply);
    handleComposerInspectorPanelKeyDown(
      keyEvent(button, { key: 's', metaKey: true }),
      asideRef,
      onApply
    );
    expect(onApply).toHaveBeenCalledTimes(2);
  });
});
