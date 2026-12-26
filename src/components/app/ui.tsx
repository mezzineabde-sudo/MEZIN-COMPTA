import { AlertTriangle, FileSpreadsheet, FileText, Inbox, Loader2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { exportExcel, exportPdf, type ExportTable } from "@/lib/export";
import { fmtNum } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-foreground sm:text-[28px]">{t(title)}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t(description)}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Amount({ value, className, signed, muteZero }: { value: number; className?: string; signed?: boolean; muteZero?: boolean }) {
  if (muteZero && value === 0) return <span className={cn("num text-muted-foreground/50", className)}>—</span>;
  return <span className={cn("num", signed && value < 0 && "text-destructive", className)}>{fmtNum(value)}</span>;
}

export function Kpi({ label, value, hint, icon, tone = "default" }: { label: string; value: string; hint?: ReactNode; icon?: ReactNode; tone?: "default" | "accent" | "navy" }) {
  const { t } = useI18n();
  return (
    <Card className={cn("shadow-card relative overflow-hidden border-border/70 p-5", tone === "navy" && "bg-gradient-navy border-transparent text-navy-foreground")}>
      <div className="flex items-start justify-between gap-3">
        <p className={cn("text-xs font-medium tracking-wide uppercase", tone === "navy" ? "text-navy-foreground/70" : "text-muted-foreground")}>{t(label)}</p>
        {icon ? <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", tone === "navy" ? "bg-navy-foreground/10 text-turquoise" : "bg-accent text-accent-foreground")}>{icon}</span> : null}
      </div>
      <p className="num font-display mt-3 text-2xl font-bold tracking-tight">{value}</p>
      {hint ? <div className={cn("mt-1.5 text-xs", tone === "navy" ? "text-navy-foreground/70" : "text-muted-foreground")}>{hint}</div> : null}
    </Card>
  );
}

export function Loading({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <div className={cn("flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground", className)} role="status">
      <Loader2 className="size-4 animate-spin" /> {t("Chargement…")}
    </div>
  );
}
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-10 text-center" role="alert">
      <AlertTriangle className="size-6 text-destructive" />
      <p className="text-sm text-foreground">{error instanceof Error ? error.message : "Une erreur est survenue."}</p>
      {onRetry ? <Button variant="outline" size="sm" onClick={onRetry}>{t("Réessayer")}</Button> : null}
    </div>
  );
}
export function Empty({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-accent text-accent-foreground">{icon ?? <Inbox className="size-5" />}</span>
      <p className="mt-1 text-sm font-semibold text-foreground">{title}</p>
      {description ? <p className="max-w-md text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
/** Wraps a query: loading, error with retry, then the content. */
export function QueryState<T>({ query, children }: { query: { data: T | undefined; isPending: boolean; error: unknown; refetch: () => unknown }; children: (data: T) => ReactNode }) {
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.isPending || query.data === undefined) return <Loading />;
  return <>{children(query.data)}</>;
}

export function ExportButtons({ build, disabled }: { build: () => ExportTable[]; disabled?: boolean }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState<"xlsx" | "pdf" | null>(null);
  const run = async (kind: "xlsx" | "pdf") => {
    setBusy(kind);
    try {
      const tables = build();
      if (kind === "xlsx") await exportExcel(tables);
      else await exportPdf(tables);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "L'export a échoué.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <Button variant="outline" size="sm" disabled={disabled || busy !== null} onClick={() => void run("xlsx")}>
        {busy === "xlsx" ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />} {t("Exporter Excel")}
      </Button>
      <Button variant="outline" size="sm" disabled={disabled || busy !== null} onClick={() => void run("pdf")}>
        {busy === "pdf" ? <Loader2 className="animate-spin" /> : <FileText />} {t("Exporter PDF")}
      </Button>
    </>
  );
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warning" }) {
  return (
    <div className={cn("flex gap-2.5 rounded-lg border px-3.5 py-3 text-[13px] leading-relaxed", tone === "warning" ? "border-warning/40 bg-warning/10 text-foreground" : "border-turquoise/30 bg-turquoise-soft text-foreground")}>
      <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", tone === "warning" ? "text-warning-foreground" : "text-accent-foreground")} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  const map: Record<string, { label: string; cls: string }> = {
    draft: { label: "Brouillon", cls: "bg-warning/15 text-warning-foreground border-warning/40" },
    validated: { label: "Validée", cls: "bg-success/10 text-success border-success/30" },
    paid: { label: "Payée", cls: "bg-success/10 text-success border-success/30" },
    unpaid: { label: "Impayée", cls: "bg-destructive/10 text-destructive border-destructive/30" },
    partial: { label: "Partielle", cls: "bg-warning/15 text-warning-foreground border-warning/40" },
  };
  const s = map[status] ?? { label: status, cls: "bg-muted text-muted-foreground border-border" };
  return <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", s.cls)}>{t(s.label)}</span>;
}
