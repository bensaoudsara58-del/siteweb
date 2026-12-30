import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  CompanySettings,
  DateFormatOption,
  FinanceCategory,
  FinanceEntryType,
  FinanceTransaction,
} from '../types/index.ts';
import { formatDate } from './format.ts';
import { formatCurrencyExact } from './quotes.ts';

export const REVENUE_CATEGORIES: FinanceCategory[] = [
  'Prestations clients',
  'Abonnements & maintenance',
  'Affiliation & partenariats',
  'Autres revenus',
];

export const EXPENSE_CATEGORIES: FinanceCategory[] = [
  'Salaires & charges',
  'Outils & logiciels SaaS',
  'Publicité & marketing',
  'Sous-traitance & freelances',
  'Loyer & locaux',
  'Frais bancaires & assurances',
  'Déplacements & matériel',
  'Autres dépenses',
];

export const CATEGORY_COLORS: Record<FinanceCategory, string> = {
  'Prestations clients': '#2563EB',
  'Abonnements & maintenance': '#0EA5E9',
  'Affiliation & partenariats': '#10B981',
  'Autres revenus': '#60A5FA',
  'Salaires & charges': '#111827',
  'Outils & logiciels SaaS': '#2563EB',
  'Publicité & marketing': '#60A5FA',
  'Sous-traitance & freelances': '#0EA5E9',
  'Loyer & locaux': '#64748B',
  'Frais bancaires & assurances': '#94A3B8',
  'Déplacements & matériel': '#F59E0B',
  'Autres dépenses': '#EF4444',
};

export function getCategoriesForType(type: FinanceEntryType): FinanceCategory[] {
  return type === 'Revenu' ? REVENUE_CATEGORIES : EXPENSE_CATEGORIES;
}

export function getMonthKeyFromDate(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function getMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat('fr-FR', { month: 'short', year: '2-digit' })
    .format(d)
    .replace('.', '')
    .replace(/^./, (c) => c.toUpperCase());
}

export function getMonthLongLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' })
    .format(d)
    .replace(/^./, (c) => c.toUpperCase());
}

export function getRecentMonthKeys(count: number, endDate = new Date()): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(endDate.getFullYear(), endDate.getMonth() - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

export function getAnnualizedAmount(
  amount: number,
  recurrence: FinanceTransaction['recurrence'],
): number {
  switch (recurrence) {
    case 'Mensuel':
      return amount * 12;
    case 'Trimestriel':
      return amount * 4;
    case 'Annuel':
      return amount;
    case 'Ponctuel':
    default:
      return 0;
  }
}

export function getMonthlyEquivalent(
  amount: number,
  recurrence: FinanceTransaction['recurrence'],
): number {
  switch (recurrence) {
    case 'Mensuel':
      return amount;
    case 'Trimestriel':
      return amount / 3;
    case 'Annuel':
      return amount / 12;
    case 'Ponctuel':
    default:
      return 0;
  }
}

export interface UnifiedFinanceEntry {
  id: string;
  source: 'payment' | 'manual';
  type: FinanceEntryType;
  title: string;
  category: FinanceCategory;
  amount: number;
  date: string;
  method: FinanceTransaction['method'];
  status: FinanceTransaction['status'];
  recurrence: FinanceTransaction['recurrence'];
  vendorOrSource: string;
  reference: string;
  clientId?: string;
  invoiceId?: string;
  notes: string;
}

export function exportFinanceReportPdf(params: {
  company: CompanySettings;
  periodLabel: string;
  dateFormat: DateFormatOption;
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  marginPct: number;
  monthlyRows: Array<{
    label: string;
    revenue: number;
    expenses: number;
    profit: number;
    marginPct: number;
  }>;
  entries: UnifiedFinanceEntry[];
}): void {
  const {
    company,
    periodLabel,
    dateFormat,
    totalRevenue,
    totalExpenses,
    netProfit,
    marginPct,
    monthlyRows,
    entries,
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const margin = 14;
  const pdfMoney = (v: number) => formatCurrencyExact(v).replace(/\u202f|\u00a0/g, ' ');

  // Header
  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(`${company.name || 'Expert Digital'} — Bilan financier`, margin, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(191, 219, 254);
  doc.text(
    `Période : ${periodLabel}  ·  Généré le ${formatDate(new Date().toISOString().slice(0, 10), dateFormat)}`,
    margin,
    24,
  );

  // KPI Summary Boxes
  const kpiY = 42;
  const gap = 4;
  const boxW = (pageWidth - margin * 2 - gap * 3) / 4;
  const kpis = [
    { label: 'REVENUS RÉALISÉS', val: pdfMoney(totalRevenue), color: [16, 185, 129] as [number, number, number] },
    { label: 'DÉPENSES RÉALISÉES', val: pdfMoney(totalExpenses), color: [239, 68, 68] as [number, number, number] },
    {
      label: 'BÉNÉFICE NET',
      val: pdfMoney(netProfit),
      color: (netProfit >= 0 ? [37, 99, 235] : [239, 68, 68]) as [number, number, number],
    },
    {
      label: 'MARGE NETTE',
      val: `${marginPct.toFixed(1)} %`,
      color: (marginPct >= 0 ? [17, 24, 39] : [239, 68, 68]) as [number, number, number],
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, kpiY, boxW, 20, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 3.5, kpiY + 7);
    doc.setFontSize(10.5);
    doc.setTextColor(...kpi.color);
    doc.text(kpi.val, x + 3.5, kpiY + 15);
  });

  // Monthly P&L Table
  let y = kpiY + 30;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(17, 24, 39);
  doc.text('Compte de résultat mensuel', margin, y);

  autoTable(doc, {
    startY: y + 4,
    head: [['Mois', 'Revenus', 'Dépenses', 'Bénéfice net', 'Marge']],
    body: monthlyRows.map((row) => [
      row.label,
      pdfMoney(row.revenue),
      pdfMoney(row.expenses),
      pdfMoney(row.profit),
      `${row.marginPct.toFixed(1)} %`,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235], fontSize: 8.5 },
    styles: { fontSize: 8.5 },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
  });

  const lastY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  y = lastY + 10;

  if (y > 240) {
    doc.addPage();
    y = 20;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(17, 24, 39);
  doc.text(`Détail des écritures (${entries.length})`, margin, y);

  autoTable(doc, {
    startY: y + 4,
    head: [['Date', 'Type', 'Libellé', 'Catégorie', 'Tiers / Source', 'Statut', 'Montant']],
    body: entries.slice(0, 80).map((e) => [
      formatDate(e.date, dateFormat),
      e.type,
      e.title,
      e.category,
      e.vendorOrSource || '—',
      e.status,
      `${e.type === 'Revenu' ? '+' : '-'}${pdfMoney(e.amount)}`,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [17, 24, 39], fontSize: 7.5 },
    styles: { fontSize: 7.2, cellPadding: 2 },
    columnStyles: {
      6: { halign: 'right' },
    },
  });

  // Footer page numbers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`${company.name || 'Expert Digital'} · Rapport financier confidentiel`, margin, 290);
    doc.text(`Page ${i} / ${pageCount}`, pageWidth - margin, 290, { align: 'right' });
  }

  doc.save(`bilan-financier-expert-digital-${new Date().toISOString().slice(0, 10)}.pdf`);
}
