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
  ...(process.env.NEXT_PUBLIC_BB_STAGING === "yes" ? {robots: {index:false,follow:false}} : {}),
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
          <div role="status" style={{background:"#ff8a24",color:"#241307",fontWeight:800,textAlign:"center",fontSize:13,letterSpacing:"0.1em",padding:5,position:"sticky",top:0,zIndex:2147483647}}>
            STAGING ENVIRONMENT
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
