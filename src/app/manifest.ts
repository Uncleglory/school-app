import type { MetadataRoute } from "next";

// Lets the school app be added to a phone's home screen and open like a normal app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Glory Schools",
    short_name: "Glory Schools",
    description: "Glory Schools: fees, attendance, results and school notices",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0b1d3a",
    theme_color: "#0b1d3a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
