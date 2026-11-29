import type { MetadataRoute } from "next";

/** Lets coordinators add Flowstate to a phone's home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Flowstate",
    short_name: "Flowstate",
    description: "Rota and carer coordination for home-care providers.",
    start_url: "/watchboard",
    display: "standalone",
    background_color: "#f4f2ee",
    theme_color: "#121110",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
