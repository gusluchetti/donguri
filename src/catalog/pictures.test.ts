import { describe, expect, it } from "vitest";
import type { CommonsFile } from "./api";
import { authorFrom, isCover, isOpen, isUpright } from "./pictures";

const file = (over: Partial<CommonsFile>): CommonsFile => ({
  file: "Poster.jpg",
  width: 1000,
  height: 1500,
  mime: "image/jpeg",
  sha1: "0".repeat(40),
  small: "",
  large: "",
  licenseCode: "",
  license: "",
  licenseUrl: null,
  author: null,
  ...over,
});

describe("which pictures are kept", () => {
  it("only under a license that allows a copy on a site that sells something", () => {
    for (const licenseCode of ["pd", "cc0", "cc-by-4.0", "cc-by-sa-3.0"]) {
      expect(isOpen(file({ licenseCode })), licenseCode).toBe(true);
    }
    expect(isOpen(file({ license: "Public domain" }))).toBe(true);
    for (const licenseCode of ["cc-by-nc-4.0", "cc-by-nc-sa-3.0", "cc-by-nd-4.0", "gfdl", ""]) {
      expect(isOpen(file({ licenseCode, license: licenseCode })), licenseCode).toBe(false);
    }
  });

  it("only upright ones, wide enough for the small size", () => {
    expect(isUpright(file({}))).toBe(true);
    expect(isUpright(file({ width: 1500, height: 1000 }))).toBe(false);
    expect(isUpright(file({ width: 1000, height: 1000 }))).toBe(false);
    expect(isUpright(file({ width: 200, height: 300 }))).toBe(false);
  });

  it("of a book, only what its name says is the cover or the title page", () => {
    expect(isCover("Jane Eyre title page.jpg")).toBe(true);
    expect(isCover("Animal Farm - 1st edition.jpg")).toBe(true);
    expect(isCover("The Great Gatsby Cover 1925 Retouched.jpg")).toBe(true);
    expect(isCover("Tolstoy portrait.jpg")).toBe(false);
    expect(isCover("The Voyages of Discovery map.jpg")).toBe(false);
    expect(isCover("Dracula back cover.jpg")).toBe(false);
  });
});

it("names the author without the page's markup, and nobody where nobody is known", () => {
  expect(
    authorFrom('Designed by <a href="https://x">Macario G&#243;mez</a>. "&copy; Shamley &amp; Co"'),
  ).toBe('Designed by Macario Gómez. "© Shamley & Co"');
  expect(authorFrom('Unknown author<span style="display: none;">Unknown author</span>')).toBeNull();
  expect(authorFrom(null)).toBeNull();
  expect(authorFrom("a".repeat(200))).toHaveLength(80);
});
