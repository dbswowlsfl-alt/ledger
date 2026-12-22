import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "COTD",
    short_name: "COTD",
    description: "Consumption of the Day. 저축을 먼저 떼고 주간 한도와 식비를 관리합니다.",
    start_url: "/",
    scope: "/",
    id: "/",
    display: "standalone",
    display_override: [
      "borderless",
      "window-controls-overlay",
      "standalone",
    ] as MetadataRoute.Manifest["display_override"],
    orientation: "any",
    background_color: "#FFFFFF",
    theme_color: "#FFFFFF",
    lang: "ko",
    categories: ["finance", "productivity"],
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
