type Listing = { id: number; master_id?: number };
export function savedProducts<T extends Listing>(
  library: T[],
  current: Listing[],
) {
  const seen = new Set(current.map((row) => row.master_id ?? row.id));
  return library.filter((row) => {
    const key = row.master_id ?? row.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
