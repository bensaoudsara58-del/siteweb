import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ADMIN_AVATAR_URL,
  INITIAL_ACTIVITIES,
  INITIAL_CLIENTS,
  INITIAL_COMPANY_SETTINGS,
  INITIAL_DOCUMENTS,
  INITIAL_EMPLOYEES,
  INITIAL_EVENTS,
  INITIAL_FINANCE_TRANSACTIONS,
  INITIAL_INVOICES,
  INITIAL_PACKS,
  INITIAL_PAYMENTS,
  INITIAL_PROJECTS,
  INITIAL_QUOTES,
  INITIAL_TASKS,
  INITIAL_USERS,
} from '../data/seed.ts';
import type {
  Activity,
  ActivityType,
  AppPreferences,
  CalendarEvent,
  Client,
  CompanySettings,
  ConfirmOptions,
  Employee,
  FinanceTransaction,
  Invoice,
  PageId,
  Pack,
  Payment,
  PaymentMethod,
  Project,
  Quote,
  SmartNotification,
  StoredDocument,
  TaskItem,
  ToastMessage,
  UserAccount,
} from '../types/index.ts';
import { clearAllDocumentBlobs, deleteDocumentBlob } from '../utils/documentStorage.ts';
import { generateId } from '../utils/format.ts';
import { generateNextInvoiceNumber } from '../utils/invoices.ts';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  generateSmartNotifications,
} from '../utils/notifications.ts';
import { getInvoicePaidAmount, round2 } from '../utils/payments.ts';
import {
  clampProgress,
  computeMilestoneProgress,
  generateNextProjectCode,
  getTodayIso,
} from '../utils/projects.ts';
import { computeQuoteTotals } from '../utils/quotes.ts';
import { generateNextTaskCode } from '../utils/tasks.ts';

const STORAGE_KEYS = {
  employees: 'ed_employees_v1',
  clients: 'ed_clients_v1',
  packs: 'ed_packs_v1',
  events: 'ed_events_v1',
  quotes: 'ed_quotes_v1',
  invoices: 'ed_invoices_v1',
  payments: 'ed_payments_v1',
  finance: 'ed_finance_v1',
  documents: 'ed_documents_v1',
  projects: 'ed_projects_v1',
  tasks: 'ed_tasks_v1',
  activities: 'ed_activities_v1',
  company: 'ed_company_v1',
  users: 'ed_users_v1',
  preferences: 'ed_preferences_v1',
  currentUserId: 'ed_current_user_v1',
  readNotificationIds: 'ed_read_notif_ids_v1',
  dismissedNotificationIds: 'ed_dismissed_notif_ids_v1',
};

const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'light',
  language: 'fr',
  dateFormat: 'DD/MM/YYYY',
  notificationsEnabled: true,
  notificationSettings: DEFAULT_NOTIFICATION_SETTINGS,
  density: 'Confort',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error('Échec de sauvegarde locale:', err);
  }
}

interface StoreContextValue {
  // Navigation & focus targets from Topbar search
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  focusTarget: { page: PageId; id: string } | null;
  clearFocusTarget: () => void;
  navigateToItem: (page: PageId, id: string) => void;

  // Data collections
  employees: Employee[];
  clients: Client[];
  packs: Pack[];
  events: CalendarEvent[];
  quotes: Quote[];
  invoices: Invoice[];
  payments: Payment[];
  financeTransactions: FinanceTransaction[];
  documents: StoredDocument[];
  projects: Project[];
  tasks: TaskItem[];
  activities: Activity[];
  company: CompanySettings;
  users: UserAccount[];
  currentUser: UserAccount;
  preferences: AppPreferences;

  // Employee CRUD
  addEmployee: (data: Omit<Employee, 'id' | 'createdAt'>) => { ok: boolean; error?: string };
  updateEmployee: (id: string, data: Omit<Employee, 'id' | 'createdAt'>) => { ok: boolean; error?: string };
  deleteEmployee: (id: string) => void;

  // Client CRUD
  addClient: (data: Omit<Client, 'id' | 'createdAt'>) => { ok: boolean; error?: string };
  updateClient: (id: string, data: Omit<Client, 'id' | 'createdAt'>) => { ok: boolean; error?: string };
  deleteClient: (id: string) => void;

  // Pack CRUD
  addPack: (data: Omit<Pack, 'id' | 'createdAt'>) => { ok: boolean; error?: string };
  updatePack: (id: string, data: Omit<Pack, 'id' | 'createdAt'>) => { ok: boolean; error?: string };
  deletePack: (id: string) => void;

  // Calendar Event CRUD
  addEvent: (data: Omit<CalendarEvent, 'id' | 'createdAt'>) => { ok: boolean; error?: string };
  updateEvent: (
    id: string,
    patch: Partial<Omit<CalendarEvent, 'id' | 'createdAt'>>,
  ) => { ok: boolean; error?: string };
  deleteEvent: (id: string) => void;

  // Quote CRUD
  addQuote: (
    data: Omit<
      Quote,
      | 'id'
      | 'createdAt'
      | 'subtotalHt'
      | 'globalDiscountAmount'
      | 'totalHt'
      | 'vatAmount'
      | 'totalTtc'
    >,
  ) => { ok: boolean; error?: string; quote?: Quote };
  updateQuote: (
    id: string,
    patch: Partial<
      Omit<
        Quote,
        | 'id'
        | 'createdAt'
        | 'subtotalHt'
        | 'globalDiscountAmount'
        | 'totalHt'
        | 'vatAmount'
        | 'totalTtc'
      >
    >,
  ) => { ok: boolean; error?: string; quote?: Quote };
  deleteQuote: (id: string) => void;

  // Invoice CRUD
  addInvoice: (
    data: Omit<
      Invoice,
      | 'id'
      | 'createdAt'
      | 'subtotalHt'
      | 'globalDiscountAmount'
      | 'totalHt'
      | 'vatAmount'
      | 'totalTtc'
    >,
  ) => { ok: boolean; error?: string; invoice?: Invoice };
  updateInvoice: (
    id: string,
    patch: Partial<
      Omit<
        Invoice,
        | 'id'
        | 'createdAt'
        | 'subtotalHt'
        | 'globalDiscountAmount'
        | 'totalHt'
        | 'vatAmount'
        | 'totalTtc'
      >
    >,
  ) => { ok: boolean; error?: string; invoice?: Invoice };
  markInvoicePaid: (
    id: string,
    paymentMethod: PaymentMethod,
    paidDate: string,
  ) => { ok: boolean; error?: string; invoice?: Invoice };
  convertQuoteToInvoice: (quoteId: string) => { ok: boolean; error?: string; invoice?: Invoice };
  deleteInvoice: (id: string) => void;

  // Payment CRUD
  addPayment: (data: {
    invoiceId: string;
    amount: number;
    date: string;
    method: PaymentMethod;
    reference: string;
    notes: string;
  }) => { ok: boolean; error?: string; payment?: Payment };
  deletePayment: (id: string) => void;

  // Finance CRUD
  addFinanceTransaction: (
    data: Omit<FinanceTransaction, 'id' | 'createdAt'>,
  ) => { ok: boolean; error?: string; transaction?: FinanceTransaction };
  updateFinanceTransaction: (
    id: string,
    patch: Partial<Omit<FinanceTransaction, 'id' | 'createdAt'>>,
  ) => { ok: boolean; error?: string; transaction?: FinanceTransaction };
  deleteFinanceTransaction: (id: string) => void;

  // Document Storage CRUD
  addDocument: (
    data: Omit<StoredDocument, 'id' | 'createdAt' | 'updatedAt'>,
  ) => { ok: boolean; error?: string; document?: StoredDocument };
  updateDocument: (
    id: string,
    patch: Partial<Omit<StoredDocument, 'id' | 'createdAt'>>,
    silent?: boolean,
  ) => { ok: boolean; error?: string; document?: StoredDocument };
  toggleDocumentStar: (id: string) => void;
  deleteDocument: (id: string) => void;

  // Project CRUD
  addProject: (
    data: Omit<Project, 'id' | 'code' | 'createdAt' | 'updatedAt'> & { code?: string },
  ) => { ok: boolean; error?: string; project?: Project };
  updateProject: (
    id: string,
    patch: Partial<Omit<Project, 'id' | 'createdAt'>>,
    silent?: boolean,
  ) => { ok: boolean; error?: string; project?: Project };
  toggleProjectMilestone: (projectId: string, milestoneId: string) => void;
  deleteProject: (id: string) => void;

  // Task CRUD
  addTask: (
    data: Omit<TaskItem, 'id' | 'code' | 'createdAt' | 'updatedAt'> & { code?: string },
  ) => { ok: boolean; error?: string; task?: TaskItem };
  updateTask: (
    id: string,
    patch: Partial<Omit<TaskItem, 'id' | 'createdAt'>>,
    silent?: boolean,
  ) => { ok: boolean; error?: string; task?: TaskItem };
  toggleTaskChecklistItem: (taskId: string, itemId: string) => void;
  deleteTask: (id: string) => void;

  // Batch Import
  importClientsBatch: (items: Array<Omit<Client, 'id' | 'createdAt'>>) => number;
  importEmployeesBatch: (items: Array<Omit<Employee, 'id' | 'createdAt'>>) => number;
  importFinanceBatch: (items: Array<Omit<FinanceTransaction, 'id' | 'createdAt'>>) => number;
  importEventsBatch: (items: Array<Omit<CalendarEvent, 'id' | 'createdAt'>>) => number;

  // Settings & Users
  updateCompany: (data: CompanySettings) => void;
  updatePreferences: (patch: Partial<AppPreferences>) => void;
  toggleTheme: () => void;
  addUserAccount: (data: Omit<UserAccount, 'id' | 'lastActive'>) => { ok: boolean; error?: string };
  updateUserAccount: (id: string, patch: Partial<Omit<UserAccount, 'id'>>) => void;
  deleteUserAccount: (id: string) => void;
  setCurrentUserId: (id: string) => void;

  // Notifications / Activities
  smartNotifications: SmartNotification[];
  unreadCount: number;
  urgentNotificationCount: number;
  dismissedNotificationCount: number;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  dismissNotification: (id: string) => void;
  restoreDismissedNotifications: () => void;
  markAllActivitiesRead: () => void;
  markActivityRead: (id: string) => void;
  clearActivities: () => void;

  // Reset / Clear
  resetDemoData: () => void;
  clearAllData: () => void;

  // UI feedback
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], title: string, description?: string) => void;
  dismissToast: (id: string) => void;
  confirmState: ConfirmOptions | null;
  askConfirm: (options: ConfirmOptions) => void;
  closeConfirm: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [focusTarget, setFocusTarget] = useState<{ page: PageId; id: string } | null>(null);

  const [employees, setEmployees] = useState<Employee[]>(() =>
    readStorage<Employee[]>(STORAGE_KEYS.employees, INITIAL_EMPLOYEES),
  );
  const [clients, setClients] = useState<Client[]>(() =>
    readStorage<Client[]>(STORAGE_KEYS.clients, INITIAL_CLIENTS),
  );
  const [packs, setPacks] = useState<Pack[]>(() =>
    readStorage<Pack[]>(STORAGE_KEYS.packs, INITIAL_PACKS),
  );
  const [events, setEvents] = useState<CalendarEvent[]>(() =>
    readStorage<CalendarEvent[]>(STORAGE_KEYS.events, INITIAL_EVENTS),
  );
  const [quotes, setQuotes] = useState<Quote[]>(() =>
    readStorage<Quote[]>(STORAGE_KEYS.quotes, INITIAL_QUOTES),
  );
  const [invoices, setInvoices] = useState<Invoice[]>(() =>
    readStorage<Invoice[]>(STORAGE_KEYS.invoices, INITIAL_INVOICES),
  );
  const [payments, setPayments] = useState<Payment[]>(() =>
    readStorage<Payment[]>(STORAGE_KEYS.payments, INITIAL_PAYMENTS),
  );
  const [financeTransactions, setFinanceTransactions] = useState<FinanceTransaction[]>(() =>
    readStorage<FinanceTransaction[]>(STORAGE_KEYS.finance, INITIAL_FINANCE_TRANSACTIONS),
  );
  const [documents, setDocuments] = useState<StoredDocument[]>(() =>
    readStorage<StoredDocument[]>(STORAGE_KEYS.documents, INITIAL_DOCUMENTS),
  );
  const [projects, setProjects] = useState<Project[]>(() =>
    readStorage<Project[]>(STORAGE_KEYS.projects, INITIAL_PROJECTS),
  );
  const [tasks, setTasks] = useState<TaskItem[]>(() =>
    readStorage<TaskItem[]>(STORAGE_KEYS.tasks, INITIAL_TASKS),
  );
  const [activities, setActivities] = useState<Activity[]>(() =>
    readStorage<Activity[]>(STORAGE_KEYS.activities, INITIAL_ACTIVITIES),
  );
  const [company, setCompany] = useState<CompanySettings>(() =>
    readStorage<CompanySettings>(STORAGE_KEYS.company, INITIAL_COMPANY_SETTINGS),
  );
  const [users, setUsers] = useState<UserAccount[]>(() =>
    readStorage<UserAccount[]>(STORAGE_KEYS.users, INITIAL_USERS),
  );
  const [currentUserId, setCurrentUserIdState] = useState<string>(() =>
    readStorage<string>(STORAGE_KEYS.currentUserId, INITIAL_USERS[0].id),
  );
  const [preferences, setPreferences] = useState<AppPreferences>(() =>
    readStorage<AppPreferences>(STORAGE_KEYS.preferences, DEFAULT_PREFERENCES),
  );
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.readNotificationIds, []),
  );
  const [dismissedNotificationIds, setDismissedNotificationIds] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.dismissedNotificationIds, []),
  );

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);

  // Sync to localStorage
  useEffect(() => writeStorage(STORAGE_KEYS.employees, employees), [employees]);
  useEffect(() => writeStorage(STORAGE_KEYS.clients, clients), [clients]);
  useEffect(() => writeStorage(STORAGE_KEYS.packs, packs), [packs]);
  useEffect(() => writeStorage(STORAGE_KEYS.events, events), [events]);
  useEffect(() => writeStorage(STORAGE_KEYS.quotes, quotes), [quotes]);
  useEffect(() => writeStorage(STORAGE_KEYS.invoices, invoices), [invoices]);
  useEffect(() => writeStorage(STORAGE_KEYS.payments, payments), [payments]);
  useEffect(() => writeStorage(STORAGE_KEYS.finance, financeTransactions), [financeTransactions]);
  useEffect(() => writeStorage(STORAGE_KEYS.documents, documents), [documents]);
  useEffect(() => writeStorage(STORAGE_KEYS.projects, projects), [projects]);
  useEffect(() => writeStorage(STORAGE_KEYS.tasks, tasks), [tasks]);
  useEffect(() => writeStorage(STORAGE_KEYS.activities, activities), [activities]);
  useEffect(() => writeStorage(STORAGE_KEYS.company, company), [company]);
  useEffect(() => writeStorage(STORAGE_KEYS.users, users), [users]);
  useEffect(() => writeStorage(STORAGE_KEYS.currentUserId, currentUserId), [currentUserId]);
  useEffect(() => writeStorage(STORAGE_KEYS.preferences, preferences), [preferences]);
  useEffect(
    () => writeStorage(STORAGE_KEYS.readNotificationIds, readNotificationIds),
    [readNotificationIds],
  );
  useEffect(
    () => writeStorage(STORAGE_KEYS.dismissedNotificationIds, dismissedNotificationIds),
    [dismissedNotificationIds],
  );

  // Apply light/dark theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [preferences.theme]);

  // Keep page title synced with company name
  useEffect(() => {
    document.title = `${company.name || 'Expert Digital'} — Gestion d'agence digitale`;
  }, [company.name]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    [],
  );

  const currentUser = useMemo<UserAccount>(() => {
    return (
      users.find((u) => u.id === currentUserId) ??
      users[0] ?? {
        id: 'usr_fallback',
        fullName: 'Camille Laurent',
        email: 'contact@expertdigital.fr',
        role: 'Administrateur',
        avatarUrl: ADMIN_AVATAR_URL,
        active: true,
        lastActive: new Date().toISOString(),
      }
    );
  }, [users, currentUserId]);

  const logActivity = useCallback(
    (type: ActivityType, title: string, description: string) => {
      const nowIso = new Date().toISOString();
      const item: Activity = {
        id: generateId('act'),
        type,
        title,
        description,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: currentUser.role,
        createdAt: nowIso,
        read: false,
      };
      setActivities((prev) => [item, ...prev].slice(0, 500));
    },
    [currentUser.fullName, currentUser.id, currentUser.role],
  );

  const askConfirm = useCallback((options: ConfirmOptions) => {
    setConfirmState(options);
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmState(null);
  }, []);

  const navigateToItem = useCallback((page: PageId, id: string) => {
    setActivePage(page);
    setFocusTarget({ page, id });
  }, []);

  const clearFocusTarget = useCallback(() => {
    setFocusTarget(null);
  }, []);

  // --- Employee CRUD ---
  const addEmployee = useCallback(
    (data: Omit<Employee, 'id' | 'createdAt'>) => {
      const exists = employees.some(
        (e) => e.email.toLowerCase() === data.email.trim().toLowerCase(),
      );
      if (exists) {
        return { ok: false, error: 'Un collaborateur utilise déjà cette adresse e-mail.' };
      }
      const employee: Employee = {
        ...data,
        email: data.email.trim(),
        id: generateId('emp'),
        createdAt: new Date().toISOString(),
      };
      setEmployees((prev) => [employee, ...prev]);
      logActivity(
        'employee_added',
        'Nouveau collaborateur enregistré',
        `${employee.firstName} ${employee.lastName} (${employee.position}) a été ajouté à ${employee.department}.`,
      );
      notify('success', 'Collaborateur ajouté', `${employee.firstName} ${employee.lastName} a été enregistré.`);
      return { ok: true };
    },
    [employees, logActivity, notify],
  );

  const updateEmployee = useCallback(
    (id: string, data: Omit<Employee, 'id' | 'createdAt'>) => {
      const exists = employees.some(
        (e) => e.id !== id && e.email.toLowerCase() === data.email.trim().toLowerCase(),
      );
      if (exists) {
        return { ok: false, error: 'Un autre collaborateur utilise déjà cette adresse e-mail.' };
      }
      setEmployees((prev) =>
        prev.map((emp) => (emp.id === id ? { ...emp, ...data, email: data.email.trim() } : emp)),
      );
      logActivity(
        'employee_updated',
        'Collaborateur modifié',
        `La fiche de ${data.firstName} ${data.lastName} a été mise à jour.`,
      );
      notify('success', 'Modifications enregistrées', `${data.firstName} ${data.lastName} a été mis à jour.`);
      return { ok: true };
    },
    [employees, logActivity, notify],
  );

  const deleteEmployee = useCallback(
    (id: string) => {
      const target = employees.find((e) => e.id === id);
      if (!target) return;
      setEmployees((prev) => prev.filter((e) => e.id !== id));
      setEvents((prev) =>
        prev.map((ev) => ({
          ...ev,
          employeeIds: ev.employeeIds.filter((eid) => eid !== id),
        })),
      );
      logActivity(
        'employee_deleted',
        "Suppression d'un collaborateur",
        `${target.firstName} ${target.lastName} (${target.position}) a été retiré de l'effectif.`,
      );
      notify('info', 'Collaborateur supprimé', `${target.firstName} ${target.lastName} a été retiré.`);
    },
    [employees, logActivity, notify],
  );

  // --- Client CRUD ---
  const addClient = useCallback(
    (data: Omit<Client, 'id' | 'createdAt'>) => {
      const duplicate = clients.some(
        (c) =>
          c.companyName.trim().toLowerCase() === data.companyName.trim().toLowerCase() ||
          c.email.trim().toLowerCase() === data.email.trim().toLowerCase(),
      );
      if (duplicate) {
        return { ok: false, error: 'Un client portant ce nom ou cette adresse e-mail existe déjà.' };
      }
      const client: Client = {
        ...data,
        companyName: data.companyName.trim(),
        email: data.email.trim(),
        id: generateId('cli'),
        createdAt: new Date().toISOString(),
      };
      setClients((prev) => [client, ...prev]);
      const packLabels = client.packIds
        .map((pid) => packs.find((p) => p.id === pid)?.name)
        .filter(Boolean)
        .join(', ');
      logActivity(
        'client_added',
        'Nouveau client ajouté',
        `${client.companyName} a été enregistré${packLabels ? ` (${packLabels})` : ''}.`,
      );
      notify('success', 'Client ajouté', `${client.companyName} a bien été enregistré.`);
      return { ok: true };
    },
    [clients, logActivity, notify, packs],
  );

  const updateClient = useCallback(
    (id: string, data: Omit<Client, 'id' | 'createdAt'>) => {
      const existing = clients.find((c) => c.id === id);
      const duplicate = clients.some(
        (c) =>
          c.id !== id &&
          (c.companyName.trim().toLowerCase() === data.companyName.trim().toLowerCase() ||
            c.email.trim().toLowerCase() === data.email.trim().toLowerCase()),
      );
      if (duplicate) {
        return { ok: false, error: 'Un autre client possède déjà ce nom ou cette adresse e-mail.' };
      }
      setClients((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, ...data, companyName: data.companyName.trim(), email: data.email.trim() }
            : c,
        ),
      );

      const packsChanged =
        existing &&
        JSON.stringify([...existing.packIds].sort()) !== JSON.stringify([...data.packIds].sort());

      if (packsChanged) {
        const names = data.packIds
          .map((pid) => packs.find((p) => p.id === pid)?.name)
          .filter(Boolean)
          .join(', ');
        logActivity(
          'pack_assigned',
          'Pack attribué à un client',
          `Packs mis à jour pour ${data.companyName} : ${names || 'aucun'}.`,
        );
      } else {
        logActivity(
          'client_updated',
          'Client modifié',
          `Les informations de ${data.companyName} ont été mises à jour.`,
        );
      }
      notify('success', 'Client mis à jour', `La fiche de ${data.companyName} est sauvegardée.`);
      return { ok: true };
    },
    [clients, logActivity, notify, packs],
  );

  const deleteClient = useCallback(
    (id: string) => {
      const target = clients.find((c) => c.id === id);
      if (!target) return;
      setClients((prev) => prev.filter((c) => c.id !== id));
      setEvents((prev) =>
        prev.map((ev) => (ev.clientId === id ? { ...ev, clientId: undefined } : ev)),
      );
      logActivity(
        'client_deleted',
        "Suppression d'un enregistrement",
        `Le client ${target.companyName} a été supprimé.`,
      );
      notify('info', 'Client supprimé', `${target.companyName} a été retiré de la liste.`);
    },
    [clients, logActivity, notify],
  );

  // --- Pack CRUD ---
  const addPack = useCallback(
    (data: Omit<Pack, 'id' | 'createdAt'>) => {
      const duplicate = packs.some(
        (p) => p.name.trim().toLowerCase() === data.name.trim().toLowerCase(),
      );
      if (duplicate) {
        return { ok: false, error: 'Un pack portant ce nom existe déjà.' };
      }
      const pack: Pack = {
        ...data,
        name: data.name.trim(),
        id: generateId('pack'),
        createdAt: new Date().toISOString(),
      };
      setPacks((prev) => [...prev, pack]);
      logActivity('pack_added', 'Nouveau pack créé', `L'offre « ${pack.name} » a été ajoutée au catalogue.`);
      notify('success', 'Pack ajouté', `« ${pack.name} » est désormais disponible.`);
      return { ok: true };
    },
    [logActivity, notify, packs],
  );

  const updatePack = useCallback(
    (id: string, data: Omit<Pack, 'id' | 'createdAt'>) => {
      const duplicate = packs.some(
        (p) => p.id !== id && p.name.trim().toLowerCase() === data.name.trim().toLowerCase(),
      );
      if (duplicate) {
        return { ok: false, error: 'Un autre pack utilise déjà ce nom.' };
      }
      setPacks((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...data, name: data.name.trim() } : p)),
      );
      logActivity('pack_updated', 'Pack modifié', `L'offre « ${data.name.trim()} » a été mise à jour.`);
      notify('success', 'Pack modifié', `« ${data.name.trim()} » a été enregistré.`);
      return { ok: true };
    },
    [logActivity, notify, packs],
  );

  const deletePack = useCallback(
    (id: string) => {
      const target = packs.find((p) => p.id === id);
      if (!target) return;
      setPacks((prev) => prev.filter((p) => p.id !== id));
      setClients((prev) =>
        prev.map((c) => ({ ...c, packIds: c.packIds.filter((pid) => pid !== id) })),
      );
      logActivity('pack_deleted', 'Pack supprimé', `L'offre « ${target.name} » a été retirée.`);
      notify('info', 'Pack supprimé', `« ${target.name} » a été supprimé du catalogue.`);
    },
    [logActivity, notify, packs],
  );

  // --- Calendar Event CRUD ---
  const addEvent = useCallback(
    (data: Omit<CalendarEvent, 'id' | 'createdAt'>) => {
      if (!data.title.trim()) {
        return { ok: false, error: "Le titre de l'événement est obligatoire." };
      }
      if (!data.date) {
        return { ok: false, error: 'Veuillez sélectionner une date.' };
      }
      const event: CalendarEvent = {
        ...data,
        title: data.title.trim(),
        location: data.location.trim(),
        notes: data.notes.trim(),
        id: generateId('evt'),
        createdAt: new Date().toISOString(),
      };
      setEvents((prev) => [...prev, event]);
      logActivity(
        'event_added',
        `${event.type} planifié${event.type === 'Rendez-vous' ? '' : 'e'}`,
        `« ${event.title} » programmé le ${event.date} à ${event.startTime}.`,
      );
      notify('success', 'Événement ajouté', `« ${event.title} » a été ajouté au calendrier.`);
      return { ok: true };
    },
    [logActivity, notify],
  );

  const updateEvent = useCallback(
    (id: string, patch: Partial<Omit<CalendarEvent, 'id' | 'createdAt'>>) => {
      const target = events.find((e) => e.id === id);
      if (!target) {
        return { ok: false, error: 'Événement introuvable.' };
      }
      const next: CalendarEvent = {
        ...target,
        ...patch,
        title: (patch.title ?? target.title).trim(),
        location: (patch.location ?? target.location).trim(),
        notes: (patch.notes ?? target.notes).trim(),
      };
      if (!next.title) {
        return { ok: false, error: "Le titre de l'événement est obligatoire." };
      }
      setEvents((prev) => prev.map((ev) => (ev.id === id ? next : ev)));
      logActivity(
        'event_updated',
        'Événement modifié',
        `« ${next.title} » mis à jour (${next.date} à ${next.startTime} · ${next.status}).`,
      );
      notify('success', 'Événement mis à jour', `« ${next.title} » a été sauvegardé.`);
      return { ok: true };
    },
    [events, logActivity, notify],
  );

  const deleteEvent = useCallback(
    (id: string) => {
      const target = events.find((e) => e.id === id);
      if (!target) return;
      setEvents((prev) => prev.filter((e) => e.id !== id));
      logActivity(
        'event_deleted',
        'Événement supprimé',
        `« ${target.title} » (${target.date}) a été retiré du calendrier.`,
      );
      notify('info', 'Événement supprimé', `« ${target.title} » a été supprimé.`);
    },
    [events, logActivity, notify],
  );

  // --- Quote CRUD ---
  const addQuote = useCallback(
    (
      data: Omit<
        Quote,
        | 'id'
        | 'createdAt'
        | 'subtotalHt'
        | 'globalDiscountAmount'
        | 'totalHt'
        | 'vatAmount'
        | 'totalTtc'
      >,
    ) => {
      const cleanNumber = data.number.trim();
      const cleanTitle = data.title.trim();
      if (!cleanNumber) {
        return { ok: false, error: 'Le numéro de devis est obligatoire.' };
      }
      if (quotes.some((q) => q.number.toLowerCase() === cleanNumber.toLowerCase())) {
        return { ok: false, error: `Le numéro de devis « ${cleanNumber} » est déjà utilisé.` };
      }
      if (!cleanTitle) {
        return { ok: false, error: "L'objet du devis est obligatoire." };
      }
      if (!data.clientId) {
        return { ok: false, error: 'Veuillez sélectionner un client destinataire.' };
      }
      if (!data.issueDate || !data.validUntil) {
        return { ok: false, error: "Les dates d'émission et de validité sont obligatoires." };
      }
      if (data.validUntil < data.issueDate) {
        return {
          ok: false,
          error: "La date de validité doit être postérieure ou égale à la date d'émission.",
        };
      }
      const validItems = data.items
        .map((item) => ({
          ...item,
          description: item.description.trim(),
          details: item.details?.trim() || '',
          quantity: Math.max(0, Number(item.quantity) || 0),
          unitPrice: Math.max(0, Number(item.unitPrice) || 0),
          discountPct: Math.min(100, Math.max(0, Number(item.discountPct) || 0)),
        }))
        .filter((item) => item.description.length > 0);
      if (validItems.length === 0) {
        return { ok: false, error: 'Ajoutez au moins une ligne de prestation avec désignation.' };
      }

      const globalDiscountPct = Math.min(100, Math.max(0, Number(data.globalDiscountPct) || 0));
      const vatRate = Math.max(0, Number(data.vatRate) || 0);
      const totals = computeQuoteTotals(validItems, globalDiscountPct, vatRate);

      const quote: Quote = {
        ...data,
        id: generateId('quo'),
        number: cleanNumber,
        title: cleanTitle,
        items: validItems,
        globalDiscountPct,
        vatRate,
        paymentTerms: data.paymentTerms.trim(),
        notes: data.notes.trim(),
        ...totals,
        createdAt: new Date().toISOString(),
      };
      setQuotes((prev) => [quote, ...prev]);
      logActivity(
        'quote_added',
        'Nouveau devis créé',
        `Le devis ${quote.number} (« ${quote.title} ») a été enregistré (${quote.status}).`,
      );
      notify('success', 'Devis enregistré', `Le devis ${quote.number} a bien été créé.`);
      return { ok: true, quote };
    },
    [logActivity, notify, quotes],
  );

  const updateQuote = useCallback(
    (
      id: string,
      patch: Partial<
        Omit<
          Quote,
          | 'id'
          | 'createdAt'
          | 'subtotalHt'
          | 'globalDiscountAmount'
          | 'totalHt'
          | 'vatAmount'
          | 'totalTtc'
        >
      >,
    ) => {
      const target = quotes.find((q) => q.id === id);
      if (!target) {
        return { ok: false, error: 'Devis introuvable.' };
      }
      const cleanNumber = (patch.number ?? target.number).trim();
      const cleanTitle = (patch.title ?? target.title).trim();
      if (!cleanNumber) {
        return { ok: false, error: 'Le numéro de devis est obligatoire.' };
      }
      if (
        quotes.some((q) => q.id !== id && q.number.toLowerCase() === cleanNumber.toLowerCase())
      ) {
        return { ok: false, error: `Un autre devis utilise déjà le numéro « ${cleanNumber} ».` };
      }
      if (!cleanTitle) {
        return { ok: false, error: "L'objet du devis est obligatoire." };
      }
      const clientId = patch.clientId ?? target.clientId;
      if (!clientId) {
        return { ok: false, error: 'Veuillez sélectionner un client destinataire.' };
      }
      const issueDate = patch.issueDate ?? target.issueDate;
      const validUntil = patch.validUntil ?? target.validUntil;
      if (!issueDate || !validUntil || validUntil < issueDate) {
        return {
          ok: false,
          error: "La date de validité doit être postérieure ou égale à la date d'émission.",
        };
      }
      const rawItems = patch.items ?? target.items;
      const validItems = rawItems
        .map((item) => ({
          ...item,
          description: item.description.trim(),
          details: item.details?.trim() || '',
          quantity: Math.max(0, Number(item.quantity) || 0),
          unitPrice: Math.max(0, Number(item.unitPrice) || 0),
          discountPct: Math.min(100, Math.max(0, Number(item.discountPct) || 0)),
        }))
        .filter((item) => item.description.length > 0);
      if (validItems.length === 0) {
        return { ok: false, error: 'Ajoutez au moins une ligne de prestation avec désignation.' };
      }

      const globalDiscountPct = Math.min(
        100,
        Math.max(0, Number(patch.globalDiscountPct ?? target.globalDiscountPct) || 0),
      );
      const vatRate = Math.max(0, Number(patch.vatRate ?? target.vatRate) || 0);
      const totals = computeQuoteTotals(validItems, globalDiscountPct, vatRate);

      const next: Quote = {
        ...target,
        ...patch,
        number: cleanNumber,
        title: cleanTitle,
        clientId,
        issueDate,
        validUntil,
        items: validItems,
        globalDiscountPct,
        vatRate,
        paymentTerms: (patch.paymentTerms ?? target.paymentTerms).trim(),
        notes: (patch.notes ?? target.notes).trim(),
        ...totals,
      };
      setQuotes((prev) => prev.map((q) => (q.id === id ? next : q)));
      logActivity(
        'quote_updated',
        'Devis mis à jour',
        `Le devis ${next.number} (« ${next.title} ») est désormais au statut ${next.status}.`,
      );
      notify('success', 'Devis mis à jour', `Le devis ${next.number} a été sauvegardé.`);
      return { ok: true, quote: next };
    },
    [logActivity, notify, quotes],
  );

  const deleteQuote = useCallback(
    (id: string) => {
      const target = quotes.find((q) => q.id === id);
      if (!target) return;
      setQuotes((prev) => prev.filter((q) => q.id !== id));
      logActivity(
        'quote_deleted',
        'Devis supprimé',
        `Le devis ${target.number} (« ${target.title} ») a été supprimé.`,
      );
      notify('info', 'Devis supprimé', `Le devis ${target.number} a été retiré.`);
    },
    [logActivity, notify, quotes],
  );

  // --- Invoice CRUD ---
  const addInvoice = useCallback(
    (
      data: Omit<
        Invoice,
        | 'id'
        | 'createdAt'
        | 'subtotalHt'
        | 'globalDiscountAmount'
        | 'totalHt'
        | 'vatAmount'
        | 'totalTtc'
      >,
    ) => {
      const cleanNumber = data.number.trim();
      const cleanTitle = data.title.trim();
      if (!cleanNumber) {
        return { ok: false, error: 'Le numéro de facture est obligatoire.' };
      }
      if (invoices.some((inv) => inv.number.toLowerCase() === cleanNumber.toLowerCase())) {
        return { ok: false, error: `Le numéro de facture « ${cleanNumber} » est déjà utilisé.` };
      }
      if (!cleanTitle) {
        return { ok: false, error: "L'objet de la facture est obligatoire." };
      }
      if (!data.clientId) {
        return { ok: false, error: 'Veuillez sélectionner un client destinataire.' };
      }
      if (!data.issueDate || !data.dueDate) {
        return { ok: false, error: "Les dates d'émission et d'échéance sont obligatoires." };
      }
      if (data.dueDate < data.issueDate) {
        return {
          ok: false,
          error: "La date d'échéance doit être postérieure ou égale à la date d'émission.",
        };
      }
      const validItems = data.items
        .map((item) => ({
          ...item,
          description: item.description.trim(),
          details: item.details?.trim() || '',
          quantity: Math.max(0, Number(item.quantity) || 0),
          unitPrice: Math.max(0, Number(item.unitPrice) || 0),
          discountPct: Math.min(100, Math.max(0, Number(item.discountPct) || 0)),
        }))
        .filter((item) => item.description.length > 0);
      if (validItems.length === 0) {
        return { ok: false, error: 'Ajoutez au moins une ligne de prestation avec désignation.' };
      }

      const globalDiscountPct = Math.min(100, Math.max(0, Number(data.globalDiscountPct) || 0));
      const vatRate = Math.max(0, Number(data.vatRate) || 0);
      const totals = computeQuoteTotals(validItems, globalDiscountPct, vatRate);

      const invoice: Invoice = {
        ...data,
        id: generateId('inv'),
        number: cleanNumber,
        title: cleanTitle,
        items: validItems,
        globalDiscountPct,
        vatRate,
        paidDate: data.status === 'Payée' ? data.paidDate || data.issueDate : undefined,
        paymentMethod: data.status === 'Payée' ? data.paymentMethod || 'Virement bancaire' : undefined,
        paymentTerms: data.paymentTerms.trim(),
        notes: data.notes.trim(),
        ...totals,
        createdAt: new Date().toISOString(),
      };
      setInvoices((prev) => [invoice, ...prev]);
      logActivity(
        'invoice_added',
        'Nouvelle facture créée',
        `La facture ${invoice.number} (« ${invoice.title} ») a été enregistrée (${invoice.status}).`,
      );
      notify('success', 'Facture enregistrée', `La facture ${invoice.number} a bien été créée.`);
      return { ok: true, invoice };
    },
    [invoices, logActivity, notify],
  );

  const updateInvoice = useCallback(
    (
      id: string,
      patch: Partial<
        Omit<
          Invoice,
          | 'id'
          | 'createdAt'
          | 'subtotalHt'
          | 'globalDiscountAmount'
          | 'totalHt'
          | 'vatAmount'
          | 'totalTtc'
        >
      >,
    ) => {
      const target = invoices.find((inv) => inv.id === id);
      if (!target) {
        return { ok: false, error: 'Facture introuvable.' };
      }
      const cleanNumber = (patch.number ?? target.number).trim();
      const cleanTitle = (patch.title ?? target.title).trim();
      if (!cleanNumber) {
        return { ok: false, error: 'Le numéro de facture est obligatoire.' };
      }
      if (
        invoices.some((inv) => inv.id !== id && inv.number.toLowerCase() === cleanNumber.toLowerCase())
      ) {
        return { ok: false, error: `Une autre facture utilise déjà le numéro « ${cleanNumber} ».` };
      }
      if (!cleanTitle) {
        return { ok: false, error: "L'objet de la facture est obligatoire." };
      }
      const clientId = patch.clientId ?? target.clientId;
      if (!clientId) {
        return { ok: false, error: 'Veuillez sélectionner un client destinataire.' };
      }
      const issueDate = patch.issueDate ?? target.issueDate;
      const dueDate = patch.dueDate ?? target.dueDate;
      if (!issueDate || !dueDate || dueDate < issueDate) {
        return {
          ok: false,
          error: "La date d'échéance doit être postérieure ou égale à la date d'émission.",
        };
      }
      const rawItems = patch.items ?? target.items;
      const validItems = rawItems
        .map((item) => ({
          ...item,
          description: item.description.trim(),
          details: item.details?.trim() || '',
          quantity: Math.max(0, Number(item.quantity) || 0),
          unitPrice: Math.max(0, Number(item.unitPrice) || 0),
          discountPct: Math.min(100, Math.max(0, Number(item.discountPct) || 0)),
        }))
        .filter((item) => item.description.length > 0);
      if (validItems.length === 0) {
        return { ok: false, error: 'Ajoutez au moins une ligne de prestation avec désignation.' };
      }

      const globalDiscountPct = Math.min(
        100,
        Math.max(0, Number(patch.globalDiscountPct ?? target.globalDiscountPct) || 0),
      );
      const vatRate = Math.max(0, Number(patch.vatRate ?? target.vatRate) || 0);
      const totals = computeQuoteTotals(validItems, globalDiscountPct, vatRate);
      const nextStatus = patch.status ?? target.status;

      const next: Invoice = {
        ...target,
        ...patch,
        number: cleanNumber,
        title: cleanTitle,
        clientId,
        issueDate,
        dueDate,
        status: nextStatus,
        paidDate:
          nextStatus === 'Payée'
            ? patch.paidDate ?? target.paidDate ?? new Date().toISOString().slice(0, 10)
            : undefined,
        paymentMethod:
          nextStatus === 'Payée'
            ? patch.paymentMethod ?? target.paymentMethod ?? 'Virement bancaire'
            : undefined,
        items: validItems,
        globalDiscountPct,
        vatRate,
        paymentTerms: (patch.paymentTerms ?? target.paymentTerms).trim(),
        notes: (patch.notes ?? target.notes).trim(),
        ...totals,
      };
      setInvoices((prev) => prev.map((inv) => (inv.id === id ? next : inv)));
      logActivity(
        nextStatus === 'Payée' && target.status !== 'Payée' ? 'invoice_paid' : 'invoice_updated',
        nextStatus === 'Payée' && target.status !== 'Payée'
          ? 'Facture réglée'
          : 'Facture mise à jour',
        `La facture ${next.number} (« ${next.title} ») est désormais au statut ${next.status}.`,
      );
      notify('success', 'Facture mise à jour', `La facture ${next.number} a été sauvegardée.`);
      return { ok: true, invoice: next };
    },
    [invoices, logActivity, notify],
  );

  const markInvoicePaid = useCallback(
    (id: string, paymentMethod: PaymentMethod, paidDate: string) => {
      const target = invoices.find((inv) => inv.id === id);
      if (!target) {
        return { ok: false, error: 'Facture introuvable.' };
      }
      const cleanDate = paidDate || new Date().toISOString().slice(0, 10);
      const alreadyPaid = getInvoicePaidAmount(id, payments);
      const remaining = round2(Math.max(0, target.totalTtc - alreadyPaid));

      if (remaining > 0.01) {
        const payment: Payment = {
          id: generateId('pay'),
          invoiceId: target.id,
          invoiceNumber: target.number,
          clientId: target.clientId,
          amount: remaining,
          date: cleanDate,
          method: paymentMethod,
          reference: `SOLDE-${target.number}`,
          notes: alreadyPaid > 0 ? 'Solde final de la facture.' : 'Règlement intégral de la facture.',
          createdAt: new Date().toISOString(),
        };
        setPayments((prev) => [payment, ...prev]);
      }

      const next: Invoice = {
        ...target,
        status: 'Payée',
        paidDate: cleanDate,
        paymentMethod,
      };
      setInvoices((prev) => prev.map((inv) => (inv.id === id ? next : inv)));
      logActivity(
        'invoice_paid',
        'Facture payée',
        `Le règlement de la facture ${next.number} a été enregistré (${paymentMethod}, le ${cleanDate}).`,
      );
      notify('success', 'Paiement enregistré', `La facture ${next.number} est marquée comme payée.`);
      return { ok: true, invoice: next };
    },
    [invoices, logActivity, notify, payments],
  );

  // --- Payment CRUD ---
  const addPayment = useCallback(
    (data: {
      invoiceId: string;
      amount: number;
      date: string;
      method: PaymentMethod;
      reference: string;
      notes: string;
    }) => {
      const invoice = invoices.find((inv) => inv.id === data.invoiceId);
      if (!invoice) {
        return { ok: false, error: 'Veuillez sélectionner une facture valide.' };
      }
      if (invoice.status === 'Annulée') {
        return { ok: false, error: "Impossible d'enregistrer un paiement sur une facture annulée." };
      }
      const amount = round2(Number(data.amount) || 0);
      if (amount <= 0) {
        return { ok: false, error: 'Le montant du paiement doit être supérieur à 0 €.' };
      }
      const alreadyPaid = getInvoicePaidAmount(invoice.id, payments);
      const remaining = round2(Math.max(0, invoice.totalTtc - alreadyPaid));
      if (amount > remaining + 0.01) {
        return {
          ok: false,
          error: `Le montant saisi dépasse le solde restant dû (${remaining.toFixed(2)} €).`,
        };
      }
      const cleanDate = data.date || new Date().toISOString().slice(0, 10);
      const payment: Payment = {
        id: generateId('pay'),
        invoiceId: invoice.id,
        invoiceNumber: invoice.number,
        clientId: invoice.clientId,
        amount,
        date: cleanDate,
        method: data.method,
        reference: data.reference.trim(),
        notes: data.notes.trim(),
        createdAt: new Date().toISOString(),
      };
      setPayments((prev) => [payment, ...prev]);

      const newPaidTotal = round2(alreadyPaid + amount);
      const isSettled = newPaidTotal >= invoice.totalTtc - 0.01;
      const nextStatus = isSettled ? 'Payée' : 'Partiellement payée';

      setInvoices((prev) =>
        prev.map((inv) =>
          inv.id === invoice.id
            ? {
                ...inv,
                status: nextStatus,
                paidDate: isSettled ? cleanDate : inv.paidDate,
                paymentMethod: isSettled ? data.method : inv.paymentMethod,
              }
            : inv,
        ),
      );

      logActivity(
        isSettled ? 'invoice_paid' : 'payment_added',
        isSettled ? 'Facture soldée' : 'Paiement partiel enregistré',
        `${amount.toFixed(2)} € reçus sur ${invoice.number} (${data.method}).${isSettled ? ' Facture intégralement payée.' : ` Reste dû : ${round2(Math.max(0, invoice.totalTtc - newPaidTotal)).toFixed(2)} €.`}`,
      );
      notify(
        'success',
        isSettled ? 'Facture intégralement payée' : 'Paiement enregistré',
        `${amount.toFixed(2)} € enregistrés sur ${invoice.number}.`,
      );
      return { ok: true, payment };
    },
    [invoices, logActivity, notify, payments],
  );

  const deletePayment = useCallback(
    (id: string) => {
      const target = payments.find((p) => p.id === id);
      if (!target) return;
      const remainingPayments = payments.filter((p) => p.id !== id);
      setPayments(remainingPayments);

      const invoice = invoices.find((inv) => inv.id === target.invoiceId);
      if (invoice && invoice.status !== 'Annulée') {
        const newPaid = getInvoicePaidAmount(invoice.id, remainingPayments);
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const nextStatus =
          newPaid >= invoice.totalTtc - 0.01 && invoice.totalTtc > 0
            ? 'Payée'
            : newPaid > 0
              ? 'Partiellement payée'
              : invoice.dueDate && invoice.dueDate < today
                ? 'En retard'
                : 'Émise';
        setInvoices((prev) =>
          prev.map((inv) =>
            inv.id === invoice.id
              ? {
                  ...inv,
                  status: nextStatus,
                  paidDate: nextStatus === 'Payée' ? inv.paidDate : undefined,
                  paymentMethod: nextStatus === 'Payée' ? inv.paymentMethod : undefined,
                }
              : inv,
          ),
        );
      }

      logActivity(
        'payment_deleted',
        'Paiement supprimé',
        `Un paiement de ${target.amount.toFixed(2)} € sur ${target.invoiceNumber} a été retiré.`,
      );
      notify('info', 'Paiement supprimé', `Le solde de ${target.invoiceNumber} a été recalculé.`);
    },
    [invoices, logActivity, notify, payments],
  );

  const convertQuoteToInvoice = useCallback(
    (quoteId: string) => {
      const quote = quotes.find((q) => q.id === quoteId);
      if (!quote) {
        return { ok: false, error: 'Devis introuvable.' };
      }
      const now = new Date();
      const issueDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30);
      const dueDate = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;

      const number = generateNextInvoiceNumber(invoices);
      const items = quote.items.map((item) => ({ ...item, id: generateId('ii') }));
      const totals = computeQuoteTotals(items, quote.globalDiscountPct, quote.vatRate);

      const invoice: Invoice = {
        id: generateId('inv'),
        number,
        quoteId: quote.id,
        quoteNumber: quote.number,
        title: quote.title,
        clientId: quote.clientId,
        issueDate,
        dueDate,
        status: 'Émise',
        items,
        globalDiscountPct: quote.globalDiscountPct,
        vatRate: quote.vatRate,
        paymentTerms: quote.paymentTerms || 'Paiement à 30 jours par virement bancaire.',
        notes: `Facture générée depuis le devis ${quote.number}.`,
        ...totals,
        createdAt: new Date().toISOString(),
      };
      setInvoices((prev) => [invoice, ...prev]);
      logActivity(
        'invoice_added',
        'Devis converti en facture',
        `La facture ${invoice.number} a été créée à partir du devis ${quote.number}.`,
      );
      notify('success', 'Facture créée', `Le devis ${quote.number} a été converti en ${invoice.number}.`);
      return { ok: true, invoice };
    },
    [invoices, logActivity, notify, quotes],
  );

  const deleteInvoice = useCallback(
    (id: string) => {
      const target = invoices.find((inv) => inv.id === id);
      if (!target) return;
      setInvoices((prev) => prev.filter((inv) => inv.id !== id));
      setPayments((prev) => prev.filter((p) => p.invoiceId !== id));
      logActivity(
        'invoice_deleted',
        'Facture supprimée',
        `La facture ${target.number} (« ${target.title} ») a été supprimée.`,
      );
      notify('info', 'Facture supprimée', `La facture ${target.number} a été retirée.`);
    },
    [invoices, logActivity, notify],
  );

  // --- Finance CRUD ---
  const addFinanceTransaction = useCallback(
    (data: Omit<FinanceTransaction, 'id' | 'createdAt'>) => {
      const cleanTitle = data.title.trim();
      if (!cleanTitle) {
        return { ok: false, error: 'Le libellé de la transaction est obligatoire.' };
      }
      const amount = round2(Number(data.amount) || 0);
      if (amount <= 0) {
        return { ok: false, error: 'Le montant doit être supérieur à 0 €.' };
      }
      if (!data.date) {
        return { ok: false, error: 'Veuillez sélectionner une date.' };
      }
      const transaction: FinanceTransaction = {
        ...data,
        id: generateId('fin'),
        title: cleanTitle,
        amount,
        vendorOrSource: data.vendorOrSource.trim(),
        reference: data.reference.trim(),
        notes: data.notes.trim(),
        createdAt: new Date().toISOString(),
      };
      setFinanceTransactions((prev) => [transaction, ...prev]);
      logActivity(
        'finance_added',
        transaction.type === 'Revenu' ? 'Nouveau revenu enregistré' : 'Nouvelle dépense enregistrée',
        `« ${transaction.title} » (${transaction.category}) : ${transaction.type === 'Revenu' ? '+' : '-'}${amount.toFixed(2)} € (${transaction.status}).`,
      );
      notify(
        'success',
        transaction.type === 'Revenu' ? 'Revenu ajouté' : 'Dépense ajoutée',
        `« ${transaction.title} » (${amount.toFixed(2)} €) a été enregistré.`,
      );
      return { ok: true, transaction };
    },
    [logActivity, notify],
  );

  const updateFinanceTransaction = useCallback(
    (id: string, patch: Partial<Omit<FinanceTransaction, 'id' | 'createdAt'>>) => {
      const target = financeTransactions.find((t) => t.id === id);
      if (!target) {
        return { ok: false, error: 'Transaction introuvable.' };
      }
      const cleanTitle = (patch.title ?? target.title).trim();
      if (!cleanTitle) {
        return { ok: false, error: 'Le libellé de la transaction est obligatoire.' };
      }
      const amount = round2(Number(patch.amount ?? target.amount) || 0);
      if (amount <= 0) {
        return { ok: false, error: 'Le montant doit être supérieur à 0 €.' };
      }
      const next: FinanceTransaction = {
        ...target,
        ...patch,
        title: cleanTitle,
        amount,
        vendorOrSource: (patch.vendorOrSource ?? target.vendorOrSource).trim(),
        reference: (patch.reference ?? target.reference).trim(),
        notes: (patch.notes ?? target.notes).trim(),
      };
      setFinanceTransactions((prev) => prev.map((t) => (t.id === id ? next : t)));
      logActivity(
        'finance_updated',
        'Écriture financière modifiée',
        `« ${next.title} » mise à jour (${next.type}, ${next.amount.toFixed(2)} €, ${next.status}).`,
      );
      notify('success', 'Transaction mise à jour', `« ${next.title} » a été sauvegardée.`);
      return { ok: true, transaction: next };
    },
    [financeTransactions, logActivity, notify],
  );

  const deleteFinanceTransaction = useCallback(
    (id: string) => {
      const target = financeTransactions.find((t) => t.id === id);
      if (!target) return;
      setFinanceTransactions((prev) => prev.filter((t) => t.id !== id));
      logActivity(
        'finance_deleted',
        'Écriture financière supprimée',
        `« ${target.title} » (${target.type}, ${target.amount.toFixed(2)} €) a été supprimée.`,
      );
      notify('info', 'Transaction supprimée', `« ${target.title} » a été retirée.`);
    },
    [financeTransactions, logActivity, notify],
  );

  // --- Document Storage CRUD ---
  const addDocument = useCallback(
    (data: Omit<StoredDocument, 'id' | 'createdAt' | 'updatedAt'>) => {
      const cleanName = data.name.trim();
      if (!cleanName) {
        return { ok: false, error: 'Le nom du document est obligatoire.' };
      }
      const now = new Date().toISOString();
      const doc: StoredDocument = {
        ...data,
        id: generateId('doc'),
        name: cleanName,
        reference: data.reference.trim(),
        notes: data.notes.trim(),
        tags: data.tags.map((t) => t.trim()).filter(Boolean),
        createdAt: now,
        updatedAt: now,
      };
      setDocuments((prev) => [doc, ...prev]);
      logActivity(
        'document_added',
        'Document ajouté',
        `« ${doc.name} » classé dans ${doc.folder} (${doc.fileName}).`,
      );
      notify('success', 'Document enregistré', `« ${doc.name} » est disponible dans ${doc.folder}.`);
      return { ok: true, document: doc };
    },
    [logActivity, notify],
  );

  const updateDocument = useCallback(
    (
      id: string,
      patch: Partial<Omit<StoredDocument, 'id' | 'createdAt'>>,
      silent = false,
    ) => {
      const target = documents.find((d) => d.id === id);
      if (!target) {
        return { ok: false, error: 'Document introuvable.' };
      }
      const cleanName = (patch.name ?? target.name).trim();
      if (!cleanName) {
        return { ok: false, error: 'Le nom du document est obligatoire.' };
      }
      const next: StoredDocument = {
        ...target,
        ...patch,
        name: cleanName,
        reference: (patch.reference ?? target.reference).trim(),
        notes: (patch.notes ?? target.notes).trim(),
        tags: (patch.tags ?? target.tags).map((t) => t.trim()).filter(Boolean),
        updatedAt: new Date().toISOString(),
      };
      setDocuments((prev) => prev.map((d) => (d.id === id ? next : d)));
      if (!silent) {
        logActivity(
          'document_updated',
          'Document modifié',
          `« ${next.name} » mis à jour dans le dossier ${next.folder}.`,
        );
        notify('success', 'Document mis à jour', `« ${next.name} » a été sauvegardé.`);
      }
      return { ok: true, document: next };
    },
    [documents, logActivity, notify],
  );

  const toggleDocumentStar = useCallback((id: string) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === id ? { ...d, starred: !d.starred } : d)),
    );
  }, []);

  const deleteDocument = useCallback(
    (id: string) => {
      const target = documents.find((d) => d.id === id);
      if (!target) return;
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      if (target.hasBinaryBlob) {
        void deleteDocumentBlob(id);
      }
      logActivity(
        'document_deleted',
        'Document supprimé',
        `« ${target.name} » (${target.folder}) a été retiré de l’espace de stockage.`,
      );
      notify('info', 'Document supprimé', `« ${target.name} » a été supprimé.`);
    },
    [documents, logActivity, notify],
  );

  // --- Project CRUD ---
  const addProject = useCallback(
    (data: Omit<Project, 'id' | 'code' | 'createdAt' | 'updatedAt'> & { code?: string }) => {
      const cleanName = data.name.trim();
      if (!cleanName) {
        return { ok: false, error: 'Le nom du projet est obligatoire.' };
      }
      if (!data.clientId) {
        return { ok: false, error: 'Veuillez sélectionner un client associé.' };
      }
      if (data.startDate && data.endDate && data.endDate < data.startDate) {
        return { ok: false, error: 'La date de fin doit être postérieure ou égale à la date de début.' };
      }
      const budget = Math.max(0, round2(Number(data.budget) || 0));
      const spent = Math.max(0, round2(Number(data.spent) || 0));
      const milestones = data.milestones ?? [];
      const progress =
        data.status === 'Terminé'
          ? 100
          : data.autoProgressFromMilestones && milestones.length > 0
            ? computeMilestoneProgress(milestones)
            : clampProgress(data.progress);
      const now = new Date().toISOString();
      const project: Project = {
        ...data,
        id: generateId('prj'),
        code: (data.code ?? '').trim() || generateNextProjectCode(projects),
        name: cleanName,
        budget,
        spent,
        progress,
        milestones,
        teamMemberIds: Array.from(new Set(data.teamMemberIds ?? [])),
        description: (data.description ?? '').trim(),
        createdAt: now,
        updatedAt: now,
      };
      setProjects((prev) => [project, ...prev]);
      const clientName = clients.find((c) => c.id === project.clientId)?.companyName ?? '';
      logActivity(
        'project_added',
        'Nouveau projet créé',
        `${project.code} · ${project.name}${clientName ? ` (${clientName})` : ''} a été créé.`,
      );
      notify('success', 'Projet créé', `${project.code} — ${project.name} a été ajouté.`);
      return { ok: true, project };
    },
    [clients, logActivity, notify, projects],
  );

  const updateProject = useCallback(
    (id: string, patch: Partial<Omit<Project, 'id' | 'createdAt'>>, silent = false) => {
      const target = projects.find((p) => p.id === id);
      if (!target) {
        return { ok: false, error: 'Projet introuvable.' };
      }
      const nextName = (patch.name ?? target.name).trim();
      if (!nextName) {
        return { ok: false, error: 'Le nom du projet est obligatoire.' };
      }
      const nextStart = patch.startDate ?? target.startDate;
      const nextEnd = patch.endDate ?? target.endDate;
      if (nextStart && nextEnd && nextEnd < nextStart) {
        return { ok: false, error: 'La date de fin doit être postérieure ou égale à la date de début.' };
      }
      const nextStatus = patch.status ?? target.status;
      const nextMilestones = patch.milestones ?? target.milestones;
      const nextAuto = patch.autoProgressFromMilestones ?? target.autoProgressFromMilestones;
      const rawProgress = patch.progress ?? target.progress;
      const nextProgress =
        nextStatus === 'Terminé'
          ? 100
          : nextAuto && nextMilestones.length > 0
            ? computeMilestoneProgress(nextMilestones)
            : clampProgress(rawProgress);

      const updated: Project = {
        ...target,
        ...patch,
        name: nextName,
        budget: Math.max(0, round2(Number(patch.budget ?? target.budget) || 0)),
        spent: Math.max(0, round2(Number(patch.spent ?? target.spent) || 0)),
        status: nextStatus,
        milestones: nextMilestones,
        autoProgressFromMilestones: nextAuto,
        progress: nextProgress,
        teamMemberIds: Array.from(new Set(patch.teamMemberIds ?? target.teamMemberIds)),
        description: (patch.description ?? target.description).trim(),
        updatedAt: new Date().toISOString(),
      };
      setProjects((prev) => prev.map((p) => (p.id === id ? updated : p)));
      if (!silent) {
        logActivity(
          'project_updated',
          'Projet mis à jour',
          `${updated.code} · ${updated.name} (${updated.status} · ${updated.progress} %).`,
        );
        notify('success', 'Projet mis à jour', `${updated.code} — ${updated.name} sauvegardé.`);
      }
      return { ok: true, project: updated };
    },
    [logActivity, notify, projects],
  );

  const toggleProjectMilestone = useCallback(
    (projectId: string, milestoneId: string) => {
      const target = projects.find((p) => p.id === projectId);
      if (!target) return;
      const nextMilestones = target.milestones.map((m) =>
        m.id === milestoneId ? { ...m, completed: !m.completed } : m,
      );
      const nextProgress =
        target.autoProgressFromMilestones && nextMilestones.length > 0
          ? computeMilestoneProgress(nextMilestones)
          : target.progress;
      const updated: Project = {
        ...target,
        milestones: nextMilestones,
        progress: target.status === 'Terminé' ? 100 : nextProgress,
        updatedAt: new Date().toISOString(),
      };
      setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
    },
    [projects],
  );

  const deleteProject = useCallback(
    (id: string) => {
      const target = projects.find((p) => p.id === id);
      if (!target) return;
      setProjects((prev) => prev.filter((p) => p.id !== id));
      logActivity(
        'project_deleted',
        'Projet supprimé',
        `${target.code} · ${target.name} a été retiré du portefeuille.`,
      );
      notify('info', 'Projet supprimé', `${target.code} — ${target.name} a été supprimé.`);
    },
    [logActivity, notify, projects],
  );

  // --- Task CRUD ---
  const addTask = useCallback(
    (data: Omit<TaskItem, 'id' | 'code' | 'createdAt' | 'updatedAt'> & { code?: string }) => {
      const cleanTitle = data.title.trim();
      if (!cleanTitle) {
        return { ok: false, error: 'Le titre de la tâche est obligatoire.' };
      }
      const now = new Date().toISOString();
      const task: TaskItem = {
        ...data,
        id: generateId('tsk'),
        code: (data.code ?? '').trim() || generateNextTaskCode(tasks),
        title: cleanTitle,
        description: (data.description ?? '').trim(),
        tags: (data.tags ?? []).map((t) => t.trim()).filter(Boolean),
        checklist: data.checklist ?? [],
        completedAt: data.status === 'Terminée' ? getTodayIso() : undefined,
        createdAt: now,
        updatedAt: now,
      };
      setTasks((prev) => [task, ...prev]);
      const emp = task.assigneeId ? employees.find((e) => e.id === task.assigneeId) : undefined;
      logActivity(
        'task_added',
        'Nouvelle tâche créée',
        `${task.code} · ${task.title}${emp ? ` (assignée à ${emp.firstName} ${emp.lastName})` : ''}.`,
      );
      notify('success', 'Tâche créée', `${task.code} — ${task.title} ajoutée au tableau.`);
      return { ok: true, task };
    },
    [employees, logActivity, notify, tasks],
  );

  const updateTask = useCallback(
    (id: string, patch: Partial<Omit<TaskItem, 'id' | 'createdAt'>>, silent = false) => {
      const target = tasks.find((t) => t.id === id);
      if (!target) {
        return { ok: false, error: 'Tâche introuvable.' };
      }
      const nextTitle = (patch.title ?? target.title).trim();
      if (!nextTitle) {
        return { ok: false, error: 'Le titre de la tâche est obligatoire.' };
      }
      const nextStatus = patch.status ?? target.status;
      const completedAt =
        nextStatus === 'Terminée' ? target.completedAt ?? getTodayIso() : undefined;

      const updated: TaskItem = {
        ...target,
        ...patch,
        title: nextTitle,
        description: (patch.description ?? target.description).trim(),
        status: nextStatus,
        tags: (patch.tags ?? target.tags).map((t) => t.trim()).filter(Boolean),
        checklist: patch.checklist ?? target.checklist,
        completedAt,
        updatedAt: new Date().toISOString(),
      };
      setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
      if (!silent) {
        logActivity(
          'task_updated',
          'Tâche mise à jour',
          `${updated.code} · ${updated.title} (${updated.status}).`,
        );
        notify('success', 'Tâche mise à jour', `${updated.code} déplacée vers « ${updated.status} ».`);
      }
      return { ok: true, task: updated };
    },
    [logActivity, notify, tasks],
  );

  const toggleTaskChecklistItem = useCallback((taskId: string, itemId: string) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        return {
          ...t,
          checklist: t.checklist.map((item) =>
            item.id === itemId ? { ...item, done: !item.done } : item,
          ),
          updatedAt: new Date().toISOString(),
        };
      }),
    );
  }, []);

  const deleteTask = useCallback(
    (id: string) => {
      const target = tasks.find((t) => t.id === id);
      if (!target) return;
      setTasks((prev) => prev.filter((t) => t.id !== id));
      logActivity(
        'task_deleted',
        'Tâche supprimée',
        `${target.code} · ${target.title} a été supprimée.`,
      );
      notify('info', 'Tâche supprimée', `${target.code} — ${target.title} a été retirée.`);
    },
    [logActivity, notify, tasks],
  );

  // --- Batch Import ---
  const importClientsBatch = useCallback(
    (items: Array<Omit<Client, 'id' | 'createdAt'>>) => {
      if (!items.length) return 0;
      const now = new Date().toISOString();
      const created: Client[] = items.map((item) => ({
        ...item,
        id: generateId('cli'),
        createdAt: now,
      }));
      setClients((prev) => [...created, ...prev]);
      logActivity(
        'client_added',
        'Import de clients terminé',
        `${created.length} client(s) importé(s) depuis Excel/CSV.`,
      );
      notify(
        'success',
        'Importation réussie',
        `${created.length} client(s) ajouté(s) à la base de données.`,
      );
      return created.length;
    },
    [logActivity, notify],
  );

  const importEmployeesBatch = useCallback(
    (items: Array<Omit<Employee, 'id' | 'createdAt'>>) => {
      if (!items.length) return 0;
      const now = new Date().toISOString();
      const created: Employee[] = items.map((item) => ({
        ...item,
        id: generateId('emp'),
        createdAt: now,
      }));
      setEmployees((prev) => [...created, ...prev]);
      logActivity(
        'employee_added',
        'Import de personnels terminé',
        `${created.length} collaborateur(s) importé(s) depuis Excel/CSV.`,
      );
      notify(
        'success',
        'Importation réussie',
        `${created.length} collaborateur(s) ajouté(s) à la base de données.`,
      );
      return created.length;
    },
    [logActivity, notify],
  );

  const importFinanceBatch = useCallback(
    (items: Array<Omit<FinanceTransaction, 'id' | 'createdAt'>>) => {
      if (!items.length) return 0;
      const now = new Date().toISOString();
      const created: FinanceTransaction[] = items.map((item) => ({
        ...item,
        id: generateId('fin'),
        createdAt: now,
      }));
      setFinanceTransactions((prev) => [...created, ...prev]);
      logActivity(
        'finance_added',
        "Import d'opérations financières terminé",
        `${created.length} opération(s) importée(s) depuis Excel/CSV.`,
      );
      notify(
        'success',
        'Importation réussie',
        `${created.length} opération(s) financière(s) ajoutée(s).`,
      );
      return created.length;
    },
    [logActivity, notify],
  );

  const importEventsBatch = useCallback(
    (items: Array<Omit<CalendarEvent, 'id' | 'createdAt'>>) => {
      if (!items.length) return 0;
      const now = new Date().toISOString();
      const created: CalendarEvent[] = items.map((item) => ({
        ...item,
        id: generateId('evt'),
        createdAt: now,
      }));
      setEvents((prev) => [...created, ...prev]);
      logActivity(
        'event_added',
        "Import d'événements terminé",
        `${created.length} événement(s) importé(s) dans le calendrier depuis Excel/CSV.`,
      );
      notify(
        'success',
        'Importation réussie',
        `${created.length} événement(s) ajouté(s) au calendrier.`,
      );
      return created.length;
    },
    [logActivity, notify],
  );

  // --- Settings & Users ---
  const updateCompany = useCallback(
    (data: CompanySettings) => {
      setCompany(data);
      logActivity(
        'settings_updated',
        "Profil de l'entreprise modifié",
        `Les informations de ${data.name} ont été actualisées.`,
      );
      notify('success', 'Paramètres enregistrés', "Les informations de l'entreprise sont à jour.");
    },
    [logActivity, notify],
  );

  const updatePreferences = useCallback(
    (patch: Partial<AppPreferences>) => {
      setPreferences((prev) => ({ ...prev, ...patch }));
      notify('success', 'Préférences mises à jour');
    },
    [notify],
  );

  const toggleTheme = useCallback(() => {
    setPreferences((prev) => ({
      ...prev,
      theme: prev.theme === 'light' ? 'dark' : 'light',
    }));
  }, []);

  const addUserAccount = useCallback(
    (data: Omit<UserAccount, 'id' | 'lastActive'>) => {
      const duplicate = users.some(
        (u) => u.email.trim().toLowerCase() === data.email.trim().toLowerCase(),
      );
      if (duplicate) {
        return { ok: false, error: 'Un compte utilisateur utilise déjà cette adresse e-mail.' };
      }
      const account: UserAccount = {
        ...data,
        email: data.email.trim(),
        id: generateId('usr'),
        lastActive: new Date().toISOString(),
      };
      setUsers((prev) => [...prev, account]);
      notify('success', 'Utilisateur ajouté', `${account.fullName} (${account.role}) a été créé.`);
      return { ok: true };
    },
    [notify, users],
  );

  const updateUserAccount = useCallback(
    (id: string, patch: Partial<Omit<UserAccount, 'id'>>) => {
      setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, ...patch } : u)));
      notify('success', 'Compte mis à jour');
    },
    [notify],
  );

  const deleteUserAccount = useCallback(
    (id: string) => {
      if (users.length <= 1) {
        notify('error', 'Action impossible', 'Vous devez conserver au moins un compte administrateur.');
        return;
      }
      setUsers((prev) => prev.filter((u) => u.id !== id));
      if (currentUserId === id) {
        const next = users.find((u) => u.id !== id);
        if (next) setCurrentUserIdState(next.id);
      }
      notify('info', 'Utilisateur supprimé');
    },
    [currentUserId, notify, users],
  );

  const setCurrentUserId = useCallback(
    (id: string) => {
      setCurrentUserIdState(id);
      const found = users.find((u) => u.id === id);
      if (found) {
        notify('info', 'Profil actif modifié', `Session basculée sur ${found.fullName} (${found.role}).`);
      }
    },
    [notify, users],
  );

  // --- Notifications ---
  const notificationSettings = useMemo(
    () => ({
      ...DEFAULT_NOTIFICATION_SETTINGS,
      ...(preferences.notificationSettings ?? {}),
    }),
    [preferences.notificationSettings],
  );

  const smartNotifications = useMemo<SmartNotification[]>(() => {
    if (!preferences.notificationsEnabled) return [];
    return generateSmartNotifications({
      clients,
      employees,
      events,
      projects,
      tasks,
      invoices,
      payments,
      settings: notificationSettings,
      readIds: readNotificationIds,
      dismissedIds: dismissedNotificationIds,
    });
  }, [
    preferences.notificationsEnabled,
    clients,
    employees,
    events,
    projects,
    tasks,
    invoices,
    payments,
    notificationSettings,
    readNotificationIds,
    dismissedNotificationIds,
  ]);

  const unreadCount = useMemo(
    () =>
      preferences.notificationsEnabled
        ? smartNotifications.filter((n) => !n.read).length
        : 0,
    [preferences.notificationsEnabled, smartNotifications],
  );

  const urgentNotificationCount = useMemo(
    () =>
      preferences.notificationsEnabled
        ? smartNotifications.filter((n) => !n.read && n.severity === 'urgent').length
        : 0,
    [preferences.notificationsEnabled, smartNotifications],
  );

  const markNotificationRead = useCallback((id: string) => {
    setReadNotificationIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setReadNotificationIds((prev) => {
      const next = new Set(prev);
      smartNotifications.forEach((n) => next.add(n.id));
      return Array.from(next);
    });
    setActivities((prev) => prev.map((a) => ({ ...a, read: true })));
  }, [smartNotifications]);

  const dismissNotification = useCallback((id: string) => {
    setDismissedNotificationIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const restoreDismissedNotifications = useCallback(() => {
    setDismissedNotificationIds([]);
    notify('info', 'Alertes restaurées', 'Toutes les alertes masquées sont de nouveau visibles.');
  }, [notify]);

  const markAllActivitiesRead = useCallback(() => {
    setActivities((prev) => prev.map((a) => ({ ...a, read: true })));
  }, []);

  const markActivityRead = useCallback((id: string) => {
    setActivities((prev) => prev.map((a) => (a.id === id ? { ...a, read: true } : a)));
  }, []);

  const clearActivities = useCallback(() => {
    setActivities([]);
    notify('info', 'Journal effacé', 'Toutes les entrées du journal d’activité ont été supprimées.');
  }, [notify]);

  // --- Reset / Clear ---
  const resetDemoData = useCallback(() => {
    setEmployees(INITIAL_EMPLOYEES);
    setClients(INITIAL_CLIENTS);
    setPacks(INITIAL_PACKS);
    setEvents(INITIAL_EVENTS);
    setQuotes(INITIAL_QUOTES);
    setInvoices(INITIAL_INVOICES);
    setPayments(INITIAL_PAYMENTS);
    setFinanceTransactions(INITIAL_FINANCE_TRANSACTIONS);
    setDocuments(INITIAL_DOCUMENTS);
    setProjects(INITIAL_PROJECTS);
    setTasks(INITIAL_TASKS);
    void clearAllDocumentBlobs();
    setActivities(INITIAL_ACTIVITIES);
    setCompany(INITIAL_COMPANY_SETTINGS);
    setUsers(INITIAL_USERS);
    setCurrentUserIdState(INITIAL_USERS[0].id);
    setReadNotificationIds([]);
    setDismissedNotificationIds([]);
    notify('success', 'Données réinitialisées', "Le jeu de données initial d'Expert Digital a été restauré.");
  }, [notify]);

  const clearAllData = useCallback(() => {
    setEmployees([]);
    setClients([]);
    setEvents([]);
    setQuotes([]);
    setInvoices([]);
    setPayments([]);
    setFinanceTransactions([]);
    setDocuments([]);
    setProjects([]);
    setTasks([]);
    void clearAllDocumentBlobs();
    setActivities([]);
    setReadNotificationIds([]);
    setDismissedNotificationIds([]);
    setPacks(INITIAL_PACKS);
    notify('info', 'Données effacées', 'Toutes les données et fichiers stockés ont été vidés. Les 4 packs restent prêts.');
  }, [notify]);

  const value = useMemo<StoreContextValue>(
    () => ({
      activePage,
      setActivePage,
      focusTarget,
      clearFocusTarget,
      navigateToItem,
      employees,
      clients,
      packs,
      events,
      quotes,
      invoices,
      payments,
      financeTransactions,
      documents,
      projects,
      tasks,
      activities,
      company,
      users,
      currentUser,
      preferences,
      addEmployee,
      updateEmployee,
      deleteEmployee,
      addClient,
      updateClient,
      deleteClient,
      addPack,
      updatePack,
      deletePack,
      addEvent,
      updateEvent,
      deleteEvent,
      addQuote,
      updateQuote,
      deleteQuote,
      addInvoice,
      updateInvoice,
      markInvoicePaid,
      convertQuoteToInvoice,
      deleteInvoice,
      addPayment,
      deletePayment,
      addFinanceTransaction,
      updateFinanceTransaction,
      deleteFinanceTransaction,
      addDocument,
      updateDocument,
      toggleDocumentStar,
      deleteDocument,
      addProject,
      updateProject,
      toggleProjectMilestone,
      deleteProject,
      addTask,
      updateTask,
      toggleTaskChecklistItem,
      deleteTask,
      importClientsBatch,
      importEmployeesBatch,
      importFinanceBatch,
      importEventsBatch,
      updateCompany,
      updatePreferences,
      toggleTheme,
      addUserAccount,
      updateUserAccount,
      deleteUserAccount,
      setCurrentUserId,
      smartNotifications,
      unreadCount,
      urgentNotificationCount,
      dismissedNotificationCount: dismissedNotificationIds.length,
      markNotificationRead,
      markAllNotificationsRead,
      dismissNotification,
      restoreDismissedNotifications,
      markAllActivitiesRead,
      markActivityRead,
      clearActivities,
      resetDemoData,
      clearAllData,
      toasts,
      notify,
      dismissToast,
      confirmState,
      askConfirm,
      closeConfirm,
    }),
    [
      activePage,
      focusTarget,
      clearFocusTarget,
      navigateToItem,
      employees,
      clients,
      packs,
      events,
      quotes,
      invoices,
      payments,
      financeTransactions,
      documents,
      projects,
      tasks,
      activities,
      company,
      users,
      currentUser,
      preferences,
      addEmployee,
      updateEmployee,
      deleteEmployee,
      addClient,
      updateClient,
      deleteClient,
      addPack,
      updatePack,
      deletePack,
      addEvent,
      updateEvent,
      deleteEvent,
      addQuote,
      updateQuote,
      deleteQuote,
      addInvoice,
      updateInvoice,
      markInvoicePaid,
      convertQuoteToInvoice,
      deleteInvoice,
      addPayment,
      deletePayment,
      addFinanceTransaction,
      updateFinanceTransaction,
      deleteFinanceTransaction,
      addDocument,
      updateDocument,
      toggleDocumentStar,
      deleteDocument,
      addProject,
      updateProject,
      toggleProjectMilestone,
      deleteProject,
      addTask,
      updateTask,
      toggleTaskChecklistItem,
      deleteTask,
      importClientsBatch,
      importEmployeesBatch,
      importFinanceBatch,
      importEventsBatch,
      updateCompany,
      updatePreferences,
      toggleTheme,
      addUserAccount,
      updateUserAccount,
      deleteUserAccount,
      setCurrentUserId,
      smartNotifications,
      unreadCount,
      urgentNotificationCount,
      dismissedNotificationIds,
      markNotificationRead,
      markAllNotificationsRead,
      dismissNotification,
      restoreDismissedNotifications,
      markAllActivitiesRead,
      markActivityRead,
      clearActivities,
      resetDemoData,
      clearAllData,
      toasts,
      notify,
      dismissToast,
      confirmState,
      askConfirm,
      closeConfirm,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
