import type { Metadata, Viewport } from "next";
import { Bebas_Neue, Inter } from "next/font/google";
import "./globals.css";
import MediaWorker from "@/components/MediaWorker";

const sans = Inter({ variable: "--font-sans", subsets: ["latin"] });
const display = Bebas_Neue({ variable: "--font-display", weight: "400", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Skyflix", template: "%s · Skyflix" },
  description: "My private streaming library.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0b0b10",
  colorScheme: "dark",
};

// Skip the logo intro if it already played this session (runs before paint).
const introScript = `try{if(sessionStorage.getItem("skyflix:intro"))document.documentElement.classList.add("no-intro")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: introScript }} />
      </head>
      <body>
        {children}
        <MediaWorker />
      </body>
    </html>
  );
}
