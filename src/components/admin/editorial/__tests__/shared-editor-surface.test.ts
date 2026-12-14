// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { surfaceById, surfaceForContentType } from '@/lib/blocks';
import { contentTypeModule } from '@/lib/content-types';

/**
 * One body editor, enforced at the source level.
 *
 * A type-specific editor is not one file with a wrong label: it is a second
 * `Editor.Document` mount, a direct `BlockEditor` import, or a raw
 * `contentEditable` in the news or bulletin panels. The shared module is the
 * only place any of those are allowed. A new surface that imports
 * `BlockDocumentEditor` passes; a fork that mounts the pieces itself fails.
 *
 * The marker assertion also keeps the client bundle marker and the deploy
 * script's grep from drifting apart.
 */
const ROOT = process.cwd();
const SHARED = 'src/components/admin/editorial/BlockDocumentEditor.tsx';
const POST_PANEL = 'src/components/admin/content/ContentEditorDocumentPanel.tsx';
const NEWSLETTER_PANEL = 'src/components/admin/news/NewsletterReaderFields.tsx';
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
  });

  it('sends posts and bulletins through the same component', () => {
    const post = sources.get(POST_PANEL) ?? '';
    const newsletter = sources.get(NEWSLETTER_PANEL) ?? '';

    expect(post).toContain(
      "import { BlockDocumentEditor } from '@/components/admin/editorial/BlockDocumentEditor'"
    );
    expect(post).toContain('surface={surfaceForContentType(contentType).id}');
    expect(newsletter).toContain(
      "import { BlockDocumentEditor } from '@/components/admin/editorial/BlockDocumentEditor'"
    );
    expect(newsletter).toContain('surface="newsletter"');
  });

  it('keeps the shared module free of type branches and raw body editables', () => {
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
