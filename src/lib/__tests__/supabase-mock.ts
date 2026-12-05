/* oxlint-disable no-thenable -- models supabase-js's thenable builder; see `then` below. */
import { vi } from 'vitest';

/**
 * A faithful stand-in for a supabase-js query builder.
 *
 * ## Why this exists
 *
 * Every action test in this repo mocks the Supabase client, and each file
 * hand-rolled the smallest slice of the API its assertions needed. That is how
 * `saveContent` could call `.update().eq().select().maybeSingle()` — the shape
 * PostgREST actually requires to report whether an UPDATE matched a row — while
 * a test's `update()` returned `{ eq: () => Promise.resolve(...) }` and the
 * suite stayed green.
 *
 * The failure is symmetric and it cuts both ways:
 *
 *   - a mock **narrower** than the real client fails on correct code, which is
 *     how a real bug gets "fixed" by rewriting working code to match a toy;
 *   - a mock **wider** than the real client passes on code that would 4xx in
 *     production, which is the more expensive direction.
 *
 * So this models the parts of the builder the actions rely on, including the
 * behaviour that actually matters and is easy to get wrong:
 *
 *   - `.select()` is chainable after `.update()` / `.insert()` and is what makes
 *     the outcome observable at all. An UPDATE matching no rows returns
 *     `error: null, data: null`, indistinguishable from success without it.
 *   - Filters accumulate. `.eq('col', null)` must NOT match a null value — in
 *     PostgREST it produces `col=eq.null` and matches nothing — whereas `.is()`
 *     is the null-aware form. Actions that guess this write a precondition that
 *     silently never fires.
 *   - `maybeSingle()` returns `null` for zero rows and the row for one.
 *   - A row's `updated_at` moves on update only if the table says so, which is
 *     how a `BEFORE UPDATE` trigger is modelled.
 *
 * ## What it is not
 *
 * Not a database. No joins, no aggregates, no RLS, no transactions. Counts,
 * ordering and range paging are modelled because a pager is built out of them.
 * It models *the builder's chaining and filtering
 * semantics* so that action code can be tested against the API it will really
 * call — not Postgres. A test that needs real SQL belongs against a real
 * database, and pretending otherwise is how a `CHECK` constraint ships broken.
 */

/** A filter recorded by `.eq()` / `.is()` / `.like()`, applied by the terminal. */
interface Filter {
  kind:
    | 'eq'
    | 'is'
    | 'like'
    | 'ilike'
    | 'lte'
    | 'gte'
    | 'neq'
    | 'lt'
    | 'gt'
    | 'in'
    | 'notIn'
    | 'notIs'
    | 'imatch'
    | 'notImatch'
    | 'contains';
  column: string;
  value: unknown;
}

/** One `.order()` clause, in the order it was declared. */
interface Order {
  column: string;
  ascending: boolean;
  nullsFirst?: boolean;
}

/**
 * SQL `LIKE` with `%` as the multi-character wildcard, and nothing else
 * wildcard-shaped.
 *
 * Regex metacharacters in the pattern are escaped so they match literally,
 * which leaves `%` as the only wildcard — the only one the reference queries in
 * this codebase use: all of them are `.like('body', '%<path>%')`, asking "does
 * any row's body mention this file". SQL's `_` single-character wildcard is
 * deliberately **not** implemented. Half-supporting a wildcard would let
 * `.like('body', '%a_b%')` match where Postgres would not, which turns a real
 * reference check into a false pass — the exact failure this file exists to
 * prevent.
 *
 * `ci` is the `ILIKE` half: the same wildcard rules, case-folded. The storage
 * reference check in `deleteContentMediaRow` uses both spellings against the
 * same column, so one must not silently become the other.
 */
function likeMatches(actual: unknown, pattern: string, ci = false): boolean {
  if (typeof actual !== 'string') return false;
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const body = escaped.split('%').join('.*');
  return new RegExp(`^${body}$`, ci ? 'is' : 's').test(actual);
}

export interface MockTableConfig {
  /** Rows to serve. Mutated in place by updates, so assert on the result. */
  rows?: Record<string, unknown>[];
  /**
   * Run after the payload is merged, before the row is returned. This is where
   * a `BEFORE UPDATE` trigger is modelled:
   *
   * ```ts
   * onUpdate: (row) => { row.updated_at = new Date().toISOString(); }
   * ```
   */
  onUpdate?: (row: Record<string, unknown>) => void;
  /**
   * Run immediately before an update selects its rows. This models a concurrent
   * delete or re-key between the read that authorized the write and the write
   * itself.
   */
  beforeUpdate?: () => void;
  /** Rows returned by `.insert()`, minus whatever the trigger set. */
  insert?: Record<string, unknown>;
  onInsert?: (row: Record<string, unknown>) => void;
  /**
   * Fail only the insert, leaving reads against the same table usable. This is
   * how a unique-constraint race is modelled: the write is refused by 23505, and
   * the action's follow-up lookup can still find the row that won.
   */
  insertError?: { message: string; code?: string } | null;
  /** Force an error for the terminal operation, to exercise the failure path. */
  error?: { message: string; code?: string } | null;
  /** Fail only the delete, after reads against the same table have succeeded. */
  deleteError?: { message: string; code?: string } | null;
  /** Fail only the update, after reads against the same table have succeeded. */
  updateError?: { message: string; code?: string } | null;
  /**
   * Override the exact count reported by a read. `null` models a successful
   * response that omitted the count, which callers must not treat as zero.
   *
   * A function receives that query's own filters, which is how two parallel
   * counts over the same table are told apart. `getBroadcastRecipientCount`
   * issues an audience count (`.eq('do_not_email', false)`) and an exclusion
   * count (`.not('do_not_email', 'is', false)`) in one `Promise.all`; a
   * table-wide override answers both, so "this query's total is missing" cannot
   * be tested without also breaking the other query.
   *
   * ```ts
   * count: ({ filters }) => (filters.some((f) => f.kind === 'notIs') ? null : 12),
   * ```
   */
  count?:
    | number
    | null
    | ((query: {
        filters: readonly { kind: string; column: string; value: unknown }[];
      }) => number | null);
  /**
   * Override the count reported by an update or delete. `null` models a
   * successful write whose response omitted the count, which callers must not
   * turn into zero or a false “none exist” error.
   */
  writeCount?: number | null;
  /**
   * Omit these ids from an update's returned representation while still
   * applying the update to `rows`. Models a successful write whose
   * `return=representation` response is partial.
   */
  omitUpdateResponseIds?: string[];
  /**
   * Errors keyed on the *filter* that triggers them.
   *
   * `error` fails every query against the table, which is right for a single read
   * and useless for a function that issues several against one table and reports
   * each separately — `getBroadcastRecipientCount` is exactly that: an audience
   * count and an exclusion count over the same column, and a failure in one must
   * not be reported as the other.
   *
   * Matching on the operator as well as the column is what makes that possible:
   * both queries filter `do_not_email`, and they do it differently.
   *
   * ```ts
   * errors: [
   *   { kind: 'notIs', column: 'do_not_email', error: { message: 'scan failed' } },
   * ]
   * ```
   *
   * A list rather than a record so two entries can name the same column with
   * different operators. First match wins, so order is the precedence.
   */
  errors?: { kind: Filter['kind']; column: string; error: { message: string; code?: string } }[];
  /**
   * `.or()` and `.textSearch()` are not modelled.
   *
   * They are PostgREST *query-string* languages — `email.ilike.%x%,due_at.is.null`
   * with parenthesised grouping, and a full-text search configuration — and
   * reproducing them means reimplementing PostgREST's parser, at which point
   * this file is no longer "a stand-in for the builder's chaining semantics" and
   * is a database with none of a database's guarantees. A filter that silently
   * matched everything would be worse than an absent one, so a test that
   * reaches one must say so: set `filterRows` to the rows that filter actually
   * selects, and the mock serves exactly those.
   *
   * `.contains()` used to be on this list. It is evaluated now for the array
   * shape the app uses (see `contains`), because tag targeting is an AND whose
   * result the rows themselves can show.
   *
   * It is a list rather than a predicate so the intent stays legible in the
   * test — "this contact matched the search" — instead of becoming an
   * `unfilteredPredicate` that passes on a filter which matches nothing.
   */
  filterRows?: Record<string, unknown>[];
}

/** Whether a row satisfies every recorded filter. */
function matches(row: Record<string, unknown>, filters: readonly Filter[]): boolean {
  return filters.every(({ kind, column, value }) => {
    const actual = row[column];
    // `.eq(col, null)` does not match null in PostgREST — it stringifies to
    // `col=eq.null`. `.is(col, null)` is the form that does. Reproducing the
    // difference is the point; a mock that treats them alike would let a
    // null-precondition bug pass.
    if (kind === 'like') return likeMatches(actual, String(value));
    if (kind === 'ilike') return likeMatches(actual, String(value), true);
    if (kind === 'imatch') {
      return typeof actual === 'string' && new RegExp(String(value), 'i').test(actual);
    }
    if (kind === 'notImatch') {
      return typeof actual === 'string' && !new RegExp(String(value), 'i').test(actual);
    }
    if (kind === 'in') {
      // A null *inside* the list is the trap, not a null list: `in.(null,'CA-03')`
      // still matches the non-null entries, but the null entry compares as
      // unknown and matches nothing. So the row's own value is what has to be
      // non-null here — guarding the list instead would let a null column satisfy
      // a membership test, which is the bug the guard was meant to catch.
      if (!Array.isArray(value)) return false;
      if (actual === null || actual === undefined) return false;
      return value.includes(actual);
    }
    if (kind === 'notIn') {
      // `NOT IN (...)`: a null column is UNKNOWN, not true, so it is excluded
      // rather than kept as "not one of these".
      if (!Array.isArray(value)) return false;
      if (actual === null || actual === undefined) return false;
      return !value.includes(actual);
    }
    if (kind === 'neq') {
      // Same shape, opposite sign: `s <> 'active'` is UNKNOWN — not true — when
      // `s` is null, so a null row is excluded rather than kept as "different".
      // It is a NULL operand (`col=neq.null`) that matches nothing at all.
      if (value === null || value === undefined) return false;
      if (actual === null || actual === undefined) return false;
      return actual !== value;
    }
    if (kind === 'lt' || kind === 'lte' || kind === 'gt' || kind === 'gte') {
      // Both sides are `unknown` on the row and the filter, but `lt`/`lte` are
      // only ever applied to ordered scalars here — an ISO timestamp or a
      // number — and `a < b` / `a <= b` is exactly Postgres's comparison for
      // those. A null operand is UNKNOWN and therefore not true, on either
      // side. `lte` is the form `assertContentPublished` needs: a row published
      // exactly at `now()` is published, so the boundary is inclusive.
      if (actual === null || actual === undefined) return false;
      if (value === null || value === undefined) return false;
      if (kind === 'gt') {
        return (actual as number | string) > (value as number | string);
      }
      if (kind === 'gte') {
        return (actual as number | string) >= (value as number | string);
      }
      return kind === 'lte'
        ? (actual as number | string) <= (value as number | string)
        : (actual as number | string) < (value as number | string);
    }
    if (kind === 'contains') {
      // PostgREST `cs`: JSON/array containment. A tag filter is the only use
      // here (`tags @> '["choir"]'`), and it is an AND — every needle element
      // must be present, so chaining two `.contains()` calls selects the
      // intersection broadcast tag targeting promises. A row without an array
      // cannot contain one, and a null row is UNKNOWN rather than true.
      if (!Array.isArray(value)) return false;
      if (!Array.isArray(actual)) return false;
      return value.every((entry) => actual.includes(entry));
    }
    if (kind === 'eq') {
      if (value === null || value === undefined) return false;
      return actual === value;
    }
    // `IS NOT FALSE` / `IS DISTINCT FROM false`: true for `NULL` as well as for
    // every non-false value. The explicit null branch is what makes this differ
    // from `neq`, which drops a null row entirely.
    if (kind === 'notIs') {
      return actual !== value;
    }
    if (value === null) return actual === null || actual === undefined;
    return actual === value;
  });
}

/**
 * Apply the `.order()` clauses in declaration order.
 *
 * A stable sort is required, not a stylistic choice: `.range()` pages by offset,
 * so a query that orders on a column with ties — `created_at` across a hundred
 * rows inserted in one CSV import — must fall back to the previous clause's
 * order or two identical `.range()` calls return different rows. That
 * instability is what `applyAudienceFilters` was fixed for.
 */
function applyOrder<T extends Record<string, unknown>>(rows: T[], orders: readonly Order[]): T[] {
  if (orders.length === 0) return rows;
  return [...rows].sort((a, b) => {
    for (const { column, ascending, nullsFirst } of orders) {
      const left = a[column];
      const right = b[column];
      const leftNull = left === null || left === undefined;
      const rightNull = right === null || right === undefined;
      // Postgres defaults to NULLS LAST for ASC and NULLS FIRST for DESC; the
      // mock follows that default and honours an explicit override.
      if (leftNull || rightNull) {
        if (leftNull && rightNull) continue;
        const nullsLast = ascending;
        const nullIsFirst = nullsFirst ?? !nullsLast;
        return leftNull ? (nullIsFirst ? -1 : 1) : nullIsFirst ? 1 : -1;
      }
      if (left === right) continue;
      const cmp = left < right ? -1 : 1;
      return ascending ? cmp : -cmp;
    }
    return 0;
  });
}

export class MockQueryBuilder {
  private filters: Filter[] = [];
  private orders: Order[] = [];
  private columns: string | null = null;
  private limitCount: number | null = null;
  private rangeBounds: { from: number; to: number } | null = null;
  private headOnly = false;
  /** An insert takes one object or a chunk of them, as PostgREST does. */
  private payload: Record<string, unknown> | Record<string, unknown>[] | null = null;
  private mode: 'select' | 'update' | 'insert' | 'delete' = 'select';
  /** Set by `.upsert()`; insert-with-conflict handling instead of a plain insert. */
  private upsertMode = false;
  private upsertConflictColumns: string[] | null = null;
  private upsertIgnoreDuplicates = false;
  /** True once `.or()` / `.textSearch()` (or a non-array `.contains()`) has run. */
  private unmodelledFilter = false;

  constructor(private readonly config: MockTableConfig) {}

  select(columns = '', options?: { count?: string; head?: boolean }) {
    this.columns = columns;
    if (options?.head) this.headOnly = true;
    // `count: 'exact'` makes PostgREST report the number of rows the *filters*
    // matched, which is not the number of rows returned once `.range()` has sliced
    // them. That distinction is the whole basis of a pager: a caller rendering
    // `data.length` as the total tells a chapter with 72 campaigns it has 25, and
    // the older 47 become unreachable with nothing on screen saying why.
    //
    // Modelled as the pre-slice count, which the terminal already computes.
    // (`filtered.length` below is already the pre-slice count — exactly what
    // PostgREST returns. No flag needed, and no empty branch either: the note
    // that used to sit in an `if (options?.count) {}` read as an unfinished
    // implementation, so it lives here as prose instead.)
    void options?.count;
    // `select` after `update`/`insert` is what asks for the affected rows back.
    // It must not reset the operation, or a chain like
    // `.update(row).eq(id, 1).select('id')` would become a read.
    if (this.mode === 'select') this.mode = 'select';
    this.columns = columns;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ kind: 'eq', column, value });
    return this;
  }

  neq(column: string, value: unknown) {
    this.filters.push({ kind: 'neq', column, value });
    return this;
  }

  lt(column: string, value: unknown) {
    this.filters.push({ kind: 'lt', column, value });
    return this;
  }

  gt(column: string, value: unknown) {
    this.filters.push({ kind: 'gt', column, value });
    return this;
  }

  lte(column: string, value: unknown) {
    this.filters.push({ kind: 'lte', column, value });
    return this;
  }

  gte(column: string, value: unknown) {
    this.filters.push({ kind: 'gte', column, value });
    return this;
  }

  in(column: string, values: readonly unknown[]) {
    this.filters.push({ kind: 'in', column, value: values });
    return this;
  }

  like(column: string, pattern: string) {
    this.filters.push({ kind: 'like', column, value: pattern });
    return this;
  }

  /**
   * Case-insensitive `LIKE` — `col=ilike.%x%`. A distinct method rather than a
   * flag on `like`, because supabase-js distinguishes them and a caller writes
   * one or the other deliberately: the storage reference check in
   * `deleteContentMediaRow` asks about `content.body` with `.ilike` while the
   * CRM search sanitises its term before it becomes one.
   */
  ilike(column: string, pattern: string) {
    this.filters.push({ kind: 'ilike', column, value: pattern });
    return this;
  }

  filter(column: string, operator: string, value: unknown) {
    if (operator === 'imatch' && typeof value === 'string') {
      this.filters.push({ kind: 'imatch', column, value });
      return this;
    }
    this.unmodelledFilter = true;
    return this;
  }

  is(column: string, value: unknown) {
    this.filters.push({ kind: 'is', column, value });
    return this;
  }

  /**
   * `.not(column, operator, value)` — the PostgREST `not.<op>.<value>` form.
   *
   * `is` and `in` are modelled. `not.is.false` is SQL `IS NOT FALSE`, true for
   * `NULL` as well as `true`; it is how a query says "every state except this
   * one", which `.neq` cannot express. `not.in` is what the content list's
   * "Hide unreachable" filter uses to exclude every reserved and legacy slug in
   * one predicate.
   *
   * `.neq` and `not.is` are genuinely different, which is the trap:
   * `.neq(col, false)` is `col <> false`, and a NULL row is UNKNOWN rather than
   * true, so it is **excluded** — the opposite of what "everything except opted
   * in" means. Getting that backwards turns a consent audit into a mail run.
   */
  not(column: string, operator: string, value: unknown) {
    /*
     * Unmodelled operators fail loudly rather than degrading. The old code set
     * `unmodelledFilter` *and* pushed the filter as `notIs`, so
     * `.not('x','eq','y')` against a declared `filterRows` silently got `IS
     * NOT` semantics — the exact inversion the `neq`-vs-`not` note above
     * warns about, manufactured by the mock itself.
     */
    if (operator === 'in') {
      if (typeof value !== 'string') {
        this.unmodelledFilter = true;
        return this;
      }
      const list = value
        .trim()
        .replace(/^\(/, '')
        .replace(/\)$/, '')
        .split(',')
        .map((entry) => entry.trim().replace(/^["']|["']$/g, ''))
        .filter((entry) => entry.length > 0);
      this.filters.push({ kind: 'notIn', column, value: list });
      return this;
    }
    if (operator === 'imatch') {
      if (typeof value !== 'string') {
        this.unmodelledFilter = true;
        return this;
      }
      this.filters.push({ kind: 'notImatch', column, value });
      return this;
    }
    if (operator !== 'is') {
      this.unmodelledFilter = true;
      return this;
    }
    this.filters.push({ kind: 'notIs', column, value });
    return this;
  }

  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }) {
    this.orders.push({
      column,
      ascending: options?.ascending ?? true,
      ...(options?.nullsFirst === undefined ? {} : { nullsFirst: options.nullsFirst }),
    });
    return this;
  }

  /**
   * `.range(from, to)` is an **inclusive** 0-indexed slice, as in PostgREST —
   * `.range(0, 49)` is fifty rows, and `.range(50, 99)` the next fifty.
   *
   * Off-by-one here is invisible in a test that reads one page and invisible in
   * a test that asserts a total, so it is modelled explicitly rather than left
   * to whichever arithmetic the mock happened to use.
   */
  range(from: number, to: number) {
    this.rangeBounds = { from, to };
    return this;
  }

  /**
   * `.or()` — PostgREST's query-string language, which this mock does not
   * parse.
   *
   * Recording that it was called is what stops `filterRows` being silently
   * ignored: a test that forgot to declare the result set gets **no rows**,
   * which fails loudly, rather than every row, which would pass without ever
   * exercising the filter. `.textSearch()` below shares that contract;
   * `.contains()` is evaluated for arrays and documented in its own method.
   */
  or(_filter: string): this {
    this.unmodelledFilter = true;
    return this;
  }

  /**
   * `.contains(column, value)` — PostgREST `cs`, i.e. containment.
   *
   * Evaluated for arrays: `tags @> '["choir"]'`. That is an AND, so chaining
   * `.contains('tags', ['housing']).contains('tags', ['health'])` selects the
   * intersection — the broadcast resolver's targeting relies on it, and a mock
   * that recorded the calls without applying them left that behaviour untested.
   *
   * An object or scalar needle stays unmodelled, and the terminal serves no rows
   * for it: returning nothing for a filter this file cannot evaluate is the
   * documented contract. Guessing at nested-object containment would be worse
   * than the loud failure.
   */
  contains(column: string, value: unknown): this {
    if (!Array.isArray(value)) {
      this.unmodelledFilter = true;
      return this;
    }
    this.filters.push({ kind: 'contains', column, value });
    return this;
  }

  textSearch(_column: string, _query: string, _options?: unknown): this {
    this.unmodelledFilter = true;
    return this;
  }

  update(payload: Record<string, unknown>) {
    this.payload = payload;
    this.mode = 'update';
    return this;
  }

  insert(payload: Record<string, unknown> | Record<string, unknown>[]) {
    this.payload = payload;
    this.mode = 'insert';
    return this;
  }

  /**
   * `.upsert()` — insert, or leave/update a row that conflicts on `onConflict`.
   *
   * The broadcast dispatch-failure path seeds its recipient ledger with
   * `onConflict: 'broadcast_id,email', ignoreDuplicates: true`. Without this
   * method the shared mock threw `upsert is not a function` before the code
   * under test could report the failure it was written to report.
   *
   * A conflict key is compared on the row's existing values; a missing
   * `onConflict` is a plain insert, as PostgREST treats it. `ignoreDuplicates`
   * keeps the first row; otherwise the new values are merged into it, matching
   * the two shapes the codebase uses.
   */
  upsert(
    payload: Record<string, unknown> | Record<string, unknown>[],
    options?: { onConflict?: string; ignoreDuplicates?: boolean }
  ) {
    this.payload = payload;
    this.mode = 'insert';
    this.upsertMode = true;
    this.upsertConflictColumns = options?.onConflict
      ? options.onConflict.split(',').map((column) => column.trim())
      : null;
    this.upsertIgnoreDuplicates = options?.ignoreDuplicates ?? false;
    return this;
  }

  delete() {
    this.mode = 'delete';
    return this;
  }

  /**
   * `.limit(n)` is a terminal *and* a filter.
   *
   * It is terminal because `deleteContentImage` awaits
   * `.select('id').like('body', '%…%').limit(1)` directly with no
   * `.maybeSingle()`, so the promise has to come from here. It is also a filter,
   * because ignoring the number would let a row past a `limit(1)` that Postgres
   * would never return — and a reference check that finds a row it should not
   * is a false *refusal*, which blocks a legitimate delete.
   */
  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  private terminal() {
    const config = this.config;
    if (config.error) return { error: config.error, count: null, data: null };
    if (config.errors) {
      for (const { kind, column, error } of config.errors) {
        if (this.filters.some((f) => f.kind === kind && f.column === column)) {
          return { error, count: null, data: null };
        }
      }
    }

    if (this.mode === 'delete') {
      if (config.deleteError) return { error: config.deleteError, count: null, data: null };
      const found = config.rows ?? [];
      const affected = found.filter((row) => matches(row, this.filters));
      // Removed from the backing array rather than blanked: a caller that
      // re-reads the row afterwards must not find it still there.
      for (const row of affected) {
        const at = found.indexOf(row);
        if (at >= 0) found.splice(at, 1);
      }
      // Without a `.select()` there is no row to return — but *with* one there
      // is. supabase-js sends `Prefer: return=representation` for
      // `.delete().select(...)`, which PostgREST honours, and
      // `deleteCRMTask` depends on it: it chains `.select('contact_id')` and
      // needs the deleted row to write an activity against. Returning `null`
      // unconditionally made `.single()` a PGRST116 and the action reported
      // failure for a delete that had worked — a mock narrower than the client
      // failing correct code, which is the failure mode this file exists to
      // prevent.
      const affectedCount = config.writeCount === undefined ? affected.length : config.writeCount;
      if (this.columns === null) return { error: null, count: affectedCount, data: null };
      return {
        error: null,
        count: affectedCount,
        data: affected.map((row) => this.#project(row)),
      };
    }

    if (this.mode === 'insert') {
      if (config.insertError) {
        return { error: config.insertError, count: null, data: null };
      }
      // `.insert()` takes an object *or* an array, and PostgREST answers an
      // insert that asked for the rows back with an array either way — a
      // chunked CSV import does `(created || []).map(...)` on the result, so a
      // single-row reply here would break a correct caller with
      // `map is not a function`. `.single()` unwraps the one-element array, so
      // returning an array does not disturb the `.insert().select().single()`
      // chains elsewhere.
      const payloads = Array.isArray(this.payload)
        ? this.payload
        : [this.payload ?? ({} as Record<string, unknown>)];
      const inserted: Record<string, unknown>[] = [];
      for (const entry of payloads) {
        if (this.upsertMode && this.upsertConflictColumns?.length) {
          const conflictColumns = this.upsertConflictColumns;
          const existing = config.rows?.find((row) =>
            conflictColumns.every((column) => row[column] === entry[column])
          );
          if (existing) {
            if (!this.upsertIgnoreDuplicates) Object.assign(existing, entry);
            inserted.push(existing);
            continue;
          }
        }
        const row = { ...config.insert, ...entry };
        config.onInsert?.(row);
        config.rows?.push(row);
        inserted.push(row);
      }
      if (this.columns === null) return { error: null, count: inserted.length, data: null };
      return {
        error: null,
        count: inserted.length,
        data: inserted.map((row) => this.#project(row)),
      };
    }

    // `.or()` / `.textSearch()` narrow the result set to `filterRows`, while
    // `.contains()` is evaluated with the other filters: a
    // search narrowed to one contact must still honour the `.eq('id', …)` the
    // code put in front of it, or the test would pass a query that returns
    // every row.
    if (this.mode === 'update') {
      if (config.updateError) return { error: config.updateError, count: null, data: null };
      config.beforeUpdate?.();
    }
    const base = this.unmodelledFilter ? config.filterRows : config.rows;

    if (this.mode === 'update') {
      const affected = (base ?? []).filter((row) => matches(row, this.filters));
      for (const row of affected) {
        Object.assign(row, this.payload ?? {});
        config.onUpdate?.(row);
      }
      // No `.select()`: PostgREST returns nothing, and the caller cannot tell a
      // no-match write from a successful one. That is precisely why the actions
      // ask for the row back.
      const affectedCount = config.writeCount === undefined ? affected.length : config.writeCount;
      if (this.columns === null) return { error: null, count: affectedCount, data: null };
      // `return=representation` answers with an array, exactly as insert does.
      // `.single()` / `.maybeSingle()` unwrap it; a bulk update reads every
      // affected row from it.
      const returned = affected.filter(
        (row) => !config.omitUpdateResponseIds?.includes(String(row.id))
      );
      return {
        error: null,
        count: affectedCount,
        data: returned.length === 0 ? null : returned.map((row) => this.#project(row)),
      };
    }

    const ordered = applyOrder(base ?? [], this.orders);
    const filtered = ordered.filter((row) => matches(row, this.filters));

    // `.range()` and `.limit()` are both slice operators and both apply *after*
    // ordering; `.range()` wins when both are present because it is the more
    // specific of the two in the chains this codebase writes.
    //
    // Both counts below come from `filtered`, never from `page`. That is the
    // distinction a pager depends on: `count: 'exact'` reports how many rows the
    // *filters* matched, while `data` holds the slice. A mock returning the slice
    // length would make `totalCount === data.length` always true, and a test
    // asserting a pager would pass while the real UI told a chapter with 72
    // campaigns it had 25 and made the other 47 unreachable.
    let page = filtered;
    if (this.rangeBounds) {
      const { from, to } = this.rangeBounds;
      page = page.slice(from, to + 1);
    } else if (this.limitCount !== null) {
      page = page.slice(0, this.limitCount);
    }

    // `head: true` asks for the count and no rows — which is how the KPI cards
    // are read. Returning rows there would let a test pass against a page of
    // data the real query never fetches.
    const override = config.count;
    const reportCount =
      override === undefined
        ? filtered.length
        : typeof override === 'function'
          ? override({ filters: this.filters })
          : override;
    if (this.headOnly) return { error: null, count: reportCount, data: null };

    const projected = page.map((row) => this.#project(row));
    return { error: null, count: reportCount, data: projected };
  }

  /** Narrow to the requested columns, leaving `*` and `''` as the whole row. */
  #project(row: Record<string, unknown>): Record<string, unknown> {
    const columns = this.columns;
    if (!columns || columns === '*') return { ...row };
    const wanted = columns
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    const out: Record<string, unknown> = {};
    for (const column of wanted) {
      // PostgREST extracts a JSON field (`payload->>action`) and names the
      // result after the key. The audit-outbox health reader relies on this so
      // it does not have to ship every record's whole before/after payload;
      // without modelling it here the mock would return no labels and make
      // that query look broken.
      const match = column.match(/^(\w+)->>(\w+)$/);
      if (!match) {
        out[column] = row[column];
        continue;
      }
      const [, source, key] = match;
      if (!source || !key) {
        out[column] = row[column];
        continue;
      }
      const value = row[source];
      out[key] =
        value && typeof value === 'object' && !Array.isArray(value)
          ? (value as Record<string, unknown>)[key]
          : null;
    }
    return out;
  }

  async maybeSingle() {
    const { error, data } = this.terminal();
    if (error) return { error, data: null };
    if (data === null) return { error: null, data: null };
    const rows = Array.isArray(data) ? data : [data];
    return { error: null, data: rows[0] ?? null };
  }

  async single() {
    const { error, data } = this.terminal();
    if (error) return { error, data: null };
    const rows = Array.isArray(data) ? data : data ? [data] : [];
    if (rows.length !== 1) {
      return {
        error: {
          message: 'JSON object requested, multiple (or no) rows returned',
          code: 'PGRST116',
        },
        data: null,
      };
    }
    return { error: null, data: rows[0] };
  }

  /**
   * The builder is a thenable, because supabase-js's is.
   *
   * `deleteContent` awaits `adminClient.from('content').delete().eq('id', id)`
   * with no terminal method at all, so a mock without this throws `TypeError:
   * not a function` on a line that is correct. Modelling the thenable is the
   * whole reason this file exists.
   *
   * `PostgrestSingleResponse` is the resolved type, and the signature is a real
   * `PromiseLike` rather than a hand-rolled `(value) => unknown`. The looser
   * shape did not merely read worse: it made the builder unassignable to
   * `PromiseLike<T>`, so a test could not await one without a cast.
   */
  // biome-ignore lint/suspicious/noThenProperty: intentional thenable, see above
  then<TResult1 = PostgrestSingleResponse, TResult2 = never>(
    onfulfilled?: ((value: PostgrestSingleResponse) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.terminal()).then(onfulfilled, onrejected);
  }
}

/**
 * Build an `adminClient`-shaped object for `requireAdmin` to return.
 *
 * ```ts
 * requireAdmin.mockResolvedValue({
 *   adminClient: createMockAdminClient({
 *     content: { rows: [{ id: 7, slug: 'x', updated_at: 'T0' }] },
 *   }),
 * });
 * ```
 */
export interface MockAdminClient {
  // A plain function type rather than a bare `vi.fn()`: tests legitimately wrap
  // `from` to make a row appear or vanish between a read and the write that
  // follows it, and Vitest's untyped `Mock<Procedure | Constructable>` is not
  // assignable to a callable signature.
  from: (table: string) => MockQueryBuilder;
  /**
   * Every `.or()` / `.contains()` / `.textSearch()` the client was asked for, in
   * order. Empty unless `recordFilters` was requested.
   *
   * There is a narrow class of test a row-based mock cannot serve: one about the
   * *contents of the filter* rather than the rows it selects. The CRM search is
   * built by stripping `,`, `(` and `)` out of the user's term before it becomes
   * `email.ilike.%…%`, and a term that produced a 400 instead of a result would
   * pass every assertion about rows. So those tests need the arguments.
   *
   * It lives here rather than in each suite because it is a property of the
   * builder, and two copies of a recorder is one more thing to keep in step.
   */
  filterCalls: { method: RecordedFilterMethod; args: unknown[] }[];
  /**
   * Every `.order(column, options)` the client was asked for, in order. Empty
   * unless `recordFilters` was requested.
   *
   * `.order()` **is** evaluated by this mock — it has to be, or offset paging
   * would be untestable. So why record it? For the case where the rows a query
   * selects cannot show whether the query *ordered* them.
   * `resolveBroadcastRecipients` pages with `.range()` and hands its result
   * straight to the caller: the resolved audience is never returned by any
   * action, only counted, and a count is identical whether the pages were taken
   * in primary-key order or in whatever order the rows arrived. Deleting
   * `.order('id', …)` — the fix for a contact being mailed twice across a page
   * boundary — therefore fails no assertion about rows anywhere in the suite.
   */
  orderCalls: { column: string; ascending: boolean }[];
}

/**
 * The filter languages whose *arguments* a test may need.
 *
 * `.contains()` is evaluated now, but its arguments are still recorded: the CRM
 * contact search passes a tag list in one call, and whether that list became one
 * predicate or a chain of one-tag calls is invisible in the returned rows when
 * every fixture row carries every tag.
 */
export type RecordedFilterMethod = 'or' | 'contains' | 'textSearch';

/** The shape every terminal operation resolves to, as `PostgrestFilterResponse`. */
export interface PostgrestSingleResponse {
  error: { message: string; code?: string } | null;
  count: number | null;
  data: unknown;
}

export function createMockAdminClient(
  tables: Record<string, MockTableConfig>,
  options?: { recordFilters?: boolean }
): MockAdminClient {
  const filterCalls: { method: RecordedFilterMethod; args: unknown[] }[] = [];
  const orderCalls: { column: string; ascending: boolean }[] = [];
  const from = vi.fn((table: string) => {
    const builder = new MockQueryBuilder(tables[table] ?? {});
    if (!options?.recordFilters) return builder;
    // Each wrapper must return the builder (not an opaque `unknown`) so the
    // chain keeps type-checking after it has been wrapped — a recorder that
    // broke `.select()` on every call would be worse than no recorder.
    const record =
      <A extends unknown[], R>(method: RecordedFilterMethod, inner: (...args: A) => R) =>
      (...args: A): R => {
        filterCalls.push({ method, args });
        return inner(...args);
      };
    builder.or = record('or', builder.or.bind(builder));
    builder.contains = record('contains', builder.contains.bind(builder));
    builder.textSearch = record('textSearch', builder.textSearch.bind(builder));
    const innerOrder = builder.order.bind(builder);
    builder.order = (column: string, orderOptions?: { ascending?: boolean }) => {
      orderCalls.push({ column, ascending: orderOptions?.ascending ?? true });
      return innerOrder(column, orderOptions);
    };
    return builder;
  });
  return { from, filterCalls, orderCalls };
}

/**
 * A `BEFORE UPDATE` trigger that sets `updated_at`, matching
 * `public.touch_content_updated_at()`.
 *
 * Shared rather than re-written per test, because the value it produces is what
 * an optimistic-concurrency precondition is compared against — a test that
 * modelled it as "unchanged" would pass a guard that never fires.
 */
export function touchUpdatedAt(): (row: Record<string, unknown>) => void {
  let tick = 0;
  return (row) => {
    tick += 1;
    // Monotonic and distinct on every update: two writes inside the same
    // millisecond must still produce different versions, or the second save
    // would compare equal to the first and the guard would miss.
    row.updated_at = new Date(Date.UTC(2026, 0, 1, 0, 0, tick)).toISOString();
  };
}

/**
 * The `DEFAULT now()` on `content.updated_at`, for the insert path.
 *
 * Modelled next to `touchUpdatedAt` so both halves of the column's behaviour
 * live together. Without it an insert returns a row whose `updated_at` is
 * `undefined`, which reads as "the version is unknown" and quietly teaches a
 * test that the editor's first autosave after creating a page cannot conflict.
 */
export function defaultInsertedUpdatedAt(): (row: Record<string, unknown>) => void {
  return (row) => {
    row.updated_at ??= '2026-01-01T00:00:00.000Z';
  };
}
