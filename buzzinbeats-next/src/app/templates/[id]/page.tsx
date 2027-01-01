import { notFound } from "next/navigation";
import { TemplateDemo } from "@/components/TemplateDemo";
import { defaults } from "@/lib/templates";

export default async function TemplateReview({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const template = defaults.find((item) => item.id === id);
  if (!template) notFound();

  return <TemplateDemo id={template.id} />;
}
