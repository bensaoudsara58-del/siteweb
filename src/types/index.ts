export type PageId =
  | 'dashboard'
  | 'employees'
  | 'clients'
  | 'packs'
  | 'projects'
  | 'tasks'
  | 'calendar'
  | 'quotes'
  | 'invoices'
  | 'payments'
  | 'finance'
  | 'documents'
  | 'assistant'
  | 'import_export'
  | 'notifications'
  | 'activity_log'
  | 'reports'
  | 'settings';

export type EmployeeStatus = 'Actif' | 'Inactif';
export type ContractType = 'CDI' | 'CDD' | 'Freelance' | 'Stage' | 'Alternance';
export type ClientStatus = 'Actif' | 'En attente' | 'Inactif';
export type UserRole = 'Administrateur' | 'Manager' | 'Collaborateur';
export type PackIconName = 'Share2' | 'Globe' | 'Search' | 'TrendingUp' | 'Layers' | 'Megaphone' | 'Code2' | 'BarChart3';
export type DateFormatOption = 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'DD MMM YYYY';
export type DensityOption = 'Confort' | 'Compact';

export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  position: string;
  department: string;
  hireDate: string; // YYYY-MM-DD
  contractType: ContractType;
  monthlySalary?: number | null;
  status: EmployeeStatus;
  address: string;
  notes: string;
  photoUrl?: string;
  createdAt: string;
}

export interface Client {
  id: string;
  companyName: string;
  contactLastName: string;
  contactFirstName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  country: string;
  sector: string;
  website: string;
  registrationDate: string; // YYYY-MM-DD
  packIds: string[]; // One or more packs
  contractAmount: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: ClientStatus;
  description: string;
  createdAt: string;
}

export interface Pack {
  id: string;
  name: string;
  slug: string;
  icon: PackIconName;
  accentColor: string;
  imageUrl?: string;
  description: string;
  services: string[];
  startingPrice: number;
  billingCycle: 'Mensuel' | 'Projet' | 'Trimestriel';
  createdAt: string;
}

export type ActivityType =
  | 'client_added'
  | 'client_updated'
  | 'client_deleted'
  | 'employee_added'
  | 'employee_updated'
  | 'employee_deleted'
  | 'pack_assigned'
  | 'pack_added'
  | 'pack_updated'
  | 'pack_deleted'
  | 'event_added'
  | 'event_updated'
  | 'event_deleted'
  | 'quote_added'
  | 'quote_updated'
  | 'quote_deleted'
  | 'invoice_added'
  | 'invoice_updated'
  | 'invoice_paid'
  | 'invoice_deleted'
  | 'payment_added'
  | 'payment_deleted'
  | 'finance_added'
  | 'finance_updated'
  | 'finance_deleted'
  | 'document_added'
  | 'document_updated'
  | 'document_deleted'
  | 'project_added'
  | 'project_updated'
  | 'project_deleted'
  | 'task_added'
  | 'task_updated'
  | 'task_deleted'
  | 'settings_updated';

export type QuoteStatus = 'Brouillon' | 'Envoyé' | 'Accepté' | 'Refusé' | 'Expiré';

export interface QuoteLineItem {
  id: string;
  packId?: string;
  description: string;
  details?: string;
  quantity: number;
  unitPrice: number;
  discountPct: number;
}

export interface Quote {
  id: string;
  number: string;
  title: string;
  clientId: string;
  issueDate: string; // YYYY-MM-DD
  validUntil: string; // YYYY-MM-DD
  status: QuoteStatus;
  items: QuoteLineItem[];
  globalDiscountPct: number;
  vatRate: number;
  paymentTerms: string;
  notes: string;
  subtotalHt: number;
  globalDiscountAmount: number;
  totalHt: number;
  vatAmount: number;
  totalTtc: number;
  createdAt: string;
}

export type InvoiceStatus =
  | 'Brouillon'
  | 'Émise'
  | 'Partiellement payée'
  | 'Payée'
  | 'En retard'
  | 'Annulée';
export type PaymentMethod =
  | 'Virement bancaire'
  | 'Carte bancaire'
  | 'Chèque'
  | 'Prélèvement'
  | 'Espèces';

export interface Invoice {
  id: string;
  number: string;
  quoteId?: string;
  quoteNumber?: string;
  title: string;
  clientId: string;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  status: InvoiceStatus;
  paidDate?: string; // YYYY-MM-DD
  paymentMethod?: PaymentMethod;
  items: QuoteLineItem[];
  globalDiscountPct: number;
  vatRate: number;
  paymentTerms: string;
  notes: string;
  subtotalHt: number;
  globalDiscountAmount: number;
  totalHt: number;
  vatAmount: number;
  totalTtc: number;
  createdAt: string;
}

export interface Payment {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  clientId: string;
  amount: number;
  date: string; // YYYY-MM-DD
  method: PaymentMethod;
  reference: string;
  notes: string;
  createdAt: string;
}

export type FinanceEntryType = 'Revenu' | 'Dépense';
export type FinanceStatus = 'Réalisé' | 'Planifié';
export type FinanceRecurrence = 'Ponctuel' | 'Mensuel' | 'Trimestriel' | 'Annuel';
export type FinanceCategory =
  | 'Prestations clients'
  | 'Abonnements & maintenance'
  | 'Affiliation & partenariats'
  | 'Autres revenus'
  | 'Salaires & charges'
  | 'Outils & logiciels SaaS'
  | 'Publicité & marketing'
  | 'Sous-traitance & freelances'
  | 'Loyer & locaux'
  | 'Frais bancaires & assurances'
  | 'Déplacements & matériel'
  | 'Autres dépenses';

export interface FinanceTransaction {
  id: string;
  type: FinanceEntryType;
  title: string;
  category: FinanceCategory;
  amount: number;
  date: string; // YYYY-MM-DD
  method: PaymentMethod;
  status: FinanceStatus;
  recurrence: FinanceRecurrence;
  vendorOrSource: string;
  reference: string;
  clientId?: string;
  notes: string;
  createdAt: string;
}

export type DocumentFolder =
  | 'Contrats'
  | 'Devis'
  | 'Factures'
  | 'Fichiers clients'
  | 'Autres';

export interface StoredDocument {
  id: string;
  name: string;
  folder: DocumentFolder;
  clientId?: string;
  reference: string;
  tags: string[];
  notes: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  hasBinaryBlob: boolean;
  starred: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CalendarEventType = 'Rendez-vous' | 'Réunion' | 'Échéance';
export type CalendarEventStatus = 'Planifié' | 'Terminé' | 'Annulé';

export interface CalendarEvent {
  id: string;
  title: string;
  type: CalendarEventType;
  status: CalendarEventStatus;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  location: string;
  clientId?: string;
  employeeIds: string[];
  notes: string;
  createdAt: string;
}

export type ProjectStatus =
  | 'Planifié'
  | 'En cours'
  | 'En révision'
  | 'En pause'
  | 'Terminé'
  | 'Annulé';

export type ProjectPriority = 'Basse' | 'Normale' | 'Haute' | 'Critique';

export interface ProjectMilestone {
  id: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  completed: boolean;
}

export interface Project {
  id: string;
  code: string; // PRJ-YYYY-XXX
  name: string;
  clientId: string;
  packId?: string;
  managerId?: string;
  teamMemberIds: string[];
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  budget: number;
  spent: number;
  progress: number; // 0..100
  autoProgressFromMilestones: boolean;
  milestones: ProjectMilestone[];
  description: string;
  createdAt: string;
  updatedAt: string;
}

export type TaskStatus = 'À faire' | 'En cours' | 'En révision' | 'Terminée';
export type TaskPriority = 'Basse' | 'Normale' | 'Haute' | 'Urgente';

export interface TaskChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface TaskItem {
  id: string;
  code: string; // TSK-YYYY-XXX
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId?: string;
  projectId?: string;
  clientId?: string;
  dueDate: string; // YYYY-MM-DD
  estimatedHours?: number | null;
  tags: string[];
  checklist: TaskChecklistItem[];
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Activity {
  id: string;
  type: ActivityType;
  title: string;
  description: string;
  actorId?: string;
  actorName?: string;
  actorRole?: UserRole;
  createdAt: string; // ISO
  read: boolean;
}

export interface CompanySettings {
  name: string;
  logoUrl: string;
  address: string;
  email: string;
  phone: string;
  website: string;
  description: string;
}

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  avatarUrl?: string;
  active: boolean;
  lastActive: string;
}

export interface NotificationSettings {
  clients: boolean;
  deadlines: boolean;
  tasks: boolean;
  invoices: boolean;
  deadlineWindowDays: number;
}

export type NotificationCategory = 'clients' | 'deadlines' | 'tasks' | 'invoices';
export type NotificationSeverity = 'urgent' | 'warning' | 'info' | 'success';

export interface SmartNotification {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  description: string;
  date: string; // ISO date or datetime
  targetPage: PageId;
  targetId: string;
  read: boolean;
}

export interface AppPreferences {
  theme: 'light' | 'dark';
  language: 'fr';
  dateFormat: DateFormatOption;
  notificationsEnabled: boolean;
  notificationSettings?: NotificationSettings;
  density: DensityOption;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  onConfirm: () => void;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface BusinessDiagnostic {
  healthScore: number;
  executiveSummary: string;
  strengths: Array<{ title: string; detail: string }>;
  risks: Array<{ title: string; severity: 'critique' | 'attention'; detail: string }>;
  recommendations: Array<{
    title: string;
    impact: 'élevé' | 'moyen';
    action: string;
    targetPage: PageId;
  }>;
  generatedAt: string;
}
