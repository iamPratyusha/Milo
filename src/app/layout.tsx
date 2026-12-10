import type { Metadata, Viewport } from "next";
import Image from "next/image";
import { THEME_INIT_SCRIPT, site } from "@/data/site";
import { HeaderNav, ThemeToggle } from "@/ui/ThemeToggle";
import { ibmPlexMono, ibmPlexSans } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: `${site.name} | ${site.tagline}`,
    template: `%s | ${site.name}`,
  },
  description: site.description,
  icons: {
    icon: "/brand-mark.png",
  },
  openGraph: {
    type: "website",
    title: site.name,
    description: site.description,
    url: site.url,
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "Milo local model compatibility preview",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: site.name,
    description: site.description,
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f6f2" },
    { media: "(prefers-color-scheme: dark)", color: "#101114" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex flex-col min-h-svh">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        <header className="site-header border-b border-[var(--line)] bg-[var(--bg)]">
          <div className="site-header__inner bench-container py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              className="brand-link text-sm sm:text-base shrink-0"
            >
              <Image
                src="/brand-mark.png"
                alt=""
                width={28}
                height={28}
                className="brand-link__mark"
              />
              <span>{site.shortName}</span>
            </a>

            <div className="site-header__nav order-3 w-full sm:order-none sm:w-auto sm:mr-auto border-t border-[var(--line)] sm:border-t-0 pt-1 sm:pt-0">
              <HeaderNav />
            </div>

            <ThemeToggle />
          </div>
        </header>

        <main id="main-content" className="flex-1">
          {children}
        </main>

        <footer className="border-t border-[var(--line)] bg-[var(--surface)] mt-12">
          <div className="bench-container py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[var(--ink-muted)]">
            <div className="space-y-1">
              <p className="font-medium text-[var(--ink)]">{site.name}</p>
              <p>{site.privacyStatement}</p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className="inline-link text-xs">
                Checker
              </a>
              <a href="/how-it-works" className="inline-link text-xs">
                How it works
              </a>
              <a
                href={site.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-link text-xs"
              >
                GitHub
              </a>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
