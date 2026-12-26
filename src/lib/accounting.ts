// Pure accounting computations (CGNC — Code Général de Normalisation Comptable, Maroc).
// Everything here works on account balances and has no I/O, so it is unit-tested.
import { round2 } from "./format";

export type BalanceRow = { account_id?: string; code: string; name: string; debit: number; credit: number };
export type MonthlyMove = { month: string; prefix: string; debit: number; credit: number };

export const JOURNALS = [
  { code: "ACH", label: "Journal des achats" },
  { code: "VTE", label: "Journal des ventes" },
  { code: "BQ", label: "Journal de banque" },
  { code: "CAI", label: "Journal de caisse" },
  { code: "OD", label: "Opérations diverses" },
] as const;
export type JournalCode = (typeof JOURNALS)[number]["code"];

export const CGNC_CLASSES: Record<string, string> = {
  "1": "Comptes de financement permanent",
  "2": "Comptes d'actif immobilisé",
  "3": "Comptes d'actif circulant (hors trésorerie)",
  "4": "Comptes de passif circulant (hors trésorerie)",
  "5": "Comptes de trésorerie",
  "6": "Comptes de charges",
  "7": "Comptes de produits",
  "8": "Comptes de résultats",
};

/** Quick-pick TVA rates; any other rate can be typed. The rate that applies to an operation is the user's call. */
export const VAT_RATES = [20, 10, 0] as const;

const starts = (code: string, prefixes: readonly string[]) => prefixes.some((p) => code.startsWith(p));
const debitNet = (r: BalanceRow) => r.debit - r.credit;
const creditNet = (r: BalanceRow) => r.credit - r.debit;

export function sumDebitNet(rows: BalanceRow[], prefixes: readonly string[]): number {
  return round2(rows.filter((r) => starts(r.code, prefixes)).reduce((s, r) => s + debitNet(r), 0));
}
export function sumCreditNet(rows: BalanceRow[], prefixes: readonly string[]): number {
  return round2(rows.filter((r) => starts(r.code, prefixes)).reduce((s, r) => s + creditNet(r), 0));
}

// ---------- Journal entries ----------
export type DraftLine = { debit: number; credit: number; accountId?: string | null };
export type EntryCheck = { debit: number; credit: number; diff: number; balanced: boolean; errors: string[] };

/** An entry can be validated only when it has at least two lines and total debit equals total credit. */
export function checkEntry(lines: DraftLine[]): EntryCheck {
  const used = lines.filter((l) => l.debit > 0 || l.credit > 0);
  const debit = round2(used.reduce((s, l) => s + l.debit, 0));
  const credit = round2(used.reduce((s, l) => s + l.credit, 0));
  const errors: string[] = [];
  if (used.length < 2) errors.push("L'écriture doit comporter au moins deux lignes.");
  if (used.some((l) => l.debit > 0 && l.credit > 0)) errors.push("Une ligne ne peut pas être à la fois au débit et au crédit.");
  if (used.some((l) => l.debit < 0 || l.credit < 0)) errors.push("Les montants doivent être positifs.");
  if (used.some((l) => l.accountId === null || l.accountId === "")) errors.push("Chaque ligne doit avoir un compte.");
  if (debit !== credit) errors.push("Le total débit doit être égal au total crédit.");
  if (debit === 0 && used.length >= 2) errors.push("Le montant de l'écriture est nul.");
  return { debit, credit, diff: round2(debit - credit), balanced: errors.length === 0, errors };
}

// ---------- TVA ----------
export function vatFromHT(ht: number, rate: number) {
  const vat = round2((ht * rate) / 100);
  return { ht: round2(ht), vat, ttc: round2(ht + vat) };
}
export function vatFromTTC(ttc: number, rate: number) {
  const ht = round2(ttc / (1 + rate / 100));
  return { ht, vat: round2(ttc - ht), ttc: round2(ttc) };
}

export type VatSummary = {
  collected: number;
  deductibleCharges: number;
  deductibleImmo: number;
  deductible: number;
  previousCredit: number;
  due: number;
  credit: number;
};
/** TVA due = TVA facturée (4455) − TVA récupérable (3455) − crédit de TVA antérieur. */
export function computeVat(rows: BalanceRow[], previousCredit = 0): VatSummary {
  const collected = sumCreditNet(rows, ["4455"]);
  const deductibleImmo = sumDebitNet(rows, ["34551"]);
  const deductible = sumDebitNet(rows, ["3455"]);
  const net = round2(collected - deductible - previousCredit);
  return {
    collected,
    deductibleImmo,
    deductibleCharges: round2(deductible - deductibleImmo),
    deductible,
    previousCredit: round2(previousCredit),
    due: net > 0 ? net : 0,
    credit: net < 0 ? -net : 0,
  };
}

export type VatPeriod = { key: string; label: string; collected: number; deductible: number; net: number };
export function vatByPeriod(moves: MonthlyMove[], period: "monthly" | "quarterly"): VatPeriod[] {
  const map = new Map<string, VatPeriod>();
  for (const m of moves) {
    if (m.prefix !== "4455" && m.prefix !== "3455") continue;
    const [y, mm] = m.month.split("-");
    const monthNum = Number(mm);
    const key = period === "monthly" ? m.month : `${y}-T${Math.ceil(monthNum / 3)}`;
    const label = period === "monthly" ? `${mm}/${y}` : `T${Math.ceil(monthNum / 3)} ${y}`;
    const p = map.get(key) ?? { key, label, collected: 0, deductible: 0, net: 0 };
    if (m.prefix === "4455") p.collected = round2(p.collected + m.credit - m.debit);
    else p.deductible = round2(p.deductible + m.debit - m.credit);
    p.net = round2(p.collected - p.deductible);
    map.set(key, p);
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// ---------- IS simulation ----------
export type IsInput = { taxableResult: number; minimumBase: number; isRate: number; cmRate: number; cmFloor: number };
/** IS dû = max(résultat fiscal × taux IS, cotisation minimale). Rates are parameters entered by the user. */
export function simulateIS(i: IsInput) {
  const theoretical = i.taxableResult > 0 ? round2((i.taxableResult * i.isRate) / 100) : 0;
  const cm = Math.max(round2((i.minimumBase * i.cmRate) / 100), i.cmFloor);
  const due = Math.max(theoretical, cm);
  return { theoretical, minimumContribution: round2(cm), due: round2(due), basis: due === theoretical && theoretical >= cm ? "is" : "cm" } as const;
}

// ---------- CPC (Compte de produits et charges) ----------
const CPC_LABELS: Record<string, string> = {
  "711": "Ventes de marchandises (en l'état)",
  "712": "Ventes de biens et services produits",
  "713": "Variation de stocks de produits",
  "714": "Immobilisations produites par l'entreprise pour elle-même",
  "716": "Subventions d'exploitation",
  "718": "Autres produits d'exploitation",
  "719": "Reprises d'exploitation ; transferts de charges",
  "611": "Achats revendus de marchandises",
  "612": "Achats consommés de matières et fournitures",
  "613": "Autres charges externes",
  "614": "Autres charges externes",
  "616": "Impôts et taxes",
  "617": "Charges de personnel",
  "618": "Autres charges d'exploitation",
  "619": "Dotations d'exploitation",
  "732": "Produits des titres de participation et autres titres immobilisés",
  "733": "Gains de change",
  "738": "Intérêts et autres produits financiers",
  "739": "Reprises financières ; transferts de charges",
  "631": "Charges d'intérêts",
  "633": "Pertes de change",
  "638": "Autres charges financières",
  "639": "Dotations financières",
  "751": "Produits des cessions d'immobilisations",
  "756": "Subventions d'équilibre",
  "757": "Reprises sur subventions d'investissement",
  "758": "Autres produits non courants",
  "759": "Reprises non courantes ; transferts de charges",
  "651": "Valeurs nettes d'amortissements des immobilisations cédées",
  "656": "Subventions accordées",
  "658": "Autres charges non courantes",
  "659": "Dotations non courantes aux amortissements et aux provisions",
  "670": "Impôts sur les résultats",
};
export type CpcLine = { label: string; amount: number };
export type CpcSection = { key: string; label: string; lines: CpcLine[]; total: number };
export type Cpc = {
  sections: CpcSection[];
  revenue: number;
  operatingIncome: number;
  operatingExpenses: number;
  operatingResult: number;
  financialResult: number;
  currentResult: number;
  nonCurrentResult: number;
  resultBeforeTax: number;
  incomeTax: number;
  netResult: number;
  totalIncome: number;
  totalExpenses: number;
};
function cpcSection(rows: BalanceRow[], key: string, label: string, group: string, income: boolean): CpcSection {
  const by = new Map<string, number>();
  for (const r of rows) {
    if (!r.code.startsWith(group)) continue;
    const l = CPC_LABELS[r.code.slice(0, 3)] ?? (income ? "Autres produits" : "Autres charges");
    by.set(l, (by.get(l) ?? 0) + (income ? creditNet(r) : debitNet(r)));
  }
  const lines = [...by.entries()].map(([l, a]) => ({ label: l, amount: round2(a) })).filter((l) => l.amount !== 0);
  return { key, label, lines, total: round2(lines.reduce((s, l) => s + l.amount, 0)) };
}
export function computeCpc(rows: BalanceRow[]): Cpc {
  const s = [
    cpcSection(rows, "pe", "Produits d'exploitation", "71", true),
    cpcSection(rows, "ce", "Charges d'exploitation", "61", false),
    cpcSection(rows, "pf", "Produits financiers", "73", true),
    cpcSection(rows, "cf", "Charges financières", "63", false),
    cpcSection(rows, "pnc", "Produits non courants", "75", true),
    cpcSection(rows, "cnc", "Charges non courantes", "65", false),
  ];
  const t = (k: string) => s.find((x) => x.key === k)?.total ?? 0;
  const incomeTax = sumDebitNet(rows, ["67"]);
  const operatingResult = round2(t("pe") - t("ce"));
  const financialResult = round2(t("pf") - t("cf"));
  const currentResult = round2(operatingResult + financialResult);
  const nonCurrentResult = round2(t("pnc") - t("cnc"));
  const resultBeforeTax = round2(currentResult + nonCurrentResult);
  const totalIncome = sumCreditNet(rows, ["7"]);
  const totalExpenses = sumDebitNet(rows, ["6"]);
  return {
    sections: s,
    revenue: sumCreditNet(rows, ["711", "712"]),
    operatingIncome: t("pe"),
    operatingExpenses: t("ce"),
    operatingResult,
    financialResult,
    currentResult,
    nonCurrentResult,
    resultBeforeTax,
    incomeTax,
    netResult: round2(totalIncome - totalExpenses),
    totalIncome,
    totalExpenses,
  };
}

// ---------- Bilan ----------
type Rubric = { key: string; label: string; side: "A" | "P"; mass: string; prefixes: string[]; contra?: string[] };
const RUBRICS: Rubric[] = [
  { key: "a21", label: "Immobilisation en non-valeurs", side: "A", mass: "Actif immobilisé", prefixes: ["21"], contra: ["281"] },
  { key: "a22", label: "Immobilisations incorporelles", side: "A", mass: "Actif immobilisé", prefixes: ["22"], contra: ["282", "292"] },
  { key: "a23", label: "Immobilisations corporelles", side: "A", mass: "Actif immobilisé", prefixes: ["23"], contra: ["283", "293"] },
  { key: "a24", label: "Immobilisations financières", side: "A", mass: "Actif immobilisé", prefixes: ["24", "25"], contra: ["294", "295"] },
  { key: "a27", label: "Écarts de conversion - actif", side: "A", mass: "Actif immobilisé", prefixes: ["27"] },
  { key: "a2x", label: "Autres éléments de l'actif immobilisé", side: "A", mass: "Actif immobilisé", prefixes: ["2"] },
  { key: "a31", label: "Stocks", side: "A", mass: "Actif circulant", prefixes: ["31"], contra: ["391"] },
  { key: "a34", label: "Créances de l'actif circulant", side: "A", mass: "Actif circulant", prefixes: ["34"], contra: ["394"] },
  { key: "a35", label: "Titres et valeurs de placement", side: "A", mass: "Actif circulant", prefixes: ["35"], contra: ["395"] },
  { key: "a37", label: "Écarts de conversion - actif (éléments circulants)", side: "A", mass: "Actif circulant", prefixes: ["37"] },
  { key: "a3x", label: "Autres éléments de l'actif circulant", side: "A", mass: "Actif circulant", prefixes: ["3"] },
  { key: "a51", label: "Trésorerie - actif", side: "A", mass: "Trésorerie - actif", prefixes: ["51"], contra: ["59"] },
  { key: "p11", label: "Capitaux propres", side: "P", mass: "Financement permanent", prefixes: ["11"] },
  { key: "p13", label: "Capitaux propres assimilés", side: "P", mass: "Financement permanent", prefixes: ["13"] },
  { key: "p14", label: "Dettes de financement", side: "P", mass: "Financement permanent", prefixes: ["14"] },
  { key: "p15", label: "Provisions durables pour risques et charges", side: "P", mass: "Financement permanent", prefixes: ["15"] },
  { key: "p17", label: "Écarts de conversion - passif", side: "P", mass: "Financement permanent", prefixes: ["17"] },
  { key: "p1x", label: "Autres éléments du financement permanent", side: "P", mass: "Financement permanent", prefixes: ["1"] },
  { key: "p44", label: "Dettes du passif circulant", side: "P", mass: "Passif circulant", prefixes: ["44"] },
  { key: "p45", label: "Autres provisions pour risques et charges", side: "P", mass: "Passif circulant", prefixes: ["45"] },
  { key: "p47", label: "Écarts de conversion - passif (éléments circulants)", side: "P", mass: "Passif circulant", prefixes: ["47"] },
  { key: "p4x", label: "Autres éléments du passif circulant", side: "P", mass: "Passif circulant", prefixes: ["4"] },
  { key: "p55", label: "Trésorerie - passif", side: "P", mass: "Trésorerie - passif", prefixes: ["55", "5"] },
];
export type BilanLine = { key: string; label: string; mass: string; gross: number; contra: number; net: number };
export type Bilan = {
  actif: BilanLine[];
  passif: BilanLine[];
  totalActif: number;
  totalPassif: number;
  balanced: boolean;
  netResult: number;
  priorResults: number;
  masses: Record<string, number>;
};
function findRubric(code: string, net: number): { rubric: Rubric; contra: boolean } | null {
  // Bank accounts follow their balance: debit → trésorerie-actif, credit → trésorerie-passif.
  if (code.startsWith("51") || code.startsWith("55")) {
    const key = net >= 0 ? "a51" : "p55";
    const rubric = RUBRICS.find((r) => r.key === key);
    return rubric ? { rubric, contra: false } : null;
  }
  let best: { rubric: Rubric; contra: boolean; len: number } | null = null;
  for (const rubric of RUBRICS) {
    for (const p of rubric.contra ?? []) if (code.startsWith(p) && p.length > (best?.len ?? 0)) best = { rubric, contra: true, len: p.length };
    for (const p of rubric.prefixes) if (code.startsWith(p) && p.length > (best?.len ?? 0)) best = { rubric, contra: false, len: p.length };
  }
  return best;
}
/**
 * Builds the balance sheet from cumulative balances (all validated entries up to the closing date).
 * `periodRows` are the movements of the fiscal year only, used to isolate the year's net result.
 */
export function computeBilan(cumulRows: BalanceRow[], periodRows: BalanceRow[]): Bilan {
  const lines = new Map<string, BilanLine>();
  for (const r of RUBRICS) lines.set(r.key, { key: r.key, label: r.label, mass: r.mass, gross: 0, contra: 0, net: 0 });
  for (const row of cumulRows) {
    if (!/^[1-5]/.test(row.code)) continue;
    const net = debitNet(row);
    if (net === 0) continue;
    const found = findRubric(row.code, net);
    if (!found) continue;
    const line = lines.get(found.rubric.key);
    if (!line) continue;
    if (found.contra) line.contra += -net;
    else line.gross += found.rubric.side === "A" ? net : -net;
  }
  const totalResult = round2(sumCreditNet(cumulRows, ["6", "7", "8"]));
  const netResult = round2(sumCreditNet(periodRows, ["6", "7", "8"]));
  const priorResults = round2(totalResult - netResult);
  const finish = (side: "A" | "P") =>
    RUBRICS.filter((r) => r.side === side)
      .map((r) => lines.get(r.key))
      .filter((l): l is BilanLine => !!l)
      .map((l) => ({ ...l, gross: round2(l.gross), contra: round2(l.contra), net: round2(l.gross - l.contra) }));
  const actif = finish("A").filter((l) => l.net !== 0 || l.gross !== 0);
  const passif = finish("P").filter((l) => l.net !== 0);
  const idx = Math.max(0, passif.findIndex((l) => l.key === "p11") + 1);
  const resultLines: BilanLine[] = [];
  if (priorResults !== 0)
    resultLines.push({ key: "prior", label: "Résultats antérieurs non affectés", mass: "Financement permanent", gross: priorResults, contra: 0, net: priorResults });
  resultLines.push({ key: "result", label: "Résultat net de l'exercice", mass: "Financement permanent", gross: netResult, contra: 0, net: netResult });
  passif.splice(idx, 0, ...resultLines);
  const totalActif = round2(actif.reduce((s, l) => s + l.net, 0));
  const totalPassif = round2(passif.reduce((s, l) => s + l.net, 0));
  const masses: Record<string, number> = {};
  for (const l of [...actif, ...passif]) masses[l.mass] = round2((masses[l.mass] ?? 0) + l.net);
  return { actif, passif, totalActif, totalPassif, balanced: Math.abs(totalActif - totalPassif) < 0.01, netResult, priorResults, masses };
}

// ---------- Ratios ----------
export type Ratio = { key: string; group: "liquidity" | "solvency" | "profitability" | "structure"; label: string; formula: string; value: number | null; unit: "ratio" | "pct" | "money" };
const div = (a: number, b: number): number | null => (b === 0 ? null : a / b);
export function computeRatios(bilan: Bilan, cpc: Cpc, cumulRows: BalanceRow[]): Ratio[] {
  const m = (k: string) => bilan.masses[k] ?? 0;
  const fp = m("Financement permanent");
  const ai = m("Actif immobilisé");
  const ac = m("Actif circulant");
  const pc = m("Passif circulant");
  const ta = m("Trésorerie - actif");
  const tp = m("Trésorerie - passif");
  const stocks = bilan.actif.find((l) => l.key === "a31")?.net ?? 0;
  const equity = round2(sumCreditNet(cumulRows, ["11", "13"]) + sumCreditNet(cumulRows, ["6", "7", "8"]));
  const financialDebt = sumCreditNet(cumulRows, ["14"]);
  const shortDebt = pc + tp;
  const fr = round2(fp - ai);
  const bfr = round2(ac - pc);
  return [
    { key: "fr", group: "structure", label: "Fonds de roulement", formula: "Financement permanent − Actif immobilisé", value: fr, unit: "money" },
    { key: "bfr", group: "structure", label: "Besoin en fonds de roulement", formula: "Actif circulant − Passif circulant", value: bfr, unit: "money" },
    { key: "tn", group: "structure", label: "Trésorerie nette", formula: "Fonds de roulement − BFR", value: round2(fr - bfr), unit: "money" },
    { key: "lg", group: "liquidity", label: "Liquidité générale", formula: "(Actif circulant + Trésorerie-actif) / (Passif circulant + Trésorerie-passif)", value: div(ac + ta, shortDebt), unit: "ratio" },
    { key: "lr", group: "liquidity", label: "Liquidité réduite", formula: "(Actif circulant − Stocks + Trésorerie-actif) / Dettes à court terme", value: div(ac - stocks + ta, shortDebt), unit: "ratio" },
    { key: "li", group: "liquidity", label: "Liquidité immédiate", formula: "Trésorerie-actif / Dettes à court terme", value: div(ta, shortDebt), unit: "ratio" },
    { key: "af", group: "solvency", label: "Autonomie financière", formula: "Capitaux propres / Total passif", value: div(equity, bilan.totalPassif), unit: "pct" },
    { key: "end", group: "solvency", label: "Endettement à terme", formula: "Dettes de financement / Capitaux propres", value: div(financialDebt, equity), unit: "ratio" },
    { key: "sg", group: "solvency", label: "Solvabilité générale", formula: "Total actif / Total dettes", value: div(bilan.totalActif, financialDebt + shortDebt), unit: "ratio" },
    { key: "mn", group: "profitability", label: "Marge nette", formula: "Résultat net / Chiffre d'affaires", value: div(cpc.netResult, cpc.revenue), unit: "pct" },
    { key: "me", group: "profitability", label: "Marge d'exploitation", formula: "Résultat d'exploitation / Chiffre d'affaires", value: div(cpc.operatingResult, cpc.revenue), unit: "pct" },
    { key: "roe", group: "profitability", label: "Rentabilité financière (ROE)", formula: "Résultat net / Capitaux propres", value: div(cpc.netResult, equity), unit: "pct" },
    { key: "roa", group: "profitability", label: "Rentabilité économique (ROA)", formula: "Résultat net / Total actif", value: div(cpc.netResult, bilan.totalActif), unit: "pct" },
  ];
}

// ---------- Consistency checks ----------
export type Check = { key: string; label: string; ok: boolean; detail: string };
export function consistencyChecks(periodRows: BalanceRow[], cumulRows: BalanceRow[], draftCount: number): Check[] {
  const td = round2(periodRows.reduce((s, r) => s + r.debit, 0));
  const tc = round2(periodRows.reduce((s, r) => s + r.credit, 0));
  const bilan = computeBilan(cumulRows, periodRows);
  const cpc = computeCpc(periodRows);
  const cash = cumulRows.filter((r) => r.code.startsWith("516") && r.credit - r.debit > 0.005);
  const vatNeg = cumulRows.filter((r) => (r.code.startsWith("3455") && r.credit - r.debit > 0.005) || (r.code.startsWith("4455") && r.debit - r.credit > 0.005));
  return [
    { key: "balance", label: "Équilibre de la balance (total débit = total crédit)", ok: td === tc, detail: `Débit ${td.toFixed(2)} / Crédit ${tc.toFixed(2)}` },
    { key: "bilan", label: "Équilibre du bilan (total actif = total passif)", ok: bilan.balanced, detail: `Actif ${bilan.totalActif.toFixed(2)} / Passif ${bilan.totalPassif.toFixed(2)}` },
    { key: "result", label: "Résultat du bilan = résultat du CPC", ok: Math.abs(bilan.netResult - cpc.netResult) < 0.01, detail: `Bilan ${bilan.netResult.toFixed(2)} / CPC ${cpc.netResult.toFixed(2)}` },
    { key: "cash", label: "Caisse jamais créditrice", ok: cash.length === 0, detail: cash.length ? cash.map((r) => r.code).join(", ") : "Aucune anomalie" },
    { key: "vat", label: "Sens normal des comptes de TVA", ok: vatNeg.length === 0, detail: vatNeg.length ? vatNeg.map((r) => r.code).join(", ") : "Aucune anomalie" },
    { key: "drafts", label: "Aucune écriture en attente de validation", ok: draftCount === 0, detail: draftCount ? `${draftCount} brouillon(s) non pris en compte dans les états` : "Toutes les écritures sont validées" },
  ];
}

// ---------- Invoices ----------
export type InvoiceKey = { id?: string; kind: string; partner_name: string; invoice_number: string | null; invoice_date: string; amount_ttc: number };
const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, "");
/** Same type and (same number + same partner) or (same partner + same date + same TTC amount). */
export function findDuplicateInvoices<T extends InvoiceKey>(candidate: InvoiceKey, existing: T[]): T[] {
  return existing.filter((e) => {
    if (e.id && e.id === candidate.id) return false;
    if (e.kind !== candidate.kind) return false;
    const samePartner = norm(e.partner_name) !== "" && norm(e.partner_name) === norm(candidate.partner_name);
    const sameNumber = norm(e.invoice_number) !== "" && norm(e.invoice_number) === norm(candidate.invoice_number);
    const sameAmount = Math.abs(Number(e.amount_ttc) - Number(candidate.amount_ttc)) < 0.01;
    return (sameNumber && samePartner) || (samePartner && e.invoice_date === candidate.invoice_date && sameAmount);
  });
}

export type SuggestedLine = { account_code: string; label: string; debit: number; credit: number };
/** Standard CGNC entry for an invoice: purchase → 61xx + 3455 / 4411 ; sale → 3421 / 71xx + 4455. */
export function suggestInvoiceEntry(inv: { kind: "purchase" | "sale"; partner_name: string; invoice_number: string | null; amount_ht: number; amount_vat: number; amount_ttc: number }, accountCode: string): SuggestedLine[] {
  const label = `${inv.kind === "purchase" ? "Facture" : "Facture client"} ${inv.invoice_number ?? ""} ${inv.partner_name}`.replace(/\s+/g, " ").trim();
  const lines: SuggestedLine[] =
    inv.kind === "purchase"
      ? [
          { account_code: accountCode, label, debit: round2(inv.amount_ht), credit: 0 },
          { account_code: accountCode.startsWith("2") ? "34551" : "34552", label: "TVA récupérable", debit: round2(inv.amount_vat), credit: 0 },
          { account_code: accountCode.startsWith("2") ? "4481" : "4411", label, debit: 0, credit: round2(inv.amount_ttc) },
        ]
      : [
          { account_code: "3421", label, debit: round2(inv.amount_ttc), credit: 0 },
          { account_code: accountCode, label, debit: 0, credit: round2(inv.amount_ht) },
          { account_code: "4455", label: "TVA facturée", debit: 0, credit: round2(inv.amount_vat) },
        ];
  return lines.filter((l) => l.debit !== 0 || l.credit !== 0);
}

// ---------- Bank reconciliation ----------
export type BankTx = { id: string; tx_date: string; amount: number; matched_line_id: string | null };
export type BookLine = { id: string; entry_date: string; debit: number; credit: number };
const dayDiff = (a: string, b: string) => Math.abs((Date.parse(a) - Date.parse(b)) / 86_400_000);
/**
 * Pairs each unmatched bank transaction with the closest-dated free book line of the same amount.
 * A receipt on the statement (positive) matches a debit of the bank account, a payment matches a credit.
 */
export function autoMatch(txs: BankTx[], lines: BookLine[], toleranceDays = 5): { txId: string; lineId: string }[] {
  const taken = new Set(txs.map((t) => t.matched_line_id).filter((x): x is string => !!x));
  const pairs: { txId: string; lineId: string }[] = [];
  for (const tx of txs.filter((t) => !t.matched_line_id).sort((a, b) => a.tx_date.localeCompare(b.tx_date))) {
    let best: BookLine | null = null;
    for (const l of lines) {
      if (taken.has(l.id)) continue;
      const signed = round2(l.debit - l.credit);
      if (Math.abs(signed - Number(tx.amount)) > 0.005) continue;
      const d = dayDiff(l.entry_date, tx.tx_date);
      if (d > toleranceDays) continue;
      if (!best || d < dayDiff(best.entry_date, tx.tx_date)) best = l;
    }
    if (best) {
      taken.add(best.id);
      pairs.push({ txId: tx.id, lineId: best.id });
    }
  }
  return pairs;
}

// ---------- Monthly series ----------
export type MonthPoint = { month: string; revenue: number; expenses: number; result: number; cashIn: number; cashOut: number; cashNet: number };
export function monthlySeries(moves: MonthlyMove[], from: string, to: string): MonthPoint[] {
  const months: string[] = [];
  let [y, m] = from.slice(0, 7).split("-").map(Number) as [number, number];
  const end = to.slice(0, 7);
  for (let i = 0; i < 36; i++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    months.push(key);
    if (key >= end) break;
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return months.map((month) => {
    const p: MonthPoint = { month, revenue: 0, expenses: 0, result: 0, cashIn: 0, cashOut: 0, cashNet: 0 };
    for (const mv of moves) {
      if (mv.month !== month) continue;
      if (mv.prefix.startsWith("7")) p.revenue += mv.credit - mv.debit;
      else if (mv.prefix.startsWith("6")) p.expenses += mv.debit - mv.credit;
      else if (mv.prefix.startsWith("51") || mv.prefix.startsWith("55")) { p.cashIn += mv.debit; p.cashOut += mv.credit; }
    }
    p.revenue = round2(p.revenue); p.expenses = round2(p.expenses); p.result = round2(p.revenue - p.expenses);
    p.cashIn = round2(p.cashIn); p.cashOut = round2(p.cashOut); p.cashNet = round2(p.cashIn - p.cashOut);
    return p;
  });
}
