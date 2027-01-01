"use client";

export default function ErrorView({ retry }: { retry: () => void }) {
  return (
    <section className="space-y-3 rounded-xl border p-5">
      <h1 className="font-bold">Brands &amp; Domains unavailable</h1>
      <p>Could not load your brands and domains.</p>
      <button className="rounded-lg bg-primary px-3 py-2 font-bold text-black" onClick={retry}>
        Try again
      </button>
    </section>
  );
}
