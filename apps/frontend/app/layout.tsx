import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AuthProvider } from "@/context/auth-context";
import { ServiceWorkerRegistration } from "@/components/ServiceWorkerRegistration";
import "./globals.css";

const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Binder — Il tuo album TCG digitale",
  description: "Organizza, sfoglia e completa la tua collezione di carte Pokémon TCG.",
  applicationName: "Binder",
  // iPhone e iPad: dalla schermata Home si apre a tutto schermo, con la barra
  // di stato trasparente sopra lo sfondo scuro (le barre in alto ne tengono conto).
  appleWebApp: {
    capable: true,
    title: "Binder",
    statusBarStyle: "black-translucent",
  },
  icons: {
    // favicon.ico arriva già da app/favicon.ico.
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Il contenuto arriva fino ai bordi (notch, barra di stato): i margini
  // sicuri li gestiscono le barre con env(safe-area-inset-*).
  viewportFit: "cover",
  themeColor: "#0a0d14",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="it"
      className={`${geist.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="app-atmosphere flex min-h-full flex-col">
        <AuthProvider>{children}</AuthProvider>
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
