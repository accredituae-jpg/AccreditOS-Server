import ExcelJS from "exceljs";
import prisma from "../prisma.js";
import { UnifiedFinancialCalculationService } from "./unifiedFinancial.service.js";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// Theme colors (ARGB without # for ExcelJS)
const NAVY = "FF1B365D";
const BLUE = "FF2C5282";
const SECTION_BG = "FFEDF2F7";
const ZEBRA_BG = "FFF8FAFC";
const TOTAL_BG = "FFE2E8F0";
const LIGHT_BLUE = "FFEBF4FF";
const WHITE = "FFFFFFFF";
const BORDER_COLOR = "FFCBD5E0";
const DARK_BORDER = "FF1B365D";

const GREEN_BG = "FFE6FFFA";
const GREEN_FG = "FF1D5C4C";
const RED_BG = "FFFFF5F5";
const RED_FG = "FF9B2C2C";
const AMBER_BG = "FFFFFAF0";
const AMBER_FG = "FF975A16";
const GRAY_FG = "FF718096";
const LINK_FG = "FF2B6CB0";
const TEXT_DARK = "FF1A202C";
const SUBTITLE_FG = "FFE2E8F0";

const FMT_AED = '#,##0.00;(#,##0.00);"-"';
const FMT_INT = "#,##0";
const FMT_DATE = "yyyy-mm-dd";

const THIN_SIDE: Partial<ExcelJS.Border> = { style: "thin", color: { argb: BORDER_COLOR } };
const MED_NAVY: Partial<ExcelJS.Border> = { style: "medium", color: { argb: DARK_BORDER } };
const THIN_NAVY: Partial<ExcelJS.Border> = { style: "thin", color: { argb: DARK_BORDER } };
const DOUBLE_NAVY: Partial<ExcelJS.Border> = { style: "double", color: { argb: DARK_BORDER } };

const BORDER_CELL: Partial<ExcelJS.Borders> = {
  left: THIN_SIDE,
  right: THIN_SIDE,
  top: THIN_SIDE,
  bottom: THIN_SIDE,
};
const BORDER_HEADER: Partial<ExcelJS.Borders> = {
  left: THIN_SIDE,
  right: THIN_SIDE,
  top: MED_NAVY,
  bottom: MED_NAVY,
};
const BORDER_TOTAL: Partial<ExcelJS.Borders> = {
  left: THIN_SIDE,
  right: THIN_SIDE,
  top: THIN_NAVY,
  bottom: DOUBLE_NAVY,
};
const BORDER_SUBTOTAL: Partial<ExcelJS.Borders> = {
  left: THIN_SIDE,
  right: THIN_SIDE,
  top: THIN_NAVY,
  bottom: THIN_NAVY,
};

const solidFill = (argb: string): ExcelJS.FillPattern => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb },
});

const FONT_NAME = "Calibri";

function num(v: any): number {
  if (v === null || v === undefined || v === "") return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toDubaiDateString(date: Date | null | undefined): string {
  if (!date) return "";
  return UnifiedFinancialCalculationService.formatDubaiDate(date) || "";
}

function toExcelDate(dateStr: string): Date | string {
  if (!dateStr) return "-";
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function splitDescAndUrl(text: string | null | undefined): { text: string; url: string | null } {
  if (!text) return { text: "", url: null };
  const raw = String(text).trim();
  const match = raw.match(/https?:\/\/\S+/);
  if (!match) return { text: raw, url: null };
  const url = match[0].replace(/[.,;)]+$/, "");
  let cleaned = (raw.slice(0, match.index) + raw.slice((match.index || 0) + match[0].length)).trim();
  cleaned = cleaned.replace(/^(INVOICE|BILL|LINK|PDF)\s*:\s*/i, "").trim();
  cleaned = cleaned.replace(/[,;|\s]+$/, "").trim();
  cleaned = cleaned.replace(/\s{2,}/g, " ");
  if (!cleaned) cleaned = "See attached receipt";
  return { text: cleaned, url };
}

function resolveClientName(inv: any): string {
  const comp = (inv.client?.companyName || "").trim();
  if (!comp || comp.toLowerCase().includes("individual")) {
    return (inv.clientName || comp || "Individual Candidate").trim();
  }
  return comp;
}

function clientCategory(inv: any): string {
  const comp = (inv.client?.companyName || "").trim();
  if (!comp || comp.toLowerCase().includes("individual")) return "Individual";
  return "Corporate";
}

function formatMethod(m: string | null | undefined): string {
  if (!m) return "";
  const map: Record<string, string> = {
    BANK_TRANSFER: "Bank Transfer",
    CASH: "Cash",
    CHEQUE: "Cheque",
    ONLINE: "Online",
    account: "Bank Account",
    petty_cash: "Petty Cash",
    cash: "Cash",
    petty_to_bank: "Petty Cash -> Bank",
  };
  return map[m] || m.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatStatus(s: string | null | undefined): string {
  if (!s) return "";
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function styleStatusBadge(cell: ExcelJS.Cell, statusStr: string) {
  const s = statusStr.toLowerCase();
  if (s === "paid" || s === "completed" || s === "active") {
    cell.fill = solidFill(GREEN_BG);
    cell.font = { name: FONT_NAME, size: 9, bold: true, color: { argb: GREEN_FG } };
  } else if (s === "voided" || s === "cancelled" || s === "unpaid") {
    cell.fill = solidFill(RED_BG);
    cell.font = { name: FONT_NAME, size: 9, bold: true, color: { argb: RED_FG } };
  } else if (
    s === "issued" ||
    s === "partially paid" ||
    s === "returned" ||
    s === "draft" ||
    s === "not returned"
  ) {
    cell.fill = solidFill(AMBER_BG);
    cell.font = { name: FONT_NAME, size: 9, bold: true, color: { argb: AMBER_FG } };
  }
}

function writeBanner(ws: ExcelJS.Worksheet, maxCol: number, title: string, subtitle: string) {
  ws.mergeCells(1, 1, 1, maxCol);
  ws.mergeCells(2, 1, 2, maxCol);

  const c1 = ws.getCell(1, 1);
  c1.value = title;
  c1.font = { name: FONT_NAME, size: 17, bold: true, color: { argb: WHITE } };
  c1.alignment = { horizontal: "left", vertical: "middle", indent: 1 };

  const c2 = ws.getCell(2, 1);
  c2.value = subtitle;
  c2.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: SUBTITLE_FG } };
  c2.alignment = { horizontal: "left", vertical: "middle", indent: 1 };

  for (let col = 1; col <= maxCol; col++) {
    ws.getCell(1, col).fill = solidFill(NAVY);
    ws.getCell(2, col).fill = solidFill(NAVY);
  }
  ws.getRow(1).height = 30;
  ws.getRow(2).height = 18;
  ws.getRow(3).height = 8;
}

function writeSectionBar(
  ws: ExcelJS.Worksheet,
  row: number,
  startCol: number,
  endCol: number,
  text: string
) {
  ws.mergeCells(row, startCol, row, endCol);
  const cell = ws.getCell(row, startCol);
  cell.value = text;
  cell.font = { name: FONT_NAME, size: 10.5, bold: true, color: { argb: NAVY } };
  cell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };

  for (let c = startCol; c <= endCol; c++) {
    const cc = ws.getCell(row, c);
    cc.fill = solidFill(SECTION_BG);
    cc.border = {
      bottom: MED_NAVY,
      top: THIN_SIDE,
      left: c === startCol ? THIN_SIDE : undefined,
      right: c === endCol ? THIN_SIDE : undefined,
    };
  }
  ws.getRow(row).height = 22;
}

function writeTableHeader(
  ws: ExcelJS.Worksheet,
  row: number,
  headers: string[],
  startCol = 1,
  alignments?: Partial<ExcelJS.Alignment>[],
  height = 30
) {
  headers.forEach((h, idx) => {
    const cell = ws.getCell(row, startCol + idx);
    cell.value = h;
    cell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: WHITE } };
    cell.fill = solidFill(BLUE);
    cell.border = BORDER_HEADER;
    cell.alignment = alignments?.[idx] || {
      horizontal: "center",
      vertical: "middle",
      wrapText: true,
    };
  });
  ws.getRow(row).height = height;
}

function setColumnWidths(ws: ExcelJS.Worksheet, widths: number[]) {
  widths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });
}

function colLetter(colIdx: number): string {
  let letter = "";
  let n = colIdx;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

function applyPrintSetup(ws: ExcelJS.Worksheet, printTitleRows?: string) {
  ws.views = [{ state: "frozen", ySplit: 4, showGridLines: true }];
  ws.pageSetup = {
    orientation: "landscape",
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.35,
      right: 0.35,
      top: 0.45,
      bottom: 0.45,
      header: 0.25,
      footer: 0.25,
    },
    ...(printTitleRows ? { printTitlesRow: printTitleRows } : {}),
  };
}

const AL_LEFT: Partial<ExcelJS.Alignment> = { horizontal: "left", vertical: "middle" };
const AL_LEFT_WRAP: Partial<ExcelJS.Alignment> = { horizontal: "left", vertical: "middle", wrapText: true };
const AL_RIGHT: Partial<ExcelJS.Alignment> = { horizontal: "right", vertical: "middle" };
const AL_CENTER: Partial<ExcelJS.Alignment> = { horizontal: "center", vertical: "middle" };
const AL_CENTER_WRAP: Partial<ExcelJS.Alignment> = { horizontal: "center", vertical: "middle", wrapText: true };

export async function generateMonthlyExcelReport(
  year: number,
  month: number
): Promise<{ buffer: Buffer; filename: string }> {
  const monthName = MONTH_NAMES[month - 1];
  const monthPad = String(month).padStart(2, "0");
  const ym = `${year}-${monthPad}`;

  // Exact UAE business timezone bounds (Asia/Dubai, UTC+4)
  const start = UnifiedFinancialCalculationService.createDubaiDate(year, month - 1, 1, 0, 0, 0, 0);
  const end = UnifiedFinancialCalculationService.createDubaiDate(year, month, 1, 0, 0, 0, 0);
  const lastDayDate = new Date(Date.UTC(year, month, 0));
  const startStr = `${year}-${monthPad}-01`;
  const endStr = `${year}-${monthPad}-${String(lastDayDate.getUTCDate()).padStart(2, "0")}`;

  // Staged queries to avoid exhausting Supabase pooler connections
  const [invoices, expenses] = await Promise.all([
    prisma.invoice.findMany({
      where: { date: { gte: start, lt: end } },
      include: { client: { select: { companyName: true } } },
      orderBy: [{ date: "asc" }, { invoiceNumber: "asc" }],
    }),
    prisma.expense.findMany({
      where: { isDeleted: false, date: { gte: start, lt: end } },
      include: {
        category: { select: { name: true } },
        payrollRecord: {
          select: {
            payrollNumber: true,
            userName: true,
            month: true,
            year: true,
            status: true,
          },
        },
      },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const [payrolls, vendorBills, vendorPayments, pettyCash] = await Promise.all([
    prisma.payrollRecord.findMany({
      where: { year, month, status: { not: "cancelled" } },
      orderBy: [{ payrollNumber: "asc" }],
    }),
    prisma.vendorBill.findMany({
      where: { date: { gte: start, lt: end } },
      include: { awardingBody: { select: { name: true } } },
      orderBy: [{ date: "asc" }, { billNumber: "asc" }],
    }),
    prisma.vendorPayment.findMany({
      where: { paymentDate: { gte: start, lt: end } },
      include: {
        vendorBill: {
          select: {
            billNumber: true,
            vendorName: true,
            totalAmount: true,
            vatAmount: true,
          },
        },
      },
      orderBy: [{ paymentDate: "asc" }, { paymentNumber: "asc" }],
    }),
    prisma.pettyCashTopUp.findMany({
      where: { isDeleted: false, date: { gte: start, lt: end } },
      orderBy: [{ date: "asc" }],
    }),
  ]);

  const companyTrn = invoices[0]?.trnNo || "104864147400003";
  const opexExpenses = expenses.filter((e) => !e.payrollRecordId);
  const salaryPaidExpenses = expenses.filter((e) => Boolean(e.payrollRecordId));

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "AccreditOS";
  workbook.created = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;

  // ═══════════════════════════════════════════════════════════════════════════
  // SHEET 1: SALES INVOICES (EXACT 13 COLUMNS: A..M)
  // ═══════════════════════════════════════════════════════════════════════════
  const wsInv = workbook.addWorksheet("Sales Invoices", {
    properties: { tabColor: { argb: "FF2B6CB0" } },
  });
  writeBanner(
    wsInv,
    13,
    `SALES INVOICES — ${monthName.toUpperCase()} ${year}`,
    `All tax invoices dated ${startStr} to ${endStr} (UAE Time, Asia/Dubai)  |  Currency: AED  |  TRN: ${companyTrn}`
  );
  writeTableHeader(
    wsInv,
    4,
    [
      "Invoice #",
      "Invoice Date",
      "Due Date",
      "Client / Candidate",
      "Category",
      "Status",
      "Subtotal\n(AED)",
      "Discount\n(AED)",
      "Net Excl. VAT\n(AED)",
      "VAT\n(AED)",
      "Total Incl. VAT\n(AED)",
      "Paid Amount\n(AED)",
      "Balance Due\n(AED)",
    ],
    1,
    Array(13).fill(AL_CENTER_WRAP),
    34
  );

  const invStart = 5;
  const invDataAligns = [
    AL_CENTER,
    AL_CENTER,
    AL_CENTER,
    AL_LEFT,
    AL_CENTER,
    AL_CENTER,
    AL_RIGHT,
    AL_RIGHT,
    AL_RIGHT,
    AL_RIGHT,
    AL_RIGHT,
    AL_RIGHT,
    AL_RIGHT,
  ];

  invoices.forEach((inv, idx) => {
    const r = invStart + idx;
    const isCancelled = inv.status === "cancelled";
    const fill = solidFill(idx % 2 === 0 ? WHITE : ZEBRA_BG);
    const statusLabel = formatStatus(inv.status);

    const rowValues: any[] = [
      inv.invoiceNumber,
      toExcelDate(toDubaiDateString(inv.date)),
      toExcelDate(toDubaiDateString(inv.dueDate)),
      resolveClientName(inv),
      clientCategory(inv),
      statusLabel,
      num(inv.subtotal),
      num(inv.discountAmount),
      { formula: `G${r}-H${r}` },
      num(inv.vatAmount),
      num(inv.totalAmount),
      num(inv.paidAmount),
      num(inv.balance),
    ];

    rowValues.forEach((val, ci) => {
      const cell = wsInv.getCell(r, ci + 1);
      cell.value = val;
      cell.fill = fill;
      cell.border = BORDER_CELL;
      cell.font = {
        name: FONT_NAME,
        size: 9.5,
        italic: isCancelled,
        color: { argb: isCancelled ? GRAY_FG : TEXT_DARK },
      };
      cell.alignment = invDataAligns[ci];
      if (ci === 1 || ci === 2) cell.numFmt = FMT_DATE;
      if (ci >= 6) cell.numFmt = FMT_AED;
    });
    styleStatusBadge(wsInv.getCell(r, 6), statusLabel);
    wsInv.getRow(r).height = 20;
  });

  if (invoices.length === 0) {
    wsInv.mergeCells(invStart, 1, invStart, 13);
    const empty = wsInv.getCell(invStart, 1);
    empty.value = `No invoices recorded for ${monthName} ${year}.`;
    empty.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: GRAY_FG } };
    empty.alignment = AL_CENTER;
    wsInv.getRow(invStart).height = 22;
  }

  const invEnd = invStart + Math.max(invoices.length, 1) - 1;
  const invTotRow = invEnd + 1;
  const activeCount = invoices.filter((i) => i.status !== "cancelled").length;
  wsInv.mergeCells(invTotRow, 1, invTotRow, 6);
  wsInv.getCell(invTotRow, 1).value = `TOTAL ACTIVE INVOICES (${activeCount} invoices)`;
  wsInv.getCell(invTotRow, 1).alignment = AL_RIGHT;
  for (let c = 1; c <= 13; c++) {
    const cc = wsInv.getCell(invTotRow, c);
    cc.fill = solidFill(TOTAL_BG);
    cc.border = BORDER_TOTAL;
    cc.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: NAVY } };
  }
  for (let c = 7; c <= 13; c++) {
    const cl = colLetter(c);
    const cell = wsInv.getCell(invTotRow, c);
    cell.value =
      invoices.length > 0
        ? { formula: `SUMIFS(${cl}${invStart}:${cl}${invEnd},$F$${invStart}:$F$${invEnd},"<>Cancelled")` }
        : 0;
    cell.numFmt = FMT_AED;
    cell.alignment = AL_RIGHT;
  }
  wsInv.getRow(invTotRow).height = 23;

  // Sales Summary by Client (Cols A..G) & by Status (Cols I..M)
  const sumRow = invTotRow + 2;
  writeSectionBar(wsInv, sumRow, 1, 7, "SALES SUMMARY BY CLIENT (ACTIVE INVOICES)");
  writeTableHeader(
    wsInv,
    sumRow + 1,
    ["Client / Candidate", "Category", "Invoices", "Net Excl. VAT", "VAT", "Total Incl. VAT", "Balance Due"],
    1,
    [AL_LEFT, AL_CENTER, AL_CENTER, AL_RIGHT, AL_RIGHT, AL_RIGHT, AL_RIGHT],
    26
  );

  const clientAgg = new Map<string, { cat: string; total: number }>();
  for (const inv of invoices) {
    if (inv.status === "cancelled") continue;
    const nm = resolveClientName(inv);
    const prev = clientAgg.get(nm) || { cat: clientCategory(inv), total: 0 };
    prev.total += num(inv.totalAmount);
    clientAgg.set(nm, prev);
  }
  const sortedClients = Array.from(clientAgg.entries()).sort((a, b) => b[1].total - a[1].total);
  const csStart = sumRow + 2;
  sortedClients.forEach(([cname, meta], idx) => {
    const r = csStart + idx;
    const fill = solidFill(idx % 2 === 0 ? WHITE : ZEBRA_BG);
    const vals: any[] = [
      cname,
      meta.cat,
      { formula: `COUNTIFS($D$${invStart}:$D$${invEnd},A${r},$F$${invStart}:$F$${invEnd},"<>Cancelled")` },
      { formula: `SUMIFS($I$${invStart}:$I$${invEnd},$D$${invStart}:$D$${invEnd},A${r},$F$${invStart}:$F$${invEnd},"<>Cancelled")` },
      { formula: `SUMIFS($J$${invStart}:$J$${invEnd},$D$${invStart}:$D$${invEnd},A${r},$F$${invStart}:$F$${invEnd},"<>Cancelled")` },
      { formula: `SUMIFS($K$${invStart}:$K$${invEnd},$D$${invStart}:$D$${invEnd},A${r},$F$${invStart}:$F$${invEnd},"<>Cancelled")` },
      { formula: `SUMIFS($M$${invStart}:$M$${invEnd},$D$${invStart}:$D$${invEnd},A${r},$F$${invStart}:$F$${invEnd},"<>Cancelled")` },
    ];
    vals.forEach((v, ci) => {
      const cc = wsInv.getCell(r, ci + 1);
      cc.value = v;
      cc.fill = fill;
      cc.border = BORDER_CELL;
      cc.font = { name: FONT_NAME, size: 9.5, color: { argb: TEXT_DARK } };
      cc.alignment = [AL_LEFT, AL_CENTER, AL_CENTER, AL_RIGHT, AL_RIGHT, AL_RIGHT, AL_RIGHT][ci];
      if (ci === 2) cc.numFmt = FMT_INT;
      if (ci >= 3) cc.numFmt = FMT_AED;
    });
    wsInv.getRow(r).height = 19;
  });
  const csEnd = csStart + Math.max(sortedClients.length, 1) - 1;
  const csTot = csEnd + 1;
  wsInv.mergeCells(csTot, 1, csTot, 2);
  wsInv.getCell(csTot, 1).value = "TOTAL";
  wsInv.getCell(csTot, 1).alignment = AL_RIGHT;
  for (let c = 1; c <= 7; c++) {
    const cc = wsInv.getCell(csTot, c);
    cc.fill = solidFill(TOTAL_BG);
    cc.border = BORDER_TOTAL;
    cc.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: NAVY } };
  }
  for (let c = 3; c <= 7; c++) {
    const cl = colLetter(c);
    const cc = wsInv.getCell(csTot, c);
    cc.value = sortedClients.length > 0 ? { formula: `SUM(${cl}${csStart}:${cl}${csEnd})` } : 0;
    cc.numFmt = c === 3 ? FMT_INT : FMT_AED;
    cc.alignment = c === 3 ? AL_CENTER : AL_RIGHT;
  }

  writeSectionBar(wsInv, sumRow, 9, 13, "SALES BY INVOICE STATUS");
  writeTableHeader(
    wsInv,
    sumRow + 1,
    ["Status", "Invoices", "Total Incl. VAT", "Paid Amount", "Balance Due"],
    9,
    [AL_LEFT, AL_CENTER, AL_RIGHT, AL_RIGHT, AL_RIGHT],
    26
  );
  const statuses = ["Paid", "Partially Paid", "Issued", "Draft"];
  statuses.forEach((sl, idx) => {
    const r = sumRow + 2 + idx;
    const fill = solidFill(idx % 2 === 0 ? WHITE : ZEBRA_BG);
    const vals: any[] = [
      sl,
      invoices.length > 0 ? { formula: `COUNTIF($F$${invStart}:$F$${invEnd},I${r})` } : 0,
      invoices.length > 0 ? { formula: `SUMIF($F$${invStart}:$F$${invEnd},I${r},$K$${invStart}:$K$${invEnd})` } : 0,
      invoices.length > 0 ? { formula: `SUMIF($F$${invStart}:$F$${invEnd},I${r},$L$${invStart}:$L$${invEnd})` } : 0,
      invoices.length > 0 ? { formula: `SUMIF($F$${invStart}:$F$${invEnd},I${r},$M$${invStart}:$M$${invEnd})` } : 0,
    ];
    vals.forEach((v, off) => {
      const cc = wsInv.getCell(r, 9 + off);
      cc.value = v;
      cc.fill = fill;
      cc.border = BORDER_CELL;
      cc.font = { name: FONT_NAME, size: 9.5, color: { argb: TEXT_DARK } };
      cc.alignment = [AL_LEFT, AL_CENTER, AL_RIGHT, AL_RIGHT, AL_RIGHT][off];
      if (off === 1) cc.numFmt = FMT_INT;
      if (off >= 2) cc.numFmt = FMT_AED;
    });
    styleStatusBadge(wsInv.getCell(r, 9), sl);
  });
  const sbTot = sumRow + 6;
  wsInv.getCell(sbTot, 9).value = "TOTAL";
  wsInv.getCell(sbTot, 9).alignment = AL_RIGHT;
  for (let off = 0; off < 5; off++) {
    const cc = wsInv.getCell(sbTot, 9 + off);
    cc.fill = solidFill(TOTAL_BG);
    cc.border = BORDER_TOTAL;
    cc.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: NAVY } };
    if (off >= 1) {
      const cl = colLetter(9 + off);
      cc.value = { formula: `SUM(${cl}${sumRow + 2}:${cl}${sumRow + 5})` };
      cc.numFmt = off === 1 ? FMT_INT : FMT_AED;
      cc.alignment = off === 1 ? AL_CENTER : AL_RIGHT;
    }
  }

  wsInv.autoFilter = `A4:M${invEnd}`;
  setColumnWidths(wsInv, [15.5, 16.5, 15.0, 38.0, 14.5, 15.5, 16.5, 16.0, 18.0, 15.0, 19.0, 17.5, 17.5]);
  applyPrintSetup(wsInv, "1:4");

  // ═══════════════════════════════════════════════════════════════════════════
  // SHEET 2: EXPENSES & SALARY
  // ═══════════════════════════════════════════════════════════════════════════
  const wsExp = workbook.addWorksheet("Expenses & Salary", {
    properties: { tabColor: { argb: "FFC53030" } },
  });
  writeBanner(
    wsExp,
    14,
    `EXPENSES & SALARY (PAYROLL) — ${monthName.toUpperCase()} ${year}`,
    `Clear separation of (1) Payroll Earned FOR ${monthName} ${year}, (2) Non-Salary Operating Expenses, and (3) Actual Salary Cash Paid in ${monthName} ${year} — Zero Double-Counting`
  );

  // Table 1: Payroll earned FOR this month
  const prSec = 4;
  writeSectionBar(wsExp, prSec, 1, 14, `1. PAYROLL / SALARY EARNED FOR ${monthName.toUpperCase()} ${year} (ACCRUAL / P&L BASIS)`);
  const prAlign = [
    AL_CENTER, AL_LEFT, AL_CENTER, AL_RIGHT, AL_RIGHT,
    AL_RIGHT, AL_RIGHT, AL_RIGHT, AL_RIGHT,
    AL_RIGHT, AL_RIGHT, AL_CENTER, AL_CENTER, AL_LEFT_WRAP,
  ];
  writeTableHeader(
    wsExp,
    prSec + 1,
    [
      "Payroll #",
      "Employee",
      "Salary For",
      "Basic Salary\n(AED)",
      "Housing\n(AED)",
      "Transport\n(AED)",
      "Food\n(AED)",
      "OT / Bonus /\nOther (AED)",
      "Gross Salary\n(AED)",
      "Deductions\n(AED)",
      "Net Salary\n(AED)",
      "Status",
      "Payment Date",
      "Notes",
    ],
    1,
    prAlign,
    30
  );

  const prStart = prSec + 2;
  payrolls.forEach((p, idx) => {
    const r = prStart + idx;
    const varEarn = num(p.overtime) + num(p.bonus) + num(p.commission) + num(p.reimbursement) + num(p.otherEarnings);
    const stLbl = formatStatus(p.status);
    const fill = solidFill(idx % 2 === 0 ? WHITE : ZEBRA_BG);
    const vals: any[] = [
      p.payrollNumber || "-",
      p.userName || "-",
      `${MONTH_NAMES[p.month - 1]} ${p.year}`,
      num(p.basicSalary),
      num(p.housingAllowance),
      num(p.transportAllowance),
      num(p.foodAllowance),
      varEarn,
      { formula: `SUM(D${r}:H${r})` },
      num(p.totalDeduction),
      { formula: `I${r}-J${r}` },
      stLbl,
      toExcelDate(toDubaiDateString(p.paymentDate)),
      p.notes || "",
    ];
    vals.forEach((v, ci) => {
      const cc = wsExp.getCell(r, ci + 1);
      cc.value = v;
      cc.fill = fill;
      cc.border = BORDER_CELL;
      cc.font = { name: FONT_NAME, size: 9.5, color: { argb: TEXT_DARK } };
      cc.alignment = prAlign[ci];
      if (ci >= 3 && ci <= 10) cc.numFmt = FMT_AED;
      if (ci === 12 && p.paymentDate) cc.numFmt = FMT_DATE;
    });
    styleStatusBadge(wsExp.getCell(r, 12), stLbl);
    wsExp.getRow(r).height = 20;
  });

  if (payrolls.length === 0) {
    wsExp.mergeCells(prStart, 1, prStart, 14);
    const empty = wsExp.getCell(prStart, 1);
    empty.value = `No payroll records generated for ${monthName} ${year}.`;
    empty.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: GRAY_FG } };
    empty.alignment = AL_CENTER;
    wsExp.getRow(prStart).height = 20;
  }

  const prEnd = prStart + Math.max(payrolls.length, 1) - 1;
  const prTot = prEnd + 1;
  wsExp.mergeCells(prTot, 1, prTot, 3);
  wsExp.getCell(prTot, 1).value = `TOTAL PAYROLL FOR ${monthName.toUpperCase()} ${year} (${payrolls.length} staff)`;
  wsExp.getCell(prTot, 1).alignment = AL_RIGHT;
  for (let c = 1; c <= 14; c++) {
    const cc = wsExp.getCell(prTot, c);
    cc.fill = solidFill(TOTAL_BG);
    cc.border = BORDER_TOTAL;
    cc.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: NAVY } };
  }
  for (let c = 4; c <= 11; c++) {
    const cl = colLetter(c);
    const cc = wsExp.getCell(prTot, c);
    cc.value = payrolls.length > 0 ? { formula: `SUM(${cl}${prStart}:${cl}${prEnd})` } : 0;
    cc.numFmt = FMT_AED;
    cc.alignment = AL_RIGHT;
  }
  wsExp.getRow(prTot).height = 22;

  // Table 2: Non-salary Operating Expenses
  const opSec = prTot + 2;
  writeSectionBar(wsExp, opSec, 1, 10, `2. OPERATING EXPENSES (NON-SALARY) DATED IN ${monthName.toUpperCase()} ${year}`);
  const opAlign = [
    AL_CENTER, AL_CENTER, AL_LEFT_WRAP, AL_CENTER,
    AL_CENTER, AL_CENTER, AL_RIGHT, AL_CENTER,
    AL_CENTER, AL_CENTER,
  ];
  writeTableHeader(
    wsExp,
    opSec + 1,
    [
      "Date",
      "Category",
      "Description",
      "Payment Method",
      "Paid By",
      "Status",
      "Amount\n(AED)",
      "In Paid OpEx?",
      "Returned Date",
      "Receipt / Proof Link",
    ],
    1,
    opAlign,
    28
  );

  const opStart = opSec + 2;
  opexExpenses.forEach((e, idx) => {
    const r = opStart + idx;
    const { text: descClean, url } = splitDescAndUrl(e.description);
    const stLbl = formatStatus(e.status || "paid");
    const isPaid = stLbl.toLowerCase() === "paid";
    const paidBy =
      (e.paidByType || "company") === "company"
        ? "Company"
        : `Employee (${e.paidByName || ""})`;
    const fill = solidFill(idx % 2 === 0 ? WHITE : ZEBRA_BG);

    const vals: any[] = [
      toExcelDate(toDubaiDateString(e.date)),
      e.category?.name || "Other",
      descClean,
      formatMethod(e.paymentMethod),
      paidBy,
      stLbl,
      num(e.amount),
      { formula: `IF(F${r}="Paid","Yes","No")` },
      e.returnedAt ? toExcelDate(toDubaiDateString(e.returnedAt)) : "-",
      url ? { text: "Open Receipt", hyperlink: url } : "-",
    ];
    vals.forEach((v, ci) => {
      const cc = wsExp.getCell(r, ci + 1);
      cc.value = v;
      cc.fill = fill;
      cc.border = BORDER_CELL;
      cc.font = {
        name: FONT_NAME,
        size: 9.5,
        italic: !isPaid,
        color: { argb: isPaid ? TEXT_DARK : GRAY_FG },
      };
      cc.alignment = opAlign[ci];
      if (ci === 0 || (ci === 8 && e.returnedAt)) cc.numFmt = FMT_DATE;
      if (ci === 6) cc.numFmt = FMT_AED;
      if (ci === 9 && url) {
        cc.font = { name: FONT_NAME, size: 9, color: { argb: LINK_FG }, underline: true };
      }
    });
    styleStatusBadge(wsExp.getCell(r, 6), stLbl);
    wsExp.getRow(r).height = descClean.length > 42 ? 30 : 21;
  });

  if (opexExpenses.length === 0) {
    wsExp.mergeCells(opStart, 1, opStart, 10);
    const empty = wsExp.getCell(opStart, 1);
    empty.value = "No non-salary operating expenses recorded in this month.";
    empty.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: GRAY_FG } };
    empty.alignment = AL_CENTER;
    wsExp.getRow(opStart).height = 20;
  }

  const opEnd = opStart + Math.max(opexExpenses.length, 1) - 1;
  const opTot = opEnd + 1;
  wsExp.mergeCells(opTot, 1, opTot, 6);
  wsExp.getCell(opTot, 1).value = "TOTAL PAID NON-SALARY OPERATING EXPENSES";
  wsExp.getCell(opTot, 1).alignment = AL_RIGHT;
  for (let c = 1; c <= 10; c++) {
    const cc = wsExp.getCell(opTot, c);
    cc.fill = solidFill(TOTAL_BG);
    cc.border = BORDER_TOTAL;
    cc.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: NAVY } };
  }
  const opTotCell = wsExp.getCell(opTot, 7);
  opTotCell.value =
    opexExpenses.length > 0
      ? { formula: `SUMIFS(G${opStart}:G${opEnd},F${opStart}:F${opEnd},"Paid")` }
      : 0;
  opTotCell.numFmt = FMT_AED;
  opTotCell.alignment = AL_RIGHT;
  wsExp.getRow(opTot).height = 22;

  // OpEx by Category (Cols 12..14)
  writeSectionBar(wsExp, opSec, 12, 14, "OPEX BY CATEGORY (PAID)");
  writeTableHeader(wsExp, opSec + 1, ["Category", "Count", "Paid (AED)"], 12, [AL_LEFT, AL_CENTER, AL_RIGHT], 28);
  const cats = Array.from(new Set(opexExpenses.map((e) => e.category?.name || "Other"))).sort();
  const catStart = opSec + 2;
  cats.forEach((cat, idx) => {
    const r = catStart + idx;
    const fill = solidFill(idx % 2 === 0 ? WHITE : ZEBRA_BG);
    const vals: any[] = [
      cat,
      { formula: `COUNTIFS($B$${opStart}:$B$${opEnd},L${r},$F$${opStart}:$F$${opEnd},"Paid")` },
      { formula: `SUMIFS($G$${opStart}:$G$${opEnd},$B$${opStart}:$B$${opEnd},L${r},$F$${opStart}:$F$${opEnd},"Paid")` },
    ];
    vals.forEach((v, off) => {
      const cc = wsExp.getCell(r, 12 + off);
      cc.value = v;
      cc.fill = fill;
      cc.border = BORDER_CELL;
      cc.font = { name: FONT_NAME, size: 9.5, color: { argb: TEXT_DARK } };
      cc.alignment = [AL_LEFT, AL_CENTER, AL_RIGHT][off];
      if (off === 1) cc.numFmt = FMT_INT;
      if (off === 2) cc.numFmt = FMT_AED;
    });
  });
  const catEnd = catStart + Math.max(cats.length, 1) - 1;
  const catTot = catEnd + 1;
  wsExp.getCell(catTot, 12).value = "TOTAL";
  wsExp.getCell(catTot, 12).alignment = AL_RIGHT;
  for (let off = 0; off < 3; off++) {
    const cc = wsExp.getCell(catTot, 12 + off);
    cc.fill = solidFill(TOTAL_BG);
    cc.border = BORDER_TOTAL;
    cc.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: NAVY } };
  }
  const cCnt = wsExp.getCell(catTot, 13);
  cCnt.value = cats.length > 0 ? { formula: `SUM(M${catStart}:M${catEnd})` } : 0;
  cCnt.numFmt = FMT_INT;
  cCnt.alignment = AL_CENTER;
  const cSum = wsExp.getCell(catTot, 14);
  cSum.value = cats.length > 0 ? { formula: `SUM(N${catStart}:N${catEnd})` } : 0;
  cSum.numFmt = FMT_AED;
  cSum.alignment = AL_RIGHT;

  // Table 3: Salary Cash Disbursements Paid in Month
  const spSec = Math.max(opTot, catTot) + 2;
  writeSectionBar(
    wsExp,
    spSec,
    1,
    10,
    `3. SALARY CASH DISBURSEMENTS PAID IN ${monthName.toUpperCase()} ${year} (CASH-FLOW BASIS — FROM EXPENSE LEDGER)`
  );
  const spAlign = [
    AL_CENTER, AL_CENTER, AL_LEFT, AL_CENTER,
    AL_CENTER, AL_CENTER, AL_CENTER,
    AL_RIGHT, AL_LEFT, AL_CENTER,
  ];
  writeTableHeader(
    wsExp,
    spSec + 1,
    [
      "Date Paid",
      "Payroll #",
      "Employee",
      "Payroll For",
      "Timing vs Report Month",
      "Payment Method",
      "Status",
      "Amount Paid\n(AED)",
      "Ledger Description",
      "Source",
    ],
    1,
    spAlign,
    28
  );

  const spStart = spSec + 2;
  salaryPaidExpenses.forEach((e, idx) => {
    const r = spStart + idx;
    const pr = e.payrollRecord;
    const pFor = pr ? `${MONTH_NAMES[pr.month - 1]} ${pr.year}` : "-";
    let timing = "-";
    if (pr) {
      const pYm = `${pr.year}-${String(pr.month).padStart(2, "0")}`;
      timing = pYm === ym ? "Current Month" : pYm < ym ? "Prior Month Salary" : "Advance (Next Month)";
    }
    const stLbl = formatStatus(e.status || "paid");
    const fill = solidFill(idx % 2 === 0 ? WHITE : ZEBRA_BG);

    const vals: any[] = [
      toExcelDate(toDubaiDateString(e.date)),
      pr?.payrollNumber || "-",
      pr?.userName || "-",
      pFor,
      timing,
      formatMethod(e.paymentMethod),
      stLbl,
      num(e.amount),
      e.description || "",
      "Payroll Link",
    ];
    vals.forEach((v, ci) => {
      const cc = wsExp.getCell(r, ci + 1);
      cc.value = v;
      cc.fill = fill;
      cc.border = BORDER_CELL;
      cc.font = { name: FONT_NAME, size: 9.5, color: { argb: TEXT_DARK } };
      cc.alignment = spAlign[ci];
      if (ci === 0) cc.numFmt = FMT_DATE;
      if (ci === 7) cc.numFmt = FMT_AED;
    });
    styleStatusBadge(wsExp.getCell(r, 7), stLbl);
    if (timing === "Advance (Next Month)") {
      wsExp.getCell(r, 5).fill = solidFill(AMBER_BG);
      wsExp.getCell(r, 5).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: AMBER_FG } };
    } else if (timing === "Prior Month Salary") {
      wsExp.getCell(r, 5).fill = solidFill(LIGHT_BLUE);
      wsExp.getCell(r, 5).font = { name: FONT_NAME, size: 9, bold: true, color: { argb: BLUE } };
    }
    wsExp.getRow(r).height = 20;
  });

  if (salaryPaidExpenses.length === 0) {
    wsExp.mergeCells(spStart, 1, spStart, 10);
    const empty = wsExp.getCell(spStart, 1);
    empty.value = "No salary cash disbursements dated in this month.";
    empty.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: GRAY_FG } };
    empty.alignment = AL_CENTER;
    wsExp.getRow(spStart).height = 20;
  }

  const spEnd = spStart + Math.max(salaryPaidExpenses.length, 1) - 1;
  const spTot = spEnd + 1;
  wsExp.mergeCells(spTot, 1, spTot, 7);
  wsExp.getCell(spTot, 1).value = `TOTAL SALARY CASH PAID IN ${monthName.toUpperCase()} ${year} (${salaryPaidExpenses.length} payments)`;
  wsExp.getCell(spTot, 1).alignment = AL_RIGHT;
  for (let c = 1; c <= 10; c++) {
    const cc = wsExp.getCell(spTot, c);
    cc.fill = solidFill(TOTAL_BG);
    cc.border = BORDER_TOTAL;
    cc.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: NAVY } };
  }
  const spTotCell = wsExp.getCell(spTot, 8);
  spTotCell.value =
    salaryPaidExpenses.length > 0
      ? { formula: `SUMIFS(H${spStart}:H${spEnd},G${spStart}:G${spEnd},"Paid")` }
      : 0;
  spTotCell.numFmt = FMT_AED;
  spTotCell.alignment = AL_RIGHT;
  wsExp.getRow(spTot).height = 22;

  const combRow = spTot + 1;
  wsExp.mergeCells(combRow, 1, combRow, 7);
  wsExp.getCell(combRow, 1).value = `RECONCILIATION: TOTAL PAID EXPENSES IN ${monthName.toUpperCase()} ${year} (Table 2 OpEx + Table 3 Salaries Paid)`;
  wsExp.getCell(combRow, 1).alignment = AL_RIGHT;
  for (let c = 1; c <= 10; c++) {
    const cc = wsExp.getCell(combRow, c);
    cc.fill = solidFill(LIGHT_BLUE);
    cc.border = BORDER_SUBTOTAL;
    cc.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: NAVY } };
  }
  const combCell = wsExp.getCell(combRow, 8);
  combCell.value = { formula: `G${opTot}+H${spTot}` };
  combCell.numFmt = FMT_AED;
  combCell.alignment = AL_RIGHT;
  wsExp.getRow(combRow).height = 22;

  // Table 4: Petty Cash Top-Ups (Informational)
  const pcSec = combRow + 2;
  writeSectionBar(
    wsExp,
    pcSec,
    1,
    6,
    `4. PETTY CASH TOP-UPS / TRANSFERS IN ${monthName.toUpperCase()} ${year} (INFORMATIONAL — NOT AN EXPENSE)`
  );
  writeTableHeader(
    wsExp,
    pcSec + 1,
    ["Date", "Source / Type", "Amount (AED)", "Notes", "Proof Link", "Created By"],
    1,
    [AL_CENTER, AL_CENTER, AL_RIGHT, AL_LEFT_WRAP, AL_CENTER, AL_LEFT],
    26
  );
  const pcStart = pcSec + 2;
  pettyCash.forEach((pc, idx) => {
    const r = pcStart + idx;
    const { text: nClean, url } = splitDescAndUrl(pc.notes);
    const fill = solidFill(idx % 2 === 0 ? WHITE : ZEBRA_BG);
    const vals: any[] = [
      toExcelDate(toDubaiDateString(pc.date)),
      formatMethod(pc.source),
      num(pc.amount),
      pc.notes ? nClean || "-" : "-",
      url ? { text: "Open Proof", hyperlink: url } : "-",
      pc.createdByName || "-",
    ];
    vals.forEach((v, ci) => {
      const cc = wsExp.getCell(r, ci + 1);
      cc.value = v;
      cc.fill = fill;
      cc.border = BORDER_CELL;
      cc.font = { name: FONT_NAME, size: 9.5, color: { argb: TEXT_DARK } };
      cc.alignment = [AL_CENTER, AL_CENTER, AL_RIGHT, AL_LEFT_WRAP, AL_CENTER, AL_LEFT][ci];
      if (ci === 0) cc.numFmt = FMT_DATE;
      if (ci === 2) cc.numFmt = FMT_AED;
      if (ci === 4 && url) {
        cc.font = { name: FONT_NAME, size: 9, color: { argb: LINK_FG }, underline: true };
      }
    });
    wsExp.getRow(r).height = 19;
  });
  if (pettyCash.length === 0) {
    wsExp.mergeCells(pcStart, 1, pcStart, 6);
    const empty = wsExp.getCell(pcStart, 1);
    empty.value = "No petty cash top-ups recorded in this month.";
    empty.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: GRAY_FG } };
    empty.alignment = AL_CENTER;
    wsExp.getRow(pcStart).height = 19;
  }
  const pcEnd = pcStart + Math.max(pettyCash.length, 1) - 1;
  const pcTot = pcEnd + 1;
  wsExp.mergeCells(pcTot, 1, pcTot, 2);
  wsExp.getCell(pcTot, 1).value = "TOTAL TOP-UPS / TRANSFERS";
  wsExp.getCell(pcTot, 1).alignment = AL_RIGHT;
  for (let c = 1; c <= 6; c++) {
    const cc = wsExp.getCell(pcTot, c);
    cc.fill = solidFill(TOTAL_BG);
    cc.border = BORDER_TOTAL;
    cc.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: NAVY } };
  }
  const pcTotCell = wsExp.getCell(pcTot, 3);
  pcTotCell.value = pettyCash.length > 0 ? { formula: `SUM(C${pcStart}:C${pcEnd})` } : 0;
  pcTotCell.numFmt = FMT_AED;
  pcTotCell.alignment = AL_RIGHT;

  setColumnWidths(wsExp, [15.0, 22.0, 34.0, 16.0, 22.0, 15.0, 14.0, 15.0, 34.0, 17.0, 14.0, 16.0, 13.0, 24.0]);
  applyPrintSetup(wsExp);

  // ═══════════════════════════════════════════════════════════════════════════
  // SHEET 3: VENDOR BILLS & COGS
  // ═══════════════════════════════════════════════════════════════════════════
  const wsVb = workbook.addWorksheet("Vendor Bills & COGS", {
    properties: { tabColor: { argb: "FFB7791F" } },
  });
  writeBanner(
    wsVb,
    11,
    `VENDOR BILLS & PAYMENTS — ${monthName.toUpperCase()} ${year}`,
    `Awarding body vendor bills and completed vendor payments dated ${startStr} to ${endStr} (UAE Time)  |  Currency: AED`
  );

  const vbSec = 4;
  writeSectionBar(wsVb, vbSec, 1, 11, `1. VENDOR BILLS DATED IN ${monthName.toUpperCase()} ${year} (ACCRUAL COGS)`);
  const vbAlign = [
    AL_CENTER, AL_CENTER, AL_CENTER, AL_LEFT, AL_CENTER,
    AL_RIGHT, AL_RIGHT, AL_RIGHT,
    AL_RIGHT, AL_RIGHT, AL_CENTER,
  ];
  writeTableHeader(
    wsVb,
    vbSec + 1,
    [
      "Bill #",
      "Bill Date",
      "Due Date",
      "Vendor / Awarding Body",
      "Status",
      "Subtotal Excl. VAT\n(AED)",
      "Input VAT\n(AED)",
      "Total Incl. VAT\n(AED)",
      "Paid\n(AED)",
      "Balance\n(AED)",
      "Invoice / Proof",
    ],
    1,
    vbAlign,
    30
  );

  const vbStart = vbSec + 2;
  vendorBills.forEach((b, idx) => {
    const r = vbStart + idx;
    const isCan = b.status === "CANCELLED";
    const stLbl = formatStatus(b.status);
    const { text: nClean, url } = splitDescAndUrl(b.notes);
    let label = "-";
    if (b.billingPeriodStart && b.billingPeriodEnd) {
      const pTxt = `${toDubaiDateString(b.billingPeriodStart)} to ${toDubaiDateString(b.billingPeriodEnd)}`;
      label = url ? `Open Invoice (${pTxt})` : pTxt;
    } else if (url) {
      label = "Open Invoice";
    } else if (isCan) {
      label = "Cancelled (excl.)";
    } else if (nClean) {
      label = nClean;
    }

    const fill = solidFill(idx % 2 === 0 ? WHITE : ZEBRA_BG);
    const vals: any[] = [
      b.billNumber,
      toExcelDate(toDubaiDateString(b.date)),
      toExcelDate(toDubaiDateString(b.dueDate)),
      b.vendorName || b.awardingBody?.name || "-",
      stLbl,
      num(b.subtotal),
      num(b.vatAmount),
      num(b.totalAmount),
      num(b.paidAmount),
      num(b.balance),
      url ? { text: label, hyperlink: url } : label,
    ];
    vals.forEach((v, ci) => {
      const cc = wsVb.getCell(r, ci + 1);
      cc.value = v;
      cc.fill = fill;
      cc.border = BORDER_CELL;
      cc.font = {
        name: FONT_NAME,
        size: 9.5,
        italic: isCan,
        color: { argb: isCan ? GRAY_FG : TEXT_DARK },
      };
      cc.alignment = vbAlign[ci];
      if (ci === 1 || ci === 2) cc.numFmt = FMT_DATE;
      if (ci >= 5 && ci <= 9) cc.numFmt = FMT_AED;
      if (ci === 10 && url) {
        cc.font = { name: FONT_NAME, size: 9, color: { argb: LINK_FG }, underline: true };
      }
    });
    styleStatusBadge(wsVb.getCell(r, 5), stLbl);
    wsVb.getRow(r).height = 21;
  });

  if (vendorBills.length === 0) {
    wsVb.mergeCells(vbStart, 1, vbStart, 11);
    const empty = wsVb.getCell(vbStart, 1);
    empty.value = "No vendor bills dated in this month.";
    empty.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: GRAY_FG } };
    empty.alignment = AL_CENTER;
    wsVb.getRow(vbStart).height = 20;
  }

  const vbEnd = vbStart + Math.max(vendorBills.length, 1) - 1;
  const vbTot = vbEnd + 1;
  wsVb.mergeCells(vbTot, 1, vbTot, 5);
  wsVb.getCell(vbTot, 1).value = "TOTAL ACTIVE VENDOR BILLS (EXCL. CANCELLED)";
  wsVb.getCell(vbTot, 1).alignment = AL_RIGHT;
  for (let c = 1; c <= 11; c++) {
    const cc = wsVb.getCell(vbTot, c);
    cc.fill = solidFill(TOTAL_BG);
    cc.border = BORDER_TOTAL;
    cc.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: NAVY } };
  }
  for (let c = 6; c <= 10; c++) {
    const cl = colLetter(c);
    const cc = wsVb.getCell(vbTot, c);
    cc.value =
      vendorBills.length > 0
        ? { formula: `SUMIFS(${cl}${vbStart}:${cl}${vbEnd},$E$${vbStart}:$E$${vbEnd},"<>Cancelled")` }
        : 0;
    cc.numFmt = FMT_AED;
    cc.alignment = AL_RIGHT;
  }
  wsVb.getRow(vbTot).height = 22;

  // Table 2: Vendor Payments Dated in Month
  const vpSec = vbTot + 2;
  writeSectionBar(wsVb, vpSec, 1, 9, `2. VENDOR PAYMENTS DATED IN ${monthName.toUpperCase()} ${year} (CASH-FLOW BASIS)`);
  const vpAlign = [
    AL_CENTER, AL_CENTER, AL_CENTER, AL_LEFT, AL_CENTER,
    AL_CENTER, AL_CENTER, AL_RIGHT, AL_RIGHT,
  ];
  writeTableHeader(
    wsVb,
    vpSec + 1,
    [
      "Payment #",
      "Payment Date",
      "Bill #",
      "Vendor",
      "Method",
      "Reference #",
      "Status",
      "Amount Paid\n(AED)",
      "Est. Input VAT\nPaid (AED)",
    ],
    1,
    vpAlign,
    30
  );

  const vpStart = vpSec + 2;
  vendorPayments.forEach((p, idx) => {
    const r = vpStart + idx;
    const isCan = p.status === "CANCELLED";
    const stLbl = formatStatus(p.status);
    const bTot = num(p.vendorBill?.totalAmount);
    const bVat = num(p.vendorBill?.vatAmount);
    const amt = num(p.amount);
    const paidVat = !isCan && bTot > 0 && bVat > 0 ? Math.round(amt * (bVat / bTot) * 100) / 100 : 0;
    const fill = solidFill(idx % 2 === 0 ? WHITE : ZEBRA_BG);

    const vals: any[] = [
      p.paymentNumber,
      toExcelDate(toDubaiDateString(p.paymentDate)),
      p.vendorBill?.billNumber || "-",
      p.vendorBill?.vendorName || "-",
      formatMethod(p.paymentMethod),
      p.referenceNo || "-",
      stLbl,
      amt,
      paidVat,
    ];
    vals.forEach((v, ci) => {
      const cc = wsVb.getCell(r, ci + 1);
      cc.value = v;
      cc.fill = fill;
      cc.border = BORDER_CELL;
      cc.font = {
        name: FONT_NAME,
        size: 9.5,
        italic: isCan,
        color: { argb: isCan ? GRAY_FG : TEXT_DARK },
      };
      cc.alignment = vpAlign[ci];
      if (ci === 1) cc.numFmt = FMT_DATE;
      if (ci === 7 || ci === 8) cc.numFmt = FMT_AED;
    });
    styleStatusBadge(wsVb.getCell(r, 7), stLbl);
    wsVb.getRow(r).height = 20;
  });

  if (vendorPayments.length === 0) {
    wsVb.mergeCells(vpStart, 1, vpStart, 9);
    const empty = wsVb.getCell(vpStart, 1);
    empty.value = "No vendor payments dated in this month.";
    empty.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: GRAY_FG } };
    empty.alignment = AL_CENTER;
    wsVb.getRow(vpStart).height = 20;
  }

  const vpEnd = vpStart + Math.max(vendorPayments.length, 1) - 1;
  const vpTot = vpEnd + 1;
  wsVb.mergeCells(vpTot, 1, vpTot, 7);
  wsVb.getCell(vpTot, 1).value = "TOTAL COMPLETED VENDOR PAYMENTS (EXCL. CANCELLED)";
  wsVb.getCell(vpTot, 1).alignment = AL_RIGHT;
  for (let c = 1; c <= 9; c++) {
    const cc = wsVb.getCell(vpTot, c);
    cc.fill = solidFill(TOTAL_BG);
    cc.border = BORDER_TOTAL;
    cc.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: NAVY } };
  }
  for (let c = 8; c <= 9; c++) {
    const cl = colLetter(c);
    const cc = wsVb.getCell(vpTot, c);
    cc.value =
      vendorPayments.length > 0
        ? { formula: `SUMIFS(${cl}${vpStart}:${cl}${vpEnd},$G$${vpStart}:$G$${vpEnd},"Completed")` }
        : 0;
    cc.numFmt = FMT_AED;
    cc.alignment = AL_RIGHT;
  }
  wsVb.getRow(vpTot).height = 22;

  setColumnWidths(wsVb, [14.0, 14.0, 14.0, 26.0, 16.0, 18.0, 14.5, 16.5, 15.0, 14.5, 32.0]);
  applyPrintSetup(wsVb);

  const rawBuffer = await workbook.xlsx.writeBuffer();
  const buffer = Buffer.from(rawBuffer as ArrayBuffer);
  const filename = `AccreditOS_Monthly_Report_${year}-${monthPad}_${monthName}.xlsx`;
  return { buffer, filename };
}
