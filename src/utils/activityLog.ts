import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Activity,
  ActivityType,
  CompanySettings,
  DateFormatOption,
  PageId,
} from '../types/index.ts';
import { exportRowsToCsv, formatDate, formatDateTime } from './format.ts';

export type ActivityModule =
  | 'Clients'
  | 'Personnels'
  | 'Packs'
  | 'Projets'
  | 'Tâches'
  | 'Calendrier'
  | 'Devis'
  | 'Facturation'
  | 'Paiements'
  | 'Finances'
  | 'Documents'
  | 'Paramètres';

export type ActivityActionKind = 'Création' | 'Modification' | 'Suppression' | 'Action';

export const ACTIVITY_MODULES: ActivityModule[] = [
  'Clients',
  'Personnels',
  'Packs',
  'Projets',
  'Tâches',
  'Calendrier',
  'Devis',
  'Facturation',
  'Paiements',
  'Finances',
  'Documents',
  'Paramètres',
];

export const ACTIVITY_ACTION_KINDS: ActivityActionKind[] = [
  'Création',
  'Modification',
  'Suppression',
  'Action',
];

export function getActivityModule(type: ActivityType): ActivityModule {
  if (type.startsWith('client_')) return 'Clients';
  if (type.startsWith('employee_')) return 'Personnels';
  if (type.startsWith('pack_')) return 'Packs';
  if (type.startsWith('project_')) return 'Projets';
  if (type.startsWith('task_')) return 'Tâches';
  if (type.startsWith('event_')) return 'Calendrier';
  if (type.startsWith('quote_')) return 'Devis';
  if (type.startsWith('invoice_')) return 'Facturation';
  if (type.startsWith('payment_')) return 'Paiements';
  if (type.startsWith('finance_')) return 'Finances';
  if (type.startsWith('document_')) return 'Documents';
  return 'Paramètres';
}

export function getActivityActionKind(type: ActivityType): ActivityActionKind {
  if (type.endsWith('_added')) return 'Création';
  if (type.endsWith('_updated')) return 'Modification';
  if (type.endsWith('_deleted')) return 'Suppression';
  return 'Action';
}

export function getActivityActionBadgeClass(kind: ActivityActionKind): string {
  switch (kind) {
    case 'Création':
      return 'bg-emerald-50 text-[#10B981] border-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30';
    case 'Modification':
      return 'bg-blue-50 text-[#2563EB] border-blue-200/70 dark:bg-blue-500/15 dark:text-[#60A5FA] dark:border-blue-500/30';
    case 'Suppression':
      return 'bg-red-50 text-[#EF4444] border-red-200/70 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/30';
    case 'Action':
    default:
      return 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30';
  }
}

export function getActivityModulePage(module: ActivityModule): PageId {
  switch (module) {
    case 'Clients':
      return 'clients';
    case 'Personnels':
      return 'employees';
    case 'Packs':
      return 'packs';
    case 'Projets':
      return 'projects';
    case 'Tâches':
      return 'tasks';
    case 'Calendrier':
      return 'calendar';
    case 'Devis':
      return 'quotes';
    case 'Facturation':
      return 'invoices';
    case 'Paiements':
      return 'payments';
    case 'Finances':
      return 'finance';
    case 'Documents':
      return 'documents';
    case 'Paramètres':
    default:
      return 'settings';
  }
}

export function getActivityDateKey(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate.slice(0, 10);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDayGroupLabel(isoDate: string, dateFormat: DateFormatOption): string {
  const dateKey = getActivityDateKey(isoDate);
  const now = new Date();
  const todayKey = getActivityDateKey(now.toISOString());
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = getActivityDateKey(yesterday.toISOString());

  if (dateKey === todayKey) return "Aujourd'hui";
  if (dateKey === yesterdayKey) return 'Hier';
  return formatDate(dateKey, dateFormat);
}

export function formatActivityTime(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function getActivityActorLabel(activity: Activity): string {
  return activity.actorName?.trim() || 'Système';
}

export function getActivityActorRole(activity: Activity): string {
  return activity.actorRole?.trim() || 'Opération automatique';
}

function pdfText(value: string): string {
  return value.replace(/\u202f|\u00a0/g, ' ');
}

export function exportActivitiesToCsv(
  activities: Activity[],
  dateFormat: DateFormatOption,
): void {
  const headers = [
    'Date',
    'Heure',
    'Utilisateur',
    'Rôle',
    'Module',
    'Action',
    'Opération',
    'Détails',
    'Statut lecture',
  ];

  const rows = activities.map((act) => {
    const mod = getActivityModule(act.type);
    const kind = getActivityActionKind(act.type);
    return [
      formatDate(getActivityDateKey(act.createdAt), dateFormat),
      formatActivityTime(act.createdAt),
      getActivityActorLabel(act),
      getActivityActorRole(act),
      mod,
      kind,
      act.title,
      act.description,
      act.read ? 'Lue' : 'Non lue',
    ];
  });

  exportRowsToCsv(
    `journal-activite-${new Date().toISOString().slice(0, 10)}.csv`,
    headers,
    rows,
  );
}

export function exportActivitiesToPdf(
  activities: Activity[],
  company: CompanySettings,
  dateFormat: DateFormatOption,
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const companyName = pdfText(company.name || 'Expert Digital');
  const generatedAt = pdfText(formatDateTime(new Date().toISOString()));

  // Header banner
  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(`${companyName} - Journal d'activite`, 14, 12);
  doc.setFontSize(9.5);
  doc.setTextColor(191, 219, 254);
  doc.text(
    pdfText(`Audit des opérations · ${activities.length} entrée(s) · Généré le ${generatedAt}`),
    14,
    19,
  );

  // Summary strip
  const creations = activities.filter((a) => getActivityActionKind(a.type) === 'Création').length;
  const modifications = activities.filter(
    (a) => getActivityActionKind(a.type) === 'Modification',
  ).length;
  const deletions = activities.filter(
    (a) => getActivityActionKind(a.type) === 'Suppression',
  ).length;
  const actors = new Set(activities.map((a) => getActivityActorLabel(a))).size;

  doc.setTextColor(55, 65, 81);
  doc.setFontSize(9);
  doc.text(
    pdfText(
      `Utilisateurs actifs : ${actors}   |   Créations : ${creations}   |   Modifications : ${modifications}   |   Suppressions : ${deletions}`,
    ),
    14,
    34,
  );

  autoTable(doc, {
    startY: 39,
    head: [['Date & heure', 'Utilisateur', 'Rôle', 'Module', 'Action', 'Opération', 'Détails']],
    body: activities.map((act) => {
      const mod = getActivityModule(act.type);
      const kind = getActivityActionKind(act.type);
      return [
        pdfText(
          `${formatDate(getActivityDateKey(act.createdAt), dateFormat)} ${formatActivityTime(act.createdAt)}`,
        ),
        pdfText(getActivityActorLabel(act)),
        pdfText(getActivityActorRole(act)),
        pdfText(mod),
        pdfText(kind),
        pdfText(act.title),
        pdfText(act.description),
      ];
    }),
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 7.8, textColor: [31, 41, 55] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 32 },
      2: { cellWidth: 28 },
      3: { cellWidth: 24 },
      4: { cellWidth: 22 },
      5: { cellWidth: 46 },
      6: { cellWidth: 'auto' },
    },
    margin: { left: 14, right: 14, bottom: 16 },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        pdfText(`${companyName} · Journal d'activité confidentiel`),
        14,
        pageHeight - 8,
      );
      doc.text(
        pdfText(`Page ${data.pageNumber} / ${pageCount}`),
        pageWidth - 14,
        pageHeight - 8,
        { align: 'right' },
      );
    },
  });

  doc.save(`journal-activite-${new Date().toISOString().slice(0, 10)}.pdf`);
}
