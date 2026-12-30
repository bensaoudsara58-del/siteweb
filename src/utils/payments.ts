import jsPDF from 'jspdf';
import type {
  Client,
  CompanySettings,
  DateFormatOption,
  Invoice,
  Payment,
} from '../types/index.ts';
import { formatDate } from './format.ts';
import { formatCurrencyExact } from './quotes.ts';

export function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function getInvoicePaidAmount(invoiceId: string, payments: Payment[]): number {
  return round2(
    payments
      .filter((p) => p.invoiceId === invoiceId)
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
  );
}

export function getInvoiceRemainingAmount(invoice: Invoice, payments: Payment[]): number {
  const paid = getInvoicePaidAmount(invoice.id, payments);
  return round2(Math.max(0, invoice.totalTtc - paid));
}

export function getInvoicePaymentProgress(invoice: Invoice, payments: Payment[]): number {
  if (invoice.totalTtc <= 0) return 100;
  const paid = getInvoicePaidAmount(invoice.id, payments);
  return Math.min(100, Math.max(0, Math.round((paid / invoice.totalTtc) * 100)));
}

export function exportPaymentReceiptPdf(params: {
  payment: Payment;
  invoice?: Invoice;
  client?: Client;
  company: CompanySettings;
  dateFormat: DateFormatOption;
  paidTotal: number;
  remaining: number;
}): void {
  const { payment, invoice, client, company, dateFormat, paidTotal, remaining } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const margin = 16;

  const pdfMoney = (val: number) => formatCurrencyExact(val).replace(/\u202f|\u00a0/g, ' ');

  // Header band
  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 40, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(company.name || 'Expert Digital', margin, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  if (company.address) doc.text(company.address, margin, 23.5);
  const companyLine2 = [company.email, company.phone].filter(Boolean).join('  |  ');
  if (companyLine2) doc.text(companyLine2, margin, 29);

  doc.setTextColor(16, 185, 129);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text('REÇU DE PAIEMENT', pageWidth - margin, 17, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9.5);
  doc.text(`Date : ${formatDate(payment.date, dateFormat)}`, pageWidth - margin, 24.5, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Facture N° ${payment.invoiceNumber}`, pageWidth - margin, 30.5, {
    align: 'right',
  });

  let y = 54;

  // Highlighted amount received card
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 24, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(5, 150, 105);
  doc.text('MONTANT ENCAISSÉ', margin + 8, y + 9);

  doc.setFontSize(22);
  doc.text(pdfMoney(payment.amount), pageWidth - margin - 8, y + 15.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(4, 120, 87);
  doc.text(
    `Mode de règlement : ${payment.method}${payment.reference ? `  ·  Réf. : ${payment.reference}` : ''}`,
    margin + 8,
    y + 17.5,
  );

  y += 36;

  // Client & Invoice boxes
  const boxW = (pageWidth - margin * 2 - 8) / 2;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, boxW, 34, 2, 2, 'FD');
  doc.roundedRect(margin + boxW + 8, y, boxW, 34, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('REÇU DE', margin + 5, y + 7);
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text(client?.companyName || 'Client', margin + 5, y + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (client) {
    const contact = `${client.contactFirstName} ${client.contactLastName}`.trim();
    if (contact) doc.text(contact, margin + 5, y + 20);
    if (client.email) doc.text(client.email, margin + 5, y + 26);
  }

  const rx = margin + boxW + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('FACTURE CONCERNÉE', rx + 5, y + 7);
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text(payment.invoiceNumber, rx + 5, y + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (invoice) {
    doc.text(doc.splitTextToSize(invoice.title, boxW - 10).slice(0, 2), rx + 5, y + 20);
  }

  y += 46;

  // Balance recap table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text('Situation de la facture', margin, y);
  y += 6;

  const recapRows: Array<[string, string, boolean?]> = [
    ['Montant total de la facture (TTC)', invoice ? pdfMoney(invoice.totalTtc) : '—'],
    ['Total encaissé à ce jour', pdfMoney(paidTotal)],
    ['Solde restant dû', pdfMoney(remaining), true],
  ];

  for (const [label, val, highlight] of recapRows) {
    if (highlight) {
      doc.setFillColor(remaining <= 0.01 ? 236 : 239, remaining <= 0.01 ? 253 : 246, remaining <= 0.01 ? 245 : 255);
      doc.roundedRect(margin, y - 4, pageWidth - margin * 2, 11, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(remaining <= 0.01 ? 5 : 37, remaining <= 0.01 ? 150 : 99, remaining <= 0.01 ? 105 : 235);
    } else {
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 6, pageWidth - margin, y + 6);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
    }
    doc.setFontSize(9.5);
    doc.text(label, margin + 4, y + 2.5);
    doc.setFont('helvetica', 'bold');
    doc.text(val, pageWidth - margin - 4, y + 2.5, { align: 'right' });
    y += 12;
  }

  if (payment.notes?.trim()) {
    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(17, 24, 39);
    doc.text('Observations', margin, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(payment.notes.trim(), pageWidth - margin * 2), margin, y + 6);
  }

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, 276, pageWidth - margin, 276);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `${company.name || 'Expert Digital'} · ${company.email || ''} · ${company.phone || ''}`,
    margin,
    282,
  );
  doc.text('Page 1 / 1', pageWidth - margin, 282, { align: 'right' });

  doc.save(`recu-${payment.invoiceNumber.toLowerCase()}-${payment.date}.pdf`);
}
