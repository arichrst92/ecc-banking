import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ECC Global Finance — Sistem Rekap Keuangan Gereja",
  description: "Manajemen mutasi rekening multi-cabang untuk gereja ECC",
  icons: {
    icon: [
      { url: "/images/logo-ecc-church-square.webp", type: "image/webp" },
    ],
    shortcut: "/images/logo-ecc-church-square.webp",
    apple: "/images/logo-ecc-church-square.webp",
  },
};

export const viewport: Viewport = {
  themeColor: "#F97316", // brand orange (persona ECC Portal)
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // supaya env(safe-area-inset-*) aktif di iPhone (dock bawah tidak ketutup home bar)
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
