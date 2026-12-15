// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentEditorAlerts } from '@/components/admin/editorial/DocumentEditorAlerts';
import { EditorActionBar } from '@/components/admin/editorial/EditorActionBar';
import { EditorComposition } from '@/components/admin/editorial/EditorComposition';
import { useEditorHistoryControls } from '@/components/editor';

vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({
    dataPoints: {},
    get: () => '',
    loading: false,
    refresh: vi.fn(),
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const history = (overrides: Partial<Parameters<typeof EditorActionBar>[0]['history']> = {}) => ({
  canUndo: false,
  canRedo: false,
  onUndo: vi.fn(),
  onRedo: vi.fn(),
  ...overrides,
});

const alerts = () => ({
  error: null,
  recovered: null,
  activeSaveFailure: null,
  saving: false,
  onDiscardRecovery: vi.fn(),
  onAcceptRecovery: vi.fn(),
  onRetrySave: vi.fn(),
});

const actionBar = (
  overrides: Partial<Parameters<typeof EditorComposition>[0]['actionBar']> = {}
) => ({
  state: { dirty: false, activity: { kind: 'idle' as const, canSave: true } },
  cleanLabel: 'All changes saved',
  save: { label: 'Save', onSave: vi.fn() },
  ...overrides,
});

const documentField = (surface: 'post' | 'newsletter' = 'post') => ({
  label: surface === 'post' ? 'Content' : 'Full issue',
  initialHtml: '<p>March agenda</p>',
  onChange: vi.fn(),
  surface,
});

describe('shared editor composition', () => {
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
    for (const node of document.querySelectorAll('[data-radix-popper-content-wrapper]')) {
      node.remove();
    }
  });

  const render = (ui: React.ReactElement) =>
    act(() => {
      root.render(ui);
    });

  const buttonByText = (text: string) =>
    [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === text
    ) as HTMLButtonElement | undefined;

  it('renders one action bar with shared history, status and save controls', () => {
    const onUndo = vi.fn();
    const onSave = vi.fn();
    render(
      <EditorActionBar
        placement="footer"
        state={{ dirty: true, activity: { kind: 'idle', canSave: true } }}
        cleanLabel="All changes saved"
        history={history({
          canUndo: true,
          onUndo,
          undoAriaLabel: 'Undo last bulletin change',
          redoAriaLabel: 'Redo last undone bulletin change',
        })}
        actions={<button type="button">Cancel</button>}
        save={{ label: 'Save changes', onSave }}
      />
    );

    expect(container.querySelector('[data-editor-action-bar="footer"]')).not.toBeNull();
    expect(
      container
        .querySelector('[data-editor-action-bar="footer"]')
        ?.getAttribute('data-editor-action-activity')
    ).toBe('idle');
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Unsaved changes');

    const undo = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Undo last bulletin change"]'
    );
    const redo = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Redo last undone bulletin change"]'
    );
    expect(undo?.disabled).toBe(false);
    expect(redo?.disabled).toBe(true);
    expect(container.textContent).toContain('Cancel');

    act(() => undo?.click());
    expect(onUndo).toHaveBeenCalledTimes(1);

    const save = buttonByText('Save changes');
    expect(save?.disabled).toBe(false);
    act(() => save?.click());
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('derives status, save lock and history lock from one activity state', () => {
    const sharedHistory = history({ canUndo: true });

    render(
      <EditorActionBar
        placement="footer"
        state={{
          dirty: true,
          activity: { kind: 'saving', statusLabel: 'Saving bulletin…', busyLabel: 'Saving…' },
        }}
        cleanLabel="All changes saved"
        history={sharedHistory}
        save={{ label: 'Save changes', onSave: vi.fn() }}
      />
    );
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Saving bulletin…');
    const saving = buttonByText('Saving…');
    expect(saving?.disabled).toBe(true);
    expect(saving?.querySelector('.animate-spin')).not.toBeNull();
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')?.disabled).toBe(
      true
    );

    // A non-save write disables save and history but does not put the save
    // button into its busy spinner state.
    render(
      <EditorActionBar
        placement="footer"
        state={{ dirty: true, activity: { kind: 'working', statusLabel: 'Sending test…' } }}
        cleanLabel="All changes saved"
        history={sharedHistory}
        save={{ label: 'Save changes', onSave: vi.fn() }}
      />
    );
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Sending test…');
    const workingSave = buttonByText('Save changes');
    expect(workingSave?.disabled).toBe(true);
    expect(workingSave?.querySelector('.animate-spin')).toBeNull();
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')?.disabled).toBe(
      true
    );

    // A background autosave shows the saving readout without locking the
    // manual Save button or history.
    render(
      <EditorActionBar
        placement="header"
        state={{
          dirty: true,
          activity: { kind: 'idle', autoSaving: true, canSave: true },
        }}
        cleanLabel="All changes saved"
        history={sharedHistory}
        save={{ label: 'Save', onSave: vi.fn() }}
      />
    );
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Saving…');
    expect(buttonByText('Save')?.disabled).toBe(false);
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')?.disabled).toBe(
      false
    );

    // A form-readiness block disables Save while keeping history usable.
    render(
      <EditorActionBar
        placement="header"
        state={{ dirty: false, activity: { kind: 'idle', canSave: false } }}
        cleanLabel="Ready to add"
        history={sharedHistory}
        save={{ label: 'Add bulletin', onSave: vi.fn() }}
      />
    );
    expect(buttonByText('Add bulletin')?.disabled).toBe(true);
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')?.disabled).toBe(
      false
    );
  });

  it('keeps error, recovery and retry alerts in one shared stack without duplicates', () => {
    const onRetrySave = vi.fn();
    render(
      <DocumentEditorAlerts
        error="Use a full http:// or https:// link."
        recovered={null}
        activeSaveFailure={null}
        saving={false}
        onDiscardRecovery={vi.fn()}
        onAcceptRecovery={vi.fn()}
        onRetrySave={onRetrySave}
      />
    );
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Use a full http:// or https:// link.'
    );

    // A manual save failure sets both error and activeSaveFailure; the richer
    // failed-write banner is the single alert the author sees.
    render(
      <DocumentEditorAlerts
        error="Use a full http:// or https:// link."
        recovered={null}
        activeSaveFailure={{
          snapshot: 's',
          message: 'slug is already taken',
          via: 'manual',
        }}
        saving={false}
        onDiscardRecovery={vi.fn()}
        onAcceptRecovery={vi.fn()}
        onRetrySave={onRetrySave}
      />
    );

    const renderedAlerts = [...container.querySelectorAll('[role="alert"]')];
    expect(renderedAlerts).toHaveLength(1);
    expect(renderedAlerts[0]?.textContent).toContain('Save failed: slug is already taken');

    const retry = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Try again'
    );
    act(() => retry?.click());
    expect(onRetrySave).toHaveBeenCalledTimes(1);
  });

  it('owns the dialog preview trigger, open state, close state and document history scope', () => {
    function HistoryProbe({ name }: { name: string }) {
      const controls = useEditorHistoryControls();
      return <span data-testid={name}>{controls ? 'inside document provider' : 'outside'}</span>;
    }

    render(
      <EditorComposition
        placement="header"
        history={history()}
        alerts={alerts()}
        documentField={documentField()}
        preview={{
          mode: 'dialog',
          input: {
            previewKey: 'post',
            title: 'Live draft headline',
            body: '<p>March agenda</p>',
            featuredImage: '',
            createdAt: null,
          },
        }}
        actionBar={actionBar()}
        headerLeading={<span>All content</span>}
        rail={<HistoryProbe name="rail-probe" />}
      >
        {(documentFieldNode) => (
          <>
            <HistoryProbe name="main-probe" />
            {documentFieldNode}
          </>
        )}
      </EditorComposition>
    );

    // The history provider belongs to the document column, not the rail.
    expect(container.querySelector('[data-testid="main-probe"]')?.textContent).toBe(
      'inside document provider'
    );
    expect(container.querySelector('[data-testid="rail-probe"]')?.textContent).toBe('outside');
    expect(container.querySelector('[data-editor-document-field="post"]')).not.toBeNull();
    expect(
      container.querySelector('[data-editor-composition]')?.getAttribute('data-editor-preview-mode')
    ).toBe('dialog');

    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-editor-preview-trigger="dialog"]'
    );
    expect(trigger).not.toBeNull();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    act(() => trigger?.click());
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Draft preview');
    expect(dialog?.textContent).toContain('Live draft headline');
    expect(dialog?.textContent).toContain('March agenda');

    act(() => {
      document.body
        .querySelector<HTMLButtonElement>('button[aria-label="Close preview"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  it('renders an always-visible rail preview without a dialog trigger', () => {
    render(
      <EditorComposition
        placement="footer"
        history={history()}
        alerts={alerts()}
        documentField={documentField('newsletter')}
        preview={{
          mode: 'rail',
          input: {
            previewKey: 'newsletter',
            dateLabel: 'December 2026',
            title: 'Winter Bulletin',
            description: 'Winter organizing update.',
            body: '<p>Full issue body.</p>',
            pdfUrl: '',
            archiveUrl: '',
            topics: ['Election Defense'],
            scheduled: false,
          },
        }}
        actionBar={actionBar()}
        workspaceClassName="min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_21rem]"
      >
        {(documentFieldNode) => (
          <>
            <div>Bulletin fields</div>
            {documentFieldNode}
          </>
        )}
      </EditorComposition>
    );

    const rootEl = container.querySelector('[data-editor-composition]');
    expect(rootEl?.getAttribute('data-editor-composition')).toBe('footer');
    expect(rootEl?.getAttribute('data-editor-preview-mode')).toBe('rail');
    expect(container.querySelector('[data-editor-preview-trigger]')).toBeNull();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    const rail = container.querySelector('[data-editor-workspace-rail]');
    const preview = rail?.querySelector('[aria-label="Public archive preview"]');
    expect(preview).not.toBeNull();
    expect(preview?.textContent).toContain('Winter Bulletin');
    expect(preview?.textContent).toContain('Winter organizing update.');
    expect(container.querySelector('[data-editor-document-field="newsletter"]')).not.toBeNull();
    expect(container.querySelector('[data-editor-action-bar="footer"]')).not.toBeNull();
  });
});
