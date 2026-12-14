/** How a work is worded. Pure, shared by the list and title pages. */

const regionNames =
  typeof Intl !== "undefined" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

export function countryName(code: string): string {
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

export function mediaTypeLabel(type: string): string {
  if (type === "tv_series") return "TV";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

/** Display type: animation origin when present, otherwise base type. Used for badges/colors/filters. */
export function displayMediaType(mediaType: string, animationOrigin: string | null): string {
  return animationOrigin ?? mediaType;
}
