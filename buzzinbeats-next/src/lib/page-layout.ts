export type Layout = {
  mode: "Vertical" | "Grid" | "Mixed";
  order: string[];
  hidden: string[];
  wide: string[];
  compact: string[];
};
type Row = { id: number; created_at?: string };
export function arrange<T extends Row>(groups: T[][], layout?: Layout | null) {
  const labels = ["Product", "External Link", "Digital Product"];
  const items = groups.flatMap((rows, type) =>
    rows.map((row) => ({ row, type, key: type + "-" + row.id, label: labels[type] })),
  );
  const indices = new Map(layout?.order.map((key, i) => [key, i]));
  return items.sort(
    (a, b) =>
      (indices.get(a.key) ?? Infinity) - (indices.get(b.key) ?? Infinity) ||
      (a.row.created_at ?? "").localeCompare(b.row.created_at ?? ""),
  );
}
export function placement(layout: Layout, key: string) {
  const span = layout.mode === "Vertical"
    ? (key.startsWith("0-") ? "" : "col-span-full ")
    : (layout.mode === "Mixed" && layout.wide.includes(key) ? "col-span-2 " : "");
  return (
    span + "min-w-0 " +
    (layout.compact.includes(key) ? "[&_img]:max-h-24 [&_p]:line-clamp-2 " : "") +
    "[overflow-wrap:anywhere] [&_.grid>div]:min-w-0 [&_.grid>div>div]:max-sm:p-2 [&_h2]:hidden [&_.grid]:!grid-cols-1 [&_section]:!my-0"
  );
}
