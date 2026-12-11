import { Truck, Clock, ShieldCheck, Wallet } from "lucide-react";
import { installmentOffer } from "@/lib/payment-methods";
import { shippingInfo, shippingCostFor, warrantyYearsFor } from "@/lib/shipping-info";
import { businessInfo, getPhoneLink } from "@/lib/business-info";
import { formatPrice } from "@/components/ui/price";
import { MolliePaymentChips, PaymentIconRow } from "@/components/PaymentIcons";
import { deliveryLine } from "@/components/product/deliveryTime";
import type { CheckoutMethod } from "@/lib/mollie";

interface Props {
  price: number;
  stock: number;
  deliveryTime: string | null;
  category: string;
  /** Live Mollie-methoden (zelfde chips als de footer); leeg → vaste iconen. */
  mollieMethods?: ReadonlyArray<CheckoutMethod>;
}

/**
 * Koopblok direct onder de koopknop: verzendkosten, levertijd, garantie en
 * betaalmethoden. Bewust zonder bedenktijd, telefoonnummer en showroom-regel
 * (op verzoek van de eigenaar, 2026-10-13); die staan in de footer en op
 * /retourneren. Alle waarden uit lib/shipping-info — nergens hardcoded.
 */
export function PurchaseInfo({ price, stock, deliveryTime, category, mollieMethods = [] }: Props) {
  const freeShipping = shippingCostFor(price) === 0;
  const inStock = stock > 0;
  const warrantyYears = warrantyYearsFor(category);
  // Alleen als in3 in Mollie aanstaat en de prijs binnen de in3-grenzen valt.
  const installment = installmentOffer(price, mollieMethods);
  const phoneLink = getPhoneLink();
  const phoneFormatted = businessInfo.contact.phoneFormatted;
  const rowClass = "flex items-start gap-3 text-[15px] leading-relaxed text-ink";
  const iconClass = "w-[18px] h-[18px] mt-[3px] shrink-0 text-accent";

  return (
    <div className="border-t border-line pt-6 mt-2 mb-8">
      <ul className="space-y-2.5">
        <li className={rowClass}>
          <Truck className={iconClass} strokeWidth={1.5} aria-hidden="true" />
          <span>
            {freeShipping ? (
              <>Gratis verzending in Nederland en België.</>
            ) : (
              <>
                Verzendkosten {formatPrice(shippingInfo.rates.standard)} — gratis vanaf{" "}
                {formatPrice(shippingInfo.freeShippingThreshold)}.
              </>
            )}
          </span>
        </li>
        <li className={rowClass}>
          <Clock className={iconClass} strokeWidth={1.5} aria-hidden="true" />
          <span>
            {inStock ? (
              <>{deliveryLine(deliveryTime)}.</>
            ) : (
              <>
                Tijdelijk uitverkocht — bel ons
                {phoneLink && phoneFormatted && (
                  <>
                    {" "}op{" "}
                    <a href={phoneLink} className="underline underline-offset-4 hover:text-accent-dark whitespace-nowrap">
                      {phoneFormatted}
                    </a>
                  </>
                )}{" "}
                voor de verwachte levertijd.
              </>
            )}
          </span>
        </li>
        {installment && (
          <li className={rowClass}>
            <Wallet className={iconClass} strokeWidth={1.5} aria-hidden="true" />
            <span>
              Of betaal in {installment.terms} termijnen van {formatPrice(installment.amount)} met in3, zonder rente.
            </span>
          </li>
        )}
        {warrantyYears > 0 && (
          <li className={rowClass}>
            <ShieldCheck className={iconClass} strokeWidth={1.5} aria-hidden="true" />
            <span>{warrantyYears} jaar garantie op fabrieks- en materiaalfouten.</span>
          </li>
        )}
      </ul>
      {mollieMethods.length > 0 ? (
        <MolliePaymentChips methods={mollieMethods} tone="dark" className="mt-5" />
      ) : (
        <PaymentIconRow className="mt-5" />
      )}
    </div>
  );
}
