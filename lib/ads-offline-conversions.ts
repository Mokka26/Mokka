import { createHash, timingSafeEqual } from "node:crypto";

// Offline-conversies voor Google Ads ("Conversies van klikken"), opgehaald door
// een geplande upload in Google Ads (HTTPS + gebruikersnaam/wachtwoord).
// Zie docs/tracking.md §3 en app/api/ads/conversions.csv/route.ts.
//
// Bewust minimaal: alleen gclid, tijdstip, bedrag en bestelnummer — geen
// naam, e-mail of adres. Het bestelnummer is de Order ID waarmee Google
// dubbele uploads van dezelfde order negeert.

/** Naam van de conversie-actie in Google Ads (type "Importeren uit klikken"). */
export const OFFLINE_CONVERSION_NAME = "Aankoop (server)";

/** Hoe ver terug we orders aanbieden. Google accepteert tot 90 dagen na de klik. */
export const OFFLINE_LOOKBACK_DAYS = 60;

/** Statussen die als verkoop tellen (een volledige terugbetaling niet). */
export const OFFLINE_PAID_STATUSES = ["paid", "partially_refunded"];

const GCLID_PATTERN = /^[A-Za-z0-9_-]{10,200}$/;

export type OfflineOrder = {
  orderNumber: string;
  gclid: string | null;
  paidAt: Date | null;
  total: number;
};

/**
 * Basic-auth-controle tegen ADS_UPLOAD_USER / ADS_UPLOAD_PASSWORD.
 * Zonder geconfigureerde waarden is alles geweigerd. Beide kanten worden
 * eerst gehasht, zodat de vergelijking constant-time is én de lengte niets
 * prijsgeeft.
 */
export function isAdsUploadAuthorized(
  authorization: string | null,
  user: string | undefined = process.env.ADS_UPLOAD_USER,
  password: string | undefined = process.env.ADS_UPLOAD_PASSWORD,
): boolean {
  if (!user || !password) return false;
  if (!authorization?.startsWith("Basic ")) return false;

  const decoded = Buffer.from(authorization.slice(6).trim(), "base64").toString("utf8");
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(decoded), digest(`${user}:${password}`));
}

/**
 * Tijdelijke voorbeeldrij, alleen bij ADS_UPLOAD_SAMPLE_ROW=1. Google Ads wil
 * bij het instellen van de geplande upload minstens één datarij zien om de
 * kolommen te herkennen. Het klik-ID is nep, dus Google wijst de rij bij een
 * import af en telt er geen conversie voor. Na het instellen de variabele weer
 * verwijderen.
 */
export function isSampleRowEnabled(
  flag: string | undefined = process.env.ADS_UPLOAD_SAMPLE_ROW,
): boolean {
  return flag === "1";
}

export function sampleOfflineOrder(now: Date = new Date()): OfflineOrder {
  return {
    orderNumber: "TEST",
    gclid: "TEST-mokka-voorbeeldrij",
    paidAt: new Date(now.getTime() - 60 * 60 * 1000),
    total: 1,
  };
}

/** UTC-tijd in het Google-formaat `yyyy-MM-dd HH:mm:ss+0000`. */
export function formatConversionTime(date: Date): string {
  const iso = date.toISOString(); // 2026-12-11T14:03:05.123Z
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)}+0000`;
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Bouwt de CSV in het sjabloon "Conversies van klikken" van Google Ads. */
export function buildOfflineConversionsCsv(orders: ReadonlyArray<OfflineOrder>): string {
  const header = [
    "Google Click ID",
    "Conversion Name",
    "Conversion Time",
    "Conversion Value",
    "Conversion Currency",
    "Order ID",
  ];
  const rows = orders.flatMap((order) => {
    if (!order.gclid || !GCLID_PATTERN.test(order.gclid)) return [];
    if (!order.paidAt || !(order.total > 0)) return [];
    const fields = [
      order.gclid,
      OFFLINE_CONVERSION_NAME,
      formatConversionTime(order.paidAt),
      order.total.toFixed(2),
      "EUR",
      order.orderNumber,
    ];
    return [fields.map(csvField).join(",")];
  });
  return [header.join(","), ...rows].join("\r\n") + "\r\n";
}
