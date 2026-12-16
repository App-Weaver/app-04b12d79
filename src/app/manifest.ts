import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Letterline — Daily Logic Word-Path Puzzle",
    short_name: "Letterline",
    description:
      "Pure-logic daily word-path puzzle. Trace one unbroken path from START to END matching row and column rim counts.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F7F3EB",
    theme_color: "#2E6F73",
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
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
