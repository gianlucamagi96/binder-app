import type { MetadataRoute } from "next";

// L'app installata (PWA): si apre a schermo intero, senza la barra del browser,
// con i colori di Binder anche nella schermata di avvio.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Binder",
    short_name: "Binder",
    description: "Organizza, sfoglia e completa la tua collezione di carte Pokémon TCG.",
    lang: "it",
    dir: "ltr",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#0a0d14",
    theme_color: "#0a0d14",
    categories: ["entertainment", "lifestyle", "utilities"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Tenendo premuta l'icona: le sezioni più usate.
    shortcuts: [
      { name: "Catalogo", short_name: "Catalogo", url: "/catalogo", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "I miei binder", short_name: "Binder", url: "/binders", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Scansiona carte", short_name: "Scansiona", url: "/scan", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
