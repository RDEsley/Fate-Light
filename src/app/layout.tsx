import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import { connection } from "next/server";
import type { ReactNode } from "react";

import { AccessibilityMenu } from "@/components/accessibility-menu";
import { MotionExperience } from "@/components/motion-experience";
import { Toaster } from "@/components/ui/toaster";
import { publicEnvironment } from "@/config/env/public";

import "./globals.css";

// Fonte arredondada dos seletores de período; o next/font a serve do próprio domínio no build.
const rounded = Nunito({ subsets: ["latin"], variable: "--font-rounded" });

const appTitle = "Fate Light — Clareza financeira. Caminho certo.";
const appDescription =
  "Clientes, serviços, cobranças e despesas em um workspace claro para freelancers e pequenos negócios.";

export const metadata: Metadata = {
  metadataBase: new URL(publicEnvironment.NEXT_PUBLIC_APP_URL),
  title: {
    default: "Fate Light",
    template: "%s | Fate Light",
  },
  description: appDescription,
  openGraph: {
    type: "website",
    siteName: "Fate Light",
    title: appTitle,
    description: appDescription,
    url: publicEnvironment.NEXT_PUBLIC_APP_URL,
    images: [
      {
        url: "/favicons/logo.png",
        width: 512,
        height: 512,
        alt: "Logo original do Fate Light",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: appTitle,
    description: appDescription,
    images: ["/favicons/logo.png"],
  },
  icons: {
    apple: "/favicons/favicon-180x180.png",
    icon: [
      { sizes: "16x16", type: "image/png", url: "/favicons/favicon-16x16.png" },
      { sizes: "32x32", type: "image/png", url: "/favicons/favicon-32x32.png" },
      { sizes: "48x48", type: "image/png", url: "/favicons/favicon-48x48.png" },
      { sizes: "64x64", type: "image/png", url: "/favicons/favicon-64x64.png" },
      { sizes: "128x128", type: "image/png", url: "/favicons/favicon-128x128.png" },
      { sizes: "180x180", type: "image/png", url: "/favicons/favicon-180x180.png" },
      { sizes: "192x192", type: "image/png", url: "/favicons/favicon-192x192.png" },
      { sizes: "256x256", type: "image/png", url: "/favicons/favicon-256x256.png" },
      { sizes: "512x512", type: "image/png", url: "/favicons/favicon-512x512.png" },
    ],
    shortcut: "/favicons/favicon.ico",
  },
  manifest: "/manifest.webmanifest",
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // O CSP usa um nonce por pedido, que só existe em renderização dinâmica: página gerada no
  // build sairia com scripts sem nonce e seria bloqueada pelo navegador.
  await connection();
  return (
    <html className={rounded.variable} data-scroll-behavior="smooth" lang="pt-BR">
      <body>
        {children}
        <div id="portal-root" />
        <div className="toast-viewport" id="toast-viewport" />
        <Toaster />
        <MotionExperience />
        <AccessibilityMenu />
      </body>
    </html>
  );
}
