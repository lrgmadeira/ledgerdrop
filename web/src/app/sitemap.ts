import type { MetadataRoute } from "next";
import { sitemapRows } from "@/lib/seo";
export const dynamic = "force-dynamic";
export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapRows();
}
