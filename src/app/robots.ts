import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/status",
        "/api/",
        "/user/",
        "/responder/",
        "/rescue/",
        "/trekker/",
        "/authority/",
      ],
    },
  };
}
