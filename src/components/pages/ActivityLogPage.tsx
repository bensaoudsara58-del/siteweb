import React, { useMemo, useState } from 'react';
import {
  Activity as ActivityIcon,
  ArrowUpRight,
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  CheckCheck,
  CheckSquare,
  Clock,
  CreditCard,
  Download,
  FileDown,
  FileText,
  FolderOpen,
  Layers,
  List,
  Receipt,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { Activity } from '../../types/index.ts';
import {
  ACTIVITY_ACTION_KINDS,
  ACTIVITY_MODULES,
  type ActivityActionKind,
  type ActivityModule,
  exportActivitiesToCsv,
  exportActivitiesToPdf,
  formatActivityTime,
  getActivityActionBadgeClass,
  getActivityActionKind,
  getActivityActorLabel,
  getActivityActorRole,
  getActivityDateKey,
  getActivityModule,
  getActivityModulePage,
  getDayGroupLabel,
} from '../../utils/activityLog.ts';
import { formatDate, formatRelativeTime, getInitials } from '../../utils/format.ts';

type ViewMode = 'timeline' | 'table';

const PAGE_SIZE = 40;

function getModuleIcon(module: ActivityModule): React.ComponentType<{ className?: string }> {
  switch (module) {
    case 'Clients':
      return Building2;
    case 'Personnels':
      return Users;
    case 'Packs':
      return Layers;
    case 'Projets':
      return Briefcase;
    case 'Tâches':
      return CheckSquare;
    case 'Calendrier':
      return CalendarDays;
    case 'Devis':
      return FileText;
    case 'Facturation':
      return Receipt;
    case 'Paiements':
      return CreditCard;
    case 'Finances':
      return Wallet;
    case 'Documents':
      return FolderOpen;
    case 'Paramètres':
    default:
      return Settings;
  }
}

function getActorInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return getInitials(parts[0] ?? 'S', parts.slice(1).join(' ') || '');
}

export const ActivityLogPage: React.FC = () => {
  const {
    activities,
    users,
    company,
    preferences,
    setActivePage,
    markActivityRead,
    markAllActivitiesRead,
    clearActivities,
    askConfirm,
    notify,
  } = useStore();

  const [viewMode, setViewMode] = useState<ViewMode>('timeline');
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<ActivityModule | 'all'>('all');
  const [actionFilter, setActionFilter] = useState<ActivityActionKind | 'all'>('all');
  const [actorFilter, setActorFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Build unique actor options combining logged entries + registered accounts
  const actorOptions = useMemo(() => {
    const names = new Set<string>();
    users.forEach((u) => {
      if (u.fullName.trim()) names.add(u.fullName.trim());
    });
    activities.forEach((a) => {
      names.add(getActivityActorLabel(a));
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [activities, users]);

  // Global KPI stats (computed over all recorded activities)
  const stats = useMemo(() => {
    const todayKey = getActivityDateKey(new Date().toISOString());
    let unread = 0;
    let today = 0;
    let creations = 0;
    let modifications = 0;
    let deletions = 0;
    const actors = new Set<string>();

    for (const act of activities) {
      if (!act.read) unread += 1;
      if (getActivityDateKey(act.createdAt) === todayKey) today += 1;
      const kind = getActivityActionKind(act.type);
      if (kind === 'Création') creations += 1;
      else if (kind === 'Modification') modifications += 1;
      else if (kind === 'Suppression') deletions += 1;
      actors.add(getActivityActorLabel(act));
    }

    return {
      total: activities.length,
      unread,
      today,
      activeUsers: actors.size,
      creations,
      modifications,
      deletions,
    };
  }, [activities]);

  // Filtered audit entries
  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter((act) => {
      const mod = getActivityModule(act.type);
      const kind = getActivityActionKind(act.type);
      const actorName = getActivityActorLabel(act);
      const actorRole = getActivityActorRole(act);
      const dateKey = getActivityDateKey(act.createdAt);

      if (moduleFilter !== 'all' && mod !== moduleFilter) return false;
      if (actionFilter !== 'all' && kind !== actionFilter) return false;
      if (actorFilter !== 'all' && actorName !== actorFilter) return false;
      if (dateFrom && dateKey < dateFrom) return false;
      if (dateTo && dateKey > dateTo) return false;

      if (q) {
        const haystack = [
          act.title,
          act.description,
          actorName,
          actorRole,
          mod,
          kind,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [activities, search, moduleFilter, actionFilter, actorFilter, dateFrom, dateTo]);

  const hasFilters = Boolean(
    search.trim() ||
      moduleFilter !== 'all' ||
      actionFilter !== 'all' ||
      actorFilter !== 'all' ||
      dateFrom ||
      dateTo,
  );

  const visibleActivities = useMemo(
    () => filteredActivities.slice(0, visibleCount),
    [filteredActivities, visibleCount],
  );
  const remainingCount = Math.max(0, filteredActivities.length - visibleActivities.length);

  // Day-grouped entries for timeline view
  const dayGroups = useMemo(() => {
    const map = new Map<string, { label: string; items: Activity[] }>();
    for (const act of visibleActivities) {
      const key = getActivityDateKey(act.createdAt);
      const existing = map.get(key);
      if (existing) {
        existing.items.push(act);
      } else {
        map.set(key, {
          label: getDayGroupLabel(act.createdAt, preferences.dateFormat),
          items: [act],
        });
      }
    }
    return Array.from(map.entries()).map(([dateKey, group]) => ({
      dateKey,
      label: group.label,
      items: group.items,
    }));
  }, [visibleActivities, preferences.dateFormat]);

  const resetFilters = () => {
    setSearch('');
    setModuleFilter('all');
    setActionFilter('all');
    setActorFilter('all');
    setDateFrom('');
    setDateTo('');
    setVisibleCount(PAGE_SIZE);
  };

  const handleExportCsv = () => {
    if (filteredActivities.length === 0) {
      notify('info', 'Aucune donnée à exporter', 'Ajustez vos filtres ou réessayez.');
      return;
    }
    exportActivitiesToCsv(filteredActivities, preferences.dateFormat);
    notify(
      'success',
      'Export CSV téléchargé',
      `${filteredActivities.length} entrée(s) exportée(s).`,
    );
  };

  const handleExportPdf = () => {
    if (filteredActivities.length === 0) {
      notify('info', 'Aucune donnée à exporter', 'Ajustez vos filtres ou réessayez.');
      return;
    }
    exportActivitiesToPdf(filteredActivities, company, preferences.dateFormat);
    notify(
      'success',
      'Export PDF généré',
      `${filteredActivities.length} entrée(s) exportée(s).`,
    );
  };

  const handleClearLog = () => {
    askConfirm({
      title: 'Effacer le journal d’activité ?',
      description:
        'Toutes les entrées enregistrées dans le journal seront définitivement supprimées. Vos données clients, factures, projets et tâches resteront intactes.',
      confirmLabel: 'Effacer le journal',
      cancelLabel: 'Annuler',
      variant: 'danger',
      onConfirm: () => {
        clearActivities();
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Journal d’activité
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Historique complet et traçable de toutes les opérations effectuées par vos utilisateurs sur l’espace de travail.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stats.unread > 0 && (
            <button
              type="button"
              onClick={markAllActivitiesRead}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <CheckCheck className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
              Tout marquer lu
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredActivities.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-slate-400" />
            Exporter CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={filteredActivities.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <FileDown className="h-4 w-4" />
            Exporter PDF
          </button>
          {activities.length > 0 && (
            <button
              type="button"
              onClick={handleClearLog}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-sm font-medium text-[#EF4444] transition-colors hover:bg-red-50 dark:border-red-500/30 dark:bg-[#111827] dark:text-red-400 dark:hover:bg-red-500/10 whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" />
              Effacer
            </button>
          )}
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total des opérations
            </p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]">
              <ActivityIcon className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {stats.total}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {stats.unread > 0
              ? `${stats.unread} entrée(s) non lue(s)`
              : 'Tout le journal est consulté'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Aujourd’hui
            </p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400">
              <Clock className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {stats.today}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Opération(s) enregistrée(s) ce jour
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Utilisateurs actifs
            </p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-[#111827] dark:bg-slate-800 dark:text-slate-200">
              <Users className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {stats.activeUsers}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sur {users.length} compte(s) configuré(s)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Répartition des actions
            </p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]">
              <Layers className="h-[18px] w-[18px]" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2.5 tabular-nums">
            <span className="text-lg font-bold text-[#10B981]" title="Créations">
              +{stats.creations}
            </span>
            <span className="text-lg font-bold text-[#2563EB] dark:text-[#60A5FA]" title="Modifications">
              ~{stats.modifications}
            </span>
            <span className="text-lg font-bold text-[#EF4444]" title="Suppressions">
              -{stats.deletions}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Créations · Modifs · Suppr.
          </p>
        </div>
      </div>

      {/* Filter toolbar */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Rechercher une opération, un utilisateur, un module..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-[#F3F4F6]/60 pl-9 pr-3 text-sm text-[#111827] placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-[#60A5FA]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View toggle */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-[#F3F4F6]/60 p-1 dark:border-slate-700 dark:bg-slate-800/60">
              <button
                type="button"
                onClick={() => setViewMode('timeline')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  viewMode === 'timeline'
                    ? 'bg-white text-[#111827] shadow-sm dark:bg-[#111827] dark:text-white'
                    : 'text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                Chronologie
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  viewMode === 'table'
                    ? 'bg-white text-[#111827] shadow-sm dark:bg-[#111827] dark:text-white'
                    : 'text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Tableau
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <select
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value as ActivityModule | 'all');
              setVisibleCount(PAGE_SIZE);
            }}
            aria-label="Filtrer par module"
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">Tous les modules</option>
            {ACTIVITY_MODULES.map((mod) => (
              <option key={mod} value={mod}>
                {mod}
              </option>
            ))}
          </select>

          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value as ActivityActionKind | 'all');
              setVisibleCount(PAGE_SIZE);
            }}
            aria-label="Filtrer par type d’action"
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">Toutes les actions</option>
            {ACTIVITY_ACTION_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {kind}
              </option>
            ))}
          </select>

          <select
            value={actorFilter}
            onChange={(e) => {
              setActorFilter(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            aria-label="Filtrer par utilisateur"
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">Tous les utilisateurs</option>
            {actorOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5">
            <span className="shrink-0 text-xs text-slate-400">Du</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              aria-label="Date de début"
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="shrink-0 text-xs text-slate-400">Au</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              aria-label="Date de fin"
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span className="tabular-nums">
            {filteredActivities.length} résultat{filteredActivities.length > 1 ? 's' : ''}
            {hasFilters ? ` (filtrés sur ${activities.length})` : ''}
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Réinitialiser les filtres
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      {filteredActivities.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-[#111827]">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
            <ActivityIcon className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[#111827] dark:text-white">
            {activities.length === 0
              ? 'Le journal d’activité est vide'
              : 'Aucune opération ne correspond à vos filtres'}
          </h3>
          <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
            {activities.length === 0
              ? 'Toutes les créations, modifications et suppressions effectuées dans l’application apparaîtront automatiquement ici.'
              : 'Modifiez vos critères de recherche ou réinitialisez les filtres pour afficher l’ensemble de l’historique.'}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <RotateCcw className="h-4 w-4" />
              Réinitialiser les filtres
            </button>
          )}
        </div>
      ) : viewMode === 'timeline' ? (
        <div className="space-y-6">
          {dayGroups.map((group) => (
            <section
              key={group.dateKey}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]"
            >
              <div className="flex items-center justify-between border-b border-slate-100 bg-[#F3F4F6]/50 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/40">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  {group.label}
                </h3>
                <span className="text-xs font-medium text-slate-400 tabular-nums">
                  {group.items.length} opération{group.items.length > 1 ? 's' : ''}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {group.items.map((act) => {
                  const mod = getActivityModule(act.type);
                  const kind = getActivityActionKind(act.type);
                  const Icon = getModuleIcon(mod);
                  const actorName = getActivityActorLabel(act);
                  const actorRole = getActivityActorRole(act);
                  const targetPage = getActivityModulePage(mod);

                  return (
                    <div
                      key={act.id}
                      className={`group flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-start sm:justify-between ${
                        !act.read
                          ? 'bg-blue-50/35 hover:bg-blue-50/55 dark:bg-blue-500/5 dark:hover:bg-blue-500/10'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <div className="flex min-w-0 items-start gap-3.5">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#111827] dark:bg-slate-800 dark:text-slate-200">
                          <Icon className="h-[18px] w-[18px]" />
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {!act.read && (
                              <span
                                className="h-2 w-2 shrink-0 rounded-full bg-[#2563EB]"
                                title="Non lue"
                              />
                            )}
                            <p className="text-sm font-semibold text-[#111827] dark:text-white">
                              {act.title}
                            </p>
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${getActivityActionBadgeClass(
                                kind,
                              )}`}
                            >
                              {kind}
                            </span>
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {mod}
                            </span>
                          </div>

                          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {act.description}
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#111827] text-[10px] font-semibold text-white dark:bg-[#2563EB]">
                                {getActorInitials(actorName)}
                              </span>
                              <span className="font-medium text-slate-700 dark:text-slate-200">
                                {actorName}
                              </span>
                              <span className="text-slate-400">· {actorRole}</span>
                            </span>
                            <span className="tabular-nums text-slate-400">
                              {formatActivityTime(act.createdAt)} ·{' '}
                              {formatRelativeTime(act.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 pl-12 sm:pl-0">
                        {!act.read && (
                          <button
                            type="button"
                            onClick={() => markActivityRead(act.id)}
                            title="Marquer comme lue"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-emerald-300 hover:text-[#10B981] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-emerald-400"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActivePage(targetPage)}
                          title={`Ouvrir le module ${mod}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]"
                        >
                          Ouvrir
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F3F4F6]/60 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <th className="px-4 py-3 whitespace-nowrap">Date & heure</th>
                  <th className="px-4 py-3 whitespace-nowrap">Utilisateur</th>
                  <th className="px-4 py-3 whitespace-nowrap">Module</th>
                  <th className="px-4 py-3 whitespace-nowrap">Action</th>
                  <th className="px-4 py-3">Opération & détails</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Accès</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleActivities.map((act) => {
                  const mod = getActivityModule(act.type);
                  const kind = getActivityActionKind(act.type);
                  const actorName = getActivityActorLabel(act);
                  const actorRole = getActivityActorRole(act);
                  const targetPage = getActivityModulePage(mod);

                  return (
                    <tr
                      key={act.id}
                      className={`transition-colors ${
                        !act.read
                          ? 'bg-blue-50/35 hover:bg-blue-50/55 dark:bg-blue-500/5 dark:hover:bg-blue-500/10'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {!act.read && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-[#2563EB]"
                              title="Non lue"
                            />
                          )}
                          <div>
                            <p className="text-xs font-medium text-[#111827] tabular-nums dark:text-white">
                              {formatDate(
                                getActivityDateKey(act.createdAt),
                                preferences.dateFormat,
                              )}
                            </p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {formatActivityTime(act.createdAt)}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#111827] text-[10px] font-semibold text-white dark:bg-[#2563EB]">
                            {getActorInitials(actorName)}
                          </span>
                          <div>
                            <p className="text-xs font-medium text-[#111827] dark:text-white">
                              {actorName}
                            </p>
                            <p className="text-[11px] text-slate-400">{actorRole}</p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {mod}
                        </span>
                      </td>

                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${getActivityActionBadgeClass(
                            kind,
                          )}`}
                        >
                          {kind}
                        </span>
                      </td>

                      <td className="px-4 py-3 align-top max-w-md">
                        <p className="text-xs font-semibold text-[#111827] dark:text-white">
                          {act.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {act.description}
                        </p>
                      </td>

                      <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {!act.read && (
                            <button
                              type="button"
                              onClick={() => markActivityRead(act.id)}
                              title="Marquer comme lue"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-emerald-300 hover:text-[#10B981] dark:border-slate-700 dark:text-slate-400"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setActivePage(targetPage)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:text-slate-200 dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]"
                          >
                            Ouvrir
                            <ArrowUpRight className="h-3 w-3" />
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
      )}

      {/* Load more */}
      {remainingCount > 0 && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-[#111827] shadow-sm transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-white dark:hover:bg-slate-800"
          >
            Afficher plus ({remainingCount} restante{remainingCount > 1 ? 's' : ''})
          </button>
        </div>
      )}
    </div>
  );
};
