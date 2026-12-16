import type { MetadataRoute } from "next";
import { absolute } from "./blog/public";
export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/internal/", "/account/", "/checkout/", "/payment/", "/auth/"],
    },
    sitemap: absolute("/sitemap.xml"),
  };
}
