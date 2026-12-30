import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Client,
  CompanySettings,
  DateFormatOption,
  Invoice,
  InvoiceStatus,
} from '../types/index.ts';
import { formatDate } from './format.ts';
import { computeLineTotalHt, formatCurrencyExact } from './quotes.ts';

export function generateNextInvoiceNumber(existingInvoices: Invoice[]): string {
  const year = new Date().getFullYear();
  const prefix = `FAC-${year}-`;
  let maxSeq = 0;
  for (const inv of existingInvoices) {
    if (inv.number.startsWith(prefix)) {
      const seq = parseInt(inv.number.slice(prefix.length), 10);
      if (!Number.isNaN(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function isInvoiceOverdue(invoice: Invoice, todayIso: string): boolean {
  return (
    (invoice.status === 'Émise' ||
      invoice.status === 'Partiellement payée' ||
      invoice.status === 'En retard') &&
    Boolean(invoice.dueDate) &&
    invoice.dueDate < todayIso
  );
}

export function getEffectiveInvoiceStatus(invoice: Invoice, todayIso: string): InvoiceStatus {
  if (invoice.status === 'Émise' && invoice.dueDate && invoice.dueDate < todayIso) {
    return 'En retard';
  }
  return invoice.status;
}

export function exportInvoiceToPdf(params: {
  invoice: Invoice;
  client?: Client;
  company: CompanySettings;
  dateFormat: DateFormatOption;
  paidAmount?: number;
  remainingAmount?: number;
}): void {
  const { invoice, client, company, dateFormat, paidAmount, remainingAmount } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const margin = 14;

  const d = new Date();
  const todayIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const effectiveStatus = getEffectiveInvoiceStatus(invoice, todayIso);

  // Format currency safe for jsPDF built-in Helvetica (replace narrow no-break spaces)
  const pdfMoney = (val: number) => formatCurrencyExact(val).replace(/\u202f|\u00a0/g, ' ');

  // Top dark navy header band
  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 42, 'F');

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
  if (company.website) doc.text(company.website, margin, 34.5);

  // Right side: FACTURE + metadata
  doc.setTextColor(96, 165, 250);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('FACTURE', pageWidth - margin, 15.5, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.text(`N° ${invoice.number}`, pageWidth - margin, 22.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Émise le : ${formatDate(invoice.issueDate, dateFormat)}`, pageWidth - margin, 28.5, {
    align: 'right',
  });
  doc.text(`Échéance : ${formatDate(invoice.dueDate, dateFormat)}`, pageWidth - margin, 33.8, {
    align: 'right',
  });
  if (invoice.quoteNumber) {
    doc.text(`Réf. devis : ${invoice.quoteNumber}`, pageWidth - margin, 39, {
      align: 'right',
    });
  }

  // Status banner when Payée / En retard / Annulée
  let y = 50;
  if (effectiveStatus === 'Payée' || effectiveStatus === 'En retard' || effectiveStatus === 'Annulée') {
    const colorMap: Record<string, { fill: [number, number, number]; text: [number, number, number]; label: string }> = {
      Payée: {
        fill: [236, 253, 245],
        text: [5, 150, 105],
        label: `FACTURE PAYÉE${invoice.paidDate ? ` le ${formatDate(invoice.paidDate, dateFormat)}` : ''}${invoice.paymentMethod ? ` · ${invoice.paymentMethod}` : ''}`,
      },
      'En retard': {
        fill: [254, 242, 242],
        text: [220, 38, 38],
        label: `ÉCHÉANCE DÉPASSÉE — En attente de règlement depuis le ${formatDate(invoice.dueDate, dateFormat)}`,
      },
      Annulée: {
        fill: [241, 245, 249],
        text: [71, 85, 105],
        label: 'FACTURE ANNULÉE',
      },
    };
    const style = colorMap[effectiveStatus];
    doc.setFillColor(...style.fill);
    doc.setDrawColor(...style.text);
    doc.roundedRect(margin, y, pageWidth - margin * 2, 9, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...style.text);
    doc.text(style.label, pageWidth / 2, y + 6, { align: 'center' });
    y += 14;
  }

  // Sender & Recipient boxes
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

  // Right box: Facturé à
  const rx = pageWidth - margin - 86;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('FACTURÉ À', rx + 4, y + 6);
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
  doc.text(`Objet : ${invoice.title}`, margin, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  if (effectiveStatus === 'Payée') {
    doc.setTextColor(16, 185, 129);
  } else if (effectiveStatus === 'En retard') {
    doc.setTextColor(239, 68, 68);
  } else {
    doc.setTextColor(37, 99, 235);
  }
  doc.text(`Statut : ${effectiveStatus}`, pageWidth - margin, y, { align: 'right' });

  // Line items table
  autoTable(doc, {
    startY: y + 5,
    margin: { left: margin, right: margin },
    head: [['Désignation', 'Qté', 'Prix unitaire HT', 'Remise', 'Total HT']],
    body: invoice.items.map((item) => {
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
  if (summaryY > 222) {
    doc.addPage();
    summaryY = 20;
  }

  // Right-aligned Totals Box
  const totalsW = 78;
  const totalsX = pageWidth - margin - totalsW;
  const rows: Array<[string, string]> = [['Sous-total HT', pdfMoney(invoice.subtotalHt)]];
  if (invoice.globalDiscountPct > 0) {
    rows.push([
      `Remise globale (${invoice.globalDiscountPct} %)`,
      `- ${pdfMoney(invoice.globalDiscountAmount)}`,
    ]);
    rows.push(['Total HT net', pdfMoney(invoice.totalHt)]);
  }
  rows.push([`TVA (${invoice.vatRate} %)`, pdfMoney(invoice.vatAmount)]);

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
  doc.setFillColor(...(effectiveStatus === 'Payée' ? [16, 185, 129] as [number, number, number] : [37, 99, 235] as [number, number, number]));
  doc.roundedRect(totalsX, lineY - 2, totalsW, 11, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text(effectiveStatus === 'Payée' ? 'Total TTC payé' : 'Total TTC', totalsX + 4, lineY + 5);
  doc.text(pdfMoney(invoice.totalTtc), totalsX + totalsW - 4, lineY + 5, { align: 'right' });

  // Optional partial payment summary
  if (typeof paidAmount === 'number' && paidAmount > 0 && typeof remainingAmount === 'number' && remainingAmount > 0.01) {
    let payY = lineY + 15;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(5, 150, 105);
    doc.text('Déjà payé', totalsX + 2, payY);
    doc.setFont('helvetica', 'bold');
    doc.text(`- ${pdfMoney(paidAmount)}`, totalsX + totalsW - 2, payY, { align: 'right' });
    payY += 6;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 24, 39);
    doc.text('Solde restant dû', totalsX + 2, payY);
    doc.text(pdfMoney(remainingAmount), totalsX + totalsW - 2, payY, { align: 'right' });
  }

  // Left-side payment terms & notes
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(17, 24, 39);
  doc.text('Conditions & modalités de règlement', margin, summaryY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const termsLines = doc.splitTextToSize(
    invoice.paymentTerms || 'Règlement à 30 jours par virement bancaire.',
    96,
  );
  doc.text(termsLines, margin, summaryY + 5.5);

  let extraY = summaryY + 6 + termsLines.length * 4.5 + 3;
  if (invoice.paymentMethod && invoice.status === 'Payée') {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105);
    doc.text(`Mode de règlement : ${invoice.paymentMethod}`, margin, extraY);
    extraY += 6;
  }

  if (invoice.notes?.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 24, 39);
    doc.text('Notes & mentions', margin, extraY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const noteLines = doc.splitTextToSize(invoice.notes.trim(), 96);
    doc.text(noteLines, margin, extraY + 5.5);
  }

  // Legal invoicing note
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  const legal =
    'En cas de retard de paiement, une pénalité au taux légal en vigueur ainsi qu’une indemnité forfaitaire de 40 € pour frais de recouvrement sont exigibles (art. L441-10 du Code de commerce).';
  doc.text(doc.splitTextToSize(legal, pageWidth - margin * 2), margin, 268);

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

  doc.save(`${invoice.number.toLowerCase()}.pdf`);
}
