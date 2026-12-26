const money = new Intl.NumberFormat("fr-MA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("fr-MA", { notation: "compact", maximumFractionDigits: 1 });

/** 12 345,67 — amounts are always in Moroccan dirhams. */
export function fmtNum(n: number | null | undefined): string {
  return money.format(round2(Number(n ?? 0)));
}
export function fmtMoney(n: number | null | undefined): string {
  return `${fmtNum(n)} MAD`;
}
export function fmtCompact(n: number): string {
  return compact.format(n);
}
export function fmtPct(n: number | null, digits = 1): string {
  return n === null || !Number.isFinite(n) ? "—" : `${(n * 100).toFixed(digits).replace(".", ",")} %`;
}
export function fmtRatio(n: number | null): string {
  return n === null || !Number.isFinite(n) ? "—" : n.toFixed(2).replace(".", ",");
}
export function fmtDate(d: string | null | undefined): string {
  if (!d) return "—";
  const [y, m, day] = d.slice(0, 10).split("-");
  return y && m && day ? `${day}/${m}/${y}` : d;
}
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** Parses "1 234,56", "1,234.56", "1234.56" into a number (NaN when not a number). */
export function parseAmount(raw: string): number {
  let s = raw.replace(/[\s\u00a0\u202f]/g, "").replace(/[^0-9,.\-]/g, "");
  if (!s) return NaN;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma > -1) {
    s = s.replace(",", ".");
  }
  return Number(s);
}
