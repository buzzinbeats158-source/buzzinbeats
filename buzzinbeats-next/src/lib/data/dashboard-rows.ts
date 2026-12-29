// A single PostgREST response can stop at the server row limit. Request a
// count with each batch so totals and sorting include every matching row.
export async function dashboardRows<T>(query: (from: number, to: number) => PromiseLike<{
  data: T[] | null;
  error: { message: string } | null;
  count: number | null;
}>) {
  const rows: T[] = [];
  let total = 0;
  do {
    const { data, error, count } = await query(rows.length, rows.length + 999);
    if (error || !data) throw new Error(error?.message ?? "Could not load dashboard data.");
    if (!data.length) break;
    total = count ?? total;
    rows.push(...data);
  } while (rows.length < total);
  return rows;
}
