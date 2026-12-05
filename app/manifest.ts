import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "MealMeter",
    short_name: "MealMeter",
    description: "Manage mess meals, deposits, expenses, and reports.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: "#07513a",
    background_color: "#f6f5fb",
    related_applications: [{ platform: "webapp", url: "/manifest.webmanifest" }],
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
    ]
  };
}
