import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Providers from "./providers";
import "./globals.css";

// Apple devices use SF Pro (the system font, see globals.css); Inter stands in everywhere else.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Lifelog", template: "%s | Lifelog" },
  description: "A journal you keep by talking. Lifelog writes the entry, tracks your mood and remembers what matters.",
};

// Edge to edge under the notch (safe-area padding lives in globals.css and the nav), the keyboard shrinks the page so
// the message box stays above it, and the phone's status bar matches the page in each theme.
export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

// Theme and colour palette saved on this device, set before first paint so a choice never flashes the default.
const themeScript = `try{var d=document.documentElement,t=localStorage.getItem("theme"),p=localStorage.getItem("palette");if(t==="light"||t==="dark")d.dataset.theme=t;if(p&&p!=="ember"&&/^[a-z]+$/.test(p))d.dataset.palette=p}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-[100dvh] bg-surface font-sans text-ink">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
