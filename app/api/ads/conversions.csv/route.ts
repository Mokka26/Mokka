import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { captureError } from "@/lib/sentry";
import {
  OFFLINE_LOOKBACK_DAYS,
  OFFLINE_PAID_STATUSES,
  buildOfflineConversionsCsv,
  isAdsUploadAuthorized,
  isSampleRowEnabled,
  sampleOfflineOrder,
} from "@/lib/ads-offline-conversions";

// Geplande upload van Google Ads ("Conversies van klikken" via HTTPS):
// Google haalt dit adres dagelijks op met gebruikersnaam/wachtwoord
// (ADS_UPLOAD_USER / ADS_UPLOAD_PASSWORD). Zo telt een betaalde order met
// advertentieklik ook als de klant niet terugkwam op de bedankpagina
// (bankapp op mobiel, adblocker, tabblad dicht). Alleen lezen; geen
// persoonsgegevens in de uitvoer. Zie docs/tracking.md §3.

export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET(req: NextRequest) {
  if (!isAdsUploadAuthorized(req.headers.get("authorization"))) {
    return new NextResponse("Unauthorized", {
      status: 401,
      headers: { ...PRIVATE_HEADERS, "WWW-Authenticate": 'Basic realm="ads-conversions"' },
    });
  }

  try {
    const since = new Date(Date.now() - OFFLINE_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
    const orders = await prisma.order.findMany({
      where: {
        status: { in: OFFLINE_PAID_STATUSES },
        gclid: { not: null },
        paidAt: { gte: since },
      },
      select: { orderNumber: true, gclid: true, paidAt: true, total: true },
      orderBy: { paidAt: "asc" },
    });

    const rows = isSampleRowEnabled() ? [...orders, sampleOfflineOrder()] : orders;

    return new NextResponse(buildOfflineConversionsCsv(rows), {
      status: 200,
      headers: { ...PRIVATE_HEADERS, "Content-Type": "text/csv; charset=utf-8" },
    });
  } catch (error) {
    captureError(error, { route: "api/ads/conversions.csv" });
    return new NextResponse("Error", { status: 500, headers: PRIVATE_HEADERS });
  }
}
