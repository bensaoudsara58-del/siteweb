import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Client,
  CompanySettings,
  DateFormatOption,
  Quote,
  QuoteLineItem,
} from '../types/index.ts';
import { formatDate } from './format.ts';

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function formatCurrencyExact(amount: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function computeLineTotalHt(item: Pick<QuoteLineItem, 'quantity' | 'unitPrice' | 'discountPct'>): number {
  const qty = Math.max(0, Number(item.quantity) || 0);
  const price = Math.max(0, Number(item.unitPrice) || 0);
  const disc = Math.min(100, Math.max(0, Number(item.discountPct) || 0));
  return round2(qty * price * (1 - disc / 100));
}

export function computeQuoteTotals(
  items: QuoteLineItem[],
  globalDiscountPct: number,
  vatRate: number,
): {
  subtotalHt: number;
  globalDiscountAmount: number;
  totalHt: number;
  vatAmount: number;
  totalTtc: number;
} {
  const subtotalHt = round2(items.reduce((sum, item) => sum + computeLineTotalHt(item), 0));
  const discPct = Math.min(100, Math.max(0, Number(globalDiscountPct) || 0));
  const globalDiscountAmount = round2(subtotalHt * (discPct / 100));
  const totalHt = round2(Math.max(0, subtotalHt - globalDiscountAmount));
  const vat = Math.max(0, Number(vatRate) || 0);
  const vatAmount = round2(totalHt * (vat / 100));
  const totalTtc = round2(totalHt + vatAmount);
  return { subtotalHt, globalDiscountAmount, totalHt, vatAmount, totalTtc };
}

export function generateNextQuoteNumber(existingQuotes: Quote[]): string {
  const year = new Date().getFullYear();
  const prefix = `DEV-${year}-`;
  let maxSeq = 0;
  for (const q of existingQuotes) {
    if (q.number.startsWith(prefix)) {
      const seq = parseInt(q.number.slice(prefix.length), 10);
      if (!Number.isNaN(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function exportQuoteToPdf(params: {
  quote: Quote;
  client?: Client;
  company: CompanySettings;
  dateFormat: DateFormatOption;
}): void {
  const { quote, client, company, dateFormat } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const margin = 14;

  // Format currency safe for jsPDF built-in Helvetica (replace narrow no-break spaces)
  const pdfMoney = (val: number) =>
    formatCurrencyExact(val).replace(/\u202f|\u00a0/g, ' ');

  // Top dark navy header band
  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 40, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(company.name || 'Expert Digital', margin, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  const companyLine1 = [company.address].filter(Boolean).join('');
  const companyLine2 = [company.email, company.phone].filter(Boolean).join('  |  ');
  if (companyLine1) doc.text(companyLine1, margin, 24);
  if (companyLine2) doc.text(companyLine2, margin, 29.5);
  if (company.website) doc.text(company.website, margin, 35);

  // Right side: DEVIS + metadata
  doc.setTextColor(96, 165, 250);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('DEVIS', pageWidth - margin, 16, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.text(`N° ${quote.number}`, pageWidth - margin, 23, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Émis le : ${formatDate(quote.issueDate, dateFormat)}`, pageWidth - margin, 29.5, {
    align: 'right',
  });
  doc.text(`Valable jusqu'au : ${formatDate(quote.validUntil, dateFormat)}`, pageWidth - margin, 35, {
    align: 'right',
  });

  // Client & Object info block
  let y = 50;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, 86, 34, 2, 2, 'FD');
  doc.roundedRect(pageWidth - margin - 86, y, 86, 34, 2, 2, 'FD');

  // Left box: Émetteur
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('ÉMETTEUR', margin + 4, y + 6);
  doc.setFontSize(10);
  doc.setTextColor(17, 24, 39);
  doc.text(company.name || 'Expert Digital', margin + 4, y + 12.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const emAddress = doc.splitTextToSize(company.address || '', 78);
  doc.text(emAddress, margin + 4, y + 18);
  if (company.email) doc.text(company.email, margin + 4, y + 29);

  // Right box: Client
  const rx = pageWidth - margin - 86;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('DESTINATAIRE', rx + 4, y + 6);
  doc.setFontSize(10);
  doc.setTextColor(17, 24, 39);
  doc.text(client?.companyName || 'Client', rx + 4, y + 12.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (client) {
    const contactName = `${client.contactFirstName} ${client.contactLastName}`.trim();
    if (contactName) doc.text(contactName, rx + 4, y + 17.5);
    const addr = [client.address, client.city, client.country].filter(Boolean).join(', ');
    if (addr) doc.text(doc.splitTextToSize(addr, 78).slice(0, 1), rx + 4, y + 22.5);
    const contactInfo = [client.email, client.phone].filter(Boolean).join(' · ');
    if (contactInfo) doc.text(doc.splitTextToSize(contactInfo, 78).slice(0, 1), rx + 4, y + 29);
  }

  y += 43;
  // Object line
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(17, 24, 39);
  doc.text(`Objet : ${quote.title}`, margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(37, 99, 235);
  doc.text(`Statut : ${quote.status}`, pageWidth - margin, y, { align: 'right' });

  // Line items table
  autoTable(doc, {
    startY: y + 5,
    margin: { left: margin, right: margin },
    head: [['Désignation', 'Qté', 'Prix unitaire HT', 'Remise', 'Total HT']],
    body: quote.items.map((item) => {
      const designation = item.details?.trim()
        ? `${item.description}\n${item.details.trim()}`
        : item.description;
      return [
        designation,
        String(item.quantity),
        pdfMoney(item.unitPrice),
        item.discountPct > 0 ? `${item.discountPct} %` : '—',
        pdfMoney(computeLineTotalHt(item)),
      ];
    }),
    theme: 'striped',
    headStyles: {
      fillColor: [37, 99, 235],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    styles: {
      fontSize: 8.5,
      cellPadding: 3.5,
      textColor: [30, 41, 59],
      valign: 'top',
    },
    columnStyles: {
      0: { cellWidth: 86 },
      1: { halign: 'center', cellWidth: 16 },
      2: { halign: 'right', cellWidth: 30 },
      3: { halign: 'right', cellWidth: 18 },
      4: { halign: 'right', cellWidth: 32, fontStyle: 'bold' },
    },
  });

  const tableEndY =
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;

  let summaryY = tableEndY + 8;
  if (summaryY > 225) {
    doc.addPage();
    summaryY = 20;
  }

  // Right-aligned Totals Box
  const totalsW = 78;
  const totalsX = pageWidth - margin - totalsW;
  const rows: Array<[string, string]> = [
    ['Sous-total HT', pdfMoney(quote.subtotalHt)],
  ];
  if (quote.globalDiscountPct > 0) {
    rows.push([
      `Remise globale (${quote.globalDiscountPct} %)`,
      `- ${pdfMoney(quote.globalDiscountAmount)}`,
    ]);
    rows.push(['Total HT net', pdfMoney(quote.totalHt)]);
  }
  rows.push([`TVA (${quote.vatRate} %)`, pdfMoney(quote.vatAmount)]);

  let lineY = summaryY;
  doc.setFontSize(9);
  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(label, totalsX + 2, lineY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 24, 39);
    doc.text(value, totalsX + totalsW - 2, lineY, { align: 'right' });
    lineY += 6.5;
  }

  // Highlighted Total TTC band
  doc.setFillColor(37, 99, 235);
  doc.roundedRect(totalsX, lineY - 2, totalsW, 11, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Total TTC', totalsX + 4, lineY + 5);
  doc.text(pdfMoney(quote.totalTtc), totalsX + totalsW - 4, lineY + 5, { align: 'right' });

  // Left-side payment terms & notes
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(17, 24, 39);
  doc.text('Conditions de règlement', margin, summaryY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const termsLines = doc.splitTextToSize(
    quote.paymentTerms || '30 % à la commande, solde à réception de facture.',
    96,
  );
  doc.text(termsLines, margin, summaryY + 5.5);

  if (quote.notes?.trim()) {
    const notesStartY = summaryY + 6 + termsLines.length * 4.5 + 4;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 24, 39);
    doc.text('Notes & mentions', margin, notesStartY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const noteLines = doc.splitTextToSize(quote.notes.trim(), 96);
    doc.text(noteLines, margin, notesStartY + 5.5);
  }

  // Signature block ("Bon pour accord")
  const signY = Math.max(lineY + 22, 238);
  if (signY < 268) {
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(pageWidth - margin - 82, signY, 82, 26, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(17, 24, 39);
    doc.text('Bon pour accord', pageWidth - margin - 78, signY + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Date, signature et cachet du client :', pageWidth - margin - 78, signY + 11.5);
  }

  // Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, 282, pageWidth - margin, 282);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${company.name || 'Expert Digital'} · ${company.email || ''} · ${company.phone || ''}`,
      margin,
      287,
    );
    doc.text(`Page ${i} / ${pageCount}`, pageWidth - margin, 287, { align: 'right' });
  }

  doc.save(`${quote.number.toLowerCase()}.pdf`);
}
