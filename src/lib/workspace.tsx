import { useQuery } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { lovable } from "@/integrations/lovable-client";
import { listCompanies, listFiscalYears, type Company, type FiscalYear } from "./data";
import { todayISO } from "./format";

type Workspace = {
  ready: boolean;
  error: Error | null;
  companies: Company[];
  company: Company | null;
  years: FiscalYear[];
  year: FiscalYear | null;
  /** Period of the selected fiscal year (falls back to the current calendar year). */
  from: string;
  to: string;
  setCompanyId: (id: string) => void;
  setYearId: (id: string) => void;
};
const Ctx = createContext<Workspace | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { data: session } = lovable.auth.useSession();
  const [companyId, setCompanyIdState] = useState<string | null>(null);
  const [yearId, setYearIdState] = useState<string | null>(null);
  useEffect(() => {
    setCompanyIdState(window.localStorage.getItem("mc.company"));
    setYearIdState(window.localStorage.getItem("mc.year"));
  }, []);
  const companiesQ = useQuery({ queryKey: ["companies"], queryFn: listCompanies, enabled: !!session });
  const companies = companiesQ.data ?? [];
  const company = companies.find((c) => c.id === companyId) ?? companies[0] ?? null;
  const yearsQ = useQuery({ queryKey: ["fiscal-years", company?.id], queryFn: () => listFiscalYears(company?.id ?? ""), enabled: !!session && !!company });
  const years = yearsQ.data ?? [];
  const today = todayISO();
  const year = years.find((y) => y.id === yearId) ?? years.find((y) => y.start_date <= today && y.end_date >= today) ?? years[0] ?? null;

  const setCompanyId = useCallback((id: string) => {
    setCompanyIdState(id);
    setYearIdState(null);
    window.localStorage.setItem("mc.company", id);
    window.localStorage.removeItem("mc.year");
  }, []);
  const setYearId = useCallback((id: string) => {
    setYearIdState(id);
    window.localStorage.setItem("mc.year", id);
  }, []);

  const value = useMemo<Workspace>(
    () => ({
      ready: companiesQ.isSuccess && (!company || yearsQ.isSuccess),
      error: companiesQ.error ?? yearsQ.error ?? null,
      companies,
      company,
      years,
      year,
      from: year?.start_date ?? `${today.slice(0, 4)}-01-01`,
      to: year?.end_date ?? `${today.slice(0, 4)}-12-31`,
      setCompanyId,
      setYearId,
    }),
    [companiesQ.isSuccess, companiesQ.error, yearsQ.isSuccess, yearsQ.error, companies, company, years, year, today, setCompanyId, setYearId],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace(): Workspace {
  const w = useContext(Ctx);
  if (!w) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return w;
}
/** For pages rendered only once a company exists (the layout guarantees it). */
export function useCompany(): Company {
  const { company } = useWorkspace();
  if (!company) throw new Error("Aucune société active");
  return company;
}
