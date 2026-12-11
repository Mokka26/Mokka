import {
  CHECKOUT_DRAFT_KEY,
  clearCheckoutDraft,
  loadCheckoutDraft,
  parseCheckoutDraft,
  saveCheckoutDraft,
} from "@/lib/checkout-draft";

describe("parseCheckoutDraft", () => {
  it("geeft null bij niets, kapotte JSON of geen object", () => {
    expect(parseCheckoutDraft(null)).toBeNull();
    expect(parseCheckoutDraft("{kapot")).toBeNull();
    expect(parseCheckoutDraft("[]")).toBeNull();
    expect(parseCheckoutDraft('"tekst"')).toBeNull();
  });

  it("neemt alleen bekende velden met het juiste type over en kort lange waarden in", () => {
    const raw = JSON.stringify({
      form: { firstName: "Jan", email: "jan@example.com", phone: 612345678, iban: "NL00BANK0123456789", city: "x".repeat(900) },
      delivery: { floor: "begane grond", elevator: "ja", notes: "Smalle trap", assembly: true, extra: "weg" },
    });
    const draft = parseCheckoutDraft(raw);
    expect(draft?.form).toEqual({ firstName: "Jan", email: "jan@example.com", city: "x".repeat(500) });
    expect(draft?.delivery).toEqual({ floor: "begane grond", elevator: "ja", notes: "Smalle trap", assembly: true });
  });

  it("verdraagt ontbrekende onderdelen", () => {
    expect(parseCheckoutDraft("{}")).toEqual({ form: {}, delivery: {} });
  });
});

describe("load/save/clear in sessionStorage", () => {
  const g = globalThis as unknown as { window?: unknown };
  const original = g.window;
  afterEach(() => {
    g.window = original;
  });

  function fakeStorage(): Map<string, string> {
    const store = new Map<string, string>();
    g.window = {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    };
    return store;
  }

  it("bewaart, leest terug en wist het concept", () => {
    const store = fakeStorage();
    saveCheckoutDraft({ form: { firstName: "Jan", country: "BE" }, delivery: { assembly: false } });
    expect(store.has(CHECKOUT_DRAFT_KEY)).toBe(true);
    expect(loadCheckoutDraft()).toEqual({ form: { firstName: "Jan", country: "BE" }, delivery: { assembly: false } });
    clearCheckoutDraft();
    expect(loadCheckoutDraft()).toBeNull();
  });

  it("gooit nooit als sessionStorage geblokkeerd is (private mode)", () => {
    const blocked = () => {
      throw new Error("SecurityError");
    };
    g.window = { sessionStorage: { getItem: blocked, setItem: blocked, removeItem: blocked } };
    expect(() => saveCheckoutDraft({ form: {}, delivery: {} })).not.toThrow();
    expect(loadCheckoutDraft()).toBeNull();
    expect(() => clearCheckoutDraft()).not.toThrow();
  });

  it("gooit nooit zonder window (server)", () => {
    g.window = undefined;
    expect(loadCheckoutDraft()).toBeNull();
    expect(() => clearCheckoutDraft()).not.toThrow();
  });
});
