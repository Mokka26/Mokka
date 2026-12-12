import Link from "next/link";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getOrderForReturnPage, isPublicTokenFresh, type ReturnOrderView } from "@/lib/order-sync";
import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { maskEmail } from "@/lib/email";
import { NEXT_STEP_AFTER_PAYMENT } from "@/lib/shipping-info";
import { businessInfo, getPhoneLink } from "@/lib/business-info";
import { formatPrice } from "@/components/ui/price";
import ClearCart from "./ClearCart";
import { PurchaseConversion } from "./PurchaseConversion";
import { AutoRefresh } from "./AutoRefresh";
import { StripToken } from "./StripToken";
import { ORDER_TOKEN_COOKIE, ORDER_TOKEN_RE, stripTokenScript } from "./token";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Bestelling afgerond: bedankt voor je bestelling",
  robots: { index: false, follow: false },
};

const COPY: Record<string, { eyebrow: string; title: string; body: string; tone: "ok" | "wait" | "bad" | "neutral" }> = {
  paid: { eyebrow: "Bedankt", title: "Betaling geslaagd", body: `Je bestelling is bevestigd. ${NEXT_STEP_AFTER_PAYMENT}`, tone: "ok" },
  open: { eyebrow: "In behandeling", title: "Betaling wordt verwerkt", body: "We wachten op de bevestiging van je betaling. Dit kan een paar minuten duren. Je hoeft niet opnieuw te betalen: deze pagina ververst vanzelf en je ontvangt een e-mail zodra het rond is.", tone: "wait" },
  failed: { eyebrow: "Mislukt", title: "Betaling niet gelukt", body: "De betaling is niet voltooid. Er is niets afgeschreven. Probeer het opnieuw.", tone: "bad" },
  canceled: { eyebrow: "Geannuleerd", title: "Betaling geannuleerd", body: "Je hebt de betaling afgebroken. Je winkelwagen staat nog klaar.", tone: "bad" },
  expired: { eyebrow: "Verlopen", title: "Betaling verlopen", body: "De betaaltijd is verstreken. Probeer het opnieuw.", tone: "bad" },
  review: { eyebrow: "In behandeling", title: "We controleren je betaling", body: "Je betaling is binnen, maar we kijken hem nog even na. We nemen zo snel mogelijk contact met je op; je hoeft niet opnieuw te betalen.", tone: "wait" },
  partially_refunded: { eyebrow: "Terugbetaling", title: "Deels terugbetaald", body: "Een deel van het bedrag is aan je terugbetaald. Vragen hierover? Neem gerust contact met ons op.", tone: "neutral" },
  refunded: { eyebrow: "Terugbetaling", title: "Terugbetaald", body: "Het bedrag van deze bestelling is aan je terugbetaald. Vragen hierover? Neem gerust contact met ons op.", tone: "neutral" },
};

const ORDER_RE = /^MOK-[A-Z0-9-]{6,20}$/;

export default async function CheckoutDonePage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string; order?: string }>;
}) {
  const { t: tParam, order: orderParam } = await searchParams;
  // De token staat alleen bij de eerste aanroep (redirect van Mollie) in de
  // URL; daarna haalt het script hieronder hem eruit en leest de server hem uit
  // een kortlevende cookie (zie ./token.ts).
  const t = tParam ?? (orderParam ? undefined : (await cookies()).get(ORDER_TOKEN_COOKIE)?.value);

  // Het syncen triggert een Mollie-call: begrens het per IP (30/min) zodat de
  // bedankpagina niet als gratis Mollie-proxy misbruikt kan worden.
  const allowSync = (await rateLimitIp("afgerond-sync", 30, 60 * 1000)).ok;

  // Voorkeur: niet-raadbare token (?t=). Legacy ?order=MOK-… (redirect-URL's
  // van betalingen gestart vóór de token) blijft werken, maar toont dan
  // uitsluitend de status — geen naam, e-mail of bedrag.
  let order: ReturnOrderView | null = null;
  let trusted = false;
  if (t && ORDER_TOKEN_RE.test(t)) {
    order = await getOrderForReturnPage({ publicToken: t }, { allowSync });
    // Een token is 30 dagen geldig voor de details (naam, adres, bedrag);
    // daarna toont een oude link alleen nog de status.
    trusted = order !== null && isPublicTokenFresh(order.createdAt);
  } else if (orderParam && ORDER_RE.test(orderParam.toUpperCase())) {
    order = await getOrderForReturnPage({ orderNumber: orderParam.toUpperCase() }, { allowSync });
  }

  const status = order?.status ?? "unknown";
  const copy = COPY[status] ?? {
    eyebrow: "Bestelling",
    title: "Bestelling niet gevonden",
    body: "We konden deze bestelling niet vinden. Klopt er iets niet? Neem gerust contact met ons op.",
    tone: "bad" as const,
  };

  // Google Ads new_customer-parameter: eerste betaalde bestelling op dit
  // e-mailadres = nieuwe klant. Best-effort — bij een DB-hapering liever geen
  // conversie-detail dan een kapotte bedankpagina.
  const priorPaidOrders =
    order && trusted && status === "paid"
      ? await prisma.order
          .count({ where: { email: order.email, status: "paid", orderNumber: { not: order.orderNumber } } })
          .catch(() => 0)
      : 0;

  // Meetgegevens voor GA4 purchase (regels, verzending) en Enhanced Conversions
  // (klantgegevens; gtag hasht ze in de browser). Alleen bij een vertrouwde,
  // betaalde order. Best-effort: zonder deze data vuurt de conversie zonder regels.
  const measured =
    order && trusted && status === "paid"
      ? await prisma.order
          .findUnique({
            where: { orderNumber: order.orderNumber },
            select: {
              shipping: true,
              paymentMethod: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              address: true,
              houseNumber: true,
              zipCode: true,
              city: true,
              country: true,
              items: { select: { productId: true, productName: true, variantLabel: true, quantity: true, price: true } },
            },
          })
          .catch(() => null)
      : null;

  const phoneLink = getPhoneLink();
  // Eerste betaalmethode uit business-info (iDEAL) als voorbeeld bij een mislukte betaling.
  const altMethod = businessInfo.paymentMethods[0]?.name ?? null;

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-6 sm:px-10 lg:px-14 pt-32 pb-20">
      {/* Token uit de adresbalk vóórdat analytics de pagina meet: dit script
          staat in <main> en draait dus vóór de Google-tag-bootstrap onderaan
          <body> (en ruim vóór gtag.js, dat pas na window.load laadt). */}
      {tParam && <script id="strip-order-token" dangerouslySetInnerHTML={{ __html: stripTokenScript() }} />}
      {tParam && <StripToken />}
      {copy.tone === "ok" && <ClearCart orderNumber={order?.orderNumber} />}
      {copy.tone === "wait" && <AutoRefresh />}
      {order && trusted && status === "paid" && (
        <PurchaseConversion
          orderNumber={order.orderNumber}
          value={order.total}
          shipping={measured?.shipping ?? 0}
          newCustomer={priorPaidOrders === 0}
          items={measured?.items ?? []}
          paymentMethod={measured?.paymentMethod ?? null}
          userData={
            measured
              ? {
                  email: measured.email,
                  phone: measured.phone,
                  firstName: measured.firstName,
                  lastName: measured.lastName,
                  street: `${measured.address} ${measured.houseNumber}`.trim(),
                  city: measured.city,
                  postalCode: measured.zipCode,
                  country: measured.country,
                }
              : null
          }
        />
      )}
      <div className="bg-white border border-line p-12 sm:p-20 text-center max-w-2xl w-full">
        <div className="w-16 h-16 border border-line rounded-full flex items-center justify-center mx-auto mb-10">
          {copy.tone === "ok" ? (
            <svg className="w-7 h-7 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M5 13l4 4L19 7" />
            </svg>
          ) : copy.tone === "wait" ? (
            <svg className="w-7 h-7 text-stone" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M12 8v4l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          ) : (
            <svg className="w-7 h-7 text-stone" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          )}
        </div>

        <p className="eyebrow mb-6">{copy.eyebrow}</p>
        <h1 className="display-md text-ink mb-6">
          {trusted && status === "paid" ? `Bedankt, ${order!.firstName}` : copy.title}
        </h1>
        <p className="body-lg text-slate mb-2">{copy.body}</p>

        {order && (
          <p className="text-stone text-base mb-4">
            Bestelnummer <span className="text-ink tabular-nums">{order.orderNumber}</span>
            {trusted && status === "paid" && <> · {formatPrice(order.total)}</>}
          </p>
        )}
        {trusted && status === "paid" && measured && (
          <div className="text-left border-y border-line py-6 my-8 grid gap-6 sm:grid-cols-2">
            <div>
              <h2 className="text-base font-medium text-ink mb-2">Je bestelling</h2>
              <ul className="list-none m-0 p-0 text-base text-graphite space-y-1">
                {measured.items.map((it) => (
                  <li key={`${it.productId}-${it.variantLabel ?? ""}`}>
                    {it.quantity}× {it.productName}
                    {it.variantLabel ? ` (${it.variantLabel})` : ""}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="text-base font-medium text-ink mb-2">Bezorgadres</h2>
              <p className="text-base text-graphite">
                {measured.firstName} {measured.lastName}
                <br />
                {measured.address} {measured.houseNumber}
                <br />
                {measured.zipCode} {measured.city}
              </p>
            </div>
          </div>
        )}
        {trusted && status === "paid" && (
          <p className="text-stone text-base mb-10">
            De bevestiging sturen we naar <span className="text-ink">{maskEmail(order!.email)}</span>.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-4 mt-4">
          {/* Bij "open" géén opnieuw-betalen-knop: de betaling kan nog slagen (dubbel betalen). */}
          {copy.tone === "bad" && <Link href="/checkout" className="btn-primary">Opnieuw proberen</Link>}
          <Link href="/nieuw" className={copy.tone === "ok" ? "btn-primary" : "btn-link"}>
            Verder winkelen
          </Link>
        </div>

        {/* Mislukt/geannuleerd/verlopen: andere betaalmethode noemen (de checkout heeft
            een keuze uit de Mollie-methoden) en het telefoonnummer prominent. */}
        {copy.tone === "bad" && (
          <div className="mt-8 border-t border-line pt-8 text-base leading-relaxed text-ink">
            <p>
              Bij opnieuw proberen kun je ook een andere betaalmethode kiezen
              {altMethod ? <>, bijvoorbeeld {altMethod}</> : null}.
            </p>
            {phoneLink && businessInfo.contact.phoneFormatted && (
              <p className="mt-4">
                Lukt het niet? Bel ons op{" "}
                <a
                  href={phoneLink}
                  className="inline-flex items-center min-h-11 font-medium underline underline-offset-4 whitespace-nowrap hover:text-accent-dark transition-colors"
                >
                  {businessInfo.contact.phoneFormatted}
                </a>
                , dan helpen we je verder.
              </p>
            )}
          </div>
        )}

        {copy.tone !== "bad" && phoneLink && businessInfo.contact.phoneFormatted && (
          <p className="text-stone text-sm mt-10">
            Vragen? Bel ons op{" "}
            <a href={phoneLink} className="text-ink underline underline-offset-4">
              {businessInfo.contact.phoneFormatted}
            </a>
          </p>
        )}
      </div>
    </div>
  );
}
