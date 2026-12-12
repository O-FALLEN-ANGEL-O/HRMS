import type { MetadataRoute } from "next";

/** Makes HR+ installable on phones and desktops. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HR+",
    short_name: "HR+",
    description: "Time off, shifts, pay and documents for your company.",
    id: "/home",
    start_url: "/home?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#f5f6f9",
    theme_color: "#18203a",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Clock in", url: "/attendance", icons: [{ src: "/pwa-192.png", sizes: "192x192" }] },
      { name: "Request time off", url: "/time-off", icons: [{ src: "/pwa-192.png", sizes: "192x192" }] },
      { name: "Approvals", url: "/approvals", icons: [{ src: "/pwa-192.png", sizes: "192x192" }] },
    ],
  };
}
