import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://buzzinbeats.com"),
  ...(process.env.NEXT_PUBLIC_BB_STAGING === "yes" ? { robots: { index: false, follow: false } } : {}),
  title: "BuzzinBeats",
  description: "One link. One QR code. Every platform.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${plusJakartaSans.variable} h-full antialiased`}>
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full flex flex-col">
        {process.env.NEXT_PUBLIC_BB_STAGING === "yes" && (
          <div role="status" style={{ position: "fixed", top: 8, left: "50%", transform: "translateX(-50%)", zIndex: 2147483647 }}>
            <details className="group relative">
              <summary aria-label="Staging environment information" className="flex cursor-pointer list-none items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide text-orange-900 shadow-sm hover:bg-orange-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 [&::-webkit-details-marker]:hidden">
                <span aria-hidden="true" className="material-symbols-outlined text-[14px]">science</span>
                Staging
              </summary>
              <div className="absolute left-1/2 top-full mt-1 w-64 -translate-x-1/2 rounded-lg border border-orange-200 bg-white p-3 text-xs font-medium normal-case tracking-normal text-slate-700 shadow-lg">
                You’re using a private staging environment. Changes here don’t affect production.
              </div>
            </details>
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
