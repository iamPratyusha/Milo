import type { MetadataRoute } from "next";
import chipsData from "@/data/chips.json";
import gpusData from "@/data/gpus.json";
import modelsData from "@/data/models.json";
import { modelTagToSlug, site } from "@/data/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = site.url.replace(/\/$/, "");
  const lastModified = new Date(site.dataCheckedDate);

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified },
    { url: `${base}/how-it-works/`, lastModified },
  ];

  const gpuRoutes: MetadataRoute.Sitemap = [...gpusData, ...chipsData].map(
    (item) => ({
      url: `${base}/gpu/${item.id}/`,
      lastModified,
    }),
  );

  const modelRoutes: MetadataRoute.Sitemap = modelsData.map((model) => ({
    url: `${base}/model/${modelTagToSlug(model.tag)}/`,
    lastModified,
  }));

  return [...staticRoutes, ...gpuRoutes, ...modelRoutes];
}
