import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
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
          <div role="status" style={{position:"fixed",top:8,left:"50%",transform:"translateX(-50%)",zIndex:2147483647,border:"1px solid rgba(255,138,36,.45)",borderRadius:999,background:"rgba(255,138,36,.14)",color:"#9a4310",fontWeight:700,fontSize:10,letterSpacing:"0.08em",padding:"4px 9px",backdropFilter:"blur(8px)",pointerEvents:"none"}}>
            STAGING
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
