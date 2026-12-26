// Excel and PDF exports generated in the browser from the data on screen.
import { fmtNum } from "./format";

export type ExportColumn = { header: string; key: string; type?: "text" | "number"; width?: number };
export type ExportRow = Record<string, string | number | null | undefined> & { _bold?: number };
export type ExportTable = { title: string; subtitle?: string; company?: string; filename: string; columns: ExportColumn[]; rows: ExportRow[] };

function deliver(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function exportExcel(tables: ExportTable[]): Promise<void> {
  const first = tables[0];
  if (!first) return;
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const sheets = tables.map((t) => {
    const head = [
      [{ value: t.title, fontWeight: "bold" as const, fontSize: 14 }],
      [{ value: [t.company, t.subtitle].filter(Boolean).join(" — ") }],
      [],
      t.columns.map((c) => ({ value: c.header, fontWeight: "bold" as const, backgroundColor: "#132248", color: "#ffffff" })),
    ];
    const body = t.rows.map((r) =>
      t.columns.map((c) => {
        const v = r[c.key];
        const bold = r._bold ? { fontWeight: "bold" as const } : {};
        if (c.type === "number") return typeof v === "number" ? { value: v, type: Number, format: "#,##0.00", ...bold } : { value: v ?? "", ...bold };
        return { value: v === null || v === undefined ? "" : String(v), ...bold };
      }),
    );
    return { data: [...head, ...body], sheet: t.title.slice(0, 28).replace(/[\\/?*[\]:]/g, " "), columns: t.columns.map((c) => ({ width: c.width ?? (c.type === "number" ? 16 : 32) })) };
  });
  const blob = await writeXlsxFile(sheets as never).toBlob();
  deliver(blob, `${first.filename}.xlsx`);
}

export async function exportPdf(tables: ExportTable[]): Promise<void> {
  const first = tables[0];
  if (!first) return;
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: first.columns.length > 5 ? "landscape" : "portrait", unit: "mm", format: "a4" });
  let y = 14;
  tables.forEach((t, i) => {
    if (i > 0) { doc.addPage(); y = 14; }
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(47, 196, 189).text("MEZIN COMPTA", 14, y);
    doc.setFontSize(15).setTextColor(19, 34, 72).text(t.title, 14, y + 8);
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(90, 100, 120).text([t.company, t.subtitle].filter(Boolean).join(" — "), 14, y + 14);
    autoTable(doc, {
      startY: y + 19,
      head: [t.columns.map((c) => c.header)],
      body: t.rows.map((r) => t.columns.map((c) => { const v = r[c.key]; return c.type === "number" ? (typeof v === "number" ? fmtNum(v).replace(/[\u202f\u00a0]/g, " ") : (v ?? "")) : (v ?? ""); })) as string[][],
      styles: { fontSize: 8, cellPadding: 1.8, textColor: [25, 35, 60] },
      headStyles: { fillColor: [19, 34, 72], textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [245, 248, 251] },
      columnStyles: Object.fromEntries(t.columns.map((c, idx) => [idx, { halign: c.type === "number" ? "right" : "left" }])) as Record<number, { halign: "right" | "left" }>,
      didParseCell: (d) => { if (d.section === "body" && t.rows[d.row.index]?._bold) d.cell.styles.fontStyle = "bold"; },
      margin: { left: 14, right: 14 },
    });
  });
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    const h = doc.internal.pageSize.getHeight();
    doc.setFontSize(7).setTextColor(130, 140, 155).text(`Édité le ${new Date().toLocaleDateString("fr-MA")} — Document de travail, à valider par un professionnel — page ${p}/${pages}`, 14, h - 7);
  }
  deliver(doc.output("blob"), `${first.filename}.pdf`);
}
