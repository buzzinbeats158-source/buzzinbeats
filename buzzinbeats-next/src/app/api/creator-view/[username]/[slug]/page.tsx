import { renderPublicPage, type Props } from "@/components/PublicPageContent";

export { generateMetadata } from "@/components/PublicPageContent";
export const dynamic = "force-dynamic";

export default function CreatorView(props: Props) {
  return renderPublicPage(props, true);
}
