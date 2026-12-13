// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const MIGRATION = readFileSync(
  join(process.cwd(), 'supabase/migrations/20261213150000_content_redirects.sql'),
  'utf8'
);

describe('the content redirect migration', () => {
  it('records a rename from the table, not from a caller', () => {
    expect(MIGRATION).toMatch(
      /CREATE TRIGGER content_record_redirect\s+AFTER INSERT OR UPDATE OF slug ON public\.content/
    );
    expect(MIGRATION).toMatch(/EXECUTE FUNCTION public\.record_content_redirect\(\)/);
    expect(MIGRATION).toContain('OLD.slug IS DISTINCT FROM NEW.slug');
    expect(MIGRATION).toContain('WHERE source_slug = NEW.slug');
    expect(MIGRATION).toContain('WHERE content_id = NEW.id');
    expect(MIGRATION).toContain('AND destination_slug = OLD.slug');
  });

  it('keeps one hop and never redirects a page to itself', () => {
    expect(MIGRATION).toContain('source_slug <> destination_slug');
    expect(MIGRATION).toContain('ON CONFLICT (source_slug) DO UPDATE');
    expect(MIGRATION).toContain('ON DELETE CASCADE');
  });

  it('is service-only and indexed for the cascade', () => {
    expect(MIGRATION).toContain('ALTER TABLE public.content_redirects ENABLE ROW LEVEL SECURITY');
    expect(MIGRATION).toMatch(
      /REVOKE ALL ON public\.content_redirects FROM PUBLIC, anon, authenticated/
    );
    expect(MIGRATION).toMatch(/GRANT ALL ON public\.content_redirects TO service_role/);
    expect(MIGRATION).toContain('CREATE INDEX IF NOT EXISTS content_redirects_content_id_idx');
  });

  it('resolves only a published, unembargoed destination through a pinned definer', () => {
    expect(MIGRATION).toMatch(
      /CREATE OR REPLACE FUNCTION public\.resolve_content_redirect\(p_slug text\)[\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path = ''/
    );
    expect(MIGRATION).toContain("c.status = 'publish'");
    expect(MIGRATION).toContain('c.published_at <= now()');
    expect(MIGRATION).toContain('GRANT EXECUTE ON FUNCTION public.resolve_content_redirect(text)');
  });
});
