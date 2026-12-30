import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Briefcase,
  Building2,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  Circle,
  Clock,
  Download,
  Edit3,
  Eye,
  FolderKanban,
  List,
  ListChecks,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type {
  TaskChecklistItem,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../../types/index.ts';
import { formatDate, generateId, getInitials } from '../../utils/format.ts';
import { getTodayIso } from '../../utils/projects.ts';
import {
  exportTasksToCsv,
  generateNextTaskCode,
  getDaysUntilDue,
  getTaskColumnDotClass,
  getTaskPriorityBadgeClass,
  getTaskStatusBadgeClass,
  isTaskDueSoon,
  isTaskOverdue,
  PRIORITY_WEIGHT,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../../utils/tasks.ts';
import { Modal } from '../ui/Modal.tsx';

type ViewMode = 'kanban' | 'list';
type SortKey = 'priority' | 'dueDate' | 'title' | 'status';

interface TaskFormState {
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string;
  projectId: string;
  clientId: string;
  dueDate: string;
  estimatedHours: string;
  tagsInput: string;
}

function emptyTaskForm(presetStatus: TaskStatus = 'À faire'): TaskFormState {
  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 5);
  const dueIso = `${nextWeek.getFullYear()}-${String(nextWeek.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(nextWeek.getDate()).padStart(2, '0')}`;
  return {
    title: '',
    description: '',
    status: presetStatus,
    priority: 'Normale',
    assigneeId: '',
    projectId: '',
    clientId: '',
    dueDate: dueIso,
    estimatedHours: '',
    tagsInput: '',
  };
}

export const TasksPage: React.FC = () => {
  const {
    tasks,
    employees,
    projects,
    clients,
    preferences,
    focusTarget,
    clearFocusTarget,
    navigateToItem,
    addTask,
    updateTask,
    toggleTaskChecklistItem,
    deleteTask,
    askConfirm,
    notify,
  } = useStore();

  const [viewMode, setViewMode] = useState<ViewMode>('kanban');
  const [search, setSearch] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('Tous');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'Toutes'>('Toutes');
  const [projectFilter, setProjectFilter] = useState<string>('Tous');
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'Tous'>('Tous');
  const [sortKey, setSortKey] = useState<SortKey>('dueDate');
  const [sortAsc, setSortAsc] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TaskFormState>(() => emptyTaskForm());
  const [formError, setFormError] = useState<string | null>(null);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [newSubtaskText, setNewSubtaskText] = useState('');

  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);

  const todayIso = getTodayIso();

  const empMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const prjMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const cliMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  // Open task from Topbar global search
  useEffect(() => {
    if (focusTarget && focusTarget.page === 'tasks') {
      if (tasks.some((t) => t.id === focusTarget.id)) {
        setDetailId(focusTarget.id);
      }
      clearFocusTarget();
    }
  }, [focusTarget, tasks, clearFocusTarget]);

  const activeTask = useMemo(
    () => (detailId ? tasks.find((t) => t.id === detailId) ?? null : null),
    [detailId, tasks],
  );

  // KPI metrics
  const kpis = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === 'Terminée').length;
    const active = total - completed;
    const inProgress = tasks.filter((t) => t.status === 'En cours').length;
    const inReview = tasks.filter((t) => t.status === 'En révision').length;
    const overdue = tasks.filter((t) => isTaskOverdue(t, todayIso)).length;
    const dueSoon = tasks.filter((t) => isTaskDueSoon(t, todayIso, 3)).length;
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, active, inProgress, inReview, overdue, dueSoon, completionPct };
  }, [tasks, todayIso]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (assigneeFilter === 'unassigned') {
        if (t.assigneeId) return false;
      } else if (assigneeFilter !== 'Tous' && t.assigneeId !== assigneeFilter) {
        return false;
      }
      if (priorityFilter !== 'Toutes' && t.priority !== priorityFilter) return false;
      if (projectFilter !== 'Tous' && t.projectId !== projectFilter) return false;
      if (statusFilter !== 'Tous' && t.status !== statusFilter) return false;
      if (!q) return true;
      const emp = t.assigneeId ? empMap.get(t.assigneeId) : undefined;
      const empName = emp ? `${emp.firstName} ${emp.lastName}` : '';
      const prj = t.projectId ? prjMap.get(t.projectId) : undefined;
      const cli = t.clientId ? cliMap.get(t.clientId) : undefined;
      return (
        t.title.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        empName.toLowerCase().includes(q) ||
        (prj?.name ?? '').toLowerCase().includes(q) ||
        (cli?.companyName ?? '').toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'priority':
          cmp = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
          break;
        case 'title':
          cmp = a.title.localeCompare(b.title, 'fr');
          break;
        case 'status':
          cmp = TASK_STATUSES.indexOf(a.status) - TASK_STATUSES.indexOf(b.status);
          break;
        case 'dueDate':
        default:
          cmp = (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
          break;
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [tasks, search, assigneeFilter, priorityFilter, projectFilter, statusFilter, sortKey, sortAsc, empMap, prjMap, cliMap]);

  const hasFilters =
    search.trim() !== '' ||
    assigneeFilter !== 'Tous' ||
    priorityFilter !== 'Toutes' ||
    projectFilter !== 'Tous' ||
    statusFilter !== 'Tous';

  const resetFilters = () => {
    setSearch('');
    setAssigneeFilter('Tous');
    setPriorityFilter('Toutes');
    setProjectFilter('Tous');
    setStatusFilter('Tous');
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((prev) => !prev);
    else {
      setSortKey(key);
      setSortAsc(key === 'dueDate' || key === 'title' || key === 'status');
    }
  };

  const openCreateModal = (presetStatus: TaskStatus = 'À faire') => {
    setEditingId(null);
    setForm(emptyTaskForm(presetStatus));
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (task: TaskItem) => {
    setEditingId(task.id);
    setForm({
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      assigneeId: task.assigneeId ?? '',
      projectId: task.projectId ?? '',
      clientId: task.clientId ?? '',
      dueDate: task.dueDate,
      estimatedHours: task.estimatedHours != null ? String(task.estimatedHours) : '',
      tagsInput: task.tags.join(', '),
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleProjectChangeInForm = (projectId: string) => {
    const selected = projectId ? prjMap.get(projectId) : undefined;
    setForm((prev) => ({
      ...prev,
      projectId,
      clientId: selected?.clientId ?? prev.clientId,
    }));
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.title.trim()) {
      setFormError('Le titre de la tâche est obligatoire.');
      return;
    }
    const parsedHours = form.estimatedHours.trim()
      ? Number.parseFloat(form.estimatedHours.replace(',', '.'))
      : null;
    if (parsedHours !== null && (!Number.isFinite(parsedHours) || parsedHours < 0)) {
      setFormError('Veuillez saisir une durée estimée valide.');
      return;
    }
    const tags = form.tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (editingId) {
      const res = updateTask(editingId, {
        title: form.title,
        description: form.description,
        status: form.status,
        priority: form.priority,
        assigneeId: form.assigneeId || undefined,
        projectId: form.projectId || undefined,
        clientId: form.clientId || undefined,
        dueDate: form.dueDate,
        estimatedHours: parsedHours,
        tags,
      });
      if (!res.ok) {
        setFormError(res.error ?? 'Impossible de modifier la tâche.');
        return;
      }
    } else {
      const res = addTask({
        title: form.title,
        description: form.description,
        status: form.status,
        priority: form.priority,
        assigneeId: form.assigneeId || undefined,
        projectId: form.projectId || undefined,
        clientId: form.clientId || undefined,
        dueDate: form.dueDate,
        estimatedHours: parsedHours,
        tags,
        checklist: [],
      });
      if (!res.ok) {
        setFormError(res.error ?? 'Impossible de créer la tâche.');
        return;
      }
    }
    setFormOpen(false);
    setEditingId(null);
  };

  const handleDelete = (task: TaskItem) => {
    askConfirm({
      title: 'Supprimer cette tâche ?',
      description: `La tâche « ${task.code} — ${task.title} » sera définitivement supprimée.`,
      confirmLabel: 'Supprimer',
      cancelLabel: 'Annuler',
      variant: 'danger',
      onConfirm: () => {
        deleteTask(task.id);
        if (detailId === task.id) setDetailId(null);
      },
    });
  };

  const handleQuickCompleteToggle = (task: TaskItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const nextStatus: TaskStatus = task.status === 'Terminée' ? 'À faire' : 'Terminée';
    updateTask(task.id, { status: nextStatus });
  };

  const handleAddSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTask) return;
    const text = newSubtaskText.trim();
    if (!text) return;
    const nextItem: TaskChecklistItem = {
      id: generateId('tc'),
      text,
      done: false,
    };
    updateTask(
      activeTask.id,
      { checklist: [...activeTask.checklist, nextItem] },
      true,
    );
    setNewSubtaskText('');
  };

  const handleDeleteSubtask = (itemId: string) => {
    if (!activeTask) return;
    updateTask(
      activeTask.id,
      { checklist: activeTask.checklist.filter((c) => c.id !== itemId) },
      true,
    );
  };

  const handleExportCsv = () => {
    exportTasksToCsv(filteredTasks, employees, projects, clients, preferences.dateFormat);
    notify('success', 'Export CSV téléchargé', `${filteredTasks.length} tâche(s) exportée(s).`);
  };

  const renderDueBadge = (task: TaskItem) => {
    if (!task.dueDate) return null;
    const overdue = isTaskOverdue(task, todayIso);
    const days = getDaysUntilDue(task.dueDate, todayIso);
    const dueSoon = isTaskDueSoon(task, todayIso, 3);

    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-medium tabular-nums ${
          overdue
            ? 'font-semibold text-[#EF4444]'
            : dueSoon
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-slate-400'
        }`}
      >
        {overdue ? (
          <AlertCircle className="h-3 w-3 shrink-0" />
        ) : (
          <CalendarDays className="h-3 w-3 shrink-0" />
        )}
        {formatDate(task.dueDate, preferences.dateFormat)}
        {overdue
          ? ' · Retard'
          : days === 0 && task.status !== 'Terminée'
            ? " · Auj."
            : ''}
      </span>
    );
  };

  const inputClass =
    'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:border-[#60A5FA]';
  const labelClass = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Gestion des tâches
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Organisez le travail de l’équipe en Kanban ou en liste avec attribution, priorités, échéances et sous-tâches.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredTasks.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-slate-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('À faire')}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Nouvelle tâche
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Tâches actives</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]">
              <CheckSquare className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {kpis.active}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {kpis.inProgress} en cours · {kpis.inReview} en révision
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">En retard</p>
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                kpis.overdue > 0
                  ? 'bg-red-50 text-[#EF4444] dark:bg-red-500/15 dark:text-red-400'
                  : 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400'
              }`}
            >
              <AlertCircle className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${
              kpis.overdue > 0 ? 'text-[#EF4444]' : 'text-[#111827] dark:text-white'
            }`}
          >
            {kpis.overdue}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {kpis.overdue > 0 ? 'Action prioritaire requise' : 'Aucune échéance dépassée'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Échéances proches</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
              <CalendarClock className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {kpis.dueSoon}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            À livrer sous 3 jours
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Taux de complétion</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400">
              <CheckCircle2 className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {kpis.completionPct} %
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-[#10B981] transition-all duration-300"
              style={{ width: `${kpis.completionPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Filters & View Switcher */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher tâche, tag, employé..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-[#F3F4F6]/60 pl-9 pr-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
              />
            </div>

            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              aria-label="Filtrer par employé"
              className={inputClass}
            >
              <option value="Tous">Tous les employés</option>
              <option value="unassigned">Non assignée</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.firstName} {emp.lastName}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | 'Toutes')}
              aria-label="Filtrer par priorité"
              className={inputClass}
            >
              <option value="Toutes">Toutes les priorités</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  Priorité : {p}
                </option>
              ))}
            </select>

            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              aria-label="Filtrer par projet"
              className={inputClass}
            >
              <option value="Tous">Tous les projets</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as TaskStatus | 'Tous')}
              aria-label="Filtrer par statut"
              className={inputClass}
            >
              <option value="Tous">Tous les statuts</option>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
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
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'kanban'
                    ? 'bg-white text-[#111827] shadow-sm dark:bg-[#111827] dark:text-white'
                    : 'text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <FolderKanban className="h-3.5 w-3.5" />
                Kanban
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-white text-[#111827] shadow-sm dark:bg-[#111827] dark:text-white'
                    : 'text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Liste
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      {viewMode === 'kanban' ? (
        /* KANBAN BOARD */
        <div className="overflow-x-auto pb-2">
          <div className="grid min-w-[980px] grid-cols-4 gap-4">
            {TASK_STATUSES.map((colStatus) => {
              const colTasks = filteredTasks.filter((t) => t.status === colStatus);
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
                    const id = e.dataTransfer.getData('text/plain') || draggedTaskId;
                    if (!id) return;
                    const target = tasks.find((t) => t.id === id);
                    if (target && target.status !== colStatus) {
                      updateTask(target.id, { status: colStatus });
                    }
                    setDraggedTaskId(null);
                  }}
                  className={`flex min-h-[460px] flex-col rounded-2xl border p-3 transition-colors ${
                    isDropTarget
                      ? 'border-[#2563EB] bg-blue-50/50 dark:border-[#60A5FA] dark:bg-blue-500/10'
                      : 'border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/40'
                  }`}
                >
                  {/* Column header */}
                  <div className="mb-3 flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${getTaskColumnDotClass(colStatus)}`}
                      />
                      <h3 className="text-sm font-semibold text-[#111827] dark:text-white">
                        {colStatus}
                      </h3>
                      <span className="rounded-md bg-white px-2 py-0.5 text-xs font-semibold text-slate-500 tabular-nums shadow-xs dark:bg-slate-800 dark:text-slate-300">
                        {colTasks.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateModal(colStatus)}
                      title={`Ajouter une tâche dans « ${colStatus} »`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white hover:text-[#2563EB] dark:hover:bg-slate-800 dark:hover:text-[#60A5FA]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Cards */}
                  <div className="flex-1 space-y-2.5">
                    {colTasks.map((task) => {
                      const emp = task.assigneeId ? empMap.get(task.assigneeId) : undefined;
                      const prj = task.projectId ? prjMap.get(task.projectId) : undefined;
                      const doneSub = task.checklist.filter((c) => c.done).length;
                      const overdue = isTaskOverdue(task, todayIso);

                      return (
                        <article
                          key={task.id}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', task.id);
                            setDraggedTaskId(task.id);
                          }}
                          onDragEnd={() => {
                            setDraggedTaskId(null);
                            setDragOverStatus(null);
                          }}
                          onClick={() => setDetailId(task.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setDetailId(task.id);
                            }
                          }}
                          className={`group cursor-grab rounded-xl border bg-white p-3.5 shadow-sm transition-all hover:border-[#2563EB]/50 hover:shadow-md active:cursor-grabbing dark:bg-[#111827] dark:hover:border-[#60A5FA]/50 ${
                            overdue
                              ? 'border-red-200 dark:border-red-900/60'
                              : 'border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${getTaskPriorityBadgeClass(
                                task.priority,
                              )}`}
                            >
                              {task.priority}
                            </span>

                            <button
                              type="button"
                              onClick={(e) => handleQuickCompleteToggle(task, e)}
                              title={
                                task.status === 'Terminée'
                                  ? 'Rouvrir la tâche'
                                  : 'Marquer comme terminée'
                              }
                              className="rounded-md p-0.5 text-slate-400 transition-colors hover:text-[#10B981]"
                            >
                              {task.status === 'Terminée' ? (
                                <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                              ) : (
                                <Circle className="h-4 w-4" />
                              )}
                            </button>
                          </div>

                          <h4
                            className={`mt-2 text-sm font-semibold leading-snug ${
                              task.status === 'Terminée'
                                ? 'text-slate-400 line-through'
                                : 'text-[#111827] dark:text-white'
                            }`}
                          >
                            {task.title}
                          </h4>

                          {prj && (
                            <p className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              <Briefcase className="h-3 w-3 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                              <span className="truncate">{prj.name}</span>
                            </p>
                          )}

                          {task.tags.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {task.tags.slice(0, 3).map((tag) => (
                                <span
                                  key={tag}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                            <div className="flex min-w-0 items-center gap-1.5">
                              {emp ? (
                                <>
                                  <span
                                    title={`${emp.firstName} ${emp.lastName}`}
                                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#111827] text-[10px] font-semibold text-white dark:bg-[#2563EB]"
                                  >
                                    {getInitials(emp.firstName, emp.lastName)}
                                  </span>
                                  <span className="truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                    {emp.firstName}
                                  </span>
                                </>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                  <User className="h-3 w-3" />
                                  Libre
                                </span>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              {task.checklist.length > 0 && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
                                  <ListChecks className="h-3 w-3" />
                                  {doneSub}/{task.checklist.length}
                                </span>
                              )}
                              {renderDueBadge(task)}
                            </div>
                          </div>
                        </article>
                      );
                    })}

                    {colTasks.length === 0 && (
                      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-3 py-8 text-center dark:border-slate-700">
                        <p className="text-xs text-slate-400">Glissez une tâche ici</p>
                        <button
                          type="button"
                          onClick={() => openCreateModal(colStatus)}
                          className="mt-2 text-xs font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                        >
                          + Ajouter
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* LIST / TABLE VIEW */
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-[#F3F4F6]/70 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="w-10 px-4 py-3" />
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('title')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Tâche
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('priority')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Priorité
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Assignée à</th>
                  <th className="px-4 py-3">Projet / Client</th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('dueDate')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Échéance
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Statut
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-400">
                      Aucune tâche ne correspond à vos filtres.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => {
                    const prj = task.projectId ? prjMap.get(task.projectId) : undefined;
                    const cli = task.clientId ? cliMap.get(task.clientId) : undefined;
                    const doneSub = task.checklist.filter((c) => c.done).length;

                    return (
                      <tr
                        key={task.id}
                        className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={(e) => handleQuickCompleteToggle(task, e)}
                            aria-label={`Basculer ${task.title}`}
                            className="text-slate-400 hover:text-[#10B981]"
                          >
                            {task.status === 'Terminée' ? (
                              <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                            ) : (
                              <Circle className="h-4 w-4" />
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setDetailId(task.id)}
                            className="text-left"
                          >
                            <p
                              className={`font-semibold ${
                                task.status === 'Terminée'
                                  ? 'text-slate-400 line-through'
                                  : 'text-[#111827] hover:text-[#2563EB] dark:text-white dark:hover:text-[#60A5FA]'
                              }`}
                            >
                              {task.title}
                            </p>
                            <p className="text-xs text-slate-400 tabular-nums">
                              {task.code}
                              {task.checklist.length > 0 && ` · ${doneSub}/${task.checklist.length} sous-tâches`}
                              {task.estimatedHours ? ` · ${task.estimatedHours} h` : ''}
                            </p>
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${getTaskPriorityBadgeClass(
                              task.priority,
                            )}`}
                          >
                            {task.priority}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={task.assigneeId ?? ''}
                            onChange={(e) =>
                              updateTask(task.id, {
                                assigneeId: e.target.value || undefined,
                              })
                            }
                            aria-label={`Assigner ${task.title}`}
                            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <option value="">Non assignée</option>
                            {employees.map((emp) => (
                              <option key={emp.id} value={emp.id}>
                                {emp.firstName} {emp.lastName}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {prj ? (
                            <p className="font-medium text-slate-700 dark:text-slate-200">
                              {prj.name}
                            </p>
                          ) : null}
                          <p className="text-slate-400">
                            {cli?.companyName ?? (prj ? '' : '—')}
                          </p>
                        </td>
                        <td className="px-4 py-3">{renderDueBadge(task) ?? <span className="text-xs text-slate-400">—</span>}</td>
                        <td className="px-4 py-3">
                          <select
                            value={task.status}
                            onChange={(e) =>
                              updateTask(task.id, { status: e.target.value as TaskStatus })
                            }
                            aria-label={`Statut de ${task.title}`}
                            className={`h-7 rounded-lg border-0 px-2 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-[#2563EB] ${getTaskStatusBadgeClass(
                              task.status,
                            )}`}
                          >
                            {TASK_STATUSES.map((s) => (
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
                              onClick={() => setDetailId(task.id)}
                              title="Détails"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#2563EB] dark:hover:bg-slate-800"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(task)}
                              title="Modifier"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#111827] dark:hover:bg-slate-800"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(task)}
                              title="Supprimer"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-[#EF4444] dark:hover:bg-red-500/10"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* DETAIL MODAL */}
      <Modal
        open={Boolean(activeTask)}
        onClose={() => {
          setDetailId(null);
          setNewSubtaskText('');
        }}
        title={activeTask ? activeTask.title : ''}
        subtitle={activeTask ? activeTask.code : ''}
        maxWidthClass="max-w-2xl"
        footer={
          activeTask ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleDelete(activeTask)}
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
                    const t = activeTask;
                    setDetailId(null);
                    openEditModal(t);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Modifier
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        {activeTask && (() => {
          const prj = activeTask.projectId ? prjMap.get(activeTask.projectId) : undefined;
          const cli = activeTask.clientId ? cliMap.get(activeTask.clientId) : undefined;
          const doneSub = activeTask.checklist.filter((c) => c.done).length;

          return (
            <div className="space-y-4">
              {/* Quick inline controls */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className={labelClass} htmlFor="det-status">
                    Statut
                  </label>
                  <select
                    id="det-status"
                    value={activeTask.status}
                    onChange={(e) =>
                      updateTask(activeTask.id, { status: e.target.value as TaskStatus })
                    }
                    className={inputClass}
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelClass} htmlFor="det-priority">
                    Priorité
                  </label>
                  <select
                    id="det-priority"
                    value={activeTask.priority}
                    onChange={(e) =>
                      updateTask(activeTask.id, { priority: e.target.value as TaskPriority }, true)
                    }
                    className={inputClass}
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelClass} htmlFor="det-assignee">
                    Assignée à
                  </label>
                  <select
                    id="det-assignee"
                    value={activeTask.assigneeId ?? ''}
                    onChange={(e) =>
                      updateTask(
                        activeTask.id,
                        { assigneeId: e.target.value || undefined },
                        true,
                      )
                    }
                    className={inputClass}
                  >
                    <option value="">Non assignée</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.firstName} {emp.lastName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Meta chips */}
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F3F4F6]/60 p-3 text-xs dark:bg-slate-800/40">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  Échéance : {renderDueBadge(activeTask) ?? 'Non définie'}
                </span>
                {activeTask.estimatedHours != null && (
                  <span className="text-slate-500 tabular-nums dark:text-slate-400">
                    · Estimation : {activeTask.estimatedHours} h
                  </span>
                )}
                {prj && (
                  <button
                    type="button"
                    onClick={() => {
                      setDetailId(null);
                      navigateToItem('projects', prj.id);
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-medium text-[#2563EB] shadow-xs hover:underline dark:bg-slate-900 dark:text-[#60A5FA]"
                  >
                    <Briefcase className="h-3 w-3" />
                    {prj.code} · {prj.name}
                  </button>
                )}
                {cli && (
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Building2 className="h-3 w-3" />
                    {cli.companyName}
                  </span>
                )}
              </div>

              {activeTask.description && (
                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Description
                  </h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {activeTask.description}
                  </p>
                </div>
              )}

              {activeTask.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeTask.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Checklist */}
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <h4 className="mb-3 text-sm font-semibold text-[#111827] dark:text-white">
                  Sous-tâches ({doneSub}/{activeTask.checklist.length})
                </h4>
                <div className="space-y-2">
                  {activeTask.checklist.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      Aucune sous-tâche ajoutée pour le moment.
                    </p>
                  ) : (
                    activeTask.checklist.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#F3F4F6]/50 px-3 py-2 dark:bg-slate-800/40"
                      >
                        <button
                          type="button"
                          onClick={() => toggleTaskChecklistItem(activeTask.id, item.id)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          {item.done ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                          ) : (
                            <Circle className="h-4 w-4 shrink-0 text-slate-400" />
                          )}
                          <span
                            className={`truncate text-sm ${
                              item.done
                                ? 'text-slate-400 line-through'
                                : 'text-[#111827] dark:text-white'
                            }`}
                          >
                            {item.text}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSubtask(item.id)}
                          title="Supprimer cette sous-tâche"
                          className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-[#EF4444] dark:hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleAddSubtask} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={newSubtaskText}
                    onChange={(e) => setNewSubtaskText(e.target.value)}
                    placeholder="Ajouter une sous-tâche..."
                    className="h-9 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={!newSubtaskText.trim()}
                    className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#111827] px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-[#2563EB] dark:hover:bg-blue-700"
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
        title={editingId ? 'Modifier la tâche' : 'Nouvelle tâche'}
        subtitle={
          editingId
            ? tasks.find((t) => t.id === editingId)?.code
            : `Référence générée automatiquement : ${generateNextTaskCode(tasks)}`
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
              form="task-form"
              className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              {editingId ? 'Enregistrer' : 'Créer la tâche'}
            </button>
          </div>
        }
      >
        <form id="task-form" onSubmit={handleFormSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#EF4444] dark:border-red-900/50 dark:bg-red-500/10">
              {formError}
            </div>
          )}

          <div>
            <label className={labelClass} htmlFor="tsk-title">
              Titre de la tâche <span className="text-[#EF4444]">*</span>
            </label>
            <input
              id="tsk-title"
              type="text"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Ex. Optimiser les balises Hn du blog client"
              className={inputClass}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="tsk-status">
                Statut (Colonne)
              </label>
              <select
                id="tsk-status"
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as TaskStatus }))}
                className={inputClass}
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="tsk-priority">
                Priorité
              </label>
              <select
                id="tsk-priority"
                value={form.priority}
                onChange={(e) =>
                  setForm((f) => ({ ...f, priority: e.target.value as TaskPriority }))
                }
                className={inputClass}
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="tsk-assignee">
                Employé assigné
              </label>
              <select
                id="tsk-assignee"
                value={form.assigneeId}
                onChange={(e) => setForm((f) => ({ ...f, assigneeId: e.target.value }))}
                className={inputClass}
              >
                <option value="">— Non assignée —</option>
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
              <label className={labelClass} htmlFor="tsk-project">
                Projet associé
              </label>
              <select
                id="tsk-project"
                value={form.projectId}
                onChange={(e) => handleProjectChangeInForm(e.target.value)}
                className={inputClass}
              >
                <option value="">— Aucun projet —</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="tsk-client">
                Client associé
              </label>
              <select
                id="tsk-client"
                value={form.clientId}
                onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))}
                className={inputClass}
              >
                <option value="">— Aucun client —</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="tsk-due">
                Échéance
              </label>
              <input
                id="tsk-due"
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="tsk-hours">
                Heures estimées
              </label>
              <input
                id="tsk-hours"
                type="number"
                min="0"
                step="0.5"
                value={form.estimatedHours}
                onChange={(e) => setForm((f) => ({ ...f, estimatedHours: e.target.value }))}
                placeholder="Ex. 4"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="tsk-tags">
                Tags (virgules)
              </label>
              <input
                id="tsk-tags"
                type="text"
                value={form.tagsInput}
                onChange={(e) => setForm((f) => ({ ...f, tagsInput: e.target.value }))}
                placeholder="SEO, QA, Design"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass} htmlFor="tsk-desc">
              Description & consignes
            </label>
            <textarea
              id="tsk-desc"
              rows={3}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Détails de la mission, critères de validation, liens utiles..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
