import { GUIDES, getGuide, guidePath } from "@/app/gids/guides";
import { businessInfo } from "@/lib/business-info";

/** Volledige <title> zoals het root-layout-template "%s | Mokka Home" hem maakt. */
function fullTitle(metaTitle: string): string {
  return `${metaTitle} | ${businessInfo.name}`;
}

describe("app/gids/guides", () => {
  it("heeft unieke slugs en vaste paden onder /gids", () => {
    const slugs = GUIDES.map((g) => g.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(guidePath("eettafel-maat-kiezen")).toBe("/gids/eettafel-maat-kiezen");
    expect(getGuide("bed-en-matras-kiezen").slug).toBe("bed-en-matras-kiezen");
  });

  it.each(GUIDES.map((g) => [g.slug, g] as const))("%s: title 50-60 en description 140-160 tekens", (_slug, guide) => {
    const title = fullTitle(guide.metaTitle);
    expect(title.length).toBeGreaterThanOrEqual(50);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(guide.description.length).toBeGreaterThanOrEqual(140);
    expect(guide.description.length).toBeLessThanOrEqual(160);
  });

  it("richt de gidsen op de zoekvragen uit Search Console", () => {
    expect(getGuide("eettafel-maat-kiezen").metaTitle.toLowerCase()).toContain("eettafel afmetingen");
    expect(getGuide("bed-en-matras-kiezen").metaTitle.toLowerCase()).toContain("matras afmetingen");
    expect(getGuide("salontafel-afmetingen").description.toLowerCase()).toContain("hoe hoog is een salontafel");
  });
});
