import { describe, expect, it } from "vitest";
import { COVER_PHOTOS, PHOTO_GROUPS, photoUrl } from "./photoCatalogue";

describe("cover photos", () => {
  it("credits every photo and shows each one once", () => {
    for (const p of COVER_PHOTOS) {
      expect(p.author.length, String(p.id)).toBeGreaterThan(0);
      expect(p.source).toMatch(/^https:\/\/unsplash\.com\/photos\//);
    }
    expect(new Set(COVER_PHOTOS.map((p) => p.id)).size).toBe(COVER_PHOTOS.length);
  });
  it("has photos in every group", () => {
    for (const g of PHOTO_GROUPS) expect(COVER_PHOTOS.filter((p) => p.group === g.id).length, g.label).toBeGreaterThan(0);
  });
  it("asks the host for the size wanted", () => {
    expect(photoUrl(COVER_PHOTOS[0], 320, 160)).toBe("https://picsum.photos/id/29/320/160");
  });
});
