import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "KnowTrace-Workflow",
    short_name: "KnowTrace",
    description: "保存研究材料与来源，整理判断，并回到原始记录。",
    start_url: "/",
    display: "standalone",
    background_color: "#f8f8f2",
    theme_color: "#14532d",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
