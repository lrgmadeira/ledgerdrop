import type { MetadataRoute } from "next";
import { sitemapRows } from "@/lib/seo";
export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapRows();
}
