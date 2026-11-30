import type { Metadata } from "next";
import "./globals.css";
import "./styles/sports-digest.css";
import "./styles/insight.css";
import "./styles/match-card.css";
import "./styles/poll.css";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { getSiteUrl } from "./components/lib/siteUrl";

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = await getSiteUrl();

  return {
    metadataBase: new URL(siteUrl),
    alternates: { canonical: "/" },
    title: "The Sports Digest — Africa's Premier Sports Journalism Platform",
    description:
      "Breaking sports news, in-depth analysis, and investigative features covering football, basketball, athletics, tennis, cricket and motorsport from Accra to the world.",
    keywords:
      "sports news africa, football analysis, basketball, athletics, cricket, motorsport, sports journalism ghana",
    openGraph: {
      title: "The Sports Digest — Africa's Premier Sports Journalism Platform",
      description:
        "Breaking sports news, in-depth analysis, and investigative features covering football, basketball, athletics, tennis, cricket and motorsport from Accra to the world.",
      type: "website",
      images: [
        {
          url: "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=1200",
          width: 1200,
          height: 630,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "The Sports Digest — Africa's Premier Sports Journalism Platform",
      description:
        "Breaking sports news, in-depth analysis, and investigative features covering football, basketball, athletics, cricket and motorsport.",
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const siteUrl = await getSiteUrl();

  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/favicon_io/favicon.ico" />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "NewsMediaOrganization",
              name: "The Sports Digest",
              url: siteUrl,
            }),
          }}
        />
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
