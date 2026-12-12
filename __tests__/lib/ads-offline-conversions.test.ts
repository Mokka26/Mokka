import {
  OFFLINE_CONVERSION_NAME,
  buildOfflineConversionsCsv,
  formatConversionTime,
  isAdsUploadAuthorized,
  isSampleRowEnabled,
  sampleOfflineOrder,
} from "@/lib/ads-offline-conversions";

const basic = (value: string) => `Basic ${Buffer.from(value, "utf8").toString("base64")}`;

describe("isAdsUploadAuthorized", () => {
  it("accepteert de juiste gebruikersnaam en wachtwoord", () => {
    expect(isAdsUploadAuthorized(basic("google:geheim-123"), "google", "geheim-123")).toBe(true);
  });

  it("weigert een verkeerd wachtwoord of andere lengte", () => {
    expect(isAdsUploadAuthorized(basic("google:geheim-124"), "google", "geheim-123")).toBe(false);
    expect(isAdsUploadAuthorized(basic("google:g"), "google", "geheim-123")).toBe(false);
  });

  it("weigert alles zonder ingestelde waarden of zonder Basic-header", () => {
    expect(isAdsUploadAuthorized(basic("google:geheim-123"), undefined, undefined)).toBe(false);
    expect(isAdsUploadAuthorized(basic(":"), "", "")).toBe(false);
    expect(isAdsUploadAuthorized(null, "google", "geheim-123")).toBe(false);
    expect(isAdsUploadAuthorized("Bearer geheim-123", "google", "geheim-123")).toBe(false);
  });
});

describe("formatConversionTime", () => {
  it("geeft UTC in het Google-formaat", () => {
    expect(formatConversionTime(new Date("2026-12-11T14:03:05.123Z"))).toBe("2026-12-11 14:03:05+0000");
  });
});

describe("buildOfflineConversionsCsv", () => {
  const paidAt = new Date("2026-12-01T10:00:00Z");

  it("bevat de Google-kolommen en één rij per geldige order", () => {
    const csv = buildOfflineConversionsCsv([
      { orderNumber: "MOK-261201-AAAAA", gclid: "Cj0KCQiA_test-123", paidAt, total: 1499 },
    ]);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe(
      "Google Click ID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency,Order ID",
    );
    expect(lines[1]).toBe(
      `Cj0KCQiA_test-123,${OFFLINE_CONVERSION_NAME},2026-12-01 10:00:00+0000,1499.00,EUR,MOK-261201-AAAAA`,
    );
    expect(lines).toHaveLength(2);
  });

  it("slaat orders zonder geldige gclid, betaaldatum of bedrag over", () => {
    const csv = buildOfflineConversionsCsv([
      { orderNumber: "A", gclid: null, paidAt, total: 100 },
      { orderNumber: "B", gclid: "kort", paidAt, total: 100 },
      { orderNumber: "C", gclid: "Cj0KCQiA_test-123,=cmd", paidAt, total: 100 },
      { orderNumber: "D", gclid: "Cj0KCQiA_test-123", paidAt: null, total: 100 },
      { orderNumber: "E", gclid: "Cj0KCQiA_test-123", paidAt, total: 0 },
    ]);
    expect(csv.trimEnd().split("\r\n")).toHaveLength(1);
  });

  it("zet geen persoonsgegevens in de uitvoer", () => {
    const csv = buildOfflineConversionsCsv([
      { orderNumber: "MOK-1", gclid: "Cj0KCQiA_test-123", paidAt, total: 10 },
    ]);
    expect(csv).not.toMatch(/@/);
  });
});

describe("voorbeeldrij (ADS_UPLOAD_SAMPLE_ROW)", () => {
  it("staat alleen aan bij precies '1'", () => {
    expect(isSampleRowEnabled("1")).toBe(true);
    expect(isSampleRowEnabled(undefined)).toBe(false);
    expect(isSampleRowEnabled("0")).toBe(false);
    expect(isSampleRowEnabled("true")).toBe(false);
  });

  it("levert een geldige CSV-rij met nep-klik-ID, een uur in het verleden", () => {
    const now = new Date("2026-12-12T14:00:00Z");
    const csv = buildOfflineConversionsCsv([sampleOfflineOrder(now)]);
    expect(csv.trimEnd().split("\r\n")[1]).toBe(
      `TEST-mokka-voorbeeldrij,${OFFLINE_CONVERSION_NAME},2026-12-12 13:00:00+0000,1.00,EUR,TEST`,
    );
  });
});
