// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { surfaceById, surfaceForContentType } from '@/lib/blocks';
import { contentTypeModule } from '@/lib/content-types';

/**
 * One body editor and one editor composition, enforced at the source level.
 *
 * A type-specific editor is not one file with a wrong label: it is a second
 * `Editor.Document` mount, a direct `BlockEditor` import, a raw
 * `contentEditable` in the news or bulletin panels, or a surface that assembles
 * its own action bar and alert stack. The shared modules are the only places
 * any of those are allowed. A new surface passes by consuming the same
 * composition; a fork that mounts the pieces itself fails.
 *
 * The marker assertion also keeps the client bundle marker and the deploy
 * script's grep from drifting apart.
 */
const ROOT = process.cwd();
const SHARED = 'src/components/admin/editorial/BlockDocumentEditor.tsx';
const DOCUMENT_FIELD = 'src/components/admin/editorial/EditorDocumentField.tsx';
const ACTION_BAR = 'src/components/admin/editorial/EditorActionBar.tsx';
const ALERTS = 'src/components/admin/editorial/DocumentEditorAlerts.tsx';
const WORKSPACE = 'src/components/admin/editorial/EditorWorkspace.tsx';
const POST_PANEL = 'src/components/admin/content/ContentEditorDocumentPanel.tsx';
const NEWSLETTER_PANEL = 'src/components/admin/news/NewsletterReaderFields.tsx';
const CONTENT_EDITOR = 'src/components/admin/content/ContentEditor.tsx';
const CONTENT_HEADER = 'src/components/admin/content/ContentEditorHeader.tsx';
const NEWSLETTER_MODAL = 'src/components/admin/civic/CivicNewsletterEditorModal.tsx';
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

  it('sends posts and bulletins through the same document field and block component', () => {
    const post = sources.get(POST_PANEL) ?? '';
    const newsletter = sources.get(NEWSLETTER_PANEL) ?? '';
    const field = sources.get(DOCUMENT_FIELD) ?? '';

    expect(importsFrom(POST_PANEL, '@/components/admin/editorial/EditorDocumentField')).toBe(true);
    expect(post).toContain('<EditorDocumentField');
    expect(post).toContain('surface={surfaceForContentType(contentType).id}');
    expect(importsFrom(NEWSLETTER_PANEL, '@/components/admin/editorial/EditorDocumentField')).toBe(
      true
    );
    expect(newsletter).toContain('<EditorDocumentField');
    expect(newsletter).toContain('surface="newsletter"');
    expect(importsFrom(DOCUMENT_FIELD, './BlockDocumentEditor')).toBe(true);
    expect(field).toContain('<BlockDocumentEditor');
    expect(field).toContain('surface={surface}');
  });

  it('composes both authoring surfaces from the same workspace, action bar and alerts', () => {
    expect(sources.get(WORKSPACE) ?? '').toContain('<Editor.HistoryProvider');
    expect(sources.get(ACTION_BAR) ?? '').toContain('<DocumentSaveStatus');
    expect(sources.get(ALERTS) ?? '').toContain('<DraftRecoveryNotice');

    const content = sources.get(CONTENT_EDITOR) ?? '';
    const header = sources.get(CONTENT_HEADER) ?? '';
    const newsletter = sources.get(NEWSLETTER_MODAL) ?? '';

    expect(importsFrom(CONTENT_EDITOR, '@/components/admin/editorial/EditorWorkspace')).toBe(true);
    expect(content).toContain('<EditorWorkspace');
    expect(importsFrom(CONTENT_EDITOR, '@/components/admin/editorial/DocumentEditorAlerts')).toBe(
      true
    );
    expect(content).toContain('<DocumentEditorAlerts');
    expect(content).toContain('<EditorPreview');

    expect(importsFrom(CONTENT_HEADER, '@/components/admin/editorial/EditorActionBar')).toBe(true);
    expect(header).toContain('<EditorActionBar');

    expect(importsFrom(NEWSLETTER_MODAL, '@/components/admin/editorial/EditorWorkspace')).toBe(
      true
    );
    expect(newsletter).toContain('<EditorWorkspace');
    expect(importsFrom(NEWSLETTER_MODAL, '@/components/admin/editorial/DocumentEditorAlerts')).toBe(
      true
    );
    expect(newsletter).toContain('<DocumentEditorAlerts');
    expect(importsFrom(NEWSLETTER_MODAL, '@/components/admin/editorial/EditorActionBar')).toBe(
      true
    );
    expect(newsletter).toContain('<EditorActionBar');
    expect(newsletter).toContain('<EditorPreview');

    // Neither surface keeps its own history controls, status or alert markup.
    for (const source of [header, newsletter]) {
      expect(source).not.toContain('DocumentSaveStatus');
      expect(source).not.toContain('<Undo2');
      expect(source).not.toContain('<Redo2');
      expect(source).not.toContain('Editor.HistoryProvider');
    }
    expect(newsletter).not.toContain('DraftRecoveryNotice');
    expect(newsletter).not.toContain('AlertCircle');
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
