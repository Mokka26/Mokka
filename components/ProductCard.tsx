import { IntentLink } from "@/components/ui/IntentLink";
import { cldOptimize } from "@/lib/cloudinary-url";
import { CloudinaryImage } from "@/components/ui/CloudinaryImage";
import { frameMode, parseImages } from "@/lib/imageHelpers";
import { productUrl } from "@/lib/category-routes";
import { Price } from "@/components/ui/price";
import { StockBadge } from "@/components/ui/StockBadge";
import { deliveryLine } from "@/components/product/deliveryTime";
import { DIMENSION_KEYS, findSpec, isNewProduct, parseSizeVariants, parseSpecs } from "@/components/product/specs";
import { distinctColors, distinctSizes, formatSizeList, fromPriceCandidates, swatchBackground } from "@/lib/variants";

/**
 * Productkaart — server-vriendelijk (geen hooks, geen event handlers; hover
 * puur via CSS). Wordt gebruikt in CategoryListing, ProductsContent,
 * CollectionPreview, RecentlyViewed en op de PDP (gerelateerd / past goed bij).
 */
export interface ProductCardProduct {
  id: string;
  slug: string;
  name: string;
  price: number;
  listPrice?: number | null;
  category: string;
  images: string;
  featured?: boolean;
  createdAt?: Date | string;
  stock?: number;
  deliveryTime?: string | null;
  sizeVariants?: string | null;
  colorGroup?: string | null;
  colorName?: string | null;
  colorHex?: string | null;
  specs?: string | null;
}

/** Eén variant (maat/kleur) van hetzelfde model; zie lib/variants.ts. */
export type ProductCardVariant = {
  slug: string;
  colorName: string | null;
  colorHex: string | null;
  sizeName?: string | null;
  price?: number;
  stock?: number;
};

/** Default `sizes` voor een 2-koloms grid op mobiel, 3 kolommen op desktop. */
export const PRODUCT_CARD_SIZES = "(max-width: 768px) 50vw, 33vw";

interface Props {
  product: ProductCardProduct;
  variants?: ProductCardVariant[];
  /** Eerste card op een listing → priority + eager loading voor LCP */
  priority?: boolean;
  /**
   * `sizes`-attribuut van de foto; zet 'm per grid (bv. "(max-width: 768px) 50vw, 25vw"
   * bij vier kolommen). Default: PRODUCT_CARD_SIZES.
   */
  sizes?: string;
  /**
   * @deprecated Elke kaart heeft nu dezelfde vaste 4:3-beeldbox.
   * De prop blijft bestaan zodat bestaande aanroepen werken; hij doet niets.
   */
  wide?: boolean;
}

export default function ProductCard({ product, variants, priority = false, sizes = PRODUCT_CARD_SIZES }: Props) {
  const parsed = parseImages(product.images);
  const firstImage = parsed[0];
  const firstRaw = firstImage?.url ?? "";

  // Eén vaste beeldbox (4:3) voor élke kaart, zodat rijen in een grid gelijk
  // lopen (naam/prijs op gelijke hoogte).
  // w:1000 is de basis; de cloudinaryLoader overschrijft 'm per srcSet-breedte,
  // zodat mobiel niet onnodig een 1000px-foto laadt.
  // Cloudinary maakt de foto zélf 4:3, zodat de box altijd volledig gevuld is
  // (object-cover) zonder gekleurde band: vrijstaande foto's worden opgevuld in
  // hun eigen randkleur (c_pad + b_auto, onzichtbaar), sfeerfoto's worden slim
  // bijgesneden (c_fill + g_auto). Zie `bg` in lib/imageHelpers.ts.
  const first = firstRaw
    ? cldOptimize(firstRaw, {
        ar: "4:3",
        mode: frameMode(firstImage),
        w: 1000,
        upscale: true,
        sourceW: firstImage?.w,
        quality: "auto:good",
      })
    : "";

  // <= 0 (niet === 0): een race kon voorheen negatieve voorraad geven; die moet
  // als uitverkocht tonen. Ontbrekende stock (niet geselecteerd) = op voorraad.
  const isOutOfStock = (product.stock ?? 1) <= 0;

  // Specs één keer parsen (try/catch + type guard in parseSpecs).
  const specs = parseSpecs(product.specs);
  const serie = findSpec(specs, "Serie", "Series");
  const dimensions = findSpec(specs, ...DIMENSION_KEYS);
  const materiaal = findSpec(specs, "Materiaal", "Material");
  const stoffering = findSpec(specs, "Stoffering", "Bekleding");
  const patroon = findSpec(specs, "Patroon", "Pattern");

  // Titel = volledige productnaam (incl. kleur indien aanwezig).
  const title = product.name;

  // Eyebrow toont serie/collectie alleen als die niet al in de naam zit.
  const eyebrow = serie && !product.name.toLowerCase().includes(serie.toLowerCase()) ? serie : null;

  // Materiaal-regel: dedupe waardes die elkaar overlappen (bv "Stof" + "Stoffering")
  const materialParts: string[] = [];
  const addUnique = (val?: string) => {
    if (!val) return;
    const joined = materialParts.join(" ").toLowerCase();
    if (!joined.includes(val.toLowerCase())) materialParts.push(val);
  };
  addUnique(materiaal);
  addUnique(stoffering);
  addUnique(patroon);
  const materialLine = materialParts.join(" · ");

  // Maten binnen het model (aparte producten, zie lib/variants.ts) → maatlijst
  // i.p.v. de afmeting van alleen deze representant.
  const modelVariants = variants ?? [];
  const modelSizes = distinctSizes(modelVariants);
  const hasModelSizes = modelSizes.length > 1;
  // Alleen varianten met voorraad (terugval: alle), zie fromPriceCandidates.
  const modelPrices = fromPriceCandidates(modelVariants);
  const modelHasStock = modelVariants.some((v) => typeof v.price === "number" && v.price > 0 && (v.stock ?? 1) > 0);
  const hasModelPriceRange = modelPrices.length > 0 && Math.min(...modelPrices) !== Math.max(...modelPrices);

  // Maatvarianten binnen één product (bedden) of verschillende prijzen binnen
  // het model → "vanaf" + laagste prijs.
  const sizeVariants = parseSizeVariants(product.sizeVariants);
  const variantPrices = sizeVariants.map((v) => v.price).filter((p): p is number => typeof p === "number" && p > 0);
  const hasSizeVariants = sizeVariants.length > 0 || hasModelPriceRange;
  const allPrices = [...variantPrices, ...(hasModelPriceRange ? modelPrices : [])];
  // Eigen prijs telt mee, behalve als dit product uitverkocht is en een andere variant van het model niet.
  const ownPriceCounts = product.price > 0 && (!isOutOfStock || !modelHasStock);
  const displayPrice = hasSizeVariants && allPrices.length > 0 ? Math.min(ownPriceCounts ? product.price : Infinity, ...allPrices) : product.price;

  // Badges: alleen bij feitelijke data (CLAUDE.md §11 — geen fake urgency).
  const isNew = isNewProduct(product.createdAt);
  // Adviesprijs hoort bij de basisprijs; bij "vanaf" (maatvarianten) tonen we
  // geen korting op kaartniveau — dat doet de PDP per maat.
  const listPrice = hasSizeVariants ? null : product.listPrice ?? null;
  const hasDiscount = listPrice != null && listPrice > displayPrice && displayPrice > 0;
  const discountPct = hasDiscount && listPrice ? Math.round(((listPrice - displayPrice) / listPrice) * 100) : 0;

  // Levertijd: productspecifiek of de standaard uit lib/shipping-info.
  const delivery = isOutOfStock ? null : deliveryLine(product.deliveryTime);

  // Kleurstalen: unieke kleuren van het model (niet per maat dubbel), max 4 + "+N".
  const modelColors = distinctColors(modelVariants);
  const colorDots = modelColors.length > 1 ? modelColors.slice(0, 4) : [];
  const extraColors = modelColors.length > 4 ? modelColors.length - 4 : 0;
  const sizeLine = hasModelSizes ? formatSizeList(modelSizes) : null;

  return (
    <article className="product-card group h-full min-w-0">
      {/* Prefetch pas bij hover/focus/touch: een lijst van 24 kaarten gaf
          anders tientallen _rsc-prefetches (300+ kB) per categoriepagina. */}
      <IntentLink href={productUrl(product)} className="flex flex-col h-full min-w-0 rounded-[10px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink">
        <figure className="relative aspect-[4/3] overflow-hidden bg-bone mb-3 sm:mb-4 rounded-[10px]">
          {first ? (
            <CloudinaryImage
              src={first}
              alt={firstImage?.alt ? `${product.name} — ${firstImage.alt}` : product.name}
              fill
              loading={priority ? "eager" : "lazy"}
              priority={priority}
              className="object-cover transition-transform duration-[480ms] ease-out motion-safe:group-hover:scale-[1.03]"
              sizes={sizes}
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-stone">
              <span aria-hidden="true" className="w-8 h-px bg-accent" />
              <span className="eyebrow-lg">Foto volgt</span>
            </div>
          )}

          {(isNew || hasDiscount) && (
            <div className="absolute top-3 left-3 flex flex-col gap-1.5 z-[5]">
              {hasDiscount && (
                <span className="badge bg-accent-dark tabular-nums">
                  -{discountPct}%<span className="sr-only"> korting</span>
                </span>
              )}
              {isNew && (
                <span className="badge">Nieuw</span>
              )}
            </div>
          )}

          {isOutOfStock && (
            <div className="absolute inset-0 bg-paper/45 z-[5] pointer-events-none" aria-hidden="true" />
          )}
        </figure>

        {/* Info block — flex-col zodat footer (prijs+voorraad) altijd op
            zelfde Y-positie eindigt ongeacht spec-grid lengte */}
        <div className="text-left flex flex-col flex-1 min-w-0">
          {/* Mobiel (2 kolommen, ±155px breed) alleen het essentiële: naam, maat,
              kleuren, prijs, voorraad en levertijd. Eyebrow, standaardzin en
              materiaal pas vanaf sm. */}
          {eyebrow && (
            <p className="hidden sm:block eyebrow-lg mb-1">{eyebrow}</p>
          )}

          <h3 className="font-serif text-lg sm:text-2xl text-ink leading-[1.2] sm:leading-[1.15] tracking-[-0.015em] mb-1.5 line-clamp-2 sm:line-clamp-none">
            <span className="card-name">{title}</span>
          </h3>

          {/* Geen standaardzin per categorie ("In diverse uitvoeringen en
              kleuren.") meer: ruis op de kaart en belooft keuze die er per
              product niet altijd is. De kleurbolletjes tonen echte varianten. */}

          {/* SIGNATURE: hairline-marker */}
          <div className="hidden sm:block w-4 h-px bg-accent-light mb-3" aria-hidden="true" />

          {(dimensions || sizeLine || materialLine || colorDots.length > 0) && (
            <dl className="space-y-1 mb-3 text-[14px] leading-[1.45]">
              {sizeLine ? (
                <div className="flex items-baseline gap-3">
                  <dt className="hidden sm:block eyebrow-lg tracking-[0.06em] w-[88px] shrink-0">Maten</dt>
                  <dd className="text-ink tabular-nums truncate" title={sizeLine}>
                    <span className="sm:hidden">Maten: </span>
                    {sizeLine}
                  </dd>
                </div>
              ) : dimensions && (
                <div className="flex items-baseline gap-3">
                  <dt className="hidden sm:block eyebrow-lg tracking-[0.06em] w-[88px] shrink-0">Afmeting</dt>
                  <dd className="text-ink tabular-nums truncate" title={dimensions}>
                    <span className="sr-only sm:hidden">Afmeting: </span>
                    {dimensions}
                  </dd>
                </div>
              )}
              {materialLine && (
                <div className="hidden sm:flex items-baseline gap-3">
                  <dt className="hidden sm:block eyebrow-lg tracking-[0.06em] w-[88px] shrink-0">Materiaal</dt>
                  <dd className="text-stone sm:text-ink truncate" title={materialLine}>
                    <span className="sr-only sm:hidden">Materiaal: </span>
                    {materialLine}
                  </dd>
                </div>
              )}
              {colorDots.length > 0 && (
                <div className="flex items-center gap-3">
                  <dt className="hidden sm:block eyebrow-lg tracking-[0.06em] w-[88px] shrink-0">Kleuren</dt>
                  <dd className="flex items-center gap-1.5 pt-0.5">
                    <span className="sr-only">Verkrijgbaar in: </span>
                    {colorDots.map((v) => (
                      <span
                        key={v.slug}
                        title={v.colorName ?? undefined}
                        className={`inline-block w-4 h-4 rounded-full border border-line-strong ${v.colorHex ? "" : "bg-mist"}`}
                        style={swatchBackground(v.colorHex)}
                      >
                        {v.colorName && <span className="sr-only">{v.colorName}</span>}
                      </span>
                    ))}
                    {extraColors > 0 && (
                      <span className="text-[14px] text-stone ml-0.5">+{extraColors}<span className="sr-only"> kleuren</span></span>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          )}

          {/* Footer: prijs + voorraad — mt-auto duwt naar onder zodat alle
              cards in een grid-rij hun prijs op gelijke hoogte hebben.
              Op mobiel (2 kolommen) gestapeld: prijs, daaronder voorraad;
              vanaf sm naast elkaar. Kortingspercentage staat al als badge op
              de foto, dus bij de prijs alleen de doorgestreepte adviesprijs. */}
          <div className="flex flex-col gap-1.5 pt-2.5 sm:pt-3 border-t border-line mt-auto min-w-0">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
              <Price price={displayPrice} listPrice={listPrice} vat from={hasSizeVariants} size="sm" showSavings={false} />
              <StockBadge stock={product.stock} deliveryTime={product.deliveryTime} className="sm:pt-1" />
            </div>
            {delivery && <p className="text-[14px] text-stone leading-snug">{delivery}</p>}
          </div>
        </div>
      </IntentLink>
    </article>
  );
}
