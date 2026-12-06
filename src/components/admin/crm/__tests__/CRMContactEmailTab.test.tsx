// @vitest-environment jsdom-same-realm
'use client';

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CRMContactEmailTab } from '@/components/admin/crm/CRMContactEmailTab';
import type { CRMContact } from '@/types/crm';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CONTACT = {
  id: 'contact-1',
  email: 'volunteer@example.org',
  do_not_email: false,
} as unknown as CRMContact;

function EmailHarness({ onSend }: { onSend: () => void }) {
  const [subject, setSubject] = useState('A subject');
  const [message, setMessage] = useState('abc');
  return (
    <div className="overflow-y-auto" data-testid="clipping-scroll">
      <div className="overflow-hidden">
        <CRMContactEmailTab
          contact={CONTACT}
          fullName="Test Volunteer"
          emailSubject={subject}
          setEmailSubject={setSubject}
          emailMessage={message}
          setEmailMessage={setMessage}
          sendingEmail={false}
          handleSendEmail={(event) => {
            event.preventDefault();
            onSend();
          }}
        />
      </div>
    </div>
  );
}

describe('CRMContactEmailTab', () => {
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

  it('portals the message picker outside the clipping form and does not submit on Enter in search', async () => {
    const onSend = vi.fn();
    await act(async () => {
      root.render(<EmailHarness onSend={onSend} />);
    });

    const clippingScroll = container.querySelector('[data-testid="clipping-scroll"]');
    expect(clippingScroll).not.toBeNull();

    const triggers = container.querySelectorAll<HTMLButtonElement>('[aria-label="Insert emoji"]');
    const trigger = triggers[1];
    if (!trigger) throw new Error('message emoji trigger did not render');
    expect(clippingScroll?.contains(trigger)).toBe(true);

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
    expect(clippingScroll?.contains(panel)).toBe(false);
    expect(panel.parentElement).toBe(document.body);
    expect(panel.style.position).toBe('fixed');
    expect(panel.style.left).toBe('232px');
    expect(panel.style.bottom).toBe('104px');

    const search = document.body.querySelector<HTMLInputElement>('[aria-label="Search emoji"]');
    if (!search) throw new Error('emoji search did not render');
    let notCanceled = true;
    await act(async () => {
      search.focus();
      notCanceled = search.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' })
      );
    });

    expect(notCanceled).toBe(false);
    expect(onSend).not.toHaveBeenCalled();
  });
});
