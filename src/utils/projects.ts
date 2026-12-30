import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Client,
  CompanySettings,
  DateFormatOption,
  Employee,
  Project,
  ProjectMilestone,
  ProjectPriority,
  ProjectStatus,
} from '../types/index.ts';
import { exportRowsToCsv, formatDate } from './format.ts';
import { formatCurrencyExact } from './quotes.ts';

export const PROJECT_STATUSES: ProjectStatus[] = [
  'Planifié',
  'En cours',
  'En révision',
  'En pause',
  'Terminé',
  'Annulé',
];

export const KANBAN_PROJECT_STATUSES: ProjectStatus[] = [
  'Planifié',
  'En cours',
  'En révision',
  'En pause',
  'Terminé',
];

export const PROJECT_PRIORITIES: ProjectPriority[] = ['Basse', 'Normale', 'Haute', 'Critique'];

export function generateNextProjectCode(projects: Project[], year = new Date().getFullYear()): string {
  const prefix = `PRJ-${year}-`;
  let maxSeq = 0;
  for (const p of projects) {
    if (p.code.startsWith(prefix)) {
      const seq = Number.parseInt(p.code.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function computeMilestoneProgress(milestones: ProjectMilestone[]): number {
  if (!milestones.length) return 0;
  const done = milestones.filter((m) => m.completed).length;
  return Math.round((done / milestones.length) * 100);
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function getEffectiveProjectProgress(project: {
  progress: number;
  autoProgressFromMilestones: boolean;
  milestones: ProjectMilestone[];
  status?: ProjectStatus;
}): number {
  if (project.status === 'Terminé') return 100;
  if (project.autoProgressFromMilestones && project.milestones.length > 0) {
    return computeMilestoneProgress(project.milestones);
  }
  return clampProgress(project.progress);
}

export function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

export function isProjectOverdue(project: Project, todayIso = getTodayIso()): boolean {
  if (!project.endDate) return false;
  if (project.status === 'Terminé' || project.status === 'Annulé') return false;
  return project.endDate < todayIso;
}

export function isProjectOverBudget(project: Project): boolean {
  return project.budget > 0 && project.spent > project.budget;
}

export function getBudgetUsagePct(project: Project): number {
  if (project.budget <= 0) return 0;
  return Math.round((project.spent / project.budget) * 100);
}

export function getDaysRemaining(endDate: string, todayIso = getTodayIso()): number | null {
  if (!endDate) return null;
  const end = new Date(`${endDate}T00:00:00`);
  const today = new Date(`${todayIso}T00:00:00`);
  if (Number.isNaN(end.getTime()) || Number.isNaN(today.getTime())) return null;
  return Math.round((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function getProjectStatusBadgeClass(status: ProjectStatus): string {
  switch (status) {
    case 'En cours':
      return 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]';
    case 'En révision':
      return 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400';
    case 'Terminé':
      return 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400';
    case 'En pause':
      return 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400';
    case 'Annulé':
      return 'bg-red-50 text-[#EF4444] dark:bg-red-500/15 dark:text-red-400';
    case 'Planifié':
    default:
      return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
  }
}

export function getProjectPriorityBadgeClass(priority: ProjectPriority): string {
  switch (priority) {
    case 'Critique':
      return 'bg-red-50 text-[#EF4444] dark:bg-red-500/15 dark:text-red-400';
    case 'Haute':
      return 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400';
    case 'Normale':
      return 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]';
    case 'Basse':
    default:
      return 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
  }
}

export function exportProjectsToCsv(
  projects: Project[],
  clients: Client[],
  employees: Employee[],
  dateFormat: DateFormatOption,
): void {
  const clientMap = new Map(clients.map((c) => [c.id, c.companyName]));
  const empMap = new Map(employees.map((e) => [e.id, `${e.firstName} ${e.lastName}`]));
  const headers = [
    'Code',
    'Nom du projet',
    'Client',
    'Chef de projet',
    'Statut',
    'Priorité',
    'Date début',
    'Date fin',
    'Budget alloué (€)',
    'Budget consommé (€)',
    'Avancement (%)',
    'Jalons validés',
  ];

  const rows = projects.map((p) => {
    const completed = p.milestones.filter((m) => m.completed).length;
    return [
      p.code,
      p.name,
      clientMap.get(p.clientId) ?? 'Client supprimé',
      p.managerId ? empMap.get(p.managerId) ?? '—' : '—',
      p.status,
      p.priority,
      formatDate(p.startDate, dateFormat),
      formatDate(p.endDate, dateFormat),
      p.budget,
      p.spent,
      getEffectiveProjectProgress(p),
      p.milestones.length > 0 ? `${completed}/${p.milestones.length}` : '—',
    ];
  });

  exportRowsToCsv(`expert-digital-projets-${getTodayIso()}.csv`, headers, rows);
}

export function exportProjectsToPdf(
  projects: Project[],
  clients: Client[],
  company: CompanySettings,
  dateFormat: DateFormatOption,
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 14;
  const pageWidth = 297;
  const clientMap = new Map(clients.map((c) => [c.id, c.companyName]));
  const pdfMoney = (v: number) => formatCurrencyExact(v).replace(/\u202f|\u00a0/g, ' ');

  const totalBudget = projects.reduce((s, p) => s + p.budget, 0);
  const totalSpent = projects.reduce((s, p) => s + p.spent, 0);
  const activeCount = projects.filter(
    (p) => p.status !== 'Terminé' && p.status !== 'Annulé',
  ).length;
  const avgProgress = projects.length
    ? Math.round(
        projects.reduce((s, p) => s + getEffectiveProjectProgress(p), 0) / projects.length,
      )
    : 0;

  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`${company.name || 'Expert Digital'} — Suivi des projets`, margin, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(191, 219, 254);
  doc.text(
    `Généré le ${formatDate(getTodayIso(), dateFormat)} · ${projects.length} projets (${activeCount} actifs) · Budget : ${pdfMoney(totalBudget)} · Consommé : ${pdfMoney(totalSpent)} · Avancement moyen : ${avgProgress} %`,
    margin,
    20,
  );

  autoTable(doc, {
    startY: 32,
    head: [['Code', 'Projet', 'Client', 'Priorité', 'Statut', 'Début', 'Échéance', 'Budget', 'Consommé', 'Avancement']],
    body: projects.map((p) => [
      p.code,
      p.name,
      clientMap.get(p.clientId) ?? '—',
      p.priority,
      p.status,
      formatDate(p.startDate, dateFormat),
      formatDate(p.endDate, dateFormat),
      pdfMoney(p.budget),
      pdfMoney(p.spent),
      `${getEffectiveProjectProgress(p)} %`,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235], fontSize: 8 },
    styles: { fontSize: 7.8 },
  });

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`${company.name || 'Expert Digital'} · Portefeuille projets`, margin, 203);
    doc.text(`Page ${i} / ${pageCount}`, pageWidth - margin, 203, { align: 'right' });
  }

  doc.save(`expert-digital-projets-${getTodayIso()}.pdf`);
}
