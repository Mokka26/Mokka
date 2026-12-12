"use client";

import { Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import ProductCard, { type ProductCardProduct } from "@/components/ProductCard";
import { ProductGrid } from "@/components/ProductGrid";
import SectionHeader from "@/components/SectionHeader";
import { useCart } from "@/context/CartContext";
import { parseImages } from "@/lib/imageHelpers";
import { categoryLabelOf } from "@/lib/category-routes";
import { Price, formatPrice } from "@/components/ui/price";
import { StockBadge } from "@/components/ui/StockBadge";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { ProductGallery } from "@/components/product/ProductGallery";
import { VariantPicker } from "@/components/product/VariantPicker";
import type { ModelVariant } from "@/lib/variants";
import { PurchaseInfo } from "@/components/product/PurchaseInfo";
import { GiftOfferCard } from "@/components/product/GiftOfferCard";
import type { GiftOffer } from "@/lib/campaign";
import type { CheckoutMethod } from "@/lib/mollie";
import { nachtkastAddon, priceLine, voetbankAddon, zitbankAddon } from "@/lib/pricing";
import { fromCents } from "@/lib/money";
import { ProductDescription } from "@/components/product/ProductDescription";
import { orientationOf } from "@/components/product/imageAspect";
import { useFooterInView } from "@/components/product/useFooterInView";
import { OPEN_CART_EVENT } from "@/lib/events";
import { trackAddToCart, trackViewItem, variantLabelOf } from "@/lib/analytics";
import {
  DELIVERY_KEY_RE,
  DIMENSION_KEYS,
  dimensionContext,
  findSpec,
  parseSizeVariants,
  parseSpecs,
  type SizeVariant,
} from "@/components/product/specs";

// Lightbox (embla + grote foto's) pas laden als een foto wordt vergroot.
const ProductLightbox = dynamic(() => import("@/components/product/ProductLightbox"), { ssr: false });

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  listPrice?: number | null;
  category: string;
  images: string;
  specs?: string | null;
  sizeVariants?: string | null;
  nachtkastMode?: string | null;
  nachtkastPrice?: number | null;
  nachtkastPrice2?: number | null;
  voetbankMode?: string | null;
  voetbankPrice?: number | null;
  zitbankMode?: string | null;
  zitbankPrice?: number | null;
  featured: boolean;
  stock?: number;
  deliveryTime?: string | null;
  colorGroup?: string | null;
  colorName?: string | null;
  colorHex?: string | null;
  sizeName?: string | null;
}

interface Props {
  product: Product;
  relatedProducts: ProductCardProduct[];
  /** Alle varianten (maten + kleuren) van hetzelfde model, incl. dit product. */
  colorVariants: ModelVariant[];
  /** "Past goed bij" — aanvullende producten uit andere categorieën (optioneel). */
  complementaryProducts?: ProductCardProduct[];
  /** Live Mollie-betaalmethoden voor het koopblok (zelfde chips als de footer). */
  mollieMethods?: CheckoutMethod[];
  /** Actiecadeau bij dit product (server bepaalt via lib/campaign giftFor). */
  gift?: GiftOffer | null;
  /**
   * Korte regel onder de productnaam (Category.cardSubtitle). Komt van de
   * server zodat de volledige categorieconfig niet in de client-bundel zit.
   */
  categorySubtitle?: string | null;
}

/**
 * Leest `?maat=<label>` (feed-links per maatvariant) en selecteert die maat.
 * Apart component in Suspense: useSearchParams mag niet in de statische
 * render van de (ISR-)pagina.
 */
function SizeFromQuery({ variants, onSelect }: { variants: SizeVariant[]; onSelect: (index: number) => void }) {
  const params = useSearchParams();
  const maat = params.get("maat");
  useEffect(() => {
    if (!maat) return;
    const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
    const idx = variants.findIndex((v) => norm(v.label) === norm(maat));
    if (idx >= 0) onSelect(idx);
  }, [maat, variants, onSelect]);
  return null;
}

const OPTION_BTN_BASE = "inline-flex items-center justify-center px-4 py-2.5 min-h-11 border rounded-[8px] transition-colors";
const OPTION_BTN = `${OPTION_BTN_BASE} text-[15px]`;
// Nieuwe opties (1-zitsbank) op 16px, conform de minimale body-tekstmaat.
const OPTION_BTN_BODY = `${OPTION_BTN_BASE} text-base`;
const OPTION_ACTIVE = "bg-ink text-paper border-ink";
const OPTION_IDLE = "bg-transparent text-ink border-line hover:border-ink";

export default function ProductDetailClient({ product, relatedProducts, colorVariants, complementaryProducts = [], mollieMethods = [], categorySubtitle = null, gift = null }: Props) {
  const router = useRouter();
  const images = parseImages(product.images);
  const orientation = orientationOf(images[0]);
  const categoryLabel = categoryLabelOf(product.category);

  // Specs één keer parsen; levertijd niet dubbel tonen (staat in het koopblok).
  const specs = parseSpecs(product.specs);
  const dimensions = findSpec(specs, ...DIMENSION_KEYS);
  const dimensionNote = dimensionContext(product.category, dimensions);
  const specEntries = Object.entries(specs).filter(([k]) => !DELIVERY_KEY_RE.test(k));

  // Maat-varianten (bv. bedden): elke maat een eigen prijs. Eerste maat is
  // standaard geselecteerd, tenzij ?maat= een andere kiest.
  const sizeVariants = parseSizeVariants(product.sizeVariants);
  const [selectedSize, setSelectedSize] = useState(0);
  const activeVariant = sizeVariants[selectedSize] ?? null;
  const activePrice = activeVariant?.price ?? product.price;
  const activeListPrice = activeVariant?.listPrice ?? product.listPrice ?? null;

  // Nachtkast-optie (bedden): "included" = inbegrepen, "optional" = 0/1/2 tegen
  // toeslag. Toeslagen en regelprijs komen uit lib/pricing — dezelfde functie
  // waarmee de checkout afrekent, dus getoond bedrag = af te rekenen bedrag.
  const nkAddon = (n: number) => nachtkastAddon(product, n);
  const isNkOptional = product.nachtkastMode === "optional" && nkAddon(1) > 0;
  const nkChoices = [0, 1, 2].filter((n) => n === 0 || nkAddon(n) > 0);
  const [nachtkast, setNachtkast] = useState(0);

  // Voetbank-optie (bedden): 0/1 tegen voetbankPrice.
  const vbPrice = voetbankAddon(product, 1);
  const isVbOptional = vbPrice > 0;
  const [voetbank, setVoetbank] = useState(0);

  // Extra 1-zitsbank (bankstellen) in dezelfde stof en kleur: 0/1 tegen zitbankPrice.
  const zbPrice = zitbankAddon(product, 1);
  const isZbOptional = zbPrice > 0;
  const [zitbank, setZitbank] = useState(0);

  const priced = priceLine(
    {
      price: product.price,
      sizeVariants: product.sizeVariants ?? null,
      nachtkastMode: product.nachtkastMode ?? null,
      nachtkastPrice: product.nachtkastPrice ?? null,
      nachtkastPrice2: product.nachtkastPrice2 ?? null,
      voetbankMode: product.voetbankMode ?? null,
      voetbankPrice: product.voetbankPrice ?? null,
      zitbankMode: product.zitbankMode ?? null,
      zitbankPrice: product.zitbankPrice ?? null,
    },
    { variantLabel: activeVariant?.label ?? null, nachtkast, voetbank, zitbank },
  );
  const lineUnitPrice = priced.ok ? fromCents(priced.unitCents) : activePrice;
  const hasOptions = (isNkOptional && nachtkast > 0) || (isVbOptional && voetbank > 0) || (isZbOptional && zitbank > 0);

  const stock = product.stock ?? 0;
  const inStock = stock > 0;
  // Geen geldige regelprijs (bv. kapotte maatdata) = niet online te kopen.
  const priceOnRequest = activePrice <= 0 || !priced.ok;
  const canBuy = inStock && !priceOnRequest;
  const requestUrl = `/contact?product=${encodeURIComponent(product.slug)}&naam=${encodeURIComponent(product.name)}`;
  // Vraag-link onder de koopknop op elke PDP, met het product vooraf ingevuld in
  // het contactformulier. Hoekbanken: andere stof of hoekkant is vaak mogelijk.
  const isCornerSofa = product.category === "hoekbanken";
  const questionUrl = `${requestUrl}&vraag=${isCornerSofa ? "uitvoering" : "product"}`;
  const questionLabel = isCornerSofa ? "Hoek links of rechts of een andere stof? Vraag het ons." : "Vraag over dit product";
  // Geen koopknop (prijs op aanvraag of tijdelijk uitverkocht) → een vraag i.p.v. een dode, grijze knop.
  const askInstead = priceOnRequest || !inStock;
  const askLabel = priceOnRequest ? "Vraag prijs en levertijd aan" : "Vraag naar levertijd";
  const askHint = priceOnRequest
    ? "We reageren binnen één werkdag met prijs en levertijd."
    : "Tijdelijk uitverkocht. Vraag het ons: we laten binnen één werkdag weten wanneer het weer leverbaar is, of wat er vergelijkbaar is.";

  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const { addToCart } = useCart();
  // Sticky koopbalk verbergen zodra de footer in beeld komt (bedekt anders de footerlinks).
  const footerInView = useFooterInView();

  useEffect(() => {
    if (!added) return;
    const t = window.setTimeout(() => setAdded(false), 2500);
    return () => window.clearTimeout(t);
  }, [added]);

  // GA4 view_item: één keer per bekeken product (prijs van de standaardmaat).
  useEffect(() => {
    trackViewItem({ id: product.id, slug: product.slug, name: product.name, category: product.category, price: product.price });
  }, [product.id, product.slug, product.name, product.category, product.price]);

  const openCart = () => {
    // Navbar kan dit event afvangen (preventDefault) en de drawer openen;
    // anders gaan we naar de winkelwagen-pagina.
    const ev = new CustomEvent(OPEN_CART_EVENT, { cancelable: true });
    const handled = !window.dispatchEvent(ev);
    if (!handled) router.push("/cart");
  };

  const handleAddToCart = () => {
    if (!canBuy) return;
    const variantLabel = activeVariant?.label ?? null;
    addToCart(
      {
        id: product.id,
        slug: product.slug,
        name: product.name,
        price: lineUnitPrice,
        listPrice: hasOptions ? null : activeListPrice,
        images: product.images,
        category: product.category,
        deliveryTime: product.deliveryTime ?? null,
        stock,
        gift: gift?.name ?? null,
      },
      variantLabel,
      nachtkast,
      voetbank,
      zitbank,
      quantity,
    );
    trackAddToCart(
      { id: product.id, slug: product.slug, name: product.name, category: product.category, price: lineUnitPrice },
      quantity,
      variantLabelOf({ variantLabel, nachtkast, voetbank, zitbank }),
    );
    // Korte titel, één regel beschrijving (productnaam + opties + aantal; de
    // ToastProvider kapt lange namen af).
    const extras = [
      product.name,
      variantLabel ? `maat ${variantLabel}` : null,
      nachtkast > 0 ? `${nachtkast} nachtkast${nachtkast > 1 ? "en" : ""}` : null,
      voetbank > 0 ? "voetbank" : null,
      zitbank > 0 ? "1-zitsbank" : null,
      `${quantity}×`,
    ].filter(Boolean);
    toast.success("Toegevoegd aan je winkelwagen", {
      description: extras.join(" · "),
      // Met knoppen erin: 10 s zichtbaar (WCAG 2.2.1); sonner pauzeert ook bij hover/focus.
      duration: 10_000,
      action: { label: "Afrekenen", onClick: () => router.push("/checkout") },
      cancel: { label: "Bekijk winkelwagen", onClick: openCart },
    });
    setAdded(true);
  };

  const buyButtonLabel = !inStock ? "Uitverkocht" : added ? "Toegevoegd" : "In winkelwagen";

  return (
    <>
      {sizeVariants.length > 0 && (
        <Suspense fallback={null}>
          <SizeFromQuery variants={sizeVariants} onSelect={setSelectedSize} />
        </Suspense>
      )}

      <div className="pt-8 lg:pt-12 pb-28 lg:pb-40">
        {/* Product — magazine-spread: beeld links, sticky info rechts */}
        <div className="relative grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:gap-12 items-start">
          {/* Galerij — linkerrand gelijk aan max-w-page + lg:px-14 elders */}
          <div className="px-6 sm:px-10 lg:pl-[max(56px,calc((100vw-1600px)/2+56px))] lg:pr-0">
            <ProductGallery images={images} productName={product.name} orientation={orientation} onOpen={setLightbox} />
          </div>

          {/* Info — sticky op desktop */}
          <div className="px-6 sm:px-10 lg:px-0 lg:pr-[max(56px,calc((100vw-1600px)/2+56px))] flex flex-col lg:sticky lg:top-32 lg:py-4 mt-8 lg:mt-0">
            <p className="text-[14px] uppercase tracking-label text-stone mb-3">{categoryLabel}</p>
            <h1 className="display-md text-ink mb-4">{product.name}</h1>
            {categorySubtitle && <p className="text-base text-graphite mb-5">{categorySubtitle}</p>}

            <div className="mb-5">
              <Price price={activePrice} listPrice={activeListPrice} vat size="lg" className="text-accent" />
            </div>

            {/* Maat- en kleurkeuze binnen het model (elke optie = eigen product/URL). */}
            <VariantPicker currentSlug={product.slug} category={product.category} variants={colorVariants} />

            {sizeVariants.length > 0 && (
              <div className="mb-6" role="group" aria-labelledby="pdp-size-label">
                <p id="pdp-size-label" className="text-[15px] text-stone mb-3">
                  Kies je maat{activeVariant ? ":" : ""}{" "}
                  {activeVariant && <span className="text-ink font-medium">{activeVariant.label}</span>}
                </p>
                <div className="flex flex-wrap gap-2">
                  {sizeVariants.map((v, i) => {
                    const active = i === selectedSize;
                    return (
                      <button
                        key={v.label}
                        type="button"
                        onClick={() => setSelectedSize(i)}
                        aria-pressed={active}
                        className={`${OPTION_BTN} ${active ? OPTION_ACTIVE : OPTION_IDLE}`}
                      >
                        {v.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isNkOptional && (
              <div className="mb-6" role="group" aria-labelledby="pdp-nk-label">
                <p id="pdp-nk-label" className="text-[15px] text-stone mb-3">Nachtkast erbij?</p>
                <div className="flex flex-wrap gap-2">
                  {nkChoices.map((n) => {
                    const active = n === nachtkast;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setNachtkast(n)}
                        aria-pressed={active}
                        className={`${OPTION_BTN} ${active ? OPTION_ACTIVE : OPTION_IDLE}`}
                      >
                        {n === 0 ? "Geen" : `${n} nachtkast${n > 1 ? "en" : ""} (+${formatPrice(nkAddon(n))})`}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isVbOptional && (
              <div className="mb-6" role="group" aria-labelledby="pdp-vb-label">
                <p id="pdp-vb-label" className="text-[15px] text-stone mb-3">Voetbank erbij?</p>
                <div className="flex flex-wrap gap-2">
                  {[0, 1].map((n) => {
                    const active = n === voetbank;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setVoetbank(n)}
                        aria-pressed={active}
                        className={`${OPTION_BTN} ${active ? OPTION_ACTIVE : OPTION_IDLE}`}
                      >
                        {n === 0 ? "Geen" : `Voetbank (+${formatPrice(vbPrice)})`}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isZbOptional && (
              <div className="mb-6" role="group" aria-labelledby="pdp-zb-label">
                <p id="pdp-zb-label" className="text-base text-stone mb-3">Extra 1-zitsbank in dezelfde stof en kleur?</p>
                <div className="flex flex-wrap gap-2">
                  {[0, 1].map((n) => {
                    const active = n === zitbank;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setZitbank(n)}
                        aria-pressed={active}
                        className={`${OPTION_BTN_BODY} ${active ? OPTION_ACTIVE : OPTION_IDLE}`}
                      >
                        {n === 0 ? "Geen" : `1-zitsbank (+${formatPrice(zbPrice)})`}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {hasOptions && !priceOnRequest && (
              <p className="text-base text-ink mb-6" aria-live="polite">
                Totaal met opties: <span className="font-medium tabular-nums">{formatPrice(lineUnitPrice)}</span>
              </p>
            )}

            {gift && <GiftOfferCard gift={gift} />}

            <div className="mb-5">
              <StockBadge stock={stock} showLow size="md" deliveryTime={product.deliveryTime ?? null} />
            </div>

            {/* Aantal + koopknop, of prijsaanvraag */}
            {askInstead ? (
              <div className="mb-2">
                <Link href={requestUrl} className="btn-primary w-full text-center">
                  {askLabel}
                </Link>
                <p className="text-base text-graphite mt-3">{askHint}</p>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-3 mb-2">
                <QuantityStepper
                  value={quantity}
                  onChange={setQuantity}
                  name={product.name}
                  max={Math.min(99, Math.max(1, stock))}
                  disabled={!inStock}
                  size="md"
                />
                <button
                  type="button"
                  onClick={handleAddToCart}
                  disabled={!inStock}
                  aria-disabled={!inStock || undefined}
                  className={`btn-primary flex-1 min-h-[52px] text-center ${added ? "!bg-success !border-success" : ""} disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-ink`}
                >
                  {buyButtonLabel}
                </button>
              </div>
            )}

            {/* Bij askInstead is de primaire knop al een vraag; dan geen tweede link. */}
            {!askInstead && (
              <Link
                href={questionUrl}
                className="inline-flex items-center self-start min-h-11 mb-2 text-base text-ink underline underline-offset-4 decoration-line-strong hover:text-accent-dark hover:decoration-accent-dark transition-colors"
              >
                {questionLabel}
              </Link>
            )}

            <PurchaseInfo price={lineUnitPrice} stock={stock} deliveryTime={product.deliveryTime ?? null} category={product.category} mollieMethods={mollieMethods} />

            {specEntries.length > 0 && (
              <details className="group border-t border-line">
                <summary className="flex items-center justify-between gap-4 py-5 min-h-11 cursor-pointer list-none select-none [&::-webkit-details-marker]:hidden text-base text-ink font-medium">
                  Specificaties
                  <svg
                    className="w-4 h-4 text-stone shrink-0 transition-transform duration-300 group-open:rotate-180"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </summary>
                <dl className="pb-5">
                  {specEntries.map(([k, v]) => (
                    <div key={k} className="py-2.5 border-t border-line/60 first:border-t-0 text-[15px]">
                      <div className="flex items-baseline justify-between gap-6">
                        <dt className="text-stone shrink-0">{k}</dt>
                        <dd className="text-ink text-right">{v}</dd>
                      </div>
                      {/* Praktische context bij de maat (CLAUDE.md §3), alleen bij de afmetingenregel. */}
                      {dimensionNote && v === dimensions && (DIMENSION_KEYS as ReadonlyArray<string>).includes(k) && (
                        <dd className="text-graphite text-right mt-1">{dimensionNote}</dd>
                      )}
                    </div>
                  ))}
                </dl>
              </details>
            )}
          </div>
        </div>

        <ProductDescription name={product.name} description={product.description} />

        {complementaryProducts.length > 0 && (
          <section className="mt-24 lg:mt-36" aria-labelledby="pdp-complementary">
            <div className="max-w-page mx-auto px-6 sm:px-10 lg:px-14">
              <div className="mb-10 lg:mb-14">
                <SectionHeader id="pdp-complementary" title="Past er goed bij" />
              </div>
              <ProductGrid as="ul" columns={4}>
                {complementaryProducts.slice(0, 4).map((p) => (
                  <li key={p.id}><ProductCard product={p} /></li>
                ))}
              </ProductGrid>
            </div>
          </section>
        )}

        {relatedProducts.length > 0 && (
          <section className="mt-24 lg:mt-36" aria-labelledby="pdp-related">
            <div className="max-w-page mx-auto px-6 sm:px-10 lg:px-14">
              <div className="mb-10 lg:mb-14">
                <SectionHeader
                  id="pdp-related"
                  label="Meer uit deze collectie"
                  title={`Meer ${categoryLabel.toLowerCase()}`}
                  linkHref={`/${product.category}`}
                  linkLabel="Alles bekijken"
                />
              </div>
              <ProductGrid as="ul" columns={4}>
                {relatedProducts.map((p) => (
                  <li key={p.id}><ProductCard product={p} /></li>
                ))}
              </ProductGrid>
            </div>
          </section>
        )}

        {/* Sticky mobile CTA — schuift met translate (geen layout, geen CLS)
            boven de cookiebanner (--cookie-banner-h, gezet door CookieBanner)
            en verdwijnt zodra de footer in beeld is. */}
        <div
          aria-hidden={footerInView || undefined}
          inert={footerInView || undefined}
          className={`lg:hidden fixed inset-x-0 bottom-0 bg-white/95 backdrop-blur-md border-t border-line z-40 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] transition-[translate,opacity] duration-[280ms] ${
            footerInView ? "translate-y-full opacity-0 pointer-events-none" : "-translate-y-[var(--cookie-banner-h,0px)]"
          }`}
        >
          {/* Prijsblok mag krimpen en afkappen; de knop nooit (375-390 px). De
              doorgestreepte adviesprijs staat bewust alleen in het koopblok. */}
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap">
              <Price price={lineUnitPrice} listPrice={null} vat size="sm" inline showSavings={false} />
              {(activeVariant?.label ?? product.sizeName) && (
                <p className="text-[14px] text-stone leading-none mt-1 truncate">Maat {activeVariant?.label ?? product.sizeName}</p>
              )}
            </div>
            {askInstead ? (
              <Link href={requestUrl} className="btn-primary shrink-0 !px-4 text-center">
                {priceOnRequest ? "Vraag prijs aan" : "Vraag levertijd"}
              </Link>
            ) : (
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={!inStock}
                className={`btn-primary shrink-0 !px-4 min-h-11 ${added ? "!bg-success !border-success" : ""} disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-ink`}
              >
                {buyButtonLabel}
              </button>
            )}
          </div>
        </div>
        <div className="lg:hidden h-[calc(6rem+env(safe-area-inset-bottom))]" aria-hidden="true" />
      </div>

      {lightbox !== null && (
        <ProductLightbox
          images={images}
          productName={product.name}
          startIndex={lightbox}
          onClose={() => setLightbox(null)}
        />
      )}
    </>
  );
}
