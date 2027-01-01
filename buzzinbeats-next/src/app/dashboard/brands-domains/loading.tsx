export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl space-y-5" aria-busy="true">
      <span role="status" className="sr-only">Loading Brands &amp; Domains</span>
      <div aria-hidden="true" className="space-y-4 motion-safe:animate-pulse">
        <div className="h-7 w-48 rounded bg-orange-100" />
        <div className="grid gap-2 sm:grid-cols-3">
          {[1, 2, 3].map((item) => <div className="h-14 rounded-xl bg-orange-50" key={item} />)}
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((item) => <div className="h-44 rounded-2xl border bg-slate-50" key={item} />)}
        </div>
      </div>
    </div>
  );
}
