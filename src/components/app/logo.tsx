import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string | undefined }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-9 shrink-0", className)} aria-hidden="true">
      <rect width="64" height="64" rx="15" className="fill-navy" />
      <path
        d="M15 46V19l17 16 17-16v27"
        fill="none"
        className="stroke-navy-foreground"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M24 50h16" className="stroke-turquoise" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className, tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={tone === "light" ? "ring-1 ring-sidebar-border rounded-[10px]" : undefined} />
      <span
        className={cn(
          "font-display text-[15px] font-extrabold tracking-[0.08em] whitespace-nowrap",
          tone === "light" ? "text-sidebar-accent-foreground" : "text-foreground",
        )}
      >
        MEZIN <span className="text-turquoise">COMPTA</span>
      </span>
    </span>
  );
}
