import SiteFooter from "@/components/SiteFooter";
import PublicPageHeader, {
  hasPersonalBranding,
} from "@/components/PublicPageHeader";
import {
  AboutSection,
  ContactSection,
  ServicesSection,
  SocialLinksSection,
} from "@/components/PublicBrandingSections";

import type { loadPageOwner, loadBranding } from "@/lib/data/public-page";
type Branding = Awaited<ReturnType<typeof loadBranding>>;
export function builderChrome({
  owner,
  socialLinks,
  landingSections,
  showProfile,
  showContacts = true,
}: Branding & {
  owner: NonNullable<Awaited<ReturnType<typeof loadPageOwner>>>;
  showProfile: boolean;
  showContacts?: boolean;
}) {
  return {
    header: showProfile && (
      <PublicPageHeader owner={owner} socialLinks={socialLinks} />
    ),
    services: (
      <ServicesSection owner={owner} landingSections={landingSections} />
    ),
    sections: (
      <>
        {showProfile && (
          <AboutSection owner={owner} landingSections={landingSections} />
        )}
        <SocialLinksSection
          socialLinks={socialLinks}
          landingSections={landingSections}
        />
        <ServicesSection owner={owner} landingSections={landingSections} />
        {showContacts && <ContactSection owner={owner} landingSections={landingSections} />}
      </>
    ),
    footer: !hasPersonalBranding(owner) && <SiteFooter />,
  };
}
