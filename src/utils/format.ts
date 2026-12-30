import type { CalendarEvent, Client, DateFormatOption, Employee, Pack } from '../types/index.ts';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function isValidUrl(url: string): boolean {
  if (!url.trim()) return true;
  try {
    const candidate = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeSafeUrl(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) return trimmed;
  if (trimmed.startsWith('data:image/')) return trimmed;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('fr-FR').format(Number.isFinite(value) ? value : 0);
}

export function formatDate(dateString: string | undefined, format: DateFormatOption = 'DD/MM/YYYY'): string {
  if (!dateString) return '—';
  const date = new Date(dateString.length === 10 ? `${dateString}T00:00:00` : dateString);
  if (Number.isNaN(date.getTime())) return dateString;

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();

  if (format === 'YYYY-MM-DD') {
    return `${year}-${month}-${day}`;
  }
  if (format === 'DD MMM YYYY') {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date);
  }
  return `${day}/${month}/${year}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "À l'instant";
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Il y a ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `Il y a ${diffDays} j`;
  return formatDate(iso, 'DD MMM YYYY');
}

export function getInitials(firstName: string, lastName: string): string {
  const f = firstName?.trim()[0] ?? '';
  const l = lastName?.trim()[0] ?? '';
  return (f + l).toUpperCase() || 'ED';
}

export function getPackNames(packIds: string[], packs: Pack[]): string {
  if (!packIds.length) return 'Aucun pack';
  return packIds
    .map((id) => packs.find((p) => p.id === id)?.name)
    .filter(Boolean)
    .join(', ');
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  const sanitized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(';'),
    ...rows.map((row) => row.map(escapeCsvCell).join(';')),
  ];
  const blob = new Blob([`\uFEFF${csvLines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportClientsToExcel(clients: Client[], packs: Pack[], dateFormat: DateFormatOption): void {
  const data = clients.map((c) => ({
    'Entreprise': c.companyName,
    'Responsable': `${c.contactFirstName} ${c.contactLastName}`.trim(),
    'E-mail': c.email,
    'Téléphone': c.phone,
    'Secteur': c.sector,
    'Ville': c.city,
    'Pays': c.country,
    'Packs souscrits': getPackNames(c.packIds, packs),
    'Montant contrat (€)': c.contractAmount,
    'Inscription': formatDate(c.registrationDate, dateFormat),
    'Début contrat': formatDate(c.startDate, dateFormat),
    'Fin contrat': formatDate(c.endDate, dateFormat),
    'Statut': c.status,
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Clients');
  XLSX.writeFile(workbook, `expert-digital-clients-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportFullReportToExcel(
  companyName: string,
  clients: Client[],
  employees: Employee[],
  packs: Pack[],
  dateFormat: DateFormatOption,
): void {
  const wb = XLSX.utils.book_new();

  const summaryData = [
    { Indicateur: 'Entreprise', Valeur: companyName },
    { Indicateur: 'Date du rapport', Valeur: formatDate(new Date().toISOString(), dateFormat) },
    { Indicateur: 'Total clients filtrés', Valeur: clients.length },
    { Indicateur: 'Clients actifs', Valeur: clients.filter((c) => c.status === 'Actif').length },
    { Indicateur: 'Clients en attente', Valeur: clients.filter((c) => c.status === 'En attente').length },
    { Indicateur: 'Clients inactifs', Valeur: clients.filter((c) => c.status === 'Inactif').length },
    { Indicateur: "Chiffre d'affaires total (€)", Valeur: clients.reduce((sum, c) => sum + c.contractAmount, 0) },
    { Indicateur: 'Total collaborateurs', Valeur: employees.length },
    { Indicateur: 'Collaborateurs actifs', Valeur: employees.filter((e) => e.status === 'Actif').length },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryData), 'Synthèse');

  const clientRows = clients.map((c) => ({
    Entreprise: c.companyName,
    Responsable: `${c.contactFirstName} ${c.contactLastName}`.trim(),
    Email: c.email,
    Secteur: c.sector,
    Packs: getPackNames(c.packIds, packs),
    'Montant (€)': c.contractAmount,
    Inscription: formatDate(c.registrationDate, dateFormat),
    Statut: c.status,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(clientRows), 'Clients');

  const packRows = packs.map((p) => {
    const linked = clients.filter((c) => c.packIds.includes(p.id));
    return {
      Pack: p.name,
      'Clients associés': linked.length,
      'CA attribué (€)': linked.reduce((s, c) => s + (c.contractAmount / Math.max(1, c.packIds.length)), 0),
      'Tarif de référence (€)': p.startingPrice,
      Facturation: p.billingCycle,
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(packRows), 'Packs');

  const empRows = employees.map((e) => ({
    Nom: `${e.firstName} ${e.lastName}`.trim(),
    Poste: e.position,
    Département: e.department,
    Email: e.email,
    Contrat: e.contractType,
    Embauche: formatDate(e.hireDate, dateFormat),
    Statut: e.status,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(empRows), 'Personnel');

  XLSX.writeFile(wb, `rapport-expert-digital-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportReportToPdf(params: {
  companyName: string;
  filterSummary: string;
  clients: Client[];
  employees: Employee[];
  packs: Pack[];
  dateFormat: DateFormatOption;
}): void {
  const { companyName, filterSummary, clients, employees, packs, dateFormat } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(`${companyName} — Rapport de gestion`, 14, 15);
  doc.setFontSize(10);
  doc.setTextColor(191, 219, 254);
  doc.text(`Généré le ${formatDate(new Date().toISOString(), dateFormat)} · ${filterSummary}`, 14, 23);

  const totalRevenue = clients.reduce((s, c) => s + c.contractAmount, 0);
  const activeClients = clients.filter((c) => c.status === 'Actif').length;
  const activeEmployees = employees.filter((e) => e.status === 'Actif').length;

  autoTable(doc, {
    startY: 40,
    head: [['Indicateur clé', 'Valeur']],
    body: [
      ['Total clients (sélection)', String(clients.length)],
      ['Clients actifs', String(activeClients)],
      ['Clients en attente', String(clients.filter((c) => c.status === 'En attente').length)],
      ['Clients inactifs', String(clients.filter((c) => c.status === 'Inactif').length)],
      ["Chiffre d'affaires cumulé", formatCurrency(totalRevenue)],
      ['Effectif total (actifs)', `${employees.length} (${activeEmployees} actifs)`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [37, 99, 235] },
    styles: { fontSize: 9 },
  });

  const lastY1 = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 90;

  doc.setTextColor(17, 24, 39);
  doc.setFontSize(12);
  doc.text('Répartition par pack', 14, lastY1 + 10);

  autoTable(doc, {
    startY: lastY1 + 14,
    head: [['Pack commercial', 'Clients', 'Part (%)', 'Revenu estimé']],
    body: packs.map((p) => {
      const assigned = clients.filter((c) => c.packIds.includes(p.id));
      const totalAssignments = Math.max(1, clients.reduce((acc, c) => acc + c.packIds.length, 0));
      const pct = Math.round((assigned.length / totalAssignments) * 100);
      const rev = assigned.reduce((s, c) => s + c.contractAmount / Math.max(1, c.packIds.length), 0);
      return [p.name, String(assigned.length), `${pct} %`, formatCurrency(Math.round(rev))];
    }),
    theme: 'striped',
    headStyles: { fillColor: [17, 24, 39] },
    styles: { fontSize: 9 },
  });

  const lastY2 = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140;

  doc.setTextColor(17, 24, 39);
  doc.setFontSize(12);
  doc.text('Détail des clients', 14, lastY2 + 10);

  autoTable(doc, {
    startY: lastY2 + 14,
    head: [['Entreprise', 'Responsable', 'Packs', 'Montant', 'Statut']],
    body: clients.map((c) => [
      c.companyName,
      `${c.contactFirstName} ${c.contactLastName}`.trim(),
      getPackNames(c.packIds, packs),
      formatCurrency(c.contractAmount),
      c.status,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235] },
    styles: { fontSize: 8 },
  });

  doc.save(`rapport-expert-digital-${new Date().toISOString().slice(0, 10)}.pdf`);
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function formatIcsLocalDateTime(dateStr: string, timeStr: string): string {
  const cleanDate = dateStr.replace(/-/g, '');
  const [hh = '09', mm = '00'] = (timeStr || '09:00').split(':');
  return `${cleanDate}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`;
}

export function exportEventToIcs(event: CalendarEvent, companyName: string, extraSummary?: string): void {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const dtStart = formatIcsLocalDateTime(event.date, event.startTime);
  const dtEnd = formatIcsLocalDateTime(event.date, event.endTime || event.startTime);
  const descParts = [
    `Type : ${event.type}`,
    `Statut : ${event.status}`,
    extraSummary || '',
    event.notes || '',
  ].filter(Boolean);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${escapeIcsText(companyName)}//Calendrier//FR`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@expert-digital.local`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
    event.location ? `LOCATION:${escapeIcsText(event.location)}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = event.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  link.href = url;
  link.download = `${slug || 'evenement'}-${event.date}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

