/**
 * Concept van het checkoutformulier in sessionStorage (alleen dit tabblad,
 * weg zodra de browser sluit). Zo hoeft de klant na "Opnieuw proberen" of na
 * terugkomen van de betaalpagina niet alles opnieuw in te vullen.
 *
 * Bevat uitsluitend contact-, adres- en bezorggegevens: er zijn op de
 * checkoutpagina geen betaalgegevens (die vult de klant bij Mollie in).
 * Alle toegang in try/catch: sessionStorage kan geblokkeerd zijn (private
 * mode, strenge privacy-instellingen) en mag de checkout nooit breken.
 * Gewist na een betaalde bestelling (app/checkout/afgerond/ClearCart.tsx).
 */

export const CHECKOUT_DRAFT_KEY = "mokka_checkout_draft";

const MAX_FIELD_LENGTH = 500;

export const CHECKOUT_DRAFT_FIELDS = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "address",
  "houseNumber",
  "zipCode",
  "city",
  "country",
] as const;
export type CheckoutDraftField = (typeof CHECKOUT_DRAFT_FIELDS)[number];

export type CheckoutDraft = {
  form: Partial<Record<CheckoutDraftField, string>>;
  delivery: { floor?: string; elevator?: string; notes?: string; assembly?: boolean };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown): string | undefined {
  return typeof value === "string" ? value.slice(0, MAX_FIELD_LENGTH) : undefined;
}

/** Valideert onbekende JSON tot een CheckoutDraft; onbruikbaar → null. */
export function parseCheckoutDraft(raw: string | null): CheckoutDraft | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;

  const form: CheckoutDraft["form"] = {};
  const rawForm = isRecord(data.form) ? data.form : {};
  for (const name of CHECKOUT_DRAFT_FIELDS) {
    const v = cleanString(rawForm[name]);
    if (v !== undefined) form[name] = v;
  }

  const rawDelivery = isRecord(data.delivery) ? data.delivery : {};
  const delivery: CheckoutDraft["delivery"] = {};
  const floor = cleanString(rawDelivery.floor);
  const elevator = cleanString(rawDelivery.elevator);
  const notes = cleanString(rawDelivery.notes);
  if (floor !== undefined) delivery.floor = floor;
  if (elevator !== undefined) delivery.elevator = elevator;
  if (notes !== undefined) delivery.notes = notes;
  if (typeof rawDelivery.assembly === "boolean") delivery.assembly = rawDelivery.assembly;

  return { form, delivery };
}

export function loadCheckoutDraft(): CheckoutDraft | null {
  try {
    return parseCheckoutDraft(window.sessionStorage.getItem(CHECKOUT_DRAFT_KEY));
  } catch {
    return null;
  }
}

export function saveCheckoutDraft(draft: CheckoutDraft): void {
  try {
    window.sessionStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Opslag vol of geblokkeerd: dan alleen geen concept, verder niets aan de hand.
  }
}

export function clearCheckoutDraft(): void {
  try {
    window.sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
  } catch {
    // Geblokkeerd: er kan dan ook niets opgeslagen zijn.
  }
}
