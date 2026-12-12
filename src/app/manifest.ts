import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MORAINE | Trekker Safety & Emergency Response",
    short_name: "MORAINE",
    description:
      "Wearable-assisted SOS, phone location and case review for trekkers and responders.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f6f2",
    theme_color: "#1a3b2b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/mark.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
