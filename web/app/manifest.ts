import type { MetadataRoute } from "next";

// Lets phones add Lifelog to the Home Screen as an app. iPhones show its notifications only once it is there.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lifelog",
    short_name: "Lifelog",
    description: "A journal you keep by talking.",
    start_url: "/home",
    display: "standalone",
    background_color: "#f2f2f7",
    theme_color: "#f2f2f7",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }, // the "l" sits in the safe zone
    ],
  };
}
