import { paymentNotCompletedMail, termsAttachment, withdrawalLines, type OrderMailData } from "@/lib/email";
import { TERMS_VERSION, termsSections } from "@/lib/terms";
import { businessInfo } from "@/lib/business-info";
import { shippingInfo } from "@/lib/shipping-info";

describe("withdrawalLines (orderbevestiging)", () => {
  const text = withdrawalLines().join("\n");

  it("noemt de bedenktijd en hoe je herroept", () => {
    expect(text).toContain(`${shippingInfo.returnWindowDays} dagen bedenktijd`);
    expect(text).toContain(businessInfo.contact.email);
    expect(text).toContain(businessInfo.legal.returnPolicyUrl);
    expect(text).toContain(businessInfo.legal.termsUrl);
  });

  it("bevat het wettelijke modelformulier met de gegevens van de ondernemer", () => {
    expect(text).toContain("Modelformulier voor herroeping");
    expect(text).toContain(businessInfo.legalName);
    expect(text).toContain("Besteld op*/Ontvangen op*");
    expect(text).toContain("Doorhalen wat niet van toepassing is");
  });
});

describe("termsAttachment (AV als duurzame drager)", () => {
  it("is platte UTF-8-tekst uit dezelfde bron als de pagina, met art. 6 uit shipping-info", () => {
    const a = termsAttachment();
    expect(a.filename).toMatch(/\.txt$/);
    expect(a.contentType).toContain("utf-8");
    expect(a.content).toContain(`Versie ${TERMS_VERSION}`);
    for (const s of termsSections()) expect(a.content).toContain(s.heading);
    expect(a.content).toContain(shippingInfo.refundCopy);
    expect(a.content).toContain(`${businessInfo.siteUrl.replace(/\/$/, "")}${businessInfo.legal.returnPolicyUrl}`);
    expect(a.content).not.toMatch(/ongeopende/);
  });
});

describe("paymentNotCompletedMail (betaling niet afgerond)", () => {
  const order: OrderMailData = {
    orderNumber: "MOK-261012-ABCDE",
    email: "jan@example.com",
    firstName: "Jan <b>",
    lastName: "Jansen",
    address: "Dorpsstraat",
    houseNumber: "1",
    zipCode: "3511 AB",
    city: "Utrecht",
    total: 1299,
    shipping: 0,
    items: [{ productName: "Bank Oslo", variantLabel: "3-zits", quantity: 1, price: 1299 }],
  };

  it("vertelt wat er gebeurde, toont de producten + totaal en linkt terug naar afrekenen", () => {
    const { subject, text, html } = paymentNotCompletedMail(order, "canceled");
    expect(subject).toBe(`Je betaling is niet afgerond — ${businessInfo.name}`);
    expect(text).toContain("De betaling is afgebroken");
    expect(text).toContain("Er is niets afgeschreven");
    expect(text).toContain("1× Bank Oslo (3-zits)");
    expect(text).toMatch(/Totaal \(.+\): €\s?1\.299,00/);
    expect(text).toContain(`${businessInfo.siteUrl.replace(/\/$/, "")}/checkout`);
    expect(text).toContain(businessInfo.contact.email);
    if (businessInfo.contact.phoneFormatted) expect(text).toContain(businessInfo.contact.phoneFormatted);
    expect(html).toContain("Terug naar afrekenen");
    expect(html).toContain("/checkout");
  });

  it("past de reden aan per status", () => {
    expect(paymentNotCompletedMail(order, "expired").text).toContain("niet op tijd afgerond");
    expect(paymentNotCompletedMail(order, "failed").text).toContain("niet gelukt");
  });

  it("escapet klantinvoer in de HTML", () => {
    const { html } = paymentNotCompletedMail(order, "failed");
    expect(html).toContain("Jan &lt;b&gt;");
    expect(html).not.toContain("Jan <b>");
  });

  it("zet geen tijdsdruk in de tekst", () => {
    const { text } = paymentNotCompletedMail(order, "expired");
    expect(text).not.toMatch(/verloopt|snel|op = op|laatste kans|nog maar/i);
  });
});
