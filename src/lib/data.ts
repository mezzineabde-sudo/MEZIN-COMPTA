// Browser-side data access. Every query runs as the signed-in user, so the database's
// row-level rules keep each company's data separate.
import { supabase } from "@/integrations/supabase/client";
import type { Tables, TablesInsert } from "@/integrations/supabase/types";
import type { BalanceRow, JournalCode, MonthlyMove } from "./accounting";

export type Company = Tables<"companies">;
export type FiscalYear = Tables<"fiscal_years">;
export type Account = Tables<"accounts">;
export type Invoice = Tables<"invoices">;
export type BankTransaction = Tables<"bank_transactions">;
export type ChatThread = Tables<"chat_threads">;
export type EntryLine = Tables<"entry_lines"> & { accounts: { code: string; name: string } | null };
export type Entry = Tables<"journal_entries"> & { entry_lines: EntryLine[] };

const PAGE = 1000;
function fail(error: { message: string } | null): void {
  if (error) throw new Error(friendlyError(error.message));
}
export function friendlyError(message: string): string {
  if (message.includes("ENTRY_UNBALANCED")) return "L'écriture n'est pas équilibrée : le total débit doit être égal au total crédit.";
  if (message.includes("ENTRY_VALIDATED")) return "Cette écriture est validée et ne peut plus être modifiée ni supprimée.";
  if (message.includes("ACCOUNT_COMPANY")) return "Un compte utilisé n'appartient pas à cette société.";
  if (message.includes("accounts_company_id_code_key")) return "Ce numéro de compte existe déjà.";
  if (message.includes("accounts_code_check")) return "Le numéro de compte doit comporter 4 à 8 chiffres et commencer par 1 à 8.";
  if (message.includes("entry_lines_account_id_fkey")) return "Ce compte est utilisé dans des écritures et ne peut pas être supprimé.";
  if (message.includes("fiscal_years_company_id_start_date_key")) return "Un exercice commence déjà à cette date.";
  if (message.includes("row-level security")) return "Vous n'avez pas accès à cette société.";
  return message;
}

// ---------- Companies ----------
export async function listCompanies(): Promise<Company[]> {
  const { data, error } = await supabase.from("companies").select("*").order("created_at").order("id");
  fail(error);
  return data ?? [];
}
export type CompanyInput = Pick<TablesInsert<"companies">, "name" | "legal_form" | "ice" | "tax_id" | "rc" | "cnss" | "activity" | "address" | "city" | "vat_period">;
export async function saveCompany(input: CompanyInput, id?: string): Promise<Company> {
  const q = id ? supabase.from("companies").update({ ...input, updated_at: new Date().toISOString() }).eq("id", id) : supabase.from("companies").insert(input);
  const { data, error } = await q.select().single();
  fail(error);
  if (!data) throw new Error("La société n'a pas pu être enregistrée.");
  return data;
}
export async function deleteCompany(id: string): Promise<void> {
  const { error } = await supabase.from("companies").delete().eq("id", id);
  fail(error);
}
export async function listFiscalYears(companyId: string): Promise<FiscalYear[]> {
  const { data, error } = await supabase.from("fiscal_years").select("*").eq("company_id", companyId).order("start_date", { ascending: false });
  fail(error);
  return data ?? [];
}
export async function createFiscalYear(companyId: string, label: string, start: string, end: string): Promise<void> {
  const { error } = await supabase.from("fiscal_years").insert({ company_id: companyId, label, start_date: start, end_date: end });
  fail(error);
}
export async function deleteFiscalYear(id: string): Promise<void> {
  const { error } = await supabase.from("fiscal_years").delete().eq("id", id);
  fail(error);
}

// ---------- Accounts ----------
export async function listAccounts(companyId: string): Promise<Account[]> {
  const { data, error } = await supabase.from("accounts").select("*").eq("company_id", companyId).order("code").limit(PAGE * 5);
  fail(error);
  return data ?? [];
}
export async function createAccount(companyId: string, code: string, name: string): Promise<void> {
  const { error } = await supabase.from("accounts").insert({ company_id: companyId, code, name, is_custom: true });
  fail(error);
}
export async function deleteAccount(id: string): Promise<void> {
  const { error } = await supabase.from("accounts").delete().eq("id", id);
  fail(error);
}

// ---------- Entries ----------
const ENTRY_SELECT = "*, entry_lines(*, accounts(code, name))";
export type EntryFilter = { companyId: string; from: string; to: string; journal?: JournalCode | "ALL"; status?: "draft" | "validated" | "ALL"; page: number; pageSize: number };
export async function listEntries(f: EntryFilter): Promise<{ rows: Entry[]; count: number }> {
  let q = supabase.from("journal_entries").select(ENTRY_SELECT, { count: "exact" }).eq("company_id", f.companyId).gte("entry_date", f.from).lte("entry_date", f.to);
  if (f.journal && f.journal !== "ALL") q = q.eq("journal", f.journal);
  if (f.status && f.status !== "ALL") q = q.eq("status", f.status);
  const { data, error, count } = await q
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .order("position", { referencedTable: "entry_lines" })
    .range(f.page * f.pageSize, f.page * f.pageSize + f.pageSize - 1);
  fail(error);
  return { rows: (data ?? []) as Entry[], count: count ?? 0 };
}
export async function listDrafts(companyId: string): Promise<Entry[]> {
  const { data, error } = await supabase.from("journal_entries").select(ENTRY_SELECT).eq("company_id", companyId).eq("status", "draft").order("entry_date", { ascending: false }).order("id").order("position", { referencedTable: "entry_lines" }).limit(200);
  fail(error);
  return (data ?? []) as Entry[];
}
export async function countDrafts(companyId: string): Promise<number> {
  const { count, error } = await supabase.from("journal_entries").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("status", "draft");
  fail(error);
  return count ?? 0;
}
export async function recentEntries(companyId: string, limit = 8): Promise<Entry[]> {
  const { data, error } = await supabase.from("journal_entries").select(ENTRY_SELECT).eq("company_id", companyId).order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(limit);
  fail(error);
  return (data ?? []) as Entry[];
}
export type EntryInput = {
  journal: JournalCode;
  entry_date: string;
  reference: string | null;
  label: string;
  source?: "manual" | "ai" | "invoice" | "bank";
  lines: { account_id: string; label: string | null; debit: number; credit: number }[];
};
/** Entries are always stored as drafts; only `validateEntry` (a person's explicit action) validates them. */
export async function saveDraftEntry(companyId: string, input: EntryInput, id?: string): Promise<string> {
  let entryId = id;
  const header = { journal: input.journal, entry_date: input.entry_date, reference: input.reference, label: input.label };
  if (entryId) {
    const { error } = await supabase.from("journal_entries").update(header).eq("id", entryId);
    fail(error);
    const del = await supabase.from("entry_lines").delete().eq("entry_id", entryId);
    fail(del.error);
  } else {
    const { data, error } = await supabase.from("journal_entries").insert({ ...header, company_id: companyId, source: input.source ?? "manual" }).select("id").single();
    fail(error);
    if (!data) throw new Error("L'écriture n'a pas pu être enregistrée.");
    entryId = data.id;
  }
  const { error } = await supabase.from("entry_lines").insert(input.lines.map((l, i) => ({ ...l, entry_id: entryId, company_id: companyId, position: i })));
  if (error) {
    if (!id) await supabase.from("journal_entries").delete().eq("id", entryId);
    fail(error);
  }
  return entryId;
}
export async function validateEntry(id: string): Promise<void> {
  const { error } = await supabase.from("journal_entries").update({ status: "validated" }).eq("id", id);
  fail(error);
}
export async function deleteEntry(id: string): Promise<void> {
  const { error } = await supabase.from("journal_entries").delete().eq("id", id);
  fail(error);
}

// ---------- Reporting ----------
const num = (v: unknown) => Number(v ?? 0);
export async function trialBalance(companyId: string, from: string, to: string): Promise<BalanceRow[]> {
  const { data, error } = await supabase.rpc("get_trial_balance", { p_company: companyId, p_from: from, p_to: to });
  fail(error);
  return (data ?? []).map((r) => ({ account_id: r.account_id, code: r.code, name: r.name, debit: num(r.debit), credit: num(r.credit) }));
}
export const EPOCH = "1900-01-01";
export async function monthlyMovements(companyId: string, from: string, to: string): Promise<MonthlyMove[]> {
  const { data, error } = await supabase.rpc("get_monthly_movements", { p_company: companyId, p_from: from, p_to: to });
  fail(error);
  if (!Array.isArray(data)) return [];
  return data.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    return { month: String(o["month"] ?? ""), prefix: String(o["prefix"] ?? ""), debit: num(o["debit"]), credit: num(o["credit"]) };
  });
}
export type LedgerLine = { id: string; entry_id: string; entry_date: string; journal: string; reference: string | null; label: string; debit: number; credit: number };
/** All validated movements of one account over a period (reads every page). */
export async function ledgerLines(accountId: string, from: string, to: string): Promise<LedgerLine[]> {
  const out: LedgerLine[] = [];
  for (let offset = 0; ; ) {
    const { data, error } = await supabase
      .from("entry_lines")
      .select("id, entry_id, label, debit, credit, journal_entries!inner(entry_date, journal, reference, label, status)")
      .eq("account_id", accountId)
      .eq("journal_entries.status", "validated")
      .gte("journal_entries.entry_date", from)
      .lte("journal_entries.entry_date", to)
      .order("id")
      .range(offset, offset + PAGE - 1);
    fail(error);
    const rows = data ?? [];
    for (const r of rows) {
      const e = r.journal_entries;
      out.push({ id: r.id, entry_id: r.entry_id, entry_date: e.entry_date, journal: e.journal, reference: e.reference, label: r.label || e.label, debit: num(r.debit), credit: num(r.credit) });
    }
    if (rows.length === 0) break;
    offset += rows.length;
  }
  return out.sort((a, b) => a.entry_date.localeCompare(b.entry_date) || a.id.localeCompare(b.id));
}

// ---------- Invoices ----------
export async function listInvoices(companyId: string): Promise<Invoice[]> {
  const out: Invoice[] = [];
  for (let offset = 0; ; ) {
    const { data, error } = await supabase.from("invoices").select("*").eq("company_id", companyId).order("invoice_date", { ascending: false }).order("id").range(offset, offset + PAGE - 1);
    fail(error);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length === 0) break;
    offset += rows.length;
  }
  return out;
}
export type InvoiceInput = Omit<TablesInsert<"invoices">, "company_id" | "id" | "created_at">;
export async function saveInvoice(companyId: string, input: InvoiceInput, id?: string): Promise<Invoice> {
  const q = id ? supabase.from("invoices").update(input).eq("id", id) : supabase.from("invoices").insert({ ...input, company_id: companyId });
  const { data, error } = await q.select().single();
  fail(error);
  if (!data) throw new Error("La facture n'a pas pu être enregistrée.");
  return data;
}
export async function deleteInvoice(inv: Invoice): Promise<void> {
  const { error } = await supabase.from("invoices").delete().eq("id", inv.id);
  fail(error);
  if (inv.file_path) await supabase.storage.from("documents").remove([inv.file_path]);
}
export async function uploadDocument(companyId: string, folder: "invoices" | "chat", file: File): Promise<string> {
  const safe = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  const path = `${companyId}/${folder}/${crypto.randomUUID()}-${safe}`;
  const { error } = await supabase.storage.from("documents").upload(path, file, { contentType: file.type });
  fail(error);
  return path;
}
export async function documentUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 300);
  fail(error);
  if (!data) throw new Error("Document introuvable.");
  return data.signedUrl;
}

// ---------- Bank ----------
export async function listBankTransactions(companyId: string, from: string, to: string): Promise<BankTransaction[]> {
  const out: BankTransaction[] = [];
  for (let offset = 0; ; ) {
    const { data, error } = await supabase.from("bank_transactions").select("*").eq("company_id", companyId).gte("tx_date", from).lte("tx_date", to).order("tx_date").order("id").range(offset, offset + PAGE - 1);
    fail(error);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length === 0) break;
    offset += rows.length;
  }
  return out;
}
export async function insertBankTransactions(companyId: string, rows: { tx_date: string; label: string; amount: number; reference: string | null }[], batch: string): Promise<void> {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from("bank_transactions").insert(rows.slice(i, i + 500).map((r) => ({ ...r, company_id: companyId, batch })));
    fail(error);
  }
}
export async function setBankMatch(txId: string, lineId: string | null): Promise<void> {
  const { error } = await supabase.from("bank_transactions").update({ matched_line_id: lineId }).eq("id", txId);
  fail(error);
}
export async function deleteBankTransaction(id: string): Promise<void> {
  const { error } = await supabase.from("bank_transactions").delete().eq("id", id);
  fail(error);
}

// ---------- Assistant ----------
export async function listThreads(companyId: string): Promise<ChatThread[]> {
  const { data, error } = await supabase.from("chat_threads").select("*").eq("company_id", companyId).order("updated_at", { ascending: false }).limit(200);
  fail(error);
  return data ?? [];
}
export async function createThread(companyId: string): Promise<ChatThread> {
  const { data, error } = await supabase.from("chat_threads").insert({ company_id: companyId }).select().single();
  fail(error);
  if (!data) throw new Error("La conversation n'a pas pu être créée.");
  return data;
}
export async function deleteThread(id: string): Promise<void> {
  const { error } = await supabase.from("chat_threads").delete().eq("id", id);
  fail(error);
}
export async function getThread(id: string): Promise<ChatThread | null> {
  const { data, error } = await supabase.from("chat_threads").select("*").eq("id", id).maybeSingle();
  fail(error);
  return data;
}
export async function listMessages(threadId: string) {
  const { data, error } = await supabase.from("chat_messages").select("id, role, parts, created_at").eq("thread_id", threadId).order("created_at").order("id").limit(PAGE);
  fail(error);
  return data ?? [];
}
