// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RapidAlertChannels } from '@/components/ice-alerts/RapidAlertChannels';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('RapidAlertChannels', () => {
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
  });

  it('leads with local community resources and preserves the national alert links', async () => {
    await act(async () => {
      root.render(<RapidAlertChannels />);
    });

    expect(
      Array.from(container.querySelectorAll('ul a'), (link) => link.getAttribute('href'))
    ).toEqual([
      'https://www.norcalresist.org/migra-watch.html',
      'https://www.sacfuelnetwork.org/',
      'https://www.immigrationadvocates.org/legaldirectory/',
      'https://indivisible.org/get-involved/find-a-group/',
      'https://www.nokings.org/',
    ]);

    const textLink = container.querySelector<HTMLAnchorElement>(
      'a[href="sms:8773222299?body=JOIN"]'
    );
    expect(textLink).not.toBeNull();
    expect(textLink?.textContent).toContain('Text JOIN');
    expect(container.textContent).toContain('Text JOIN');
    expect(container.textContent).toContain('Text REPORT');
    expect(container.textContent).toContain('877-322-2299');

    const reportLink = container.querySelector<HTMLAnchorElement>(
      'a[href="sms:8773222299?body=REPORT"]'
    );
    expect(reportLink).not.toBeNull();
    expect(reportLink?.textContent).toContain('Text REPORT');

    const signalLink = container.querySelector<HTMLAnchorElement>(
      'a[href="https://stopice.net/signal/"]'
    );
    expect(signalLink).not.toBeNull();
    expect(signalLink?.getAttribute('target')).toBe('_blank');
    expect(signalLink?.getAttribute('rel')).toBe('noopener noreferrer');

    expect(container.textContent).toContain('accepts private reports only through its intake form');
    expect(container.textContent).toContain('does not operate or monitor');
  });
});
