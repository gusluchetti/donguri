import { getPublicUrl } from "./env";

/**
 * A browser tab's title: what the page is, then the site, so a narrow tab still shows the part
 * that tells tabs apart. The home page is the site alone.
 */
export function pageTitle(page?: string): string {
  return page ? `${page} \u00b7 donguri` : "donguri";
}

const PUBLIC_URL = getPublicUrl();

interface OgTagsOptions {
  title: string;
  description: string;
  path: string;
  /** A picture on this site, as its path. */
  image?: string;
  type?: string;
}

export function ogTags({ title, description, path, image, type = "website" }: OgTagsOptions) {
  const url = `${PUBLIC_URL}${path}`;

  const tags = [
    { property: "og:site_name", content: "donguri" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: type },
    { property: "og:url", content: url },
    { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];

  if (image) {
    tags.push({ property: "og:image", content: `${PUBLIC_URL}${image}` });
    tags.push({ name: "twitter:image", content: `${PUBLIC_URL}${image}` });
  }

  return tags;
}
