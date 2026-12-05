import { jsPDF } from "jspdf";
import { kinds, splitExpense, summaries, today, type Period } from "./model";

const number = new Intl.NumberFormat("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (cents: number) => number.format(cents / 100);
const ink = "#202b40";
const muted = "#53627a";
const green = "#08634b";
type Column = { label: string; width: number; numeric?: boolean; tone?: (value: string) => string };

export function createStatement(period: Period, workspace: string, currency: string, memberName: (id: string) => string) {
  const pdf = new jsPDF({ orientation: "landscape" });
  const margin = 13;
  const width = pdf.internal.pageSize.getWidth() - 2 * margin;
  const bottom = pdf.internal.pageSize.getHeight() - 15;
  const totals = summaries(period);
  const date = today();
  const unit = currency === "৳" ? "BDT" : currency;
  const expenses = totals.market + totals.individual + totals.shared;
  const balanceTone = (value: string) => value.startsWith("-") ? "#a12940" : value === "0.00" ? muted : green;
  let y = 0;

  function font(size: number, color = ink, bold = false) {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(color);
  }

  function page(continued = false) {
    if (continued) pdf.addPage();
    const height = continued ? 23 : 37;
    pdf.setFillColor(ink);
    pdf.rect(0, 0, width + 2 * margin, height, "F");
    pdf.setFillColor("#2ca883");
    pdf.rect(0, height - 1, width + 2 * margin, 1, "F");
    font(continued ? 14 : 20, "#ffffff", true);
    pdf.text(continued ? "MealMeter statement" : "MealMeter | Accounting statement", margin, continued ? 10 : 13, { maxWidth: width * 0.62 });
    font(9, "#e0e8f3");
    pdf.text(period.start + " to " + (period.end ?? date), margin + width, 10, { align: "right" });
    pdf.text("Generated " + date + " | Currency " + unit, margin + width, 16, { align: "right" });
    if (!continued) {
      pdf.text(period.end ? "CLOSED PERIOD" : "ACTIVE PERIOD", margin + width, 25, { align: "right" });
      const name: string[] = pdf.splitTextToSize(workspace + " | " + period.name, width * 0.62);
      pdf.text(name.slice(0, 3), margin, 22);
    }
    y = height + 8;
  }

  function table(title: string, columns: Column[], rows: string[][]) {
    const totalWidth = columns.reduce((sum, column) => sum + column.width, 0);
    const widths = columns.map(column => width * column.width / totalWidth);
    const body = rows.length ? rows : [["No entries"]];

    function wrap(values: string[], bold: boolean) {
      font(9, ink, bold);
      return columns.map((_, index) => pdf.splitTextToSize(values[index] ?? "", widths[index] - 5) as string[]);
    }

    function draw(cells: string[][], start: number, end: number, height: number, fill: string, values?: string[]) {
      pdf.setFillColor(fill);
      pdf.rect(margin, y, width, height, "F");
      let x = margin;
      cells.forEach((lines, index) => {
        const { numeric, tone } = columns[index];
        font(9, values ? tone?.(values[index] ?? "") ?? ink : "#ffffff", !values || !!tone);
        lines.slice(start, end).forEach((line, offset) => {
          pdf.text(line, numeric ? x + widths[index] - 2.5 : x + 2.5, y + 4.7 + offset * 4, { align: numeric ? "right" : "left" });
        });
        x += widths[index];
      });
      y += height;
    }

    const headers = wrap(columns.map(column => column.label), true);
    const headerHeight = 3 + Math.max(...headers.map(lines => lines.length)) * 4;
    function heading(continued = false) {
      font(12, green, true);
      pdf.text(title + (continued ? " (continued)" : ""), margin, y + 4);
      y += 8;
      draw(headers, 0, Infinity, headerHeight, ink);
    }

    const fullPageLines = Math.floor((bottom - 31 - 8 - headerHeight - 3) / 4);
    const firstRowLines = Math.min(fullPageLines, Math.max(1, ...wrap(body[0], false).map(lines => lines.length)));
    if (y + 8 + headerHeight + 3 + firstRowLines * 4 > bottom) page(true);
    heading();
    body.forEach((row, index) => {
      const cells = wrap(row, false);
      const count = Math.max(...cells.map(lines => lines.length), 1);
      const fill = index % 2 === 0 ? "#f2f6fa" : "#ffffff";
      if (count <= fullPageLines && y + 3 + count * 4 > bottom) {
        page(true);
        heading(true);
      }
      for (let start = 0; start < count;) {
        const lines = Math.min(count - start, Math.floor((bottom - y - 3) / 4));
        if (lines > 0) {
          draw(cells, start, start + lines, 3 + lines * 4, fill, row);
          start += lines;
        }
        if (start < count) {
          page(true);
          heading(true);
        }
      }
    });
    y += 9;
  }

  page();
  const cards = [
    ["Meals", number.format(totals.meals)], ["Market expenses", money(totals.market)],
    ["Meal rate", money(totals.rate)], ["Deposits & credits", money(totals.deposit)],
    ["Opening balance", money(totals.opening)], ["Mess balance", money(totals.balance)]
  ];
  const cardWidth = (width - 3 * (cards.length - 1)) / cards.length;
  cards.forEach(([label, value], index) => {
    const x = margin + index * (cardWidth + 3);
    pdf.setFillColor("#eaf5f1");
    pdf.roundedRect(x, y, cardWidth, 17, 2, 2, "F");
    font(9, muted);
    pdf.text(label, x + 3, y + 6);
    font(11, label === "Mess balance" ? balanceTone(value) : green, true);
    pdf.text(value, x + 3, y + 12.5, { maxWidth: cardWidth - 6 });
  });
  y += 25;
  pdf.setFillColor("#f2f6fa");
  pdf.roundedRect(margin, y, width, 20, 2, 2, "F");
  font(9, ink, true);
  pdf.text("Cash reconciliation", margin + 3, y + 6);
  font(9, muted);
  pdf.text("Opening " + money(totals.opening) + " + cash deposits " + money(totals.deposit - totals.shopperCredit) +
    " + shopper credits " + money(totals.shopperCredit) + " - expenses " + money(expenses) +
    " = balance " + money(totals.balance), margin + 3, y + 12);
  pdf.text("Expenses: market " + money(totals.market) + " | individual " + money(totals.individual) + " | shared " + money(totals.shared) +
    (totals.unallocatedMarket ? " | market amount awaiting meal allocation " + money(totals.unallocatedMarket) : ""), margin + 3, y + 17);
  y += 28;
  const numeric = (label: string, width = 23): Column => ({ label, width, numeric: true });
  table("Member balances", [{ label: "Member", width: 37 }, numeric("Meals", 15), numeric("Meal cost"),
    numeric("Individual"), numeric("Shared"), numeric("Total cost"), numeric("Deposits & credits", 29),
    numeric("Opening"), { ...numeric("Balance"), tone: balanceTone }], Object.entries(totals.people).map(([id, person]) => [
    memberName(id), money(person.meals), money(person.mealCost), money(person.individual), money(person.shared),
    money(person.cost), money(person.deposit), money(person.opening), money(person.balance)
  ]));

  const days = new Map<string, Map<string, number>>();
  const entries = [...period.entries].sort((a, b) => a.date.localeCompare(b.date));
  for (const row of entries) {
    if (row.kind !== "meal") continue;
    const day = days.get(row.date) ?? new Map<string, number>();
    for (const [id, meals] of Object.entries(row.meals)) {
      day.set(id, (day.get(id) ?? 0) + meals.reduce((sum, n) => sum + n, 0));
    }
    days.set(row.date, day);
  }
  const members = Object.keys(totals.people);
  for (let start = 0; start < Math.max(1, members.length); start += 9) {
    const group = members.slice(start, start + 9);
    const title = members.length > 9 ? "Daily meal matrix | Members " + (start + 1) + " to " + (start + group.length) : "Daily meal matrix";
    table(title, [{ label: "Date", width: 24 }, ...group.map(id => numeric(memberName(id), 20)), numeric("Day total", 20)],
      Array.from(days, ([date, day]) => [date, ...group.map(id => money(day.get(id) ?? 0)),
        money(Array.from(day.values()).reduce((sum, n) => sum + n, 0))]));
  }

  table("Deposit history", [
    { label: "Date", width: 24 }, { label: "Member", width: 50 },
    { label: "Description", width: 110 }, numeric("Cash amount", 26)
  ], entries.filter(row => row.kind === "deposit").map(row => [
    row.date, memberName(row.members[0]), row.note || "-", money(row.amount)
  ]));

  table("Expenditure ledger", [
    { label: "Date", width: 26 }, { label: "Category", width: 34 }, { label: "Description", width: 78 },
    { label: "Charges, shoppers & credits", width: 71 }, numeric("Amount", 26)
  ], entries.filter(row => row.kind !== "meal" && row.kind !== "deposit").map(row => {
    const people = row.kind === "shared" || (row.kind === "meal-cost" && row.credit)
      ? splitExpense(row.amount, row.members).map(share => memberName(share.id) + ": " + money(share.amount) + (row.credit ? " credit" : "")).join("\n")
      : row.members.map(memberName).join(", ");
    return [row.date, kinds[row.kind], row.note || "-", people || "Mess funds", money(row.amount)];
  }));

  table("Meal entry details", [
    { label: "Date", width: 26 }, { label: "Member", width: 46 }, numeric("Breakfast", 18),
    numeric("Lunch", 18), numeric("Dinner", 18), numeric("Total", 18), { label: "Description", width: 66 }
  ], entries.filter(row => row.kind === "meal").flatMap(row =>
    Object.entries(row.meals).map(([id, meals], index) => [
      row.date, memberName(id), ...meals.map(money), money(meals.reduce((sum, n) => sum + n, 0)), index === 0 ? row.note || "-" : ""
    ])
  ));

  const count = pdf.getNumberOfPages();
  for (let i = 1; i <= count; i++) {
    pdf.setPage(i);
    pdf.setDrawColor("#d8e0e8");
    pdf.line(margin, bottom + 3, margin + width, bottom + 3);
    font(8, muted);
    pdf.text("MealMeter | Accounting statement", margin, bottom + 8);
    pdf.text("Page " + i + " of " + count, margin + width, bottom + 8, { align: "right" });
  }
  return pdf;
}
