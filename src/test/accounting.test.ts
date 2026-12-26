import { describe, expect, it } from "vitest";
import { autoMatch, checkEntry, computeBilan, computeCpc, computeVat, findDuplicateInvoices, simulateIS, suggestInvoiceEntry, vatFromHT, vatFromTTC, type BalanceRow } from "@/lib/accounting";

const row = (code: string, debit: number, credit: number): BalanceRow => ({ code, name: code, debit, credit });

describe("validation d'une écriture", () => {
  it("accepte une écriture équilibrée", () => {
    expect(checkEntry([{ debit: 1200, credit: 0, accountId: "a" }, { debit: 0, credit: 1200, accountId: "b" }]).balanced).toBe(true);
  });
  it("refuse une écriture dont le débit diffère du crédit", () => {
    const c = checkEntry([{ debit: 1200, credit: 0, accountId: "a" }, { debit: 0, credit: 1000, accountId: "b" }]);
    expect(c.balanced).toBe(false);
    expect(c.diff).toBe(200);
  });
  it("refuse une écriture d'une seule ligne", () => {
    expect(checkEntry([{ debit: 100, credit: 0, accountId: "a" }]).balanced).toBe(false);
  });
});

describe("TVA", () => {
  it("calcule la TVA à 20 % depuis le HT et depuis le TTC", () => {
    expect(vatFromHT(1000, 20)).toEqual({ ht: 1000, vat: 200, ttc: 1200 });
    expect(vatFromTTC(1200, 20)).toEqual({ ht: 1000, vat: 200, ttc: 1200 });
  });
  it("TVA due = facturée − récupérable − crédit antérieur", () => {
    const v = computeVat([row("4455", 0, 2000), row("34552", 600, 0), row("34551", 400, 0)], 300);
    expect(v.collected).toBe(2000);
    expect(v.deductible).toBe(1000);
    expect(v.due).toBe(700);
    expect(v.credit).toBe(0);
  });
  it("dégage un crédit de TVA quand la récupérable dépasse la facturée", () => {
    const v = computeVat([row("4455", 0, 500), row("34552", 800, 0)]);
    expect(v.due).toBe(0);
    expect(v.credit).toBe(300);
  });
});

describe("IS", () => {
  it("retient le plus élevé de l'IS théorique et de la cotisation minimale", () => {
    expect(simulateIS({ taxableResult: 100000, minimumBase: 1000000, isRate: 20, cmRate: 0.25, cmFloor: 3000 }).due).toBe(20000);
    const loss = simulateIS({ taxableResult: -5000, minimumBase: 2000000, isRate: 20, cmRate: 0.25, cmFloor: 3000 });
    expect(loss.due).toBe(5000);
    expect(loss.basis).toBe("cm");
  });
});

describe("états de synthèse", () => {
  const rows = [row("1111", 0, 100000), row("5141", 148000, 30000), row("2355", 10000, 0), row("34551", 2000, 0), row("7111", 0, 50000), row("4455", 0, 10000), row("6111", 20000, 0), row("34552", 4000, 0), row("4411", 0, 6000), row("3421", 12000, 0)];
  it("le résultat du CPC est produits − charges", () => {
    expect(computeCpc(rows).netResult).toBe(30000);
  });
  it("le bilan est équilibré et porte le même résultat", () => {
    const b = computeBilan(rows, rows);
    expect(b.balanced).toBe(true);
    expect(b.netResult).toBe(30000);
    expect(b.totalActif).toBe(146000);
  });
});

describe("factures", () => {
  it("détecte un doublon sur le même numéro et le même fournisseur", () => {
    const existing = [{ id: "1", kind: "purchase", partner_name: "Maroc Télécom", invoice_number: "FA-001", invoice_date: "2026-01-10", amount_ttc: 1200 }];
    expect(findDuplicateInvoices({ kind: "purchase", partner_name: "MAROC TELECOM ", invoice_number: "fa 001", invoice_date: "2026-02-01", amount_ttc: 999 }, existing)).toHaveLength(0);
    expect(findDuplicateInvoices({ kind: "purchase", partner_name: "Maroc Télécom", invoice_number: "FA001", invoice_date: "2026-02-01", amount_ttc: 999 }, existing)).toHaveLength(1);
    expect(findDuplicateInvoices({ kind: "sale", partner_name: "Maroc Télécom", invoice_number: "FA001", invoice_date: "2026-01-10", amount_ttc: 1200 }, existing)).toHaveLength(0);
  });
  it("propose une écriture d'achat équilibrée", () => {
    const lines = suggestInvoiceEntry({ kind: "purchase", partner_name: "X", invoice_number: "1", amount_ht: 1000, amount_vat: 200, amount_ttc: 1200 }, "6111");
    expect(lines.map((l) => l.account_code)).toEqual(["6111", "34552", "4411"]);
    expect(checkEntry(lines.map((l) => ({ ...l, accountId: l.account_code }))).balanced).toBe(true);
  });
});

describe("rapprochement bancaire", () => {
  it("associe un mouvement au montant identique et à la date la plus proche", () => {
    const pairs = autoMatch(
      [{ id: "t1", tx_date: "2026-03-10", amount: -500, matched_line_id: null }, { id: "t2", tx_date: "2026-03-10", amount: 900, matched_line_id: null }],
      [{ id: "l1", entry_date: "2026-03-01", debit: 0, credit: 500 }, { id: "l2", entry_date: "2026-03-09", debit: 0, credit: 500 }, { id: "l3", entry_date: "2026-03-30", debit: 900, credit: 0 }],
    );
    expect(pairs).toEqual([{ txId: "t1", lineId: "l2" }]);
  });
});
