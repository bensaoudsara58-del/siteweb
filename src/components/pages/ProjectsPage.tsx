import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  FolderKanban,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type {
  Project,
  ProjectMilestone,
  ProjectPriority,
  ProjectStatus,
} from '../../types/index.ts';
import { formatCurrency, formatDate, generateId, getInitials } from '../../utils/format.ts';
import { getInvoicePaidAmount, round2 } from '../../utils/payments.ts';
import {
  clampProgress,
  exportProjectsToCsv,
  exportProjectsToPdf,
  generateNextProjectCode,
  getBudgetUsagePct,
  getDaysRemaining,
  getEffectiveProjectProgress,
  getProjectPriorityBadgeClass,
  getProjectStatusBadgeClass,
  getTodayIso,
  isProjectOverBudget,
  isProjectOverdue,
  KANBAN_PROJECT_STATUSES,
  PROJECT_PRIORITIES,
  PROJECT_STATUSES,
} from '../../utils/projects.ts';
import { Modal } from '../ui/Modal.tsx';

type ViewMode = 'grid' | 'table' | 'kanban';
type SortKey = 'name' | 'endDate' | 'budget' | 'progress';

interface ProjectFormState {
  name: string;
  clientId: string;
  packId: string;
  managerId: string;
  teamMemberIds: string[];
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string;
  endDate: string;
  budget: string;
  spent: string;
  progress: number;
  autoProgressFromMilestones: boolean;
  description: string;
}

function emptyForm(defaultClientId: string): ProjectFormState {
  const today = getTodayIso();
  const nextMonth = new Date();
  nextMonth.setDate(nextMonth.getDate() + 30);
  const endIso = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(nextMonth.getDate()).padStart(2, '0')}`;
  return {
    name: '',
    clientId: defaultClientId,
    packId: '',
    managerId: '',
    teamMemberIds: [],
    status: 'Planifié',
    priority: 'Normale',
    startDate: today,
    endDate: endIso,
    budget: '',
    spent: '0',
    progress: 0,
    autoProgressFromMilestones: true,
    description: '',
  };
}

export const ProjectsPage: React.FC = () => {
  const {
    projects,
    clients,
    employees,
    packs,
    invoices,
    payments,
    company,
    preferences,
    focusTarget,
    clearFocusTarget,
    navigateToItem,
    addProject,
    updateProject,
    toggleProjectMilestone,
    deleteProject,
    askConfirm,
    notify,
  } = useStore();

  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | 'Tous'>('Tous');
  const [priorityFilter, setPriorityFilter] = useState<ProjectPriority | 'Toutes'>('Toutes');
  const [clientFilter, setClientFilter] = useState<string>('Tous');
  const [sortKey, setSortKey] = useState<SortKey>('endDate');
  const [sortAsc, setSortAsc] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProjectFormState>(() => emptyForm(clients[0]?.id ?? ''));
  const [formError, setFormError] = useState<string | null>(null);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [newMilestoneDate, setNewMilestoneDate] = useState(getTodayIso());

  const [draggedProjectId, setDraggedProjectId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<ProjectStatus | null>(null);

  const todayIso = getTodayIso();

  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const empMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const packMap = useMemo(() => new Map(packs.map((p) => [p.id, p])), [packs]);

  // Handle global search focus navigation
  useEffect(() => {
    if (focusTarget && focusTarget.page === 'projects') {
      const exists = projects.some((p) => p.id === focusTarget.id);
      if (exists) {
        setDetailId(focusTarget.id);
      }
      clearFocusTarget();
    }
  }, [focusTarget, projects, clearFocusTarget]);

  const activeProject = useMemo(
    () => (detailId ? projects.find((p) => p.id === detailId) ?? null : null),
    [detailId, projects],
  );

  // KPI calculations across entire portfolio
  const kpis = useMemo(() => {
    const nonCancelled = projects.filter((p) => p.status !== 'Annulé');
    const active = projects.filter(
      (p) => p.status === 'En cours' || p.status === 'En révision' || p.status === 'Planifié',
    );
    const inProgress = projects.filter((p) => p.status === 'En cours').length;
    const completed = projects.filter((p) => p.status === 'Terminé').length;
    const totalBudget = round2(nonCancelled.reduce((s, p) => s + p.budget, 0));
    const totalSpent = round2(nonCancelled.reduce((s, p) => s + p.spent, 0));
    const budgetPct = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;
    const avgProgress = nonCancelled.length
      ? Math.round(
          nonCancelled.reduce((s, p) => s + getEffectiveProjectProgress(p), 0) /
            nonCancelled.length,
        )
      : 0;
    const overdue = projects.filter((p) => isProjectOverdue(p, todayIso)).length;
    const overBudget = projects.filter((p) => isProjectOverBudget(p)).length;

    return {
      activeCount: active.length,
      inProgress,
      completed,
      totalBudget,
      totalSpent,
      budgetPct,
      avgProgress,
      overdue,
      overBudget,
    };
  }, [projects, todayIso]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = projects.filter((p) => {
      if (statusFilter !== 'Tous' && p.status !== statusFilter) return false;
      if (priorityFilter !== 'Toutes' && p.priority !== priorityFilter) return false;
      if (clientFilter !== 'Tous' && p.clientId !== clientFilter) return false;
      if (!q) return true;
      const clientName = clientMap.get(p.clientId)?.companyName ?? '';
      const manager = p.managerId ? empMap.get(p.managerId) : undefined;
      const managerName = manager ? `${manager.firstName} ${manager.lastName}` : '';
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        clientName.toLowerCase().includes(q) ||
        managerName.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'name':
          cmp = a.name.localeCompare(b.name, 'fr');
          break;
        case 'budget':
          cmp = a.budget - b.budget;
          break;
        case 'progress':
          cmp = getEffectiveProjectProgress(a) - getEffectiveProjectProgress(b);
          break;
        case 'endDate':
        default:
          cmp = (a.endDate || '9999-99-99').localeCompare(b.endDate || '9999-99-99');
          break;
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [projects, search, statusFilter, priorityFilter, clientFilter, sortKey, sortAsc, clientMap, empMap]);

  const hasFilters =
    search.trim() !== '' ||
    statusFilter !== 'Tous' ||
    priorityFilter !== 'Toutes' ||
    clientFilter !== 'Tous';

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('Tous');
    setPriorityFilter('Toutes');
    setClientFilter('Tous');
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((prev) => !prev);
    else {
      setSortKey(key);
      setSortAsc(key === 'name' || key === 'endDate');
    }
  };

  const openCreateModal = (presetStatus?: ProjectStatus) => {
    setEditingId(null);
    const next = emptyForm(clients[0]?.id ?? '');
    if (presetStatus) next.status = presetStatus;
    setForm(next);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (project: Project) => {
    setEditingId(project.id);
    setForm({
      name: project.name,
      clientId: project.clientId,
      packId: project.packId ?? '',
      managerId: project.managerId ?? '',
      teamMemberIds: [...project.teamMemberIds],
      status: project.status,
      priority: project.priority,
      startDate: project.startDate,
      endDate: project.endDate,
      budget: String(project.budget),
      spent: String(project.spent),
      progress: getEffectiveProjectProgress(project),
      autoProgressFromMilestones: project.autoProgressFromMilestones,
      description: project.description,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.name.trim()) {
      setFormError('Le nom du projet est obligatoire.');
      return;
    }
    if (!form.clientId) {
      setFormError('Veuillez associer un client au projet.');
      return;
    }
    const parsedBudget = Number.parseFloat(form.budget.replace(',', '.'));
    const parsedSpent = Number.parseFloat(form.spent.replace(',', '.'));
    if (!Number.isFinite(parsedBudget) || parsedBudget < 0) {
      setFormError('Veuillez saisir un budget valide supérieur ou égal à 0.');
      return;
    }
    if (!Number.isFinite(parsedSpent) || parsedSpent < 0) {
      setFormError('Veuillez saisir un montant consommé valide supérieur ou égal à 0.');
      return;
    }
    if (form.startDate && form.endDate && form.endDate < form.startDate) {
      setFormError('La date de fin doit être postérieure ou égale à la date de début.');
      return;
    }

    const teamIds = form.managerId
      ? Array.from(new Set([form.managerId, ...form.teamMemberIds]))
      : form.teamMemberIds;

    if (editingId) {
      const res = updateProject(editingId, {
        name: form.name,
        clientId: form.clientId,
        packId: form.packId || undefined,
        managerId: form.managerId || undefined,
        teamMemberIds: teamIds,
        status: form.status,
        priority: form.priority,
        startDate: form.startDate,
        endDate: form.endDate,
        budget: parsedBudget,
        spent: parsedSpent,
        progress: form.progress,
        autoProgressFromMilestones: form.autoProgressFromMilestones,
        description: form.description,
      });
      if (!res.ok) {
        setFormError(res.error ?? 'Impossible de modifier le projet.');
        return;
      }
    } else {
      const res = addProject({
        name: form.name,
        clientId: form.clientId,
        packId: form.packId || undefined,
        managerId: form.managerId || undefined,
        teamMemberIds: teamIds,
        status: form.status,
        priority: form.priority,
        startDate: form.startDate,
        endDate: form.endDate,
        budget: parsedBudget,
        spent: parsedSpent,
        progress: form.progress,
        autoProgressFromMilestones: form.autoProgressFromMilestones,
        milestones: [],
        description: form.description,
      });
      if (!res.ok) {
        setFormError(res.error ?? 'Impossible de créer le projet.');
        return;
      }
    }

    setFormOpen(false);
    setEditingId(null);
  };

  const handleDelete = (project: Project) => {
    askConfirm({
      title: 'Supprimer ce projet ?',
      description: `Le projet « ${project.code} — ${project.name} » et ses jalons seront définitivement supprimés.`,
      confirmLabel: 'Supprimer',
      cancelLabel: 'Annuler',
      variant: 'danger',
      onConfirm: () => {
        deleteProject(project.id);
        if (detailId === project.id) setDetailId(null);
      },
    });
  };

  const handleQuickStatusChange = (project: Project, nextStatus: ProjectStatus) => {
    if (project.status === nextStatus) return;
    updateProject(project.id, { status: nextStatus });
  };

  const handleAddMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    const title = newMilestoneTitle.trim();
    if (!title) return;
    const milestone: ProjectMilestone = {
      id: generateId('ms'),
      title,
      dueDate: newMilestoneDate || activeProject.endDate || todayIso,
      completed: false,
    };
    updateProject(
      activeProject.id,
      { milestones: [...activeProject.milestones, milestone] },
      true,
    );
    setNewMilestoneTitle('');
    notify('success', 'Jalon ajouté', `« ${title} » ajouté au projet ${activeProject.code}.`);
  };

  const handleDeleteMilestone = (milestoneId: string) => {
    if (!activeProject) return;
    updateProject(
      activeProject.id,
      { milestones: activeProject.milestones.filter((m) => m.id !== milestoneId) },
      true,
    );
  };

  const handleToggleTeamMember = (empId: string) => {
    setForm((prev) => ({
      ...prev,
      teamMemberIds: prev.teamMemberIds.includes(empId)
        ? prev.teamMemberIds.filter((id) => id !== empId)
        : [...prev.teamMemberIds, empId],
    }));
  };

  const handleExportCsv = () => {
    exportProjectsToCsv(filteredProjects, clients, employees, preferences.dateFormat);
    notify('success', 'Export CSV téléchargé', `${filteredProjects.length} projet(s) exporté(s).`);
  };

  const handleExportPdf = () => {
    exportProjectsToPdf(filteredProjects, clients, company, preferences.dateFormat);
    notify('success', 'Export PDF téléchargé', 'Le récapitulatif des projets a été généré.');
  };

  // Client billing context for active project detail
  const activeClientBilling = useMemo(() => {
    if (!activeProject) return null;
    const clientInvoices = invoices.filter(
      (inv) => inv.clientId === activeProject.clientId && inv.status !== 'Annulée',
    );
    const invoiced = round2(clientInvoices.reduce((s, inv) => s + inv.totalTtc, 0));
    const collected = round2(
      clientInvoices.reduce((s, inv) => s + getInvoicePaidAmount(inv.id, payments), 0),
    );
    return { count: clientInvoices.length, invoiced, collected };
  }, [activeProject, invoices, payments]);

  const inputClass =
    'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:border-[#60A5FA]';
  const labelClass = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300';

  const renderProgressBar = (value: number, status: ProjectStatus) => {
    const color =
      status === 'Terminé' || value >= 100
        ? 'bg-[#10B981]'
        : status === 'En pause'
          ? 'bg-amber-500'
          : status === 'Annulé'
            ? 'bg-[#EF4444]'
            : 'bg-[#2563EB]';
    return (
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-300 ${color}`}
          style={{ width: `${clampProgress(value)}%` }}
        />
      </div>
    );
  };

  const renderBudgetBar = (project: Project) => {
    const pct = getBudgetUsagePct(project);
    const over = isProjectOverBudget(project);
    const color = over ? 'bg-[#EF4444]' : pct >= 85 ? 'bg-amber-500' : 'bg-[#10B981]';
    return (
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-300 ${color}`}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Gestion des projets
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Pilotez vos missions clients, budgets consommés, échéances et jalons d’avancement en temps réel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredProjects.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-slate-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={filteredProjects.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileText className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Nouveau projet
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Projets actifs</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]">
              <Briefcase className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {kpis.activeCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {kpis.inProgress} en cours · {kpis.completed} terminé(s)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Budget total alloué</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400">
              <Wallet className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {formatCurrency(kpis.totalBudget)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            Consommé : {formatCurrency(kpis.totalSpent)} ({kpis.budgetPct} %)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Avancement moyen</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
              <TrendingUp className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {kpis.avgProgress} %
          </p>
          <div className="mt-2">{renderProgressBar(kpis.avgProgress, 'En cours')}</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Points d’attention</p>
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                kpis.overdue + kpis.overBudget > 0
                  ? 'bg-red-50 text-[#EF4444] dark:bg-red-500/15 dark:text-red-400'
                  : 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400'
              }`}
            >
              <AlertTriangle className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {kpis.overdue + kpis.overBudget}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {kpis.overdue} en retard · {kpis.overBudget} hors budget
          </p>
        </div>
      </div>

      {/* Filters & View Switcher */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un projet, code, client..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-[#F3F4F6]/60 pl-9 pr-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ProjectStatus | 'Tous')}
              aria-label="Filtrer par statut"
              className={inputClass}
            >
              <option value="Tous">Tous les statuts</option>
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as ProjectPriority | 'Toutes')}
              aria-label="Filtrer par priorité"
              className={inputClass}
            >
              <option value="Toutes">Toutes les priorités</option>
              {PROJECT_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  Priorité : {p}
                </option>
              ))}
            </select>

            <select
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              aria-label="Filtrer par client"
              className={inputClass}
            >
              <option value="Tous">Tous les clients</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Réinitialiser
              </button>
            )}

            <div className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-[#F3F4F6]/60 p-1 dark:border-slate-700 dark:bg-slate-800/60">
              {(
                [
                  { id: 'grid', label: 'Cartes', icon: LayoutGrid },
                  { id: 'table', label: 'Tableau', icon: List },
                  { id: 'kanban', label: 'Kanban', icon: FolderKanban },
                ] as Array<{ id: ViewMode; label: string; icon: React.ComponentType<{ className?: string }> }>
              ).map((m) => {
                const Icon = m.icon;
                const active = viewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setViewMode(m.id)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#111827] shadow-sm dark:bg-[#111827] dark:text-white'
                        : 'text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Content */}
      {filteredProjects.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-[#111827]">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]">
            <Briefcase className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[#111827] dark:text-white">
            Aucun projet trouvé
          </h3>
          <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
            {hasFilters
              ? 'Modifiez vos critères de recherche ou réinitialisez les filtres.'
              : 'Créez votre premier projet pour suivre ses budgets, échéances et jalons.'}
          </p>
          <div className="mt-5 flex items-center gap-2">
            {hasFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-[#111827] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                Réinitialiser les filtres
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                Nouveau projet
              </button>
            )}
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        /* GRID / CARDS VIEW */
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredProjects.map((project) => {
            const client = clientMap.get(project.clientId);
            const pack = project.packId ? packMap.get(project.packId) : undefined;
            const progress = getEffectiveProjectProgress(project);
            const overdue = isProjectOverdue(project, todayIso);
            const overBudget = isProjectOverBudget(project);
            const budgetPct = getBudgetUsagePct(project);
            const daysLeft = getDaysRemaining(project.endDate, todayIso);
            const doneMilestones = project.milestones.filter((m) => m.completed).length;

            return (
              <article
                key={project.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-[#111827]"
              >
                <div>
                  {/* Top row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-400 tabular-nums">
                        {project.code}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${getProjectPriorityBadgeClass(
                          project.priority,
                        )}`}
                      >
                        {project.priority}
                      </span>
                    </div>

                    <select
                      value={project.status}
                      onChange={(e) =>
                        handleQuickStatusChange(project, e.target.value as ProjectStatus)
                      }
                      aria-label={`Statut de ${project.name}`}
                      className={`h-7 rounded-lg border-0 px-2 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-[#2563EB] ${getProjectStatusBadgeClass(
                        project.status,
                      )}`}
                    >
                      {PROJECT_STATUSES.map((s) => (
                        <option key={s} value={s} className="bg-white text-[#111827]">
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Title & client */}
                  <button
                    type="button"
                    onClick={() => setDetailId(project.id)}
                    className="mt-3 block text-left"
                  >
                    <h3 className="line-clamp-1 text-base font-bold text-[#111827] hover:text-[#2563EB] dark:text-white dark:hover:text-[#60A5FA]">
                      {project.name}
                    </h3>
                  </button>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 truncate">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                      {client?.companyName ?? 'Client supprimé'}
                    </span>
                    {pack && <span className="truncate text-slate-400">· {pack.name}</span>}
                  </div>

                  {/* Dates */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-slate-500 tabular-nums dark:text-slate-400">
                      <CalendarDays className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      {formatDate(project.startDate, preferences.dateFormat)} →{' '}
                      {formatDate(project.endDate, preferences.dateFormat)}
                    </span>
                    {overdue ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#EF4444]">
                        <Clock className="h-3.5 w-3.5" />
                        En retard
                      </span>
                    ) : daysLeft !== null &&
                      project.status !== 'Terminé' &&
                      project.status !== 'Annulé' ? (
                      <span
                        className={`font-medium tabular-nums ${
                          daysLeft <= 7 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'
                        }`}
                      >
                        {daysLeft === 0 ? "Aujourd'hui" : `J-${daysLeft}`}
                      </span>
                    ) : null}
                  </div>

                  {/* Progress */}
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        Avancement
                        {project.milestones.length > 0 && (
                          <span className="ml-1.5 font-normal text-slate-400 tabular-nums">
                            ({doneMilestones}/{project.milestones.length} jalons)
                          </span>
                        )}
                      </span>
                      <span className="font-bold text-[#111827] tabular-nums dark:text-white">
                        {progress} %
                      </span>
                    </div>
                    {renderProgressBar(progress, project.status)}
                  </div>

                  {/* Budget */}
                  <div className="mt-3.5 rounded-xl bg-[#F3F4F6]/60 p-3 dark:bg-slate-800/40">
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Budget consommé</span>
                      <span
                        className={`font-semibold tabular-nums ${
                          overBudget ? 'text-[#EF4444]' : 'text-[#111827] dark:text-white'
                        }`}
                      >
                        {formatCurrency(project.spent)} / {formatCurrency(project.budget)}
                        <span className="ml-1 font-normal text-slate-400">({budgetPct}%)</span>
                      </span>
                    </div>
                    {renderBudgetBar(project)}
                  </div>
                </div>

                {/* Footer: team + actions */}
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex items-center">
                    {project.teamMemberIds.slice(0, 4).map((eid, idx) => {
                      const emp = empMap.get(eid);
                      if (!emp) return null;
                      return (
                        <span
                          key={eid}
                          title={`${emp.firstName} ${emp.lastName} — ${emp.position}`}
                          className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#111827] text-[10px] font-semibold text-white dark:border-[#111827] dark:bg-[#2563EB] ${
                            idx > 0 ? '-ml-2' : ''
                          }`}
                        >
                          {getInitials(emp.firstName, emp.lastName)}
                        </span>
                      );
                    })}
                    {project.teamMemberIds.length > 4 && (
                      <span className="-ml-2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-slate-200 text-[10px] font-semibold text-slate-700 dark:border-[#111827] dark:bg-slate-700 dark:text-slate-200">
                        +{project.teamMemberIds.length - 4}
                      </span>
                    )}
                    {project.teamMemberIds.length === 0 && (
                      <span className="text-xs text-slate-400">Équipe non assignée</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDetailId(project.id)}
                      title="Voir le suivi et les jalons"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#2563EB] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-[#60A5FA]"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(project)}
                      title="Modifier le projet"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(project)}
                      title="Supprimer le projet"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-red-50 hover:text-[#EF4444] dark:text-slate-400 dark:hover:bg-red-500/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW */
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-[#F3F4F6]/70 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Projet
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Chef de projet</th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('endDate')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Échéance
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('budget')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Budget / Consommé
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('progress')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Avancement
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProjects.map((project) => {
                  const client = clientMap.get(project.clientId);
                  const manager = project.managerId ? empMap.get(project.managerId) : undefined;
                  const progress = getEffectiveProjectProgress(project);
                  const overdue = isProjectOverdue(project, todayIso);
                  const overBudget = isProjectOverBudget(project);

                  return (
                    <tr
                      key={project.id}
                      className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setDetailId(project.id)}
                          className="text-left"
                        >
                          <p className="font-semibold text-[#111827] hover:text-[#2563EB] dark:text-white dark:hover:text-[#60A5FA]">
                            {project.name}
                          </p>
                          <p className="text-xs text-slate-400 tabular-nums">
                            {project.code} · {project.priority}
                          </p>
                        </button>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                        {client?.companyName ?? 'Client supprimé'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {manager ? `${manager.firstName} ${manager.lastName}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        <span className={overdue ? 'font-semibold text-[#EF4444]' : 'text-slate-600 dark:text-slate-300'}>
                          {formatDate(project.endDate, preferences.dateFormat)}
                        </span>
                        {overdue && <span className="block text-[11px] text-[#EF4444]">En retard</span>}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        <span className="font-semibold text-[#111827] dark:text-white">
                          {formatCurrency(project.budget)}
                        </span>
                        <span
                          className={`block text-[11px] ${
                            overBudget ? 'font-semibold text-[#EF4444]' : 'text-slate-400'
                          }`}
                        >
                          Consommé : {formatCurrency(project.spent)}
                        </span>
                      </td>
                      <td className="px-4 py-3 w-36">
                        <div className="mb-1 flex items-center justify-between text-xs tabular-nums">
                          <span className="font-semibold text-[#111827] dark:text-white">
                            {progress} %
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {project.milestones.filter((m) => m.completed).length}/
                            {project.milestones.length}
                          </span>
                        </div>
                        {renderProgressBar(progress, project.status)}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={project.status}
                          onChange={(e) =>
                            handleQuickStatusChange(project, e.target.value as ProjectStatus)
                          }
                          aria-label={`Statut de ${project.name}`}
                          className={`h-7 rounded-lg border-0 px-2 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-[#2563EB] ${getProjectStatusBadgeClass(
                            project.status,
                          )}`}
                        >
                          {PROJECT_STATUSES.map((s) => (
                            <option key={s} value={s} className="bg-white text-[#111827]">
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailId(project.id)}
                            title="Détails"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#2563EB] dark:hover:bg-slate-800"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(project)}
                            title="Modifier"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#111827] dark:hover:bg-slate-800"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(project)}
                            title="Supprimer"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-[#EF4444] dark:hover:bg-red-500/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        /* KANBAN VIEW WITH DRAG-AND-DROP */
        <div className="overflow-x-auto pb-2">
          <div className="grid min-w-[1120px] grid-cols-5 gap-4">
            {KANBAN_PROJECT_STATUSES.map((colStatus) => {
              const colProjects = filteredProjects.filter((p) => p.status === colStatus);
              const isDropTarget = dragOverStatus === colStatus;
              return (
                <div
                  key={colStatus}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverStatus(colStatus);
                  }}
                  onDragLeave={() => setDragOverStatus(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverStatus(null);
                    const id = e.dataTransfer.getData('text/plain') || draggedProjectId;
                    if (!id) return;
                    const proj = projects.find((p) => p.id === id);
                    if (proj && proj.status !== colStatus) {
                      handleQuickStatusChange(proj, colStatus);
                    }
                    setDraggedProjectId(null);
                  }}
                  className={`flex min-h-[380px] flex-col rounded-2xl border p-3 transition-colors ${
                    isDropTarget
                      ? 'border-[#2563EB] bg-blue-50/50 dark:border-[#60A5FA] dark:bg-blue-500/10'
                      : 'border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/40'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold ${getProjectStatusBadgeClass(
                          colStatus,
                        )}`}
                      >
                        {colStatus}
                      </span>
                      <span className="text-xs font-semibold text-slate-400 tabular-nums">
                        {colProjects.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateModal(colStatus)}
                      title={`Ajouter un projet « ${colStatus} »`}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-white hover:text-[#2563EB] dark:hover:bg-slate-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex-1 space-y-2.5">
                    {colProjects.map((project) => {
                      const client = clientMap.get(project.clientId);
                      const progress = getEffectiveProjectProgress(project);
                      const overdue = isProjectOverdue(project, todayIso);
                      return (
                        <div
                          key={project.id}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', project.id);
                            setDraggedProjectId(project.id);
                          }}
                          onDragEnd={() => {
                            setDraggedProjectId(null);
                            setDragOverStatus(null);
                          }}
                          onClick={() => setDetailId(project.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setDetailId(project.id);
                            }
                          }}
                          className="cursor-grab rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition-all hover:border-[#2563EB]/50 active:cursor-grabbing dark:border-slate-800 dark:bg-[#111827] dark:hover:border-[#60A5FA]/50"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                              {project.code}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${getProjectPriorityBadgeClass(
                                project.priority,
                              )}`}
                            >
                              {project.priority}
                            </span>
                          </div>
                          <p className="mt-2 text-sm font-semibold text-[#111827] dark:text-white">
                            {project.name}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                            {client?.companyName ?? 'Client supprimé'}
                          </p>
                          <div className="mt-3">
                            <div className="mb-1 flex items-center justify-between text-[11px] tabular-nums">
                              <span className={overdue ? 'font-semibold text-[#EF4444]' : 'text-slate-400'}>
                                {formatDate(project.endDate, preferences.dateFormat)}
                              </span>
                              <span className="font-semibold text-[#111827] dark:text-white">
                                {progress} %
                              </span>
                            </div>
                            {renderProgressBar(progress, project.status)}
                          </div>
                          <div className="mt-2.5 flex items-center justify-between text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                            <span>{formatCurrency(project.budget)}</span>
                            <span className={isProjectOverBudget(project) ? 'font-semibold text-[#EF4444]' : ''}>
                              {getBudgetUsagePct(project)}% util.
                            </span>
                          </div>
                        </div>
                      );
                    })}
                    {colProjects.length === 0 && (
                      <div className="rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-xs text-slate-400 dark:border-slate-700">
                        Glissez un projet ici
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* DETAIL MODAL */}
      <Modal
        open={Boolean(activeProject)}
        onClose={() => {
          setDetailId(null);
          setNewMilestoneTitle('');
        }}
        title={activeProject ? activeProject.name : ''}
        subtitle={
          activeProject
            ? `${activeProject.code} · ${
                clientMap.get(activeProject.clientId)?.companyName ?? 'Client supprimé'
              }`
            : ''
        }
        maxWidthClass="max-w-3xl"
        footer={
          activeProject ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleDelete(activeProject)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-2 text-xs font-semibold text-[#EF4444] hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Supprimer
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDetailId(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Fermer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = activeProject;
                    setDetailId(null);
                    openEditModal(p);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Modifier le projet
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        {activeProject && (() => {
          const client = clientMap.get(activeProject.clientId);
          const pack = activeProject.packId ? packMap.get(activeProject.packId) : undefined;
          const manager = activeProject.managerId ? empMap.get(activeProject.managerId) : undefined;
          const progress = getEffectiveProjectProgress(activeProject);
          const budgetPct = getBudgetUsagePct(activeProject);
          const overBudget = isProjectOverBudget(activeProject);
          const overdue = isProjectOverdue(activeProject, todayIso);

          return (
            <div className="space-y-5">
              {/* Status, priority, client quick link */}
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${getProjectStatusBadgeClass(
                    activeProject.status,
                  )}`}
                >
                  {activeProject.status}
                </span>
                <span
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${getProjectPriorityBadgeClass(
                    activeProject.priority,
                  )}`}
                >
                  Priorité : {activeProject.priority}
                </span>
                {overdue && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2.5 py-1 text-xs font-semibold text-[#EF4444] dark:bg-red-500/15">
                    <Clock className="h-3.5 w-3.5" />
                    Échéance dépassée
                  </span>
                )}
                {pack && (
                  <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    Pack : {pack.name}
                  </span>
                )}
                {client && (
                  <button
                    type="button"
                    onClick={() => {
                      setDetailId(null);
                      navigateToItem('clients', client.id);
                    }}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-[#2563EB] hover:bg-blue-50 dark:border-slate-700 dark:text-[#60A5FA] dark:hover:bg-blue-500/10"
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    Ouvrir fiche client
                  </button>
                )}
              </div>

              {/* Overview metrics */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-[#F3F4F6]/40 p-3.5 dark:border-slate-800 dark:bg-slate-800/30">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Budget alloué / consommé</p>
                  <p className="mt-1 text-sm font-bold text-[#111827] tabular-nums dark:text-white">
                    {formatCurrency(activeProject.spent)} / {formatCurrency(activeProject.budget)}
                  </p>
                  <div className="mt-2">{renderBudgetBar(activeProject)}</div>
                  <p
                    className={`mt-1 text-[11px] font-medium tabular-nums ${
                      overBudget ? 'text-[#EF4444]' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {overBudget
                      ? `Dépassement de ${formatCurrency(activeProject.spent - activeProject.budget)}`
                      : `Reste disponible : ${formatCurrency(
                          Math.max(0, activeProject.budget - activeProject.spent),
                        )} (${budgetPct}%)`}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#F3F4F6]/40 p-3.5 dark:border-slate-800 dark:bg-slate-800/30">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Calendrier</p>
                  <p className="mt-1 text-sm font-bold text-[#111827] tabular-nums dark:text-white">
                    {formatDate(activeProject.startDate, preferences.dateFormat)} →{' '}
                    {formatDate(activeProject.endDate, preferences.dateFormat)}
                  </p>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Chef de projet :{' '}
                    <span className="font-medium text-[#111827] dark:text-slate-200">
                      {manager ? `${manager.firstName} ${manager.lastName}` : 'Non défini'}
                    </span>
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#F3F4F6]/40 p-3.5 dark:border-slate-800 dark:bg-slate-800/30">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Facturation client (global)</p>
                  <p className="mt-1 text-sm font-bold text-[#111827] tabular-nums dark:text-white">
                    {formatCurrency(activeClientBilling?.collected ?? 0)} encaissé
                  </p>
                  <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    Sur {formatCurrency(activeClientBilling?.invoiced ?? 0)} facturé (
                    {activeClientBilling?.count ?? 0} facture(s))
                  </p>
                </div>
              </div>

              {/* Description */}
              {activeProject.description && (
                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Description & objectifs
                  </h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {activeProject.description}
                  </p>
                </div>
              )}

              {/* Team */}
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <Users className="h-4 w-4" />
                  Équipe assignée ({activeProject.teamMemberIds.length})
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {activeProject.teamMemberIds.length === 0 ? (
                    <span className="text-xs text-slate-400">Aucun collaborateur assigné.</span>
                  ) : (
                    activeProject.teamMemberIds.map((eid) => {
                      const emp = empMap.get(eid);
                      if (!emp) return null;
                      const isLead = eid === activeProject.managerId;
                      return (
                        <span
                          key={eid}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-[#F3F4F6]/60 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800/50"
                        >
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#2563EB] text-[10px] font-semibold text-white">
                            {getInitials(emp.firstName, emp.lastName)}
                          </span>
                          <span className="font-medium text-[#111827] dark:text-white">
                            {emp.firstName} {emp.lastName}
                          </span>
                          {isLead && (
                            <span className="text-[10px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                              Lead
                            </span>
                          )}
                        </span>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Progress control */}
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[#111827] dark:text-white">
                    Suivi d’avancement : <span className="tabular-nums text-[#2563EB] dark:text-[#60A5FA]">{progress} %</span>
                  </h4>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <input
                      type="checkbox"
                      checked={activeProject.autoProgressFromMilestones}
                      onChange={(e) =>
                        updateProject(
                          activeProject.id,
                          { autoProgressFromMilestones: e.target.checked },
                          true,
                        )
                      }
                      className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                    />
                    Calcul automatique selon les jalons
                  </label>
                </div>
                <div className="mt-3">{renderProgressBar(progress, activeProject.status)}</div>

                {!activeProject.autoProgressFromMilestones && (
                  <div className="mt-3 flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={progress}
                      onChange={(e) =>
                        updateProject(
                          activeProject.id,
                          { progress: Number(e.target.value) },
                          true,
                        )
                      }
                      className="w-full accent-[#2563EB]"
                    />
                    <span className="w-12 text-right text-xs font-semibold tabular-nums text-[#111827] dark:text-white">
                      {progress} %
                    </span>
                  </div>
                )}
              </div>

              {/* Milestones checklist */}
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <h4 className="mb-3 text-sm font-semibold text-[#111827] dark:text-white">
                  Jalons & livrables ({activeProject.milestones.filter((m) => m.completed).length}/
                  {activeProject.milestones.length})
                </h4>

                <div className="space-y-2">
                  {activeProject.milestones.length === 0 ? (
                    <p className="py-2 text-xs text-slate-400">
                      Aucun jalon défini. Ajoutez des étapes ci-dessous pour suivre la progression.
                    </p>
                  ) : (
                    activeProject.milestones.map((ms) => {
                      const msOverdue = !ms.completed && ms.dueDate && ms.dueDate < todayIso;
                      return (
                        <div
                          key={ms.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#F3F4F6]/40 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/30"
                        >
                          <button
                            type="button"
                            onClick={() => toggleProjectMilestone(activeProject.id, ms.id)}
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          >
                            {ms.completed ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                            ) : (
                              <Circle className="h-4 w-4 shrink-0 text-slate-400" />
                            )}
                            <span
                              className={`truncate text-sm ${
                                ms.completed
                                  ? 'text-slate-400 line-through'
                                  : 'font-medium text-[#111827] dark:text-white'
                              }`}
                            >
                              {ms.title}
                            </span>
                          </button>

                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className={`text-xs tabular-nums ${
                                msOverdue
                                  ? 'font-semibold text-[#EF4444]'
                                  : 'text-slate-400'
                              }`}
                            >
                              {formatDate(ms.dueDate, preferences.dateFormat)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteMilestone(ms.id)}
                              title="Supprimer ce jalon"
                              className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-[#EF4444] dark:hover:bg-red-500/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Add milestone inline form */}
                <form onSubmit={handleAddMilestone} className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={newMilestoneTitle}
                    onChange={(e) => setNewMilestoneTitle(e.target.value)}
                    placeholder="Ajouter un nouveau jalon (ex. Validation maquettes)..."
                    className="h-9 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="date"
                    value={newMilestoneDate}
                    onChange={(e) => setNewMilestoneDate(e.target.value)}
                    className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={!newMilestoneTitle.trim()}
                    className="inline-flex h-9 items-center justify-center gap-1 rounded-xl bg-[#111827] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40 dark:bg-[#2563EB] dark:hover:bg-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ajouter
                  </button>
                </form>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* CREATE / EDIT MODAL */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Modifier le projet' : 'Nouveau projet'}
        subtitle={
          editingId
            ? projects.find((p) => p.id === editingId)?.code
            : `Référence générée automatiquement : ${generateNextProjectCode(projects)}`
        }
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex w-full items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Annuler
            </button>
            <button
              type="submit"
              form="project-form"
              className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              {editingId ? 'Enregistrer' : 'Créer le projet'}
            </button>
          </div>
        }
      >
        <form id="project-form" onSubmit={handleFormSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#EF4444] dark:border-red-900/50 dark:bg-red-500/10">
              {formError}
            </div>
          )}

          <div>
            <label className={labelClass} htmlFor="prj-name">
              Nom du projet <span className="text-[#EF4444]">*</span>
            </label>
            <input
              id="prj-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Ex. Refonte site e-commerce & SEO"
              className={inputClass}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="prj-client">
                Client associé <span className="text-[#EF4444]">*</span>
              </label>
              <select
                id="prj-client"
                value={form.clientId}
                onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))}
                className={inputClass}
                required
              >
                <option value="">— Sélectionner un client —</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="prj-pack">
                Pack associé (optionnel)
              </label>
              <select
                id="prj-pack"
                value={form.packId}
                onChange={(e) => setForm((f) => ({ ...f, packId: e.target.value }))}
                className={inputClass}
              >
                <option value="">— Aucun pack spécifique —</option>
                {packs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="prj-status">
                Statut
              </label>
              <select
                id="prj-status"
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as ProjectStatus }))}
                className={inputClass}
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="prj-priority">
                Priorité
              </label>
              <select
                id="prj-priority"
                value={form.priority}
                onChange={(e) =>
                  setForm((f) => ({ ...f, priority: e.target.value as ProjectPriority }))
                }
                className={inputClass}
              >
                {PROJECT_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="prj-manager">
                Chef de projet
              </label>
              <select
                id="prj-manager"
                value={form.managerId}
                onChange={(e) => setForm((f) => ({ ...f, managerId: e.target.value }))}
                className={inputClass}
              >
                <option value="">— Non défini —</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="prj-start">
                Date de début
              </label>
              <input
                id="prj-start"
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="prj-end">
                Date de fin / Échéance
              </label>
              <input
                id="prj-end"
                type="date"
                value={form.endDate}
                onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="prj-budget">
                Budget alloué (€)
              </label>
              <input
                id="prj-budget"
                type="number"
                min="0"
                step="0.01"
                value={form.budget}
                onChange={(e) => setForm((f) => ({ ...f, budget: e.target.value }))}
                placeholder="Ex. 6500"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="prj-spent">
                Budget consommé (€)
              </label>
              <input
                id="prj-spent"
                type="number"
                min="0"
                step="0.01"
                value={form.spent}
                onChange={(e) => setForm((f) => ({ ...f, spent: e.target.value }))}
                placeholder="Ex. 2400"
                className={inputClass}
              />
            </div>
          </div>

          {/* Progress */}
          <div className="rounded-xl border border-slate-200 bg-[#F3F4F6]/40 p-3.5 dark:border-slate-800 dark:bg-slate-800/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Avancement : <strong className="tabular-nums">{form.progress} %</strong>
              </span>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={form.autoProgressFromMilestones}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, autoProgressFromMilestones: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                />
                Calcul auto via les jalons
              </label>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={form.progress}
              onChange={(e) => setForm((f) => ({ ...f, progress: Number(e.target.value) }))}
              className="mt-2.5 w-full accent-[#2563EB]"
            />
          </div>

          {/* Team multi-select */}
          <div>
            <p className={labelClass}>Membres de l’équipe assignés</p>
            <div className="flex flex-wrap gap-2">
              {employees.map((emp) => {
                const selected = form.teamMemberIds.includes(emp.id);
                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => handleToggleTeamMember(emp.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-[#2563EB] bg-blue-50 text-[#2563EB] dark:border-[#60A5FA] dark:bg-blue-500/15 dark:text-[#60A5FA]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {emp.firstName} {emp.lastName}
                  </button>
                );
              })}
              {employees.length === 0 && (
                <span className="text-xs text-slate-400">Aucun collaborateur enregistré.</span>
              )}
            </div>
          </div>

          <div>
            <label className={labelClass} htmlFor="prj-desc">
              Description & notes
            </label>
            <textarea
              id="prj-desc"
              rows={3}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Objectifs clés, périmètre, contraintes techniques ou livrables attendus..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
