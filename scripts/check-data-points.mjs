#!/usr/bin/env bun
/**
 * Data-points gate: seeds ↔ readers in both directions, plus the fallback
 * literal each reader paints before its read resolves.
 *
 * `data_points` is the copy store, and a wired screen reads a key with its JSX
 * literal as the fallback. That contract has three failure modes, all invisible
 * to types and tests alike:
 *
 *   - A seed nobody reads. The CMS shows the row, an editor changes it, and
 *     nothing on the site moves — or worse, the screen was seeded against a UI
 *     revision that never shipped. This repo has 35 of those: the `admin.*`
 *     wave in 20261016130000 named "Operations Dashboard" and "Chapter Store
 *     Catalog", neither of which ever appeared in `src/`.
 *   - A read nobody seeded. The literal silently wins on every render, so the
 *     string stops being CMS-editable with no signal at all. `account.tabs.*`
 *     was read under a plural name for months while the seeds carried the
 *     singular `account.tab.*`.
 *   - A fallback that disagrees with its seed. The fetched value replaces the
 *     literal the moment the read succeeds, so the string a visitor sees
 *     depends on Supabase being reachable — and the editor reads the CMS,
 *     changes the row, and cannot see that the screen was already telling a
 *     different story. 42 of these shipped: `walle.action.clear` read "Reset
 *     conversation" against a seed saying "Clear conversation", and the list
 *     was aligned to the shipped copy by 20261017040000.
 *
 * What it checks, read-only:
 *   1. every key seeded in `supabase/migrations/*.sql` is read somewhere in
 *      `src/` — as `name="key"`, `dataPoints['key']`, or the key quoted in a
 *      file (keys are also held in arrays and passed as props), or matches a
 *      template/concat prefix the source builds at render time;
 *   2. every key read via `name=` / `dataPoints[...]` in `src/` has a seed;
 *   3. every fallback literal — `dataPoints['key'] || 'literal'`,
 *      `<DataPoint name="key">literal</DataPoint>`, or a `'key': 'literal'`
 *      map entry (the shape a page passes as `initialData`) — appears among
 *      the string literals of the key's seed rows. The seed side accepts any
 *      literal of the rows rather than a guessed value position, because the
 *      tuple order varies per migration file — some write (key, group, label,
 *      value), others (key, value, group, label), and a later single-key
 *      `UPDATE ... SET value = ... WHERE key = ...` changes the wording
 *      without writing a new row. The cost is that a fallback carrying a
 *      superseded wording is out of this gate's reach; that is accepted rather
 *      than guessed at. A fallback containing a JSX expression is counted as
 *      skipped, never compared — except the shared-copy form in check 4.
 *   4. every `<DataPoint name="key">{CONSTANT.property}</DataPoint>` fallback
 *      has a `SHARED_COPY_BINDINGS` entry naming its module, constant and
 *      property. The guard reads the literal from the module source and
 *      compares it with the key's seed exactly as in check 3. A
 *      member-expression child with no binding fails instead of being skipped,
 *      so moving a label into a module cannot silently retire the check.
 *
 * Exemptions are explicit and reviewed:
 *   - `DERIVED_KEY_FAMILIES` — keys built at runtime from another key's value,
 *     which no static scan can connect to its seed. Each family says where.
 *   - `scripts/data-points-baseline.json` — findings a human accepted with a
 *     reason ("pending wiring", "no matching UI", "superseded"). The baseline
 *     is a ratchet: it fails when a listed finding stops being a finding, so a
 *     fix cannot leave its excuse behind.
 *
 * Regenerate the baseline after reviewing new findings:
 *   bun scripts/check-data-points.mjs --update-baseline
 * (new entries are written with a TODO reason that must be replaced by hand).
 *
 * The fixture suite in `scripts/__tests__/data-points-guard.test.mjs` runs
 * this script against a temporary tree with `--root`; the flag changes which
 * tree is read, never which checks run.
 */
import { dirname, join, normalize, relative } from 'node:path';

/**
 * The tree to read. `--root` exists for the fixture suite in
 * `scripts/__tests__/data-points-guard.test.mjs`, which builds a temporary
 * repo and asks the real script to judge it.
 */
function readRootArg() {
  const index = process.argv.indexOf('--root');
  if (index === -1) return '.';
  const value = process.argv[index + 1];
  if (!value) {
    console.error('data-points: --root needs a directory');
    process.exit(2);
  }
  return value;
}

const ROOT = readRootArg();
const MIGRATIONS_DIR = join(ROOT, 'supabase/migrations');
const SRC_DIR = join(ROOT, 'src');
const BASELINE_PATH = join(ROOT, 'scripts/data-points-baseline.json');

/**
 * Key families that are assembled at runtime from another seed's value, so no
 * static scan can see the finished key. Every entry must name the site that
 * builds it — a broad pattern here silently switches the gate off.
 */
const DERIVED_KEY_FAMILIES = [
  {
    pattern: /^choir\.player\.track\d+_(duration|url)$/,
    reason: "ChoirAudioPlayer derives these from the track's title key",
  },
];

/**
 * Fallbacks held in a shared copy module rather than typed in JSX.
 *
 * `{NEWSLETTER_CARD_COPY.tag}` is a JSX expression, so the literal scan cannot
 * see the string, and the seed comparison silently stops covering it. Each
 * binding names the key, module, constant and property; the guard reads the
 * value from the module source and compares it with the seed. A
 * member-expression child with no binding is a failure, not a skip.
 */
const SHARED_COPY_BINDINGS = [
  {
    key: 'news.bulletin_tag',
    module: 'src/components/newsletters/newsletter-card-copy.ts',
    constant: 'NEWSLETTER_CARD_COPY',
    property: 'tag',
  },
  {
    key: 'news.read_bulletin',
    module: 'src/components/newsletters/newsletter-card-copy.ts',
    constant: 'NEWSLETTER_CARD_COPY',
    property: 'readFullIssue',
  },
];

/** A row inside a data_points INSERT: `('<key>', …`. The key is always first. */
const KEY_ROW_RE = /\(\s*'([a-z0-9][a-z0-9_.]*)'\s*,/;

/** A single-key seed value update: `SET value = '…' … WHERE key = '…'`. */
const SEED_UPDATE_RE =
  /UPDATE\s+(?:public\.)?data_points\s+SET\s+value\s*=\s*'((?:[^']|'')*)'\s+WHERE\s+key\s*=\s*'([a-z0-9][a-z0-9_.]*)'/gis;

/** A row that owns its line — the only rows whose literals can be collected. */
const FULL_ROW_RE = /^\s*\(\s*'[a-z0-9][a-z0-9_.]*'\s*,/;

/** SQL string literals; `''` is the escape for an embedded quote. */
const SQL_LITERAL_RE = /'((?:[^']|'')*)'/g;

/** A dotted lowercase key — the shape every data point key has. */
const DOTTED_KEY_RE = /^[a-z0-9][a-z0-9_]*(\.[a-z0-9_]+)+$/;

const MIGRATION_NAME_RE = /^\d{14}.*\.sql$/;

/** A whole DataPoint element; the child form decides how it is resolved. */
const DATA_POINT_BLOCK_RE = /<DataPoint\b([^>]*)>([\s\S]*?)<\s*\/\s*DataPoint>/g;

/** A named import whose source can resolve to a repository module. */
const NAMED_IMPORT_RE = /import\s+\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]/g;

/** A namespace import whose source can resolve to a repository module. */
const NAMESPACE_IMPORT_RE =
  /import\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s+['"]([^'"]+)['"]/g;

/** `const COPY = NEWSLETTER_CARD_COPY` or `const COPY = MODULE.CONSTANT`. */
const OBJECT_ALIAS_RE =
  /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([A-Za-z_$][\w$]*)(?:\s*\.\s*([A-Za-z_$][\w$]*))?\s*;/g;

/** `const label = COPY.tag` or `const label = COPY['tag']`. */
const COPY_ALIAS_RE =
  /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([A-Za-z_$][\w$]*)\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*['"]([^'"]+)['"]\s*\])\s*;/g;

/** `const { tag, readFullIssue: read } = COPY`. */
const COPY_DESTRUCTURE_RE =
  /\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*([A-Za-z_$][\w$]*)\s*;/g;

/** A fallback child that is exactly one identifier or member reference. */
const DIRECT_CHILD_RE =
  /^\{\s*([A-Za-z_$][\w$]*)\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*['"]([^'"]+)['"]\s*\])?\s*\}$/;

/** The literal `name=` shapes; a computed name is not a static read. */
const JSX_NAME_RES = [
  /\bname=\s*"([a-z0-9][a-z0-9_.]*)"/,
  /\bname=\s*'([a-z0-9][a-z0-9_.]*)'/,
  /\bname=\{\s*'([a-z0-9][a-z0-9_.]*)'\s*\}/,
  /\bname=\{\s*"([a-z0-9][a-z0-9_.]*)"\s*\}/,
];

/** The three fallback shapes the equality check reads. */
const INLINE_SINGLE_RE =
  /\bdataPoints\[\s*'([a-z0-9][a-z0-9_.]*)'\s*\]\s*(?:\|\||\?\?)\s*'((?:[^'\\]|\\.)*)'/g;
const INLINE_DOUBLE_RE =
  /\bdataPoints\[\s*"([a-z0-9][a-z0-9_.]*)"\s*\]\s*(?:\|\||\?\?)\s*"((?:[^"\\]|\\.)*)"/g;
const JSX_BLOCK_RE = /<DataPoint\b[^>]*>\s*([^<{][^<]*?)\s*<\s*\/\s*DataPoint>/gs;
const JSX_NAME_RE = /\bname=\s*[{"']+([a-z0-9][a-z0-9_.]*)/;
const MAP_ENTRY_RE = /'([a-z0-9][a-z0-9_.]*)'\s*:\s*'((?:[^'\\]|\\.)*)'/g;

/** HTML entities a JSX child carries instead of the character itself. */
const ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&hellip;': '…',
  '&mdash;': '—',
  '&ndash;': '–',
  '&ldquo;': '\u201c',
  '&rdquo;': '\u201d',
  '&lsquo;': '\u2018',
  '&rsquo;': '\u2019',
  '&rarr;': '→',
  '&larr;': '←',
  '&nbsp;': ' ',
  '&middot;': '·',
};

/**
 * JSX child text as it renders: `{' '}` joins collapse, entities decode, and
 * whitespace runs (indentation, newlines) collapse to single spaces.
 */
function decodeJsxText(raw) {
  let out = raw.replaceAll(/\{' '\}/g, ' ').replaceAll(/\{'\s'\}/g, ' ');
  for (const [entity, character] of Object.entries(ENTITIES)) {
    out = out.replaceAll(entity, character);
  }
  return out.replaceAll(/\s+/g, ' ').trim();
}

/**
 * The migration filenames in the migrations directory.
 *
 * `Bun.Glob` rather than `node:fs`'s `readdir`: the pattern states the
 * query, and the walk does not block the event loop. A missing directory
 * throws, exactly as `readdirSync` did.
 */
async function listMigrations() {
  const glob = new Bun.Glob('*.sql');
  const files = [];
  for await (const name of glob.scan({ cwd: MIGRATIONS_DIR })) files.push(name);
  return files;
}

/**
 * seed key -> Set(migration files that write it), plus the string literals
 * written for the key. Only data_points rows count, and only a row that owns
 * its line contributes literals — a mid-line `('key',` inside some other
 * statement would otherwise collect the wrong strings. (Rows are single-line;
 * a wrapped row contributes no literals, and a reviewer adjudicates the
 * finding it raises.) A single-key `UPDATE ... SET value` adds its literal
 * too, because it changes the current wording without writing a row.
 */
/** True when SQL text at `index` sits inside a `--` or block comment. */
function isSqlCommented(text, index) {
  const lineStart = text.lastIndexOf('\n', index - 1) + 1;
  if (text.slice(lineStart, index).includes('--')) return true;
  const before = text.slice(0, index);
  return before.lastIndexOf('/*') > before.lastIndexOf('*/');
}

async function readSeeds() {
  const seeds = new Map();
  const seedLiterals = new Map();
  const updates = [];
  for (const file of (await listMigrations()).filter((f) => MIGRATION_NAME_RE.test(f)).sort()) {
    const text = await Bun.file(join(MIGRATIONS_DIR, file)).text();
    for (const m of text.matchAll(SEED_UPDATE_RE)) {
      if (isSqlCommented(text, m.index)) continue;
      updates.push({ key: m[2], literal: m[1].replaceAll("''", "'") });
    }
    let inDataPoints = false;
    for (const line of text.split('\n')) {
      if (/INSERT\s+INTO\s+(public\.)?data_points\b/i.test(line)) inDataPoints = true;
      if (inDataPoints) {
        const m = line.match(KEY_ROW_RE);
        if (m) {
          const files = seeds.get(m[1]) ?? new Set();
          files.add(file);
          seeds.set(m[1], files);
          if (FULL_ROW_RE.test(line)) {
            const tail = line.slice(m.index + m[0].length);
            // A `--` comment can only trail the row, after its closing paren;
            // an en dash run inside a value is not a comment.
            const close = tail.lastIndexOf(')');
            const comment = close === -1 ? -1 : tail.indexOf('--', close);
            const set = seedLiterals.get(m[1]) ?? new Set();
            for (const lit of (comment === -1 ? tail : tail.slice(0, comment)).matchAll(
              SQL_LITERAL_RE,
            )) {
              set.add(lit[1].replaceAll("''", "'"));
            }
            seedLiterals.set(m[1], set);
          }
        }
        // Statement ends at `;` — possibly after ON CONFLICT/DO UPDATE SET.
        // A `;` inside a value is never at end-of-line, so it cannot fool this.
        if (/;\s*(--.*)?$/.test(line)) inDataPoints = false;
      }
    }
  }
  // Applied after every file so an update can appear in a migration that sorts
  // before the row it changes.
  for (const { key, literal } of updates) {
    if (!seeds.has(key)) continue;
    const set = seedLiterals.get(key) ?? new Set();
    set.add(literal);
    seedLiterals.set(key, set);
  }
  return { seeds, seedLiterals };
}

async function walk(dir, out) {
  // `Bun.Glob` rather than `node:fs`'s `readdir` + `stat` per entry. The
  // pattern states the query — "every TypeScript file under this root" — and
  // the walk does not block the event loop or stat every entry to decide
  // whether it is a directory.
  const glob = new Bun.Glob('**/*.{ts,tsx}');
  for await (const rel of glob.scan({ cwd: dir, dot: true })) {
    const segments = rel.split('/');
    if (segments.some((s) => s === '__tests__' || s === 'node_modules')) continue;
    if (rel.includes('.test.')) continue;
    out.push(join(dir, rel));
  }
  // `Bun.Glob` does not promise an order, and a report whose findings move
  // between runs cannot be diffed against the previous one.
  out.sort();
}

function put(map, key, file) {
  const files = map.get(key) ?? new Set();
  files.add(file);
  map.set(key, files);
}

/** The literal `name=` value of a DataPoint open tag; null when computed. */
function jsxLiteralName(attributes) {
  for (const re of JSX_NAME_RES) {
    const m = attributes.match(re);
    if (m && DOTTED_KEY_RE.test(m[1])) return m[1];
  }
  return null;
}

/** Remove adjacent `{' '}` joiners from a captured JSX child. */
function stripJoinerExpressions(raw) {
  return raw
    .trim()
    .replace(/^\{\s*' '\s*\}/, '')
    .replace(/\{\s*' '\s*\}$/, '')
    .trim();
}

/** Resolve an import source to a `src/` path, or null for a package. */
function resolveImportPath(file, source) {
  if (source.startsWith('@/')) return `src/${source.slice(2)}`;
  if (source.startsWith('.')) {
    // The fixture suite scans an absolute root; compare every path in the
    // same, root-relative space as the binding registry.
    return normalize(relative(ROOT, join(dirname(file), source)));
  }
  return null;
}

/** True when `resolved` names the same module as a registry path. */
function sameModule(resolved, modulePath) {
  const clean = modulePath.replace(/\.(ts|tsx)$/, '');
  return resolved === clean || resolved === `${clean}/index`;
}

/** The named imports of a file that resolve into `src/`, keyed by local name. */
function readNamedImports(text, file) {
  const imports = new Map();
  for (const m of text.matchAll(NAMED_IMPORT_RE)) {
    const module = resolveImportPath(file, m[2]);
    if (!module) continue;
    for (const part of m[1].split(',')) {
      const spec = part.trim().replace(/^type\s+/, '');
      if (!spec) continue;
      const [imported, local = imported] = spec.split(/\s+as\s+/);
      imports.set(local.trim(), { module, imported: imported.trim() });
    }
  }
  return imports;
}

/** The namespace imports of a file that resolve into `src/`, by local name. */
function readNamespaceImports(text, file) {
  const namespaces = new Map();
  for (const m of text.matchAll(NAMESPACE_IMPORT_RE)) {
    const module = resolveImportPath(file, m[2]);
    if (module) namespaces.set(m[1], { module });
  }
  return namespaces;
}

/** A direct member access of `property` on `local`, dot or bracket form. */
function memberAccessRe(local, property) {
  const name = escapeRegExp(local);
  const prop = escapeRegExp(property);
  return new RegExp(
    `\\b${name}\\s*\\.\\s*${prop}\\b|\\b${name}\\s*\\[\\s*['"]${prop}['"]\\s*\\]`,
  );
}

/** The binding for a module, exported constant and property, if registered. */
function bindingFor(module, constant, property) {
  return SHARED_COPY_BINDINGS.find(
    (binding) =>
      binding.constant === constant &&
      binding.property === property &&
      sameModule(module, binding.module),
  );
}

/** True when `text` names `identifier` outside a member expression. */
function mentionsIdentifier(text, identifier) {
  return new RegExp(`(^|[^.\\w$])${escapeRegExp(identifier)}\\b`).test(text);
}

/** True when `text` reads a member of `identifier`. */
function mentionsMember(text, identifier) {
  return new RegExp(`(^|[^.\\w$])${escapeRegExp(identifier)}\\b\\s*[.\\[]`).test(text);
}

/**
 * src/ readers, five ways:
 *   - literal: any quoted key-shaped string. A wired key is always written
 *     somewhere, even when it travels through an array or a prop.
 *   - prefix:  template literals (`donate.calc.tier.${amt}.label`) and string
 *     concatenation (`'link.' + slug`) that finish a key at render time.
 *   - explicit: `name="key"` / `dataPoints['key']` — a *use* of a key, not
 *     merely a mention, and the direction that must have a seed.
 *   - fallbacks: the literal painted before the read resolves, in the three
 *     shapes above. A pair that is really a ternary branch (`c ? 'a.b' : 'c.d'`)
 *     is skipped: its right-hand side is another key, not a value. A JSX child
 *     holding an expression, or a mis-captured arrow-function prop, is carried
 *     with `skipped: true` — counted, never compared.
 *   - shared constants: a `<DataPoint name="literal">` child that resolves to
 *     a registered module constant through the file's imports or an alias.
 *     These are carried separately because the literal lives in the module.
 */
async function readReaders() {
  const files = [];
  await walk(SRC_DIR, files);
  const literal = new Map();
  const prefix = new Map();
  const explicit = new Map();
  const fallbacks = [];
  const constantUses = [];
  const sharedCopyMentions = new Set();
  for (const file of files) {
    const text = await Bun.file(file).text();
    // Named imports, so a constant use resolves to the module it came from
    // rather than to a same-named constant in another file.
    const imports = readNamedImports(text, file);
    const namespaces = readNamespaceImports(text, file);
    const sharedLocals = new Map();
    for (const [local, spec] of imports) {
      if (
        SHARED_COPY_BINDINGS.some(
          (binding) =>
            binding.constant === spec.imported && sameModule(spec.module, binding.module),
        )
      ) {
        sharedLocals.set(local, spec);
      }
    }
    // A destructured property or a local alias is still a module value.
    // Resolve every import, not only a registered one: an alias from another
    // module must fail as unbound rather than disappear from the scan.
    const aliases = new Map();
    for (const [local, spec] of imports) {
      for (const m of text.matchAll(COPY_ALIAS_RE)) {
        if (m[2] !== local) continue;
        aliases.set(m[1], {
          module: spec.module,
          imported: spec.imported,
          property: m[3] ?? m[4],
        });
      }
      for (const m of text.matchAll(COPY_DESTRUCTURE_RE)) {
        if (m[2] !== local) continue;
        for (const part of m[1].split(',')) {
          const [property, alias] = part.trim().split(/\s*:\s*/);
          if (!property || property.startsWith('...')) continue;
          aliases.set(alias ?? property, {
            module: spec.module,
            imported: spec.imported,
            property,
          });
        }
      }
    }
    // A whole module value can be copied under another name before a member is
    // read (`const COPY = NEWSLETTER_CARD_COPY`). Without this the child
    // `{COPY.tag}` would look like a local prop and skip the seed comparison.
    for (const m of text.matchAll(OBJECT_ALIAS_RE)) {
      if (m[3]) continue;
      const spec = imports.get(m[2]);
      if (spec) {
        aliases.set(m[1], {
          module: spec.module,
          imported: spec.imported,
          property: undefined,
        });
      }
    }
    // `const COPY = NAMESPACE.CONSTANT` is the same object through a namespace.
    for (const m of text.matchAll(OBJECT_ALIAS_RE)) {
      if (!m[3]) continue;
      const namespace = namespaces.get(m[2]);
      if (namespace) {
        aliases.set(m[1], {
          module: namespace.module,
          imported: m[3],
          property: undefined,
        });
      }
    }
    // Destructuring from one of those object aliases is still the module value.
    for (const m of text.matchAll(COPY_DESTRUCTURE_RE)) {
      const root = aliases.get(m[2]);
      if (!root || root.property) continue;
      for (const part of m[1].split(',')) {
        const [property, alias] = part.trim().split(/\s*:\s*/);
        if (!property || property.startsWith('...')) continue;
        aliases.set(alias ?? property, { ...root, property });
      }
    }
    // A binding stays checked while any surface reads the constant, not just
    // a DataPoint child: the detail page paints the same tag fallback.
    for (const [local, spec] of sharedLocals) {
      for (const binding of SHARED_COPY_BINDINGS) {
        if (binding.constant === spec.imported && sameModule(spec.module, binding.module)) {
          if (memberAccessRe(local, binding.property).test(text)) {
            sharedCopyMentions.add(binding.key);
          }
        }
      }
    }
    for (const [name, alias] of aliases) {
      if (alias.property) {
        const binding = bindingFor(alias.module, alias.imported, alias.property);
        if (binding) sharedCopyMentions.add(binding.key);
        continue;
      }
      for (const binding of SHARED_COPY_BINDINGS) {
        if (
          binding.constant === alias.imported &&
          sameModule(alias.module, binding.module) &&
          memberAccessRe(name, binding.property).test(text)
        ) {
          sharedCopyMentions.add(binding.key);
        }
      }
    }

    for (const m of text.matchAll(/'([a-z0-9][a-z0-9_.]*)'/g)) put(literal, m[1], file);
    for (const m of text.matchAll(/"([a-z0-9][a-z0-9_.]*)"/g)) put(literal, m[1], file);
    for (const m of text.matchAll(/`([a-z0-9][a-z0-9_.]*)\$\{/g)) {
      if (m[1].includes('.') || m[1].endsWith('_')) put(prefix, m[1], file);
    }
    for (const m of text.matchAll(/([a-z0-9][a-z0-9_.]*)'\s*\+\s*/g)) {
      if (m[1].includes('.') || m[1].endsWith('_')) put(prefix, m[1], file);
    }
    for (const m of text.matchAll(/\bname=\s*"([a-z0-9][a-z0-9_.]*)"/g)) {
      if (DOTTED_KEY_RE.test(m[1])) put(explicit, m[1], file);
    }
    for (const m of text.matchAll(/\bname=\s*'([a-z0-9][a-z0-9_.]*)'/g)) {
      if (DOTTED_KEY_RE.test(m[1])) put(explicit, m[1], file);
    }
    for (const m of text.matchAll(/\bname=\{\s*'([a-z0-9][a-z0-9_.]*)'\s*\}/g)) {
      if (DOTTED_KEY_RE.test(m[1])) put(explicit, m[1], file);
    }
    for (const m of text.matchAll(/\bdataPoints\[\s*'([a-z0-9][a-z0-9_.]*)'\s*\]/g)) {
      put(explicit, m[1], file);
    }
    for (const m of text.matchAll(/\bdataPoints\[\s*"([a-z0-9][a-z0-9_.]*)"\s*\]/g)) {
      put(explicit, m[1], file);
    }
    for (const m of text.matchAll(DATA_POINT_BLOCK_RE)) {
      const key = jsxLiteralName(m[1]);
      // A computed name (`{step.titleKey}`) is not a static key, and its
      // fallback comes from the same untyped data — nothing to bind.
      if (!key) continue;
      const child = stripJoinerExpressions(m[2]);
      if (!child.startsWith('{')) continue;
      const direct = child.match(DIRECT_CHILD_RE);
      if (direct) {
        const ident = direct[1];
        const property = direct[2] ?? direct[3];
        const alias = aliases.get(ident);
        if (alias) {
          if (alias.property && (direct[2] || direct[3])) {
            constantUses.push({
              key,
              file,
              unresolved: `{${ident}} reads a member of a property alias`,
            });
            continue;
          }
          const property = direct[2] ?? direct[3] ?? alias.property;
          const binding = property ? bindingFor(alias.module, alias.imported, property) : null;
          if (binding) {
            constantUses.push({ key, file, binding });
          } else {
            constantUses.push({
              key,
              file,
              unresolved:
                `{${ident}${property ? `.${property}` : ''}} comes from ` +
                `${alias.module} (${alias.imported}` +
                `${property ? `.${property}` : ''}) but matches no ` +
                'SHARED_COPY_BINDINGS entry',
            });
          }
          continue;
        }
        const spec = imports.get(ident);
        if (spec) {
          const binding = property ? bindingFor(spec.module, spec.imported, property) : null;
          if (binding) {
            constantUses.push({ key, file, binding });
          } else {
            constantUses.push({
              key,
              file,
              unresolved:
                `{${ident}${property ? `.${property}` : ''}} comes from ${spec.module} ` +
                'but matches no SHARED_COPY_BINDINGS entry',
            });
          }
        }
        // A prop or local member is dynamic data, not a module fallback.
        continue;
      }
      const names = [...sharedLocals.keys(), ...aliases.keys()];
      const namesAConstant =
        names.some((name) => mentionsIdentifier(child, name)) ||
        [...imports.keys()].some((name) => mentionsMember(child, name)) ||
        [...namespaces.keys()].some((name) => mentionsMember(child, name));
      if (namesAConstant) {
        constantUses.push({
          key,
          file,
          unresolved: `the child ${JSON.stringify(child)} is not one direct constant property`,
        });
      }
    }

    for (const m of text.matchAll(INLINE_SINGLE_RE)) {
      fallbacks.push({ key: m[1], file, shape: 'inline', text: m[2].replaceAll("\\'", "'") });
    }
    for (const m of text.matchAll(INLINE_DOUBLE_RE)) {
      fallbacks.push({ key: m[1], file, shape: 'inline', text: m[2].replaceAll('\\"', '"') });
    }
    for (const m of text.matchAll(JSX_BLOCK_RE)) {
      const keyMatch = m[0].match(JSX_NAME_RE);
      if (!keyMatch) continue;
      const raw = m[1];
      // `}` or `>` in a captured child means the open tag ended early (an
      // arrow-function prop); comparing that capture would flag correct code.
      if (/\{(?!' '\})/.test(raw) || /[}>]/.test(raw)) {
        fallbacks.push({ key: keyMatch[1], file, shape: 'jsx', text: raw, skipped: true });
        continue;
      }
      fallbacks.push({ key: keyMatch[1], file, shape: 'jsx', text: decodeJsxText(raw) });
    }
    for (const m of text.matchAll(MAP_ENTRY_RE)) {
      // `c ? 'a.b' : 'c.d'` is two keys and a branch, not an entry whose value
      // is `c.d`.
      if (text.slice(0, m.index).trimEnd().endsWith('?')) continue;
      fallbacks.push({ key: m[1], file, shape: 'map', text: m[2].replaceAll("\\'", "'") });
    }
  }
  return { literal, prefix, explicit, fallbacks, constantUses, sharedCopyMentions };
}

/** Escape a literal for use inside a RegExp. */
function escapeRegExp(value) {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The body of `export const NAME = { … }` in a shared copy module, found by
 * brace matching so a nested object or a brace inside a string cannot end it
 * early.
 */
function readExportedObjectBody(text, constant) {
  const start = text.search(
    new RegExp(`\\bexport\\s+const\\s+${escapeRegExp(constant)}\\s*=\\s*\\{`),
  );
  if (start === -1) return null;
  const open = text.indexOf('{', start);
  let depth = 0;
  let quote = null;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      const newline = text.indexOf('\n', i);
      i = newline === -1 ? text.length : newline;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return null;
}

/** Object depth at `index`, ignoring strings and comments. */
function objectDepthAt(text, index) {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < index; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      const newline = text.indexOf('\n', i);
      i = newline === -1 ? index : newline;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? index : end + 1;
      continue;
    }
    if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') depth--;
  }
  return depth;
}

/** A string property of the object's top level, single- or double-quoted. */
function readObjectString(body, property) {
  const name = escapeRegExp(property);
  const re = new RegExp(
    `(?:^|[\\n,])\\s*(?:'${name}'|"${name}"|${name})\\s*:\\s*(?:'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)")`,
    'g',
  );
  for (const m of body.matchAll(re)) {
    if (objectDepthAt(body, m.index) !== 0) continue;
    return (m[1] ?? m[2]).replaceAll("\\'", "'").replaceAll('\\"', '"');
  }
  return null;
}

/**
 * Resolve every registered shared-copy binding from its module source. A
 * missing module, constant or property is a hard failure: the guard would
 * otherwise report fewer fallbacks without saying that one stopped being
 * checked.
 */
async function readSharedCopyBindings() {
  const values = [];
  const errors = [];
  const moduleText = new Map();
  const keys = new Set();
  for (const binding of SHARED_COPY_BINDINGS) {
    if (keys.has(binding.key)) {
      errors.push(`shared copy binding declared twice: ${binding.key}`);
      continue;
    }
    keys.add(binding.key);
    let text = moduleText.get(binding.module);
    if (text === undefined) {
      try {
        text = await Bun.file(join(ROOT, binding.module)).text();
        moduleText.set(binding.module, text);
      } catch {
        errors.push(`shared copy module is missing: ${binding.module} (bound to ${binding.key})`);
        continue;
      }
    }
    const body = readExportedObjectBody(text, binding.constant);
    if (body === null) {
      errors.push(
        `shared copy constant is missing: ${binding.constant} in ${binding.module} ` +
          `(bound to ${binding.key})`,
      );
      continue;
    }
    const literal = readObjectString(body, binding.property);
    if (literal === null) {
      errors.push(
        `shared copy property is missing or not a string literal: ` +
          `${binding.constant}.${binding.property} in ${binding.module} ` +
          `(bound to ${binding.key})`,
      );
      continue;
    }
    values.push({ ...binding, text: literal });
  }
  return { values, errors };
}

function mismatchId(fallback) {
  return `${fallback.key} @ ${fallback.file} (${fallback.shape})`;
}

async function readBaseline() {
  let raw = {};
  try {
    raw = JSON.parse(await Bun.file(BASELINE_PATH).text());
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    // First run: every finding is new. The fix hint below says what to do.
  }
  return {
    acceptedUnread: raw.acceptedUnread ?? {},
    acceptedUnseededReads: raw.acceptedUnseededReads ?? {},
    acceptedMismatches: raw.acceptedMismatches ?? {},
  };
}

async function writeBaseline(unread, unseeded, mismatches, previous) {
  const acceptedUnread = {};
  for (const key of unread) {
    acceptedUnread[key] = previous.acceptedUnread[key] ?? 'TODO: reason (review this finding)';
  }
  const acceptedUnseededReads = {};
  for (const key of unseeded) {
    acceptedUnseededReads[key] =
      previous.acceptedUnseededReads[key] ?? 'TODO: reason (review this finding)';
  }
  const acceptedMismatches = {};
  for (const id of mismatches) {
    acceptedMismatches[id] = previous.acceptedMismatches[id] ?? 'TODO: reason (review this finding)';
  }
  await Bun.write(
    BASELINE_PATH,
    `${JSON.stringify(
      {
        $comment:
          'Accepted data-points findings. Each entry records that a human reviewed the ' +
          'mismatch and chose a disposition: "pending wiring" (a seeded key whose screen ' +
          'wire-up is still to come), "no matching UI" (the string the seed names no longer ' +
          'exists) or "superseded" (a later key carries the copy). `acceptedUnread` and ' +
          '`acceptedUnseededReads` are keyed by data-point key; `acceptedMismatches` is ' +
          'keyed by `<key> @ <file> (<shape>)` with shape inline, jsx, map or constant. The gate fails ' +
          'when a finding is not listed here AND when a listed entry is no longer a finding, ' +
          'so a fix must delete its own excuse. Regenerate with: ' +
          'bun scripts/check-data-points.mjs --update-baseline',
        updated: new Date().toISOString().slice(0, 10),
        acceptedUnread,
        acceptedUnseededReads,
        acceptedMismatches,
      },
      null,
      2,
    )}\n`,
  );
}

// ── Main ─────────────────────────────────────────────────────────────────────

const { seeds, seedLiterals } = await readSeeds();
const { literal, prefix, explicit, fallbacks, constantUses, sharedCopyMentions } =
  await readReaders();
const { values: sharedConstants, errors: sharedConstantErrors } = await readSharedCopyBindings();

const isDerived = (key) => DERIVED_KEY_FAMILIES.some((f) => f.pattern.test(key));

const isRead = (key) => {
  if (literal.has(key)) return true;
  for (const p of prefix.keys()) if (key.startsWith(p)) return true;
  return false;
};

const usedSharedConstants = new Set(sharedCopyMentions);
for (const use of constantUses) {
  if (use.unresolved) {
    sharedConstantErrors.push(
      `shared copy fallback cannot be checked: ${use.key} @ ${use.file}\n` +
        `    ${use.unresolved}. Use one direct property reference, or a const\n` +
        `    alias, so the guard can compare the module value with the seed.`,
    );
    continue;
  }
  usedSharedConstants.add(use.binding.key);
  if (use.binding.key !== use.key) {
    sharedConstantErrors.push(
      `shared copy fallback is bound to a different key: ${use.key} @ ${use.file}\n` +
        `    {${use.binding.constant}.${use.binding.property}} is bound to ` +
        `${use.binding.key}\n` +
        `    align the DataPoint name and SHARED_COPY_BINDINGS.`,
    );
  }
}
for (const binding of sharedConstants) {
  if (!usedSharedConstants.has(binding.key)) {
    sharedConstantErrors.push(
      `shared copy binding is unused: ${binding.key} -> ` +
        `${binding.constant}.${binding.property}\n` +
        `    no DataPoint child or direct property read uses it. Remove the\n` +
        `    binding, or point it at the surface that carries the constant.`,
    );
  }
}

const unread = [...seeds.keys()].filter((key) => !isRead(key) && !isDerived(key)).sort();
const unseededReads = [...explicit.keys()].filter((key) => !seeds.has(key)).sort();

let fallbacksChecked = 0;
let fallbacksSkipped = 0;
const fallbackMismatches = [];
for (const fallback of fallbacks) {
  const seeded = seedLiterals.get(fallback.key);
  if (!seeded) continue; // an unseeded read is the connectivity check's finding
  if (fallback.skipped) {
    fallbacksSkipped++;
    continue;
  }
  fallbacksChecked++;
  if (!seeded.has(fallback.text)) fallbackMismatches.push(fallback);
}

let sharedConstantsChecked = 0;
for (const shared of sharedConstants) {
  const seeded = seedLiterals.get(shared.key);
  if (!seeded) {
    sharedConstantErrors.push(
      `shared copy fallback has no seed: ${shared.key} @ ${shared.module}\n` +
        `    add a seed row for ${shared.key} or remove the fallback constant.`,
    );
    continue;
  }
  sharedConstantsChecked++;
  if (!seeded.has(shared.text)) {
    fallbackMismatches.push({
      key: shared.key,
      file: shared.module,
      module: shared.module,
      constant: shared.constant,
      property: shared.property,
      shape: 'constant',
      text: shared.text,
    });
  }
}

if (sharedConstantErrors.length > 0) {
  console.error(`data-points: ${sharedConstantErrors.length} shared-copy finding(s)\n`);
  for (const finding of sharedConstantErrors) console.error(`  - ${finding}\n`);
  process.exit(1);
}

const updateBaseline = process.argv.includes('--update-baseline');
const baseline = await readBaseline();

if (updateBaseline) {
  await writeBaseline(
    unread,
    unseededReads,
    fallbackMismatches.map(mismatchId),
    baseline,
  );
  console.log(
    `data-points: baseline updated — ${unread.length} unread seed(s), ` +
      `${unseededReads.length} unseeded read(s), ${fallbackMismatches.length} fallback ` +
      `mismatch(es). Replace any TODO reasons by hand.`,
  );
  process.exit(0);
}

const failures = [];

for (const key of unread) {
  if (key in baseline.acceptedUnread) continue;
  const files = [...seeds.get(key)].slice(-1)[0];
  failures.push(
    `seeded but unread: ${key} (seeded in ${files})\n` +
      `    wire it (DataPoint name="${key}" / dataPoints['${key}']) or add it to\n` +
      `    ${BASELINE_PATH} with a reason`,
  );
}
for (const key of unseededReads) {
  if (key in baseline.acceptedUnseededReads) continue;
  const files = [...explicit.get(key)].slice(0, 2).join(', ');
  failures.push(
    `read but unseeded: ${key} (used in ${files})\n` +
      `    add a seed row (see a *_seed_*.sql migration) or add it to\n` +
      `    ${BASELINE_PATH} with a reason`,
  );
}
for (const fallback of fallbackMismatches) {
  const id = mismatchId(fallback);
  if (id in baseline.acceptedMismatches) continue;
  // Newest write last, so show the end of the list: a superseded wording is
  // usually the oldest.
  const literals = [...seedLiterals.get(fallback.key)];
  const shown = literals.slice(-4).map((s) => JSON.stringify(s));
  if (literals.length > 4) shown[0] = `…${shown[0]}`;
  failures.push(
    `fallback disagrees with its seed: ${id}\n` +
      `    fallback: ${JSON.stringify(fallback.text)}` +
      (fallback.shape === 'constant'
        ? ` (${fallback.constant}.${fallback.property} in ${fallback.module})`
        : '') +
      `\n` +
      `    seed literal(s) (row or update): ${shown.join(', ')}\n` +
      `    align one with the other (the shipped copy has been the reference — see\n` +
      `    20261017040000) or add "${id}" to ${BASELINE_PATH} acceptedMismatches`,
  );
}
for (const key of Object.keys(baseline.acceptedUnread)) {
  if (!unread.includes(key)) {
    failures.push(
      `baseline entry no longer needed: ${key} (it is read now — or its seed is gone)\n` +
        `    remove it from ${BASELINE_PATH}; the ratchet only shrinks`,
    );
  }
}
for (const key of Object.keys(baseline.acceptedUnseededReads)) {
  if (!unseededReads.includes(key)) {
    failures.push(
      `baseline entry no longer needed: ${key}\n` +
        `    remove it from ${BASELINE_PATH}; the ratchet only shrinks`,
    );
  }
}
const currentMismatchIds = fallbackMismatches.map(mismatchId);
for (const id of Object.keys(baseline.acceptedMismatches)) {
  if (!currentMismatchIds.includes(id)) {
    failures.push(
      `baseline entry no longer needed: ${id}\n` +
        `    remove it from ${BASELINE_PATH}; the ratchet only shrinks`,
    );
  }
}

if (failures.length > 0) {
  console.error(`data-points: ${failures.length} finding(s)\n`);
  for (const f of failures) console.error(`  - ${f}\n`);
  process.exit(1);
}

console.log(
  `data-points: OK — ${seeds.size} seed(s), ${unread.length} accepted unread, ` +
    `${explicit.size} wired key(s), ${unseededReads.length} accepted unseeded read(s), ` +
    `${fallbacksChecked} fallback(s) equal` +
    (sharedConstantsChecked > 0
      ? `, ${sharedConstantsChecked} shared copy constant(s) equal`
      : '') +
    (fallbacksSkipped > 0 ? ` (${fallbacksSkipped} expression child(ren) skipped)` : ''),
);
