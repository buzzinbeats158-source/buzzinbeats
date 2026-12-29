import Link from "next/link";
import { FiPhone, FiMail, FiGlobe, FiMapPin } from "react-icons/fi";
import { FaWhatsapp } from "react-icons/fa6";
import { actions, type Brand, type Pref } from "@/lib/brand";
import PageShare from "./PageShare";
import "./landing-footer.css";

const icons: Record<string, React.ElementType> = {
  call: FiPhone,
  mail: FiMail,
  language: FiGlobe,
  map: FiMapPin,
  chat: FaWhatsapp,
};
export function CommissionNotice() {
  return (
    <p className="lp-notice">
      Affiliate disclosure · I may earn a commission from qualifying purchases
      at no extra cost to you.
    </p>
  );
}
function PlatformAttribution() {
  return (
    <Link href="/">
      Powered by <strong>Buzzing Beat</strong>
    </Link>
  );
}
export default function PublicLandingPageFooter({
  brand,
  prefs = {},
  affiliate,
  title,
  url,
}: {
  brand?: Brand;
  prefs?: Pref;
  affiliate: boolean;
  title: string;
  url: string | null;
}) {
  const contacts =
    brand && prefs.contact !== false
      ? actions(brand).filter(
          ([key]) =>
            !prefs.contactIds || prefs.contactIds.includes(String(key)),
        )
      : [];
  const report =
    "mailto:support@buzzinbeats.com?subject=Report%20Page&body=" +
    encodeURIComponent("Page: " + (url ?? title) + "\nReason for reporting:\n");
  return (
    <footer className="lp-footer">
      {contacts.length > 0 && (
        <nav aria-label="Contact" className="pt-contact">
          {contacts.map(([label, href, glyph]) => {
            const Icon = icons[String(glyph)] ?? FiGlobe;
            return (
              <a key={label} href={href} title={label} aria-label={label}>
                <Icon aria-hidden />
              </a>
            );
          })}
        </nav>
      )}
      {prefs.share !== false && <PageShare title={title} url={url} />}
      {(prefs.footerName ?? prefs.name !== false) && brand?.name?.trim() && (
        <strong>{brand.name}</strong>
      )}
      {affiliate && <CommissionNotice />}
      <div className="lp-platform">
        <PlatformAttribution />
        <nav aria-label="Platform links">
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms of Service</Link>
          <a href={report}>Report Page</a>
        </nav>
      </div>
    </footer>
  );
}
