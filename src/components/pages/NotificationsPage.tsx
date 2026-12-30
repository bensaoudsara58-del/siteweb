import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  BellOff,
  Building2,
  CalendarDays,
  Check,
  CheckCheck,
  CheckSquare,
  EyeOff,
  History,
  Receipt,
  RotateCcw,
  Settings,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { NotificationCategory } from '../../types/index.ts';
import { formatDate, formatRelativeTime } from '../../utils/format.ts';
import { NOTIFICATION_CATEGORY_LABELS } from '../../utils/notifications.ts';

type ViewTab = 'alerts' | 'history';

export const NotificationsPage: React.FC = () => {
  const {
    smartNotifications,
    activities,
    preferences,
    unreadCount,
    urgentNotificationCount,
    dismissedNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
    restoreDismissedNotifications,
    markActivityRead,
    markAllActivitiesRead,
    navigateToItem,
    setActivePage,
  } = useStore();

  const [tab, setTab] = useState<ViewTab>('alerts');
  const [categoryFilter, setCategoryFilter] = useState<NotificationCategory | 'all'>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);

  const counts = useMemo(
    () => ({
      all: smartNotifications.length,
      invoices: smartNotifications.filter((n) => n.category === 'invoices').length,
      tasks: smartNotifications.filter((n) => n.category === 'tasks').length,
      deadlines: smartNotifications.filter((n) => n.category === 'deadlines').length,
      clients: smartNotifications.filter((n) => n.category === 'clients').length,
    }),
    [smartNotifications],
  );

  const filteredAlerts = useMemo(() => {
    return smartNotifications.filter((n) => {
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
      if (onlyUnread && n.read) return false;
      return true;
    });
  }, [smartNotifications, categoryFilter, onlyUnread]);

  const getIcon = (cat: NotificationCategory) => {
    switch (cat) {
      case 'invoices':
        return Receipt;
      case 'tasks':
        return CheckSquare;
      case 'deadlines':
        return CalendarDays;
      case 'clients':
      default:
        return Building2;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Centre de notifications
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Alertes temps réel pour vos nouveaux clients, échéances projets & agenda, tâches prioritaires et factures impayées.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dismissedNotificationCount > 0 && (
            <button
              type="button"
              onClick={restoreDismissedNotifications}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4 text-slate-400" />
              Restaurer ({dismissedNotificationCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => setActivePage('settings')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Settings className="h-4 w-4 text-slate-400" />
            Configurer
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllNotificationsRead}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap"
            >
              <CheckCheck className="h-4 w-4" />
              Tout marquer lu
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Non lues</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]">
              <Bell className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {unreadCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            Sur {smartNotifications.length} alerte(s) active(s)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Critiques</p>
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                urgentNotificationCount > 0
                  ? 'bg-red-50 text-[#EF4444] dark:bg-red-500/15 dark:text-red-400'
                  : 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400'
              }`}
            >
              <AlertCircle className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${
              urgentNotificationCount > 0 ? 'text-[#EF4444]' : 'text-[#111827] dark:text-white'
            }`}
          >
            {urgentNotificationCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Retards factures, tâches ou projets
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Factures impayées</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
              <Receipt className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {counts.invoices}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Suivi de recouvrement
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Nouveaux clients</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400">
              <Building2 className="h-[18px] w-[18px]" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {counts.clients}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Inscrits sous 14 jours
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-[#111827]">
        <div className="inline-flex self-start rounded-xl border border-slate-200 bg-[#F3F4F6]/60 p-1 dark:border-slate-700 dark:bg-slate-800/60">
          <button
            type="button"
            onClick={() => setTab('alerts')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'alerts'
                ? 'bg-white text-[#111827] shadow-sm dark:bg-[#111827] dark:text-white'
                : 'text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Bell className="h-3.5 w-3.5" />
            Alertes actives ({smartNotifications.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'history'
                ? 'bg-white text-[#111827] shadow-sm dark:bg-[#111827] dark:text-white'
                : 'text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Journal d’activité ({activities.length})
          </button>
        </div>

        {tab === 'alerts' && (
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `Toutes (${counts.all})` },
                { id: 'invoices', label: `Factures (${counts.invoices})` },
                { id: 'tasks', label: `Tâches (${counts.tasks})` },
                { id: 'deadlines', label: `Échéances (${counts.deadlines})` },
                { id: 'clients', label: `Clients (${counts.clients})` },
              ] as Array<{ id: NotificationCategory | 'all'; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCategoryFilter(f.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium tabular-nums transition-colors ${
                  categoryFilter === f.id
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}

            <label className="ml-1 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={onlyUnread}
                onChange={(e) => setOnlyUnread(e.target.checked)}
                className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
              />
              Non lues
            </label>
          </div>
        )}
      </div>

      {/* Disabled notice */}
      {!preferences.notificationsEnabled ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-[#111827]">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <BellOff className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[#111827] dark:text-white">
            Les notifications sont désactivées
          </h3>
          <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Activez-les dans les paramètres pour suivre automatiquement vos nouveaux clients, échéances, tâches et factures impayées.
          </p>
          <button
            type="button"
            onClick={() => setActivePage('settings')}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Settings className="h-4 w-4" />
            Ouvrir les paramètres
          </button>
        </div>
      ) : tab === 'alerts' ? (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          {filteredAlerts.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-[#111827] dark:text-white">
                Aucune alerte à afficher
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Tout est à jour dans cette vue.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAlerts.map((item) => {
                const Icon = getIcon(item.category);
                const iconBoxClass =
                  item.severity === 'urgent'
                    ? 'bg-red-50 text-[#EF4444] dark:bg-red-500/15 dark:text-red-400'
                    : item.severity === 'warning'
                      ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
                      : item.severity === 'success'
                        ? 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400'
                        : 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]';

                return (
                  <div
                    key={item.id}
                    className={`flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                      !item.read ? 'bg-blue-50/35 dark:bg-blue-500/5' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconBoxClass}`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-semibold text-[#111827] dark:text-white">
                            {item.title}
                          </h4>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {NOTIFICATION_CATEGORY_LABELS[item.category]}
                          </span>
                          {!item.read && (
                            <span
                              className={`h-2 w-2 rounded-full ${
                                item.severity === 'urgent' ? 'bg-[#EF4444]' : 'bg-[#2563EB]'
                              }`}
                            />
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          {item.description}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                          {item.date.includes('T')
                            ? formatRelativeTime(item.date)
                            : formatDate(item.date, preferences.dateFormat)}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          markNotificationRead(item.id);
                          navigateToItem(item.targetPage, item.targetId);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                      >
                        Ouvrir
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      {!item.read && (
                        <button
                          type="button"
                          onClick={() => markNotificationRead(item.id)}
                          title="Marquer comme lu"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-[#10B981] dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => dismissNotification(item.id)}
                        title="Masquer cette alerte"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-[#EF4444] dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <EyeOff className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-[#111827] dark:text-white">
              Historique des actions récentes
            </h3>
            <div className="flex items-center gap-3">
              {activities.some((a) => !a.read) && (
                <button
                  type="button"
                  onClick={markAllActivitiesRead}
                  className="text-xs font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                >
                  Tout marquer lu
                </button>
              )}
              <button
                type="button"
                onClick={() => setActivePage('activity_log')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]"
              >
                Journal complet
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activities.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-slate-400">
                Aucune activité enregistrée.
              </p>
            ) : (
              activities.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => markActivityRead(act.id)}
                  className={`flex w-full items-start justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                    !act.read ? 'bg-blue-50/30 dark:bg-blue-500/5' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111827] dark:text-white">
                      {act.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {act.description}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-slate-400 tabular-nums">
                    {formatRelativeTime(act.createdAt)}
                  </span>
                </button>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
};
