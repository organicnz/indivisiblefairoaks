// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IceReportModeration } from '@/components/admin/IceReportModeration';
import type { IceReportIntakeRow } from '@/lib/ice-report-shared';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/lib/actions/ice-reports', () => ({
  publishIceReportAction: vi.fn(),
  recommendIceReport: vi.fn(),
  rejectIceReport: vi.fn(),
}));

const REPORT: IceReportIntakeRow = {
  id: 'report-1',
  reference_code: 'ICE-1',
  city: 'Fair Oaks',
  state_code: 'CA',
  kind: 'enforcement',
  observed_at: '2026-12-06T12:00:00.000Z',
  summary: 'Private raw report text.',
  status: 'received',
  reviewer_one_id: null,
  reviewer_one_at: null,
  reviewer_two_id: null,
  reviewer_two_at: null,
  public_city: 'Fair Oaks',
  public_state_code: 'CA',
  public_kind: 'enforcement',
  public_observed_at: '2026-12-06T12:00:00.000Z',
  public_summary: '<b>abcd</b>',
  auto_published: false,
  public_report_id: null,
  rejection_reason: null,
  retention_expires_at: '2026-12-20T12:00:00.000Z',
  created_at: '2026-12-06T12:00:00.000Z',
  updated_at: '2026-12-06T12:00:00.000Z',
};

function nativeValue(element: HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  if (!setter) throw new Error('textarea value setter is unavailable');
  setter.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

function reportWithSummary(publicSummary: string): IceReportIntakeRow {
  return { ...REPORT, public_summary: publicSummary };
}

describe('IceReportModeration', () => {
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

  it('displays and enforces the stripped-text count in one place', async () => {
    await act(async () => {
      root.render(<IceReportModeration reports={[REPORT]} currentAdminId="admin-1" />);
    });

    // The saved public summary is `<b>abcd</b>`: four reader-visible
    // characters. A raw count in a separate paragraph would say 12.
    expect(container.textContent).toContain('4/400');
    expect(container.textContent).not.toContain('12/400');

    const textarea = container.querySelector<HTMLTextAreaElement>('#public-summary-report-1');
    if (!textarea) throw new Error('public summary editor did not render');

    await act(async () => {
      nativeValue(textarea, `<b>${'x'.repeat(401)}</b>`);
    });

    expect(textarea.value).toBe('<b>abcd</b>');
    expect(container.textContent).toContain('4/400');
    expect(container.querySelector('[role="status"]')?.textContent).toContain('limit is 400');
  });

  it('accepts 400 visible characters inside markup that exceed 400 raw characters', async () => {
    await act(async () => {
      root.render(
        <IceReportModeration
          reports={[reportWithSummary(`<b>${'x'.repeat(350)}</b>`)]}
          currentAdminId="admin-1"
        />
      );
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('#public-summary-report-1');
    if (!textarea) throw new Error('public summary editor did not render');
    const visible = 'x'.repeat(400);
    const markup = `<b>${visible}</b>`;

    // 407 raw characters, exactly 400 reader-visible ones. Raw enforcement
    // would refuse this; the server's stripped measurement accepts it.
    await act(async () => {
      nativeValue(textarea, markup);
    });
    expect(textarea.value).toBe(markup);
    expect(container.textContent).toContain('400/400');

    await act(async () => {
      nativeValue(textarea, `<b>${visible}y</b>`);
    });
    expect(textarea.value).toBe(markup);
    expect(container.textContent).toContain('400/400');
    expect(container.querySelector('[role="status"]')?.textContent).toContain('limit is 400');
  });
});
