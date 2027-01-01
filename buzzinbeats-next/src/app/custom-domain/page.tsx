import { notFound } from "next/navigation";
import PublicPage, { generateMetadata as pageMetadata } from "../[username]/[slug]/page";
import { resolveCustomDomain } from "@/lib/data/custom-domain";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ __host?: string }> };

async function assignedPage({ searchParams }: Props) {
  const host = (await searchParams).__host;
  if (!host) notFound();
  const page = await resolveCustomDomain(host);
  if (!page) notFound();
  return page;
}

export async function generateMetadata(props: Props) {
  const page = await assignedPage(props);
  return pageMetadata({ params: Promise.resolve(page) });
}

export default async function CustomDomainPage(props: Props) {
  const page = await assignedPage(props);
  return PublicPage({ params: Promise.resolve(page) });
}
