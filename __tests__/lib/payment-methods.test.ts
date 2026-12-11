import { installmentOffer } from "@/lib/payment-methods";

const IN3 = { id: "in3", minimum: 50, maximum: 5000 };

describe("installmentOffer (in3)", () => {
  it("deelt de prijs in 3 termijnen, naar boven afgerond op centen", () => {
    expect(installmentOffer(849, [IN3])).toEqual({ terms: 3, amount: 283 });
    expect(installmentOffer(1000, [IN3])).toEqual({ terms: 3, amount: 333.34 });
  });

  it("niets als in3 niet aanstaat", () => {
    expect(installmentOffer(849, [{ id: "ideal" }])).toBeNull();
    expect(installmentOffer(849, [])).toBeNull();
  });

  it("niets buiten de grenzen van in3", () => {
    expect(installmentOffer(49.99, [IN3])).toBeNull();
    expect(installmentOffer(5000.01, [IN3])).toBeNull();
    expect(installmentOffer(50, [IN3])).not.toBeNull();
    expect(installmentOffer(5000, [IN3])).not.toBeNull();
  });

  it("zonder bekende grenzen alleen bij een positieve prijs", () => {
    expect(installmentOffer(120, [{ id: "in3" }])).toEqual({ terms: 3, amount: 40 });
    expect(installmentOffer(0, [{ id: "in3" }])).toBeNull();
  });
});
