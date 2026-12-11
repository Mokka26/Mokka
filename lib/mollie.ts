import { unstable_cache } from "next/cache";
import { createMollieClient, Locale, MollieApiError, type MollieClient } from "@mollie/api-client";
import { centsToMollieValue, toCents } from "@/lib/money";
import { localPaymentIcon } from "@/lib/payment-methods";

// Mollie-client (server-only). Leest MOLLIE_API_KEY (test_… of live_…).
let client: MollieClient | null = null;

export function getMollie(): MollieClient {
  const apiKey = process.env.MOLLIE_API_KEY;
  if (!apiKey) throw new Error("MOLLIE_API_KEY ontbreekt in de omgevingsvariabelen");
  if (!client) client = createMollieClient({ apiKey });
  return client;
}

export type MollieAmount = { currency: "EUR"; value: string };

/** Mollie verwacht bedragen als string met exact 2 decimalen, bv. "799.00". */
export function toMollieAmount(value: number): MollieAmount {
  return toMollieAmountCents(toCents(value));
}

/** Zelfde, maar vanuit centen (exact — geen float-afronding onderweg). */
export function toMollieAmountCents(cents: number): MollieAmount {
  return { currency: "EUR", value: centsToMollieValue(cents) };
}

/** Mollie kent het id niet (404) — bv. een webhook voor een verwijderde/andere-account betaling. */
export function isMollieNotFound(err: unknown): boolean {
  return err instanceof MollieApiError && err.statusCode === 404;
}

export type CheckoutMethod = {
  id: string;
  description: string;
  image: string | null;
  /** Bedraggrenzen van Mollie voor deze methode (bv. in3 € 50–5.000); null = onbekend. */
  minimum?: number | null;
  maximum?: number | null;
};

const amountOf = (a: { value: string } | null | undefined): number | null => {
  const n = a ? Number.parseFloat(a.value) : Number.NaN;
  return Number.isFinite(n) ? n : null;
};

/**
 * Haalt de betaalmethoden op die daadwerkelijk in het Mollie-account aanstaan
 * en beschikbaar zijn voor dit bedrag/land (bv. Klarna/in3 vallen buiten hun
 * min/max-bedrag weg). Retourneert null bij een fout/ontbrekende API-key, zodat
 * de aanroeper op een vaste lijst kan terugvallen.
 */
export async function listEnabledMethods(
  amountValue?: number,
  billingCountry = "NL",
): Promise<CheckoutMethod[] | null> {
  try {
    const methods = await getMollie().methods.list({
      ...(amountValue && amountValue > 0 ? { amount: toMollieAmount(amountValue) } : {}),
      billingCountry,
      includeWallets: "applepay",
      locale: billingCountry === "BE" ? Locale.nl_BE : Locale.nl_NL,
    });
    return methods.map((m) => ({
      id: m.id,
      description: m.description,
      // Zelf gehost kleuricoon (lib/payment-methods), niet van mollie.com.
      image: localPaymentIcon(m.id),
      minimum: amountOf(m.minimumAmount),
      maximum: amountOf(m.maximumAmount),
    }));
  } catch {
    return null;
  }
}

/**
 * Alle ingeschakelde methoden (zonder bedrag-filter) voor de footer-trustbalk.
 * Gecached (6 uur) zodat niet elke pagina-render Mollie aanroept; valt op []
 * terug bij een fout, dan toont de footer de vaste iconen.
 */
export const getFooterMethods = unstable_cache(
  async (): Promise<CheckoutMethod[]> => (await listEnabledMethods()) ?? [],
  ["footer-payment-methods-v3"],
  { revalidate: 21600 },
);
