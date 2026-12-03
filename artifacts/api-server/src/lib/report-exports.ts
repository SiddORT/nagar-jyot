import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ReportSection, ReportTable } from "@workspace/api-zod";
import type { ReportCapture } from "./reports";

const esc = (value: unknown) => String(value ?? "N/A").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export const safeSpreadsheetText = (value: string) => /^[\s\u0000-\u001f]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value;
const display = (value: string | number | null) => value == null ? "N/A" : typeof value === "number" ? String(Math.round(value * 100) / 100) : value;
export function reportMetadata(capture: ReportCapture, selected: ReportTable) {
  const v = capture.view;
  return [
    ["Portal", "Nagarjyot"], ["Report", selected.title], ["Generated (UTC)", v.generatedAt],
    ["Submission dates (inclusive, UTC)", `${v.from} to ${v.to}`],
    ["Applied filters", JSON.stringify(v.filters)], ["Scope", v.scope], ["Full selected rows", selected.total],
    ...v.metrics.map(m => [m.label, m.value ?? "N/A"]),
    ...(selected.title === "Resolution Performance" ? v.performance.map(m => [m.label, m.value ?? "N/A"]) : []),
  ] as (string | number)[][];
}
export function reportCsv(capture: ReportCapture, section: ReportSection) {
  const t = capture.tables[section];
  const cell = (value: unknown) => `"${safeSpreadsheetText(String(value ?? "N/A")).replace(/"/g, '""')}"`;
  return "\uFEFF" + [...reportMetadata(capture,t), [],t.columns.map(c => c.label),...t.rows.map(r => r.cells)]
    .map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
export async function reportXlsx(capture: ReportCapture, section: ReportSection) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Nagarjyot"; workbook.created = new Date(capture.view.generatedAt);
  const metadata = workbook.addWorksheet("Report metadata");
  metadata.columns = [{ width: 46 },{ width: 100 }];
  reportMetadata(capture,capture.tables[section]).forEach(r => metadata.addRow(r));
  metadata.eachRow(r => { r.alignment = { vertical: "top", wrapText: true }; });
  // Keep citizen names confined to the explicitly selected complaint-detail report.
  const sections: ReportSection[] = [section];
  if (section === "resolution") sections.push("wards");
  for (const key of sections) {
    const t = capture.tables[key];
    const sheet = workbook.addWorksheet(t.title.slice(0,31));
    sheet.columns = t.columns.map(c => ({ header: c.label, width: c.type === "date" ? 25 : c.type === "number" ? 19 : 28 }));
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1,t.rows.length+1), column: t.columns.length } };
    for (const row of t.rows) {
      const result = sheet.addRow(row.cells.map((v,i) => t.columns[i]?.type === "date" && typeof v === "string" ? new Date(v) : v));
      result.eachCell((cell, i) => {
        if (t.columns[i-1]?.type === "date") cell.numFmt = 'yyyy-mm-dd hh:mm "UTC"';
        if (t.columns[i-1]?.type === "number") cell.numFmt = '0.00';
        // ExcelJS strings are literal shared-string values, never formula objects.
        cell.alignment = { vertical: "top", wrapText: true };
      });
    }
    sheet.getRow(1).font = { bold: true, color: { argb: "FF17191C" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDDE1E4" } };
    sheet.getRow(1).height = 32;
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
function relevantCharts(capture: ReportCapture, section: ReportSection) {
  const index = { complaints: [0,1,2,3,4,5], wards: [0], priorities: [2], statuses: [1], categories: [3], poles: [], resolution: [5] }[section];
  return index.map(i => capture.view.charts[i]!);
}
export function reportHtml(capture: ReportCapture, section: ReportSection) {
  const t = capture.tables[section];
  const charts = relevantCharts(capture,section).map(chart => {
    const max = Math.max(1,...chart.points.map(p => p.count ?? 0));
    return `<section class="chart"><h2>${esc(chart.title)}</h2>${chart.points.map(p =>
      `<div class="point"><span>${esc(p.name)}</span><i style="width:${Math.max(0,(p.count??0)/max*100)}%"></i><b>${esc(p.count == null ? "N/A" : display(p.count))}${chart.kind === "percentage" && p.count != null ? "%" : ""}</b></div>`).join("")}</section>`;
  }).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Nagarjyot — ${esc(t.title)}</title>
  <style>@page{size:A3 landscape;margin:12mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#17191C;margin:24px}h1{border-bottom:4px solid #E99A45;padding-bottom:12px}dt{font-weight:bold}dd{margin:2px 0 10px;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:7px;border:1px solid #AEB4BA;text-align:left;overflow-wrap:anywhere}th{background:#DDE1E4}thead{display:table-header-group}tr{break-inside:avoid}button{padding:10px;background:#E99A45;border:1px solid #17191C}.chart{break-before:page}.point{display:grid;grid-template-columns:220px 1fr 70px;align-items:center;gap:10px;margin:5px 0;break-inside:avoid}.point i{background:#AEB4BA;height:12px} @media print{.controls{display:none}body{margin:0}}</style></head><body>
  <div class="controls"><button onclick="window.print()">Print report</button> <span>Complete captured selection. Use landscape paper for wide tables.</span></div>
  <h1>Nagarjyot — ${esc(t.title)}</h1><dl>${reportMetadata(capture,t).map(([k,v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
  <table><thead><tr>${t.columns.map(c => `<th>${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${t.rows.length ? t.rows.map(r => `<tr>${r.cells.map(v => `<td>${esc(display(v))}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${t.columns.length}">No matching results.</td></tr>`}</tbody></table>${charts}</body></html>`;
}
export async function reportPdf(capture: ReportCapture, section: ReportSection): Promise<Buffer> {
  const t = capture.tables[section];
  const doc = new PDFDocument({ size: "A3", layout: "landscape", margin: 34, bufferPages: true });
  const fontCandidates = ["../assets/fonts/NotoSansDevanagari.ttf","../../assets/fonts/NotoSansDevanagari.ttf"].map(p => fileURLToPath(new URL(p, import.meta.url)));
  const font = fontCandidates.find(p => existsSync(p));
  if (!font) throw new Error("Report font unavailable");
  doc.font(font);
  const chunks: Buffer[] = [];
  const output = new Promise<Buffer>((resolve,reject) => {
    doc.on("data", b => chunks.push(b)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
  });
  doc.fontSize(19).text(`Nagarjyot — ${t.title}`);
  doc.moveDown(.5);
  for (const [k,v] of reportMetadata(capture,t)) doc.fontSize(9).text(`${k}: ${v}`);
  doc.moveDown();
  const width = doc.page.width - 68, cellWidth = width / t.columns.length;
  let y = doc.y;
  const bottom = () => doc.page.height - 55;
  const row = (cells: string[], header = false) => {
    doc.fontSize(header ? 9 : 8);
    const height = Math.max(25,...cells.map(text => doc.heightOfString(text,{ width: cellWidth-10 })+12));
    if (y+height > bottom()) { doc.addPage(); y = 34; if (!header) row(t.columns.map(c => c.label),true); }
    cells.forEach((text,i) => {
      const x = 34 + i*cellWidth;
      doc.rect(x,y,cellWidth,height).fillAndStroke(header ? "#DDE1E4" : "#FFFFFF","#AEB4BA");
      doc.fillColor("#17191C").text(text,x+5,y+5,{ width: cellWidth-10, height: height-8 });
    });
    y += height;
  };
  row(t.columns.map(c => c.label),true);
  for (const r of t.rows) row(r.cells.map(display));
  if (!t.rows.length) doc.text("No matching results.",34,y+12);
  for (const chart of relevantCharts(capture,section)) {
    doc.addPage(); y = 34;
    doc.fontSize(16).text(chart.title,34,y); y += 35;
    const max = Math.max(1,...chart.points.map(p => p.count??0));
    for (const point of chart.points) {
      if (y+30>bottom()) { doc.addPage(); y = 34; doc.fontSize(12).text(`${chart.title} (continued)`,34,y); y+=30; }
      doc.fontSize(9).fillColor("#17191C").text(point.name,34,y,{width:280});
      const barWidth = (point.count??0)/max*(width-380);
      if (barWidth > 0) doc.rect(325,y+2,barWidth,10).fill("#AEB4BA");
      doc.fillColor("#17191C").text(`${display(point.count)}${chart.kind === "percentage" && point.count != null ? "%" : ""}`,width-15,y,{width:70});
      y+=26;
    }
  }
  const range = doc.bufferedPageRange();
  for (let i = 0; i<range.count; i++) {
    doc.switchToPage(i);
    doc.fontSize(8).fillColor("#647078").text(`Nagarjyot | ${t.title} | Page ${i+1} of ${range.count}`,34,doc.page.height-30,{lineBreak:false});
  }
  doc.end();
  return output;
}
