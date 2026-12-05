/**
 * Paginate a Supabase table without relying on a single response size.
 *
 * Both the live invariant gate and its baseline capture need every row, and
 * Supabase's default response limit is smaller than the report table. The
 * stable `id` ordering also makes a refresh deterministic.
 */
export async function fetchAll(store, table, columns, pageSize = 1_000) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await store
      .from(table)
      .select(columns)
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}
