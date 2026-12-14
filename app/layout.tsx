import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Red_Hat_Mono } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
});
const redHatMono = Red_Hat_Mono({ subsets: ["latin"], weight: ["500"], variable: "--font-redhat-mono" });

// Subset of Material Symbols used by the app; names must stay alphabetical.
const ICONS =
  "add_box,air,arrow_back,bookmark,check_circle,chevron_right,close,delete,directions_run,expand_more,explore,flag,info,install_mobile,ios_share,lightbulb,my_location,pause,play_arrow,schedule,sensors,sort,straighten,thermostat,turn_left,turn_right,u_turn_left,warning,water_drop";

export const metadata: Metadata = {
  title: "NafasLari UNDIP",
  description: "Rute lari sehat di sekitar UNDIP Tembalang berdasarkan data kualitas udara dan suhu.",
  applicationName: "NafasLari UNDIP",
  appleWebApp: { capable: true, title: "NafasLari", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#2563EB",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${jakarta.variable} ${redHatMono.variable}`}>
      <head>
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          crossOrigin="anonymous"
          href={`https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..24,400,0..1,0&icon_names=${ICONS}&display=block`}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
