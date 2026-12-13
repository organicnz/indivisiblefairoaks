-- ═══════════════════════════════════════════════════════════════════════════
-- Renamed pages keep their old URLs
--
-- A CMS slug is a public address. Renaming it without a redirect breaks every
-- link, bookmark, email and search result written against the old one, and the
-- editor's link check cannot help: it only sees links inside bodies, after they
-- are already broken.
--
-- This table records the old slug when a row's slug changes. The trigger is on
-- the table, not in a server action, so a rename cannot forget it — not from
-- the editor, an API route, a SQL fix, or a future surface. Middleware reads the
-- mapping through `resolve_content_redirect()` before the PPR shell and sends a
-- permanent (308) redirect.
--
-- Rules the trigger enforces:
--   - A rename adds old -> new for that row.
--   - A second rename repoints the row's earlier aliases at the newest slug, so
--     A -> B -> C leaves A -> C and B -> C. There is no chain to follow.
--   - A page created or moved onto a slug deletes any alias at that slug, so a
--     live page always wins over an old address.
--   - Deleting the page deletes its aliases (the FK cascades). A redirect never
--     points at a row that no longer exists.
--
-- The mapping is service-only. `resolve_content_redirect()` is the one read the
-- public surface has, and it returns a slug only when that row is published and
-- its embargo has lifted.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.content_redirects (
    source_slug      TEXT PRIMARY KEY,
    destination_slug TEXT NOT NULL,
    content_id       INTEGER NOT NULL REFERENCES public.content(id) ON DELETE CASCADE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT content_redirects_no_self
        CHECK (source_slug <> destination_slug)
);

-- The foreign key check in `check-schema-hygiene` wants a leading index on the
-- child column. The primary key covers source lookups; this covers the cascade
-- and the trigger's "repoint this page's aliases" update.
CREATE INDEX IF NOT EXISTS content_redirects_content_id_idx
    ON public.content_redirects (content_id);

ALTER TABLE public.content_redirects ENABLE ROW LEVEL SECURITY;

-- No policy: this is an address ledger, not public content. Middleware reads it
-- through the definer function below; the admin link check reads it with the
-- service role. Revoking the public roles also keeps TRUNCATE/REFERENCES/
-- TRIGGER out of their hands, which RLS would not govern.
REVOKE ALL ON public.content_redirects FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.content_redirects TO service_role;

CREATE OR REPLACE FUNCTION public.record_content_redirect()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- The page now at NEW.slug owns that address. Delete any alias there,
    -- including one this same row recorded in an earlier cycle (B -> A after
    -- A -> B), so a redirect can never point at its own source.
    DELETE FROM public.content_redirects
     WHERE source_slug = NEW.slug;

    IF TG_OP = 'UPDATE' AND OLD.slug IS DISTINCT FROM NEW.slug THEN
        -- Every alias this page already had now points at the newest slug.
        UPDATE public.content_redirects
           SET destination_slug = NEW.slug
         WHERE content_id = NEW.id
           AND destination_slug = OLD.slug;

        INSERT INTO public.content_redirects (source_slug, destination_slug, content_id)
        VALUES (OLD.slug, NEW.slug, NEW.id)
        ON CONFLICT (source_slug) DO UPDATE
            SET destination_slug = EXCLUDED.destination_slug,
                content_id = EXCLUDED.content_id;
    END IF;

    RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_content_redirect() FROM PUBLIC;

DROP TRIGGER IF EXISTS content_record_redirect ON public.content;
CREATE TRIGGER content_record_redirect
    AFTER INSERT OR UPDATE OF slug ON public.content
    FOR EACH ROW EXECUTE FUNCTION public.record_content_redirect();

/*
 * The one public read of the mapping.
 *
 * Returns the current slug only when the destination is live and visible. An
 * alias pointing at a draft, a future schedule or a deleted row therefore
 * returns NULL, middleware passes the request through, and the route renders
 * its normal Not Found rather than redirecting a reader to a page they cannot
 * see.
 *
 * `p_slug` is a parameter, never interpolated. The function returns a slug, not
 * a URL; middleware validates it as one same-site segment before building the
 * location, so a row cannot become an open redirect.
 */
CREATE OR REPLACE FUNCTION public.resolve_content_redirect(p_slug text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT c.slug
      FROM public.content_redirects r
      JOIN public.content c ON c.id = r.content_id
     WHERE r.source_slug = p_slug
       AND c.status = 'publish'
       AND (c.published_at IS NULL OR c.published_at <= now())
     LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.resolve_content_redirect(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_content_redirect(text)
    TO anon, authenticated, service_role;

COMMENT ON TABLE public.content_redirects IS
    'Old CMS slugs recorded by the content_record_redirect trigger. Resolved by resolve_content_redirect(); never read directly by the public client.';
COMMENT ON COLUMN public.content_redirects.source_slug IS
    'The address that used to serve this page. Primary key: one old URL resolves to one page.';
COMMENT ON COLUMN public.content_redirects.destination_slug IS
    'The page slug after the rename. Kept for the admin link check; the public resolver reads content.slug so a later rename follows the row.';
