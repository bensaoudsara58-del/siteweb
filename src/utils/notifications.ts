import type {
  CalendarEvent,
  Client,
  Employee,
  Invoice,
  NotificationCategory,
  NotificationSettings,
  Payment,
  Project,
  SmartNotification,
  TaskItem,
} from '../types/index.ts';
import { formatCurrency } from './format.ts';
import { getEffectiveInvoiceStatus } from './invoices.ts';
import { getInvoiceRemainingAmount } from './payments.ts';
import { getDaysRemaining, getTodayIso, isProjectOverdue } from './projects.ts';
import { getDaysUntilDue, isTaskOverdue } from './tasks.ts';

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  clients: true,
  deadlines: true,
  tasks: true,
  invoices: true,
  deadlineWindowDays: 3,
};

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  invoices: 'Factures impayées',
  tasks: 'Tâches',
  deadlines: 'Échéances',
  clients: 'Nouveaux clients',
};

export interface NotificationSourceData {
  clients: Client[];
  employees: Employee[];
  events: CalendarEvent[];
  projects: Project[];
  tasks: TaskItem[];
  invoices: Invoice[];
  payments: Payment[];
  settings: NotificationSettings;
  readIds: string[];
  dismissedIds: string[];
}

const SEVERITY_ORDER: Record<SmartNotification['severity'], number> = {
  urgent: 0,
  warning: 1,
  info: 2,
  success: 3,
};

export function generateSmartNotifications(source: NotificationSourceData): SmartNotification[] {
  const {
    clients,
    employees,
    events,
    projects,
    tasks,
    invoices,
    payments,
    settings,
    readIds,
    dismissedIds,
  } = source;

  const todayIso = getTodayIso();
  const readSet = new Set(readIds);
  const dismissedSet = new Set(dismissedIds);
  const clientMap = new Map(clients.map((c) => [c.id, c.companyName]));
  const empMap = new Map(employees.map((e) => [e.id, `${e.firstName} ${e.lastName}`]));
  const windowDays = Math.max(1, settings.deadlineWindowDays || 3);

  const items: Array<Omit<SmartNotification, 'read'>> = [];

  // 1. FACTURES IMPAYÉES (en retard, partiellement payées, ou échéance proche)
  if (settings.invoices) {
    for (const inv of invoices) {
      if (inv.status === 'Annulée' || inv.status === 'Brouillon') continue;
      const remaining = getInvoiceRemainingAmount(inv, payments);
      if (remaining <= 0.01) continue;

      const effectiveStatus = getEffectiveInvoiceStatus(inv, todayIso);
      const daysLeft = getDaysUntilDue(inv.dueDate, todayIso);
      const clientName = clientMap.get(inv.clientId) ?? 'Client supprimé';

      if (effectiveStatus === 'En retard' || (daysLeft !== null && daysLeft < 0)) {
        const overdueDays = daysLeft !== null ? Math.abs(daysLeft) : 0;
        items.push({
          id: `inv_overdue_${inv.id}`,
          category: 'invoices',
          severity: 'urgent',
          title: `Facture en retard : ${inv.number}`,
          description: `${clientName} · Solde restant de ${formatCurrency(remaining)}${
            overdueDays > 0 ? ` (${overdueDays} j de retard)` : ''
          }.`,
          date: inv.dueDate || inv.createdAt,
          targetPage: 'invoices',
          targetId: inv.id,
        });
      } else if (effectiveStatus === 'Partiellement payée') {
        items.push({
          id: `inv_partial_${inv.id}`,
          category: 'invoices',
          severity: daysLeft !== null && daysLeft <= windowDays ? 'warning' : 'info',
          title: `Paiement partiel : ${inv.number}`,
          description: `${clientName} · Reste dû ${formatCurrency(remaining)}${
            daysLeft !== null ? ` · échéance J-${Math.max(0, daysLeft)}` : ''
          }.`,
          date: inv.dueDate || inv.createdAt,
          targetPage: 'invoices',
          targetId: inv.id,
        });
      } else if (daysLeft !== null && daysLeft <= Math.max(windowDays, 5)) {
        items.push({
          id: `inv_due_${inv.id}`,
          category: 'invoices',
          severity: 'warning',
          title: `Facture à encaisser : ${inv.number}`,
          description: `${clientName} · ${formatCurrency(remaining)} à régler ${
            daysLeft === 0 ? "aujourd'hui" : `dans ${daysLeft} j`
          }.`,
          date: inv.dueDate,
          targetPage: 'invoices',
          targetId: inv.id,
        });
      }
    }
  }

  // 2. TÂCHES (en retard, urgentes, ou échéance proche)
  if (settings.tasks) {
    for (const task of tasks) {
      if (task.status === 'Terminée') continue;
      const overdue = isTaskOverdue(task, todayIso);
      const daysLeft = getDaysUntilDue(task.dueDate, todayIso);
      const assignee = task.assigneeId ? empMap.get(task.assigneeId) : undefined;
      const assigneeSuffix = assignee ? ` · ${assignee}` : ' · Non assignée';

      if (overdue) {
        const overdueDays = daysLeft !== null ? Math.abs(daysLeft) : 0;
        items.push({
          id: `tsk_overdue_${task.id}`,
          category: 'tasks',
          severity: 'urgent',
          title: `Tâche en retard : ${task.title}`,
          description: `${task.code} (${task.priority})${assigneeSuffix}${
            overdueDays > 0 ? ` · retard de ${overdueDays} j` : ''
          }.`,
          date: task.dueDate,
          targetPage: 'tasks',
          targetId: task.id,
        });
      } else if (
        task.priority === 'Urgente' ||
        (daysLeft !== null && daysLeft >= 0 && daysLeft <= windowDays)
      ) {
        items.push({
          id: `tsk_due_${task.id}`,
          category: 'tasks',
          severity: task.priority === 'Urgente' || task.priority === 'Haute' ? 'warning' : 'info',
          title:
            daysLeft === 0
              ? `Tâche pour aujourd'hui : ${task.title}`
              : `Tâche à échéance proche : ${task.title}`,
          description: `${task.code} · ${task.status}${assigneeSuffix}${
            daysLeft !== null ? ` · ${daysLeft === 0 ? "aujourd'hui" : `J-${daysLeft}`}` : ''
          }.`,
          date: task.dueDate || task.updatedAt,
          targetPage: 'tasks',
          targetId: task.id,
        });
      }
    }
  }

  // 3. ÉCHÉANCES (projets & événements du calendrier)
  if (settings.deadlines) {
    for (const prj of projects) {
      if (prj.status === 'Terminé' || prj.status === 'Annulé') continue;
      const overdue = isProjectOverdue(prj, todayIso);
      const daysLeft = getDaysRemaining(prj.endDate, todayIso);
      const clientName = clientMap.get(prj.clientId) ?? 'Client supprimé';

      if (overdue) {
        items.push({
          id: `prj_overdue_${prj.id}`,
          category: 'deadlines',
          severity: 'urgent',
          title: `Échéance projet dépassée : ${prj.name}`,
          description: `${prj.code} (${clientName}) · Avancement ${prj.progress} %.`,
          date: prj.endDate,
          targetPage: 'projects',
          targetId: prj.id,
        });
      } else if (daysLeft !== null && daysLeft >= 0 && daysLeft <= Math.max(windowDays, 7)) {
        items.push({
          id: `prj_due_${prj.id}`,
          category: 'deadlines',
          severity: daysLeft <= windowDays ? 'warning' : 'info',
          title: `Échéance projet : ${prj.name}`,
          description: `${prj.code} (${clientName}) · ${
            daysLeft === 0 ? "aujourd'hui" : `dans ${daysLeft} j`
          } (${prj.progress} % terminé).`,
          date: prj.endDate,
          targetPage: 'projects',
          targetId: prj.id,
        });
      }
    }

    for (const ev of events) {
      if (ev.status !== 'Planifié') continue;
      const daysLeft = getDaysUntilDue(ev.date, todayIso);
      if (daysLeft === null || daysLeft < 0 || daysLeft > windowDays) continue;

      const isDeadline = ev.type === 'Échéance';
      items.push({
        id: `evt_due_${ev.id}`,
        category: 'deadlines',
        severity: isDeadline && daysLeft <= 1 ? 'warning' : 'info',
        title: `${ev.type} : ${ev.title}`,
        description: `${
          daysLeft === 0 ? "Aujourd'hui" : daysLeft === 1 ? 'Demain' : `Dans ${daysLeft} j`
        } à ${ev.startTime}${ev.location ? ` · ${ev.location}` : ''}.`,
        date: ev.date,
        targetPage: 'calendar',
        targetId: ev.id,
      });
    }
  }

  // 4. NOUVEAUX CLIENTS (inscrits ou créés dans les 14 derniers jours)
  if (settings.clients) {
    const fourteenDaysAgo = Date.now() - 14 * 24 * 3600 * 1000;
    const recentClients = [...clients]
      .filter((c) => {
        const createdMs = Date.parse(c.createdAt || c.registrationDate);
        const regMs = c.registrationDate ? Date.parse(`${c.registrationDate}T00:00:00`) : NaN;
        const refMs = Math.max(
          Number.isFinite(createdMs) ? createdMs : 0,
          Number.isFinite(regMs) ? regMs : 0,
        );
        return refMs >= fourteenDaysAgo;
      })
      .sort((a, b) => (b.createdAt || b.registrationDate).localeCompare(a.createdAt || a.registrationDate))
      .slice(0, 8);

    for (const c of recentClients) {
      items.push({
        id: `cli_new_${c.id}`,
        category: 'clients',
        severity: 'success',
        title: `Nouveau client : ${c.companyName}`,
        description: `${c.sector || 'Services'} · Contrat ${formatCurrency(c.contractAmount)} (${c.status}).`,
        date: c.createdAt || c.registrationDate,
        targetPage: 'clients',
        targetId: c.id,
      });
    }
  }

  return items
    .filter((item) => !dismissedSet.has(item.id))
    .map((item) => ({
      ...item,
      read: readSet.has(item.id),
    }))
    .sort((a, b) => {
      if (a.read !== b.read) return a.read ? 1 : -1;
      const sev = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
      if (sev !== 0) return sev;
      return b.date.localeCompare(a.date);
    });
}
