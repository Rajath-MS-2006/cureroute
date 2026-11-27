import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "CureRoute — AI Health Triage",
  description:
    "Describe your symptoms in English, Hindi, Kannada, Tamil or Telugu. CureRoute asks a few follow-up questions, suggests how urgently to seek care and safe self-care steps, and maps nearby pharmacies. Not a diagnosis.",
  keywords: ["health triage", "symptom checker", "pharmacy finder", "Indian languages", "CureRoute"],
  authors: [{ name: "CureRoute Team" }],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f6f9" },
    { media: "(prefers-color-scheme: dark)", color: "#081423" },
  ],
};

// Runs before first paint: applies the saved theme (or the OS preference) and
// the saved UI language so there is no flash of the wrong theme.
const BOOT_SCRIPT = `(function(){try{var d=document.documentElement;var p=localStorage.getItem("cureroute.theme");if(p!=="light"&&p!=="dark")p="system";var r=p==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):p;d.setAttribute("data-theme",r);var l=localStorage.getItem("cureroute.lang");if(l&&/^(en|hi|kn|ta|te)$/.test(l))d.lang=l;}catch(e){document.documentElement.setAttribute("data-theme","dark")}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={`${inter.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body suppressHydrationWarning className="min-h-full flex flex-col bg-bg text-fg">
        {children}
      </body>
    </html>
  );
}
