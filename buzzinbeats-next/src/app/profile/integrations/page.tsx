import Link from "next/link";
import { customerFeatures } from "@/lib/data/features";

export default async function Integrations() {
  const flags = await customerFeatures();
  return (
    <section className="rounded-3xl bg-white p-8">
      <h1 className="mb-5 text-2xl font-bold">Integrations</h1>
      <h2 className="font-bold">Amazon India</h2>
      <p className="my-3">Import by ASIN is available in the product editor on eligible pages.</p>
      {flags.pages && <Link className="font-bold text-primary" href="/dashboard/pages">Choose a page</Link>}
    </section>
  );
}
