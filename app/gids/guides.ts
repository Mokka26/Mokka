import type { CategorySlug } from "@/lib/categories";

/**
 * Registry van de woongidsen: één bron voor het overzicht (/gids), de
 * Article-schema's, de breadcrumbs en de sitemap. Teksten van de gidsen zelf
 * staan in de route-bestanden.
 */
export type Guide = {
  slug: string;
  /** H1 en kaarttitel. */
  title: string;
  /** Meta-title zonder " | Mokka Home" (template in root-layout). */
  metaTitle: string;
  /** Meta-description, 140-160 tekens. */
  description: string;
  /** Korte samenvatting voor de kaart op /gids. */
  teaser: string;
  /** Categorieën waar de gids naartoe verwijst (eerste = primaire CTA). */
  categories: ReadonlyArray<CategorySlug>;
  /** DB-categorieën voor de productsectie onder de gids. */
  productCategories: ReadonlyArray<string>;
  datePublished: string;
  dateModified: string;
};

export const GIDS_PATH = "/gids";

export const GUIDES: ReadonlyArray<Guide> = [
  {
    slug: "eettafel-maat-kiezen",
    title: "Eettafel afmetingen: maat, hoogte en ruimte rondom",
    metaTitle: "Eettafel afmetingen: hoogte en maat per persoon",
    description:
      "Eettafel afmetingen met tabellen: hoogte 75 tot 78 cm, 60 cm per persoon, 160 tot 180 cm voor zes personen en 70 tot 100 cm ruimte tussen tafel en muur.",
    teaser: "Hoe hoog een eettafel is, welke lengte bij vier, zes of acht personen en hoeveel ruimte je tot de muur nodig hebt.",
    categories: ["eettafels", "eetkamerstoelen"],
    productCategories: ["eettafels"],
    datePublished: "2026-10-12",
    dateModified: "2026-12-11",
  },
  {
    slug: "hoekbank-kiezen",
    title: "Een hoekbank kiezen: vorm, maat en richting",
    metaTitle: "Hoekbank kiezen: vorm, maat en links of rechts",
    description:
      "L- of U-vorm, links of rechts bepalen vanaf de voorkant, de maat afstemmen op je kamer en stof of leer in onderhoud. Met vuistregels voor loopruimte.",
    teaser: "L- of U-vorm, links of rechts bepalen, maten ten opzichte van de kamer en stof of leer.",
    categories: ["hoekbanken", "bankstellen"],
    productCategories: ["hoekbanken"],
    datePublished: "2026-10-12",
    dateModified: "2026-10-12",
  },
  {
    slug: "bed-en-matras-kiezen",
    title: "Matras afmetingen en bedmaten: welke maat kies je?",
    metaTitle: "Matras afmetingen en bedmaten op een rij",
    description:
      "Alle standaard matrasmaten in een tabel: 80, 90, 120, 140, 160, 180 en 200 x 200 cm, lengtes van 210 en 220 cm, de juiste bedlengte en ruimte in de slaapkamer.",
    teaser: "Alle standaard matrasmaten, de juiste bedlengte, boxspring of bedframe en ruimte voor nachtkastjes.",
    categories: ["bedden", "matrassen"],
    productCategories: ["bedden"],
    datePublished: "2026-10-12",
    dateModified: "2026-12-11",
  },
  {
    slug: "salontafel-afmetingen",
    title: "Salontafel afmetingen: hoogte, lengte en afstand",
    metaTitle: "Salontafel afmetingen: hoogte, lengte, afstand",
    description:
      "Hoe hoog is een salontafel? Meestal 35 tot 45 cm, gelijk aan of net onder de zitting. Plus 40 tot 45 cm afstand tot de bank en twee derde van de banklengte.",
    teaser: "Hoe hoog, hoe lang en hoe ver van de bank, en wanneer een ronde tafel beter werkt.",
    categories: ["salontafels", "bijzettafels"],
    productCategories: ["salontafels"],
    datePublished: "2026-10-12",
    dateModified: "2026-12-11",
  },
];

export function guidePath(slug: string): string {
  return `${GIDS_PATH}/${slug}`;
}

export function getGuide(slug: string): Guide {
  const guide = GUIDES.find((g) => g.slug === slug);
  if (!guide) throw new Error(`Onbekende gids: ${slug}`);
  return guide;
}
