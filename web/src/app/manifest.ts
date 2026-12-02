import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MindSpace Inbox",
    short_name: "MindSpace",
    description:
      "Quickly save screenshots, links, and notes from Android and find them on Windows.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f4ef",
    theme_color: "#e85d04",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
