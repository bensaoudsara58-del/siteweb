import type {
  Client,
  DateFormatOption,
  Employee,
  Project,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../types/index.ts';
import { exportRowsToCsv, formatDate } from './format.ts';
import { getTodayIso } from './projects.ts';

export const TASK_STATUSES: TaskStatus[] = [
  'À faire',
  'En cours',
  'En révision',
  'Terminée',
];

export const TASK_PRIORITIES: TaskPriority[] = [
  'Basse',
  'Normale',
  'Haute',
  'Urgente',
];

export const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  Urgente: 4,
  Haute: 3,
  Normale: 2,
  Basse: 1,
};

export function generateNextTaskCode(tasks: TaskItem[], year = new Date().getFullYear()): string {
  const prefix = `TSK-${year}-`;
  let maxSeq = 0;
  for (const t of tasks) {
    if (t.code.startsWith(prefix)) {
      const seq = Number.parseInt(t.code.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function isTaskOverdue(task: TaskItem, todayIso = getTodayIso()): boolean {
  if (!task.dueDate || task.status === 'Terminée') return false;
  return task.dueDate < todayIso;
}

export function getDaysUntilDue(dueDate: string, todayIso = getTodayIso()): number | null {
  if (!dueDate) return null;
  const due = new Date(`${dueDate}T00:00:00`);
  const today = new Date(`${todayIso}T00:00:00`);
  if (Number.isNaN(due.getTime()) || Number.isNaN(today.getTime())) return null;
  return Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function isTaskDueSoon(task: TaskItem, todayIso = getTodayIso(), withinDays = 3): boolean {
  if (task.status === 'Terminée') return false;
  const days = getDaysUntilDue(task.dueDate, todayIso);
  return days !== null && days >= 0 && days <= withinDays;
}

export function getTaskStatusBadgeClass(status: TaskStatus): string {
  switch (status) {
    case 'En cours':
      return 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]';
    case 'En révision':
      return 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400';
    case 'Terminée':
      return 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400';
    case 'À faire':
    default:
      return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
  }
}

export function getTaskPriorityBadgeClass(priority: TaskPriority): string {
  switch (priority) {
    case 'Urgente':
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

export function getTaskColumnDotClass(status: TaskStatus): string {
  switch (status) {
    case 'En cours':
      return 'bg-[#2563EB]';
    case 'En révision':
      return 'bg-indigo-500';
    case 'Terminée':
      return 'bg-[#10B981]';
    case 'À faire':
    default:
      return 'bg-slate-400';
  }
}

export function exportTasksToCsv(
  tasks: TaskItem[],
  employees: Employee[],
  projects: Project[],
  clients: Client[],
  dateFormat: DateFormatOption,
): void {
  const empMap = new Map(employees.map((e) => [e.id, `${e.firstName} ${e.lastName}`]));
  const prjMap = new Map(projects.map((p) => [p.id, `${p.code} — ${p.name}`]));
  const cliMap = new Map(clients.map((c) => [c.id, c.companyName]));

  const headers = [
    'Code',
    'Titre',
    'Statut',
    'Priorité',
    'Assignée à',
    'Projet',
    'Client',
    'Échéance',
    'Heures estimées',
    'Sous-tâches',
    'Tags',
  ];

  const rows = tasks.map((t) => {
    const doneCount = t.checklist.filter((c) => c.done).length;
    return [
      t.code,
      t.title,
      t.status,
      t.priority,
      t.assigneeId ? empMap.get(t.assigneeId) ?? '—' : 'Non assignée',
      t.projectId ? prjMap.get(t.projectId) ?? '—' : '—',
      t.clientId ? cliMap.get(t.clientId) ?? '—' : '—',
      formatDate(t.dueDate, dateFormat),
      t.estimatedHours ?? '',
      t.checklist.length > 0 ? `${doneCount}/${t.checklist.length}` : '—',
      t.tags.join(', '),
    ];
  });

  exportRowsToCsv(`expert-digital-taches-${getTodayIso()}.csv`, headers, rows);
}
