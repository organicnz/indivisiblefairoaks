// @vitest-environment jsdom-same-realm
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DocumentSaveStatus } from '@/components/admin/editorial/DocumentSaveStatus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('DocumentSaveStatus', () => {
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
  });

  const render = (ui: ReactElement) =>
    act(() => {
      root.render(ui);
    });

  const status = () => container.querySelector('[role="status"]');

  it('reports unsaved work when the document differs from the saved one', () => {
    render(<DocumentSaveStatus dirty saving={false} cleanLabel="All changes saved" />);
    expect(status()?.textContent).toContain('Unsaved changes');
    expect(status()?.getAttribute('aria-live')).toBe('polite');
  });

  it('reports a write in flight ahead of the dirty state', () => {
    render(
      <DocumentSaveStatus
        dirty
        saving
        savingLabel="Saving bulletin…"
        cleanLabel="All changes saved"
      />
    );
    expect(status()?.textContent).toContain('Saving bulletin…');
    expect(status()?.textContent).not.toContain('Unsaved changes');
  });

  it('reports a failure ahead of every other state, because it names the attempt', () => {
    render(
      <DocumentSaveStatus
        dirty
        saving={false}
        failureLabel="Save failed — copy your text"
        cleanLabel="All changes saved"
      />
    );
    expect(status()?.textContent).toContain('Save failed — copy your text');
    expect(status()?.textContent).not.toContain('Unsaved changes');
  });

  it('uses the surface’s own label for a clean document', () => {
    render(<DocumentSaveStatus dirty={false} saving={false} cleanLabel="Ready to add" />);
    expect(status()?.textContent).toContain('Ready to add');
  });
});
