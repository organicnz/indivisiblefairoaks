// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CivicEventEditorModal } from '@/components/admin/civic/CivicEventEditorModal';
import * as mobilizeActions from '@/lib/actions/mobilize';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/lib/actions/mobilize', () => ({
  getMobilizeEventPreview: vi.fn(),
}));

describe('CivicEventEditorModal', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('renders modal and auto-fills event details from Mobilize link', async () => {
    vi.mocked(mobilizeActions.getMobilizeEventPreview).mockResolvedValue({
      success: true,
      data: {
        title: 'Weekly Community Organizing Call',
        category: 'Meetings',
        date_label: 'Thursday, Nov 12, 2026',
        time_label: '6:00 PM – 7:30 PM',
        starts_at: '2026-11-13T02:00:00.000Z',
        ends_at: '2026-11-13T03:30:00.000Z',
        location_name: 'Online via Zoom',
        address: 'Fair Oaks, CA',
        description: 'Organizing for grassroots voter power.',
        rsvp_url: 'https://www.mobilize.us/indivisible/event/1011420/',
        external_url: 'https://www.mobilize.us/indivisible/event/1011420/',
        warnings: [],
      },
    });

    await act(async () => {
      root.render(
        <CivicEventEditorModal isOpen={true} onClose={vi.fn()} event={null} onSaved={vi.fn()} />
      );
    });

    expect(document.body.textContent).toContain('Create Civic Event');
    expect(document.body.textContent).toContain('Auto-fill from Mobilize Link');

    const mobilizeInput = document.body.querySelector<HTMLInputElement>('#modal-mobilize-url');
    expect(mobilizeInput).not.toBeNull();

    await act(async () => {
      if (mobilizeInput) {
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value'
        )?.set;
        setter?.call(mobilizeInput, 'https://www.mobilize.us/indivisible/event/1011420/');
        mobilizeInput.dispatchEvent(new Event('input', { bubbles: true }));
        mobilizeInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    const autofillBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Auto-fill')
    );
    expect(autofillBtn).toBeDefined();

    await act(async () => {
      autofillBtn?.click();
    });

    expect(mobilizeActions.getMobilizeEventPreview).toHaveBeenCalledWith(
      'https://www.mobilize.us/indivisible/event/1011420/'
    );

    const titleInput = document.body.querySelector<HTMLInputElement>('#civic-event-title');
    expect(titleInput?.value).toBe('Weekly Community Organizing Call');
  });

  it('portals the emoji picker outside the dialog clipping containers and anchors it to the trigger', async () => {
    const onClose = vi.fn();
    await act(async () => {
      root.render(
        <CivicEventEditorModal isOpen={true} onClose={onClose} event={null} onSaved={vi.fn()} />
      );
    });

    const trigger = document.body.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]');
    if (!trigger) throw new Error('emoji trigger did not render');

    const clippingScroll = trigger.closest('.overflow-y-auto');
    const dialogContent = trigger.closest('[role="dialog"]');
    expect(clippingScroll).not.toBeNull();
    expect(dialogContent).not.toBeNull();

    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      left: 400,
      right: 520,
      top: 700,
      bottom: 728,
      width: 120,
      height: 28,
      x: 400,
      y: 700,
      toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(800);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);

    await act(async () => {
      trigger.click();
    });

    const panel = document.body.querySelector<HTMLElement>('[aria-label="Emoji picker"]');
    if (!panel) throw new Error('emoji picker did not render');
    // Radix attaches its outside-pointer listener on the next task.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(document.activeElement).toBe(panel.querySelector('[aria-label="Search emoji"]'));
    expect(document.body.style.pointerEvents).toBe('none');
    expect(getComputedStyle(panel).pointerEvents).toBe('auto');

    // The civic form is `overflow-y-auto` and the dialog content is
    // `overflow-hidden`; an absolutely positioned panel is clipped by both.
    // The picker must live outside those containers, anchored to the trigger.
    expect(clippingScroll?.contains(panel)).toBe(false);
    expect(dialogContent?.contains(panel)).toBe(false);
    expect(panel.parentElement).toBe(document.body);
    expect(panel.style.position).toBe('fixed');
    expect(panel.style.left).toBe('232px');
    expect(panel.style.bottom).toBe('104px');

    // A portalled panel is outside the Dialog's DOM, so a click has to count
    // as inside its dismissable surface too. Otherwise Radix treats choosing
    // an emoji as an outside click and closes the whole civic dialog.
    const search = panel.querySelector<HTMLInputElement>('[aria-label="Search emoji"]');
    if (!search) throw new Error('emoji search did not render');
    await act(async () => {
      search.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
      search.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(onClose).not.toHaveBeenCalled();

    const option = panel.querySelector<HTMLButtonElement>('[data-emoji-option]');
    if (!option) throw new Error('emoji option did not render');
    const chosen = option.textContent ?? '';
    await act(async () => {
      option.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
      option.click();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Create Civic Event');

    const description = document.body.querySelector<HTMLTextAreaElement>(
      '#civic-event-description'
    );
    expect(description?.value).toContain(chosen);
    expect(document.activeElement).toBe(description);
  });

  it('closes only the emoji picker on Escape, leaving the civic dialog open', async () => {
    const onClose = vi.fn();
    await act(async () => {
      root.render(
        <CivicEventEditorModal isOpen={true} onClose={onClose} event={null} onSaved={vi.fn()} />
      );
    });

    const description = document.body.querySelector<HTMLTextAreaElement>(
      '#civic-event-description'
    );
    if (!description) throw new Error('description editor did not render');
    description.focus();

    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]')?.click();
    });
    expect(document.body.querySelector('[aria-label="Emoji picker"]')).not.toBeNull();

    const search = document.body.querySelector<HTMLInputElement>('[aria-label="Search emoji"]');
    if (!search) throw new Error('emoji search did not render');
    await act(async () => {
      search.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
    });

    expect(document.body.querySelector('[aria-label="Emoji picker"]')).toBeNull();
    expect(document.body.textContent).toContain('Create Civic Event');
    expect(onClose).not.toHaveBeenCalled();
  });
});
