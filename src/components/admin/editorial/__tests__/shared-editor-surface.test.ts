// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { surfaceById, surfaceForContentType } from '@/lib/blocks';
import { contentTypeModule } from '@/lib/content-types';

/**
 * One body editor and one editor composition, enforced at the source level.
 *
 * A type-specific editor is not one file with a wrong label: it is a second
 * `Editor.Document` mount, a direct `BlockEditor` import, a raw
 * `contentEditable` in the news or bulletin panels, or a surface that rebuilds
 * the workspace, action bar, alert stack, preview trigger/state or block
 * document field locally. The shared modules are the only places any of those
 * are allowed. A new surface passes by consuming `EditorComposition`; a fork
 * that assembles the pieces or raw markup itself fails.
 *
 * The marker assertion also keeps the client bundle marker and the deploy
 * script's grep from drifting apart.
 */
const ROOT = process.cwd();
const SHARED = 'src/components/admin/editorial/BlockDocumentEditor.tsx';
const COMPOSITION = 'src/components/admin/editorial/EditorComposition.tsx';
const DOCUMENT_FIELD = 'src/components/admin/editorial/EditorDocumentField.tsx';
const ACTION_BAR = 'src/components/admin/editorial/EditorActionBar.tsx';
const ACTION_STATE = 'src/components/admin/editorial/editor-action-state.ts';
const ALERTS = 'src/components/admin/editorial/DocumentEditorAlerts.tsx';
const WORKSPACE = 'src/components/admin/editorial/EditorWorkspace.tsx';
const CONTENT_PANEL = 'src/components/admin/content/ContentEditorDocumentPanel.tsx';
const NEWSLETTER_PANEL = 'src/components/admin/news/NewsletterReaderFields.tsx';
const CONTENT_EDITOR = 'src/components/admin/content/ContentEditor.tsx';
const CONTENT_ACTIONS = 'src/components/admin/content/ContentEditorActions.tsx';
const NEWSLETTER_MODAL = 'src/components/admin/civic/CivicNewsletterEditorModal.tsx';
const VISUAL_COMPOSER_INSPECTOR = 'src/components/visual-edit/VisualComposerInspector.tsx';
const MARKER = 'shared-block-document-editor';

async function sourceFiles(): Promise<string[]> {
  const files: string[] = [];
  for await (const file of new Bun.Glob('src/components/**/*.{ts,tsx}').scan({ cwd: ROOT })) {
    if (file.includes('__tests__')) continue;
    files.push(file);
  }
  return files.sort();
}

const files = await sourceFiles();
const sources = new Map<string, string>();
for (const file of files) sources.set(file, await Bun.file(`${ROOT}/${file}`).text());

const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

const importsFrom = (file: string, target: string): boolean => {
  const source = sources.get(file) ?? '';
  return new RegExp(`from ['"]${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`).test(source);
};

const importsModule = (file: string, moduleName: string): boolean => {
  const source = sources.get(file) ?? '';
  return new RegExp(`from ['"](?:[^'"]*/)?${moduleName}['"]`).test(source);
};

const importsValueModule = (file: string, moduleName: string): boolean => {
  const source = stripComments(sources.get(file) ?? '');
  const escaped = moduleName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`import\\s+(?!type\\b)[^;]*?from\\s+['"](?:[^'"]*/)?${escaped}['"]`).test(
    source
  );
};

const filesImporting = (moduleName: string) =>
  files.filter((file) => importsModule(file, moduleName));

const filesImportingValue = (moduleName: string) =>
  files.filter((file) => importsValueModule(file, moduleName));

const filesMounting = (tag: string) =>
  files.filter((file) => {
    const source = sources.get(file) ?? '';
    return new RegExp(`<${tag}\\b`).test(source);
  });

const SURFACE_RULES: Array<{ label: string; pattern: RegExp }> = [
  {
    label: 'shared composition pieces',
    pattern:
      /\b(?:EditorPreview|EditorWorkspace|EditorActionBar|DocumentEditorAlerts|DocumentSaveStatus|DraftRecoveryNotice)\b/,
  },
  {
    label: 'raw alert or undo icons',
    pattern: /\b(?:AlertCircle|Undo2|Redo2)\b/,
  },
  {
    label: 'local preview controller state',
    pattern: /\b(?:showPreview|previewOpen|setPreviewOpen|onPreview)\b/,
  },
  {
    label: 'useState preview state',
    pattern: /const\s*\[[^\]\n]*preview[^\]\n]*\]\s*=\s*useState/i,
  },
  {
    label: 'local preview trigger or dialog markup',
    pattern: /data-editor-preview-trigger|aria-label=["'](?:Close preview|Draft preview)/,
  },
  {
    label: 'local workspace or action-bar markup',
    pattern: /data-editor-(?:workspace|action-bar|history-controls)/,
  },
  {
    label: 'raw alert or status markup',
    pattern: /\brole=["'](?:alert|status)["']/,
  },
  {
    label: 'local preview or retry action',
    pattern: />\s*(?:Preview|Try again)\s*</,
  },
  {
    label: 'old contradictory action-bar props',
    pattern: /\b(?:statusSaving|saveInFlight|saveDisabled|historyDisabled)\b/,
  },
  {
    label: 'raw undo or redo labels',
    pattern: /aria-label=["'](?:Undo|Redo)/,
  },
];

const surfaceViolations = (source: string): string[] => {
  const text = stripComments(source);
  return SURFACE_RULES.filter(({ pattern }) => pattern.test(text)).map(({ label }) => label);
};

describe('admin shared editor surface', () => {
  it('mounts the document and block list in exactly one module', () => {
    const mounts = files.filter((file) =>
      /<Editor\.Document\b|<BlockEditor\b/.test(sources.get(file) ?? '')
    );
    expect(mounts).toEqual([SHARED]);

    const directImports = files.filter((file) =>
      /from ['"]@\/components\/admin\/content\/BlockEditor['"]/.test(sources.get(file) ?? '')
    );
    expect(directImports).toEqual([SHARED]);

    const documentFieldConsumers = files.filter((file) =>
      /<BlockDocumentEditor\b/.test(sources.get(file) ?? '')
    );
    expect(documentFieldConsumers).toEqual([DOCUMENT_FIELD]);
  });

  it('sends posts and bulletins through the composition-mounted document field', () => {
    const composition = sources.get(COMPOSITION) ?? '';
    const field = sources.get(DOCUMENT_FIELD) ?? '';
    const content = stripComments(sources.get(CONTENT_EDITOR) ?? '');
    const newsletter = stripComments(sources.get(NEWSLETTER_PANEL) ?? '');

    expect(filesMounting('EditorDocumentField')).toEqual([COMPOSITION]);
    expect(filesImportingValue('EditorDocumentField')).toEqual([COMPOSITION]);
    expect(importsFrom(COMPOSITION, './EditorDocumentField')).toBe(true);
    expect(composition).toContain('<EditorDocumentField {...documentField} />');
    expect(content).toContain('documentField={{');
    expect(content).toContain('surface: surfaceForContentType(fields.type).id');
    expect(content).toContain('documentField={documentField}');
    expect(newsletter).toContain("surface: 'newsletter'");
    expect(newsletter).toContain('export function newsletterDocumentFieldProps');
    expect(importsFrom(CONTENT_PANEL, '@/components/admin/editorial/EditorDocumentField')).toBe(
      false
    );
    expect(importsFrom(NEWSLETTER_PANEL, '@/components/admin/editorial/EditorDocumentField')).toBe(
      true
    );

    expect(importsFrom(DOCUMENT_FIELD, './BlockDocumentEditor')).toBe(true);
    expect(field).toContain('<BlockDocumentEditor');
    expect(field).toContain('surface={surface}');
  });

  it('mounts the workspace, action bar, alerts and preview only through one composition', () => {
    expect(filesMounting('EditorWorkspace')).toEqual([COMPOSITION]);
    expect(filesMounting('EditorActionBar')).toEqual([COMPOSITION]);
    expect(filesMounting('DocumentEditorAlerts')).toEqual([COMPOSITION]);
    expect(filesMounting('EditorPreview')).toEqual([COMPOSITION]);

    expect(filesImporting('EditorWorkspace')).toEqual([COMPOSITION]);
    expect(filesImporting('EditorActionBar')).toEqual([COMPOSITION]);
    expect(filesImporting('DocumentEditorAlerts')).toEqual([COMPOSITION]);
    expect(filesImporting('EditorPreview')).toEqual([COMPOSITION]);

    const composition = sources.get(COMPOSITION) ?? '';
    expect(importsFrom(COMPOSITION, './EditorWorkspace')).toBe(true);
    expect(importsFrom(COMPOSITION, './EditorActionBar')).toBe(true);
    expect(importsFrom(COMPOSITION, './DocumentEditorAlerts')).toBe(true);
    expect(importsFrom(COMPOSITION, './EditorPreview')).toBe(true);
    expect(composition).toContain("mode: 'dialog'");
    expect(composition).toContain("mode: 'rail'");
    expect(composition).toContain('data-editor-preview-trigger="dialog"');
    expect(composition).toContain('<EditorPreview input={preview.input} onClose=');
  });

  it('mounts DocumentSaveStatus and DraftRecoveryNotice only in their shared wrappers', () => {
    expect(filesMounting('DocumentSaveStatus')).toEqual([ACTION_BAR]);
    expect(filesImporting('DocumentSaveStatus')).toEqual([ACTION_BAR]);

    expect(filesMounting('DraftRecoveryNotice')).toEqual([ALERTS, VISUAL_COMPOSER_INSPECTOR]);
    expect(filesImporting('DraftRecoveryNotice')).toEqual([ALERTS, VISUAL_COMPOSER_INSPECTOR]);
  });

  it('rejects a surface that rebuilds the shell, toolbar, alerts or preview locally', () => {
    const rebuilt = stripComments(`
      'use client';
      import { AlertCircle, Undo2 } from 'lucide-react';
      export function RebuiltSurface() {
        const [previewOpen, setPreviewOpen] = useState(false);
        return (
          <div data-editor-workspace="">
            <button aria-label="Undo"><Undo2 /></button>
            <button onClick={() => setPreviewOpen(true)}>Preview</button>
            {previewOpen ? (
              <div role="alert">Save failed <button>Try again</button></div>
            ) : null}
            <div data-editor-action-bar="header" role="status">Saving…</div>
          </div>
        );
      }
    `);

    expect(surfaceViolations(rebuilt)).toEqual(
      expect.arrayContaining([
        'raw alert or undo icons',
        'local preview controller state',
        'useState preview state',
        'local workspace or action-bar markup',
        'raw alert or status markup',
        'local preview or retry action',
        'raw undo or redo labels',
      ])
    );

    const alertOnly = stripComments(`
      export function AlertFork() {
        return <div role="alert"><AlertCircle /> Save failed <button>Try again</button></div>;
      }
    `);
    expect(surfaceViolations(alertOnly)).toEqual(
      expect.arrayContaining(['raw alert or undo icons', 'raw alert or status markup'])
    );

    for (const surface of [CONTENT_EDITOR, CONTENT_ACTIONS, NEWSLETTER_MODAL]) {
      expect(surfaceViolations(sources.get(surface) ?? '')).toEqual([]);
    }
  });

  it('makes both authoring surfaces consume the shared composition, not its pieces', () => {
    expect(importsFrom(CONTENT_EDITOR, '@/components/admin/editorial/EditorComposition')).toBe(
      true
    );
    expect(importsFrom(NEWSLETTER_MODAL, '@/components/admin/editorial/EditorComposition')).toBe(
      true
    );

    const content = stripComments(sources.get(CONTENT_EDITOR) ?? '');
    expect(content).toContain('<EditorComposition');
    expect(content).toContain('editorActionBarState({');
    expect(content).not.toContain('<EditorPreview');
    expect(content).not.toContain('<EditorActionBar');
    expect(content).not.toContain('<EditorWorkspace');
    expect(content).not.toContain('<DocumentEditorAlerts');
    expect(content).not.toContain('<EditorDocumentField');
    expect(content).not.toMatch(/\bshowPreview\b/);

    const newsletter = stripComments(sources.get(NEWSLETTER_MODAL) ?? '');
    expect(newsletter).toContain('<EditorComposition');
    expect(newsletter).toContain('editorActionBarState({');
    expect(newsletter).toContain("mode: 'rail'");
    expect(newsletter).not.toContain('<EditorPreview');
    expect(newsletter).not.toContain('<EditorActionBar');
    expect(newsletter).not.toContain('<EditorWorkspace');
    expect(newsletter).not.toContain('<DocumentEditorAlerts');
    expect(newsletter).not.toContain('<EditorDocumentField');
  });

  it('keeps the action bar state coherent and the history provider scoped to the document area', () => {
    const actionState = stripComments(sources.get(ACTION_STATE) ?? '');
    expect(actionState).toContain('export interface EditorWorkspaceHistory');
    expect(actionState).toContain('export type EditorActionActivity');
    expect(actionState).toContain("kind: 'idle'");
    expect(actionState).toContain("kind: 'saving'");
    expect(actionState).toContain("kind: 'working'");
    expect(actionState).toContain('export function editorActionBarState');

    const actionBar = stripComments(sources.get(ACTION_BAR) ?? '');
    expect(actionBar).toContain("from './editor-action-state'");
    expect(actionBar).not.toContain("from './EditorWorkspace'");
    expect(actionBar).not.toMatch(/\b(?:statusSaving|saveInFlight|saveDisabled|historyDisabled)\b/);
    expect(actionBar).toContain('const saveLocked = activity.kind !==');
    expect(actionBar).toContain('<HistoryControls history={history} disabled={busy}');

    const workspace = stripComments(sources.get(WORKSPACE) ?? '');
    expect(workspace).toContain("from './editor-action-state'");
    expect(workspace).toContain('<Editor.HistoryProvider');
    expect(workspace).toMatch(
      /<Editor\.HistoryProvider[\s\S]*<div data-editor-workspace-main=""[\s\S]*<\/Editor\.HistoryProvider>/
    );
    expect(workspace).toMatch(
      /<\/Editor\.HistoryProvider>[\s\S]*<div\s+data-editor-workspace-rail=""/
    );
    expect(workspace).not.toMatch(
      /<Editor\.HistoryProvider[\s\S]*data-editor-workspace-rail[\s\S]*<\/Editor\.HistoryProvider>/
    );
  });

  it('shares one bulletin editor dialog controller across the archive and admin manager', () => {
    const hook = 'src/components/newsletters/useNewsletterEditorDialog.ts';
    const publicList = 'src/components/ui/InteractiveNewslettersList.tsx';
    const adminManager = 'src/components/admin/civic/CivicNewsletterManager.tsx';

    expect(importsFrom(publicList, '@/components/newsletters/useNewsletterEditorDialog')).toBe(
      true
    );
    expect(importsFrom(adminManager, '@/components/newsletters/useNewsletterEditorDialog')).toBe(
      true
    );
    expect(importsFrom(publicList, '@/components/newsletters/newsletter-records')).toBe(true);

    for (const file of [publicList, adminManager]) {
      const source = stripComments(sources.get(file) ?? '');
      expect(source).not.toMatch(/\bopenerRef\b/);
      expect(source).not.toContain('requestAnimationFrame');
      expect(source).toContain('<CivicNewsletterEditorModal');
    }

    const hookSource = stripComments(sources.get(hook) ?? '');
    expect(hookSource).toContain('export function useNewsletterEditorDialog');
    expect(hookSource).toContain('requestAnimationFrame');
    expect(sources.get(publicList) ?? '').not.toContain('pdf_url: item.pdf_url');
  });

  it('shares one bulletin collection controller across the archive and admin manager', () => {
    const hook = 'src/components/newsletters/useNewsletterCollection.ts';
    const policy = 'src/components/newsletters/newsletter-collection.ts';
    const effects = 'src/components/newsletters/newsletter-collection-effects.ts';
    const publicList = 'src/components/ui/InteractiveNewslettersList.tsx';
    const adminManager = 'src/components/admin/civic/CivicNewsletterManager.tsx';

    for (const file of [publicList, adminManager]) {
      expect(importsFrom(file, '@/components/newsletters/useNewsletterCollection')).toBe(true);
      const source = stripComments(sources.get(file) ?? '');
      expect(source).not.toContain('deleteCivicNewsletter');
      expect(source).not.toContain('mergeNewsletterRows');
      expect(source).not.toMatch(/\bsetNewsletters\b/);
      expect(source).not.toContain('rowFromRecord');
      expect(source).not.toContain('savedNewsletterRow');
      expect(source).not.toContain('Failed to delete bulletin');
      expect(source).not.toContain('Bulletin deleted');
    }

    const hookSource = stripComments(sources.get(hook) ?? '');
    expect(hookSource).toContain('export function useNewsletterCollection');
    expect(hookSource).toContain('mergeNewsletterRows');
    expect(hookSource).not.toContain('deleteCivicNewsletter');
    expect(hookSource).not.toContain("from 'sonner'");
    expect(hookSource).not.toContain('as unknown as');
    expect(importsModule(hook, 'newsletter-collection-effects')).toBe(true);

    const policySource = stripComments(sources.get(policy) ?? '');
    expect(policySource).toContain('projectNewsletterCollectionRow');
    expect(policySource).toContain('newsletterDeleteOutcome');
    expect(policySource).toContain('newsletterDeleteRejectedOutcome');
    expect(policySource).not.toContain("from 'sonner'");
    expect(policySource).not.toContain('deleteCivicNewsletter');

    const effectsSource = stripComments(sources.get(effects) ?? '');
    expect(effectsSource).toContain('deleteCivicNewsletter');
    expect(effectsSource).toContain('toast');
  });

  it('keeps the shared modules free of type branches and raw body editables', () => {
    const shared = stripComments(sources.get(SHARED) ?? '');
    expect(shared).not.toMatch(/contentType\s*[=!]==/);
    expect(shared).not.toMatch(/\btype\s*[=!]==\s*['"](?:post|newsletter)['"]/);

    const newsSources = files.filter(
      (file) =>
        file.startsWith('src/components/admin/news/') ||
        file.startsWith('src/components/admin/civic/')
    );
    const rawBodyEditables = newsSources.filter((file) =>
      /contentEditable=/.test(sources.get(file) ?? '')
    );
    expect(rawBodyEditables).toEqual([]);
  });

  it('routes blog/news rows through the post surface', () => {
    expect(contentTypeModule('post').type).toBe('post');
    expect(surfaceForContentType('post').id).toBe('post');
    expect(surfaceById('post').label).toBe('Blog / news post');
  });

  it('keeps the deploy marker in the component, bundle check and deploy script', async () => {
    expect(sources.get(SHARED) ?? '').toContain(MARKER);
    const bundleCheck = await Bun.file(`${ROOT}/scripts/check-editor-bundle.sh`).text();
    expect(bundleCheck).toContain(MARKER);
    const deploy = await Bun.file(`${ROOT}/scripts/deploy-host.sh`).text();
    expect(deploy).toContain('check-editor-bundle.sh');
  });
});
