import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCheck,
  CheckSquare,
  CreditCard,
  FileText,
  FolderOpen,
  Layers,
  Menu,
  Moon,
  Receipt,
  Search,
  Settings,
  Sun,
  Users,
  Wallet,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { NotificationCategory, PageId } from '../../types/index.ts';
import { formatRelativeTime, getInitials } from '../../utils/format.ts';
import { SafeImage } from '../ui/SafeImage.tsx';

interface TopbarProps {
  onOpenMobileMenu: () => void;
}

const PAGE_LABELS: Record<PageId, string> = {
  dashboard: 'Tableau de bord',
  employees: 'Personnels Expert Digital',
  clients: 'Clients',
  packs: 'Nos Packs',
  projects: 'Projets',
  tasks: 'Tâches',
  calendar: 'Calendrier',
  quotes: 'Devis',
  invoices: 'Facturation',
  payments: 'Paiements',
  finance: 'Finances',
  documents: 'Documents',
  assistant: 'Assistant IA',
  import_export: 'Import / Export',
  notifications: 'Notifications',
  activity_log: 'Journal d’activité',
  reports: 'Rapports',
  settings: 'Paramètres',
};

export const Topbar: React.FC<TopbarProps> = ({ onOpenMobileMenu }) => {
  const {
    activePage,
    setActivePage,
    navigateToItem,
    clients,
    employees,
    packs,
    projects,
    tasks,
    events,
    quotes,
    invoices,
    payments,
    financeTransactions,
    documents,
    smartNotifications,
    unreadCount,
    urgentNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    preferences,
    toggleTheme,
    currentUser,
  } = useStore();

  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifCategory, setNotifCategory] = useState<NotificationCategory | 'all'>('all');
  const [profileOpen, setProfileOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { clients: [], employees: [], packs: [], projects: [], tasks: [], events: [], quotes: [], invoices: [], payments: [], finance: [], documents: [] };
    return {
      clients: clients
        .filter(
          (c) =>
            c.companyName.toLowerCase().includes(q) ||
            `${c.contactFirstName} ${c.contactLastName}`.toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q) ||
            c.sector.toLowerCase().includes(q),
        )
        .slice(0, 4),
      employees: employees
        .filter(
          (e) =>
            `${e.firstName} ${e.lastName}`.toLowerCase().includes(q) ||
            e.position.toLowerCase().includes(q) ||
            e.department.toLowerCase().includes(q),
        )
        .slice(0, 4),
      packs: packs
        .filter((p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
        .slice(0, 3),
      projects: projects
        .filter((prj) => {
          const clientName = clients.find((c) => c.id === prj.clientId)?.companyName ?? '';
          return (
            prj.name.toLowerCase().includes(q) ||
            prj.code.toLowerCase().includes(q) ||
            prj.status.toLowerCase().includes(q) ||
            clientName.toLowerCase().includes(q)
          );
        })
        .slice(0, 4),
      tasks: tasks
        .filter((tsk) => {
          const emp = tsk.assigneeId ? employees.find((e) => e.id === tsk.assigneeId) : undefined;
          const empName = emp ? `${emp.firstName} ${emp.lastName}` : '';
          return (
            tsk.title.toLowerCase().includes(q) ||
            tsk.code.toLowerCase().includes(q) ||
            tsk.status.toLowerCase().includes(q) ||
            empName.toLowerCase().includes(q) ||
            tsk.tags.some((tag) => tag.toLowerCase().includes(q))
          );
        })
        .slice(0, 4),
      events: events
        .filter(
          (ev) =>
            ev.title.toLowerCase().includes(q) ||
            ev.type.toLowerCase().includes(q) ||
            ev.location.toLowerCase().includes(q),
        )
        .slice(0, 3),
      quotes: quotes
        .filter((qt) => {
          const clientName = clients.find((c) => c.id === qt.clientId)?.companyName ?? '';
          return (
            qt.number.toLowerCase().includes(q) ||
            qt.title.toLowerCase().includes(q) ||
            clientName.toLowerCase().includes(q)
          );
        })
        .slice(0, 3),
      invoices: invoices
        .filter((inv) => {
          const clientName = clients.find((c) => c.id === inv.clientId)?.companyName ?? '';
          return (
            inv.number.toLowerCase().includes(q) ||
            inv.title.toLowerCase().includes(q) ||
            (inv.quoteNumber ?? '').toLowerCase().includes(q) ||
            clientName.toLowerCase().includes(q)
          );
        })
        .slice(0, 3),
      payments: payments
        .filter((p) => {
          const clientName = clients.find((c) => c.id === p.clientId)?.companyName ?? '';
          return (
            p.invoiceNumber.toLowerCase().includes(q) ||
            p.reference.toLowerCase().includes(q) ||
            p.method.toLowerCase().includes(q) ||
            clientName.toLowerCase().includes(q)
          );
        })
        .slice(0, 3),
      finance: financeTransactions
        .filter(
          (f) =>
            f.title.toLowerCase().includes(q) ||
            f.category.toLowerCase().includes(q) ||
            f.vendorOrSource.toLowerCase().includes(q) ||
            f.reference.toLowerCase().includes(q),
        )
        .slice(0, 3),
      documents: documents
        .filter((d) => {
          const clientName = d.clientId ? clients.find((c) => c.id === d.clientId)?.companyName ?? '' : '';
          return (
            d.name.toLowerCase().includes(q) ||
            d.fileName.toLowerCase().includes(q) ||
            d.folder.toLowerCase().includes(q) ||
            d.reference.toLowerCase().includes(q) ||
            d.tags.some((t) => t.toLowerCase().includes(q)) ||
            clientName.toLowerCase().includes(q)
          );
        })
        .slice(0, 3),
    };
  }, [query, clients, employees, packs, projects, tasks, events, quotes, invoices, payments, financeTransactions, documents]);

  const hasResults =
    searchResults.clients.length > 0 ||
    searchResults.employees.length > 0 ||
    searchResults.packs.length > 0 ||
    searchResults.projects.length > 0 ||
    searchResults.tasks.length > 0 ||
    searchResults.events.length > 0 ||
    searchResults.quotes.length > 0 ||
    searchResults.invoices.length > 0 ||
    searchResults.payments.length > 0 ||
    searchResults.finance.length > 0 ||
    searchResults.documents.length > 0;

  const filteredDropdownNotifs = useMemo(() => {
    const base =
      notifCategory === 'all'
        ? smartNotifications
        : smartNotifications.filter((n) => n.category === notifCategory);
    return base.slice(0, 8);
  }, [smartNotifications, notifCategory]);

  const notifCatCounts = useMemo(
    () => ({
      all: smartNotifications.length,
      invoices: smartNotifications.filter((n) => n.category === 'invoices').length,
      tasks: smartNotifications.filter((n) => n.category === 'tasks').length,
      deadlines: smartNotifications.filter((n) => n.category === 'deadlines').length,
      clients: smartNotifications.filter((n) => n.category === 'clients').length,
    }),
    [smartNotifications],
  );

  const nameParts = currentUser.fullName.trim().split(' ');
  const userInitials = getInitials(nameParts[0] ?? 'E', nameParts.slice(1).join(' ') || 'D');

  return (
    <header className="no-print sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-[#111827]/90">
      {/* Left: Hamburger + current page heading */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Ouvrir le menu"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0 hidden sm:block">
          <h1 className="truncate text-base font-semibold text-[#111827] dark:text-white whitespace-nowrap">
            {PAGE_LABELS[activePage]}
          </h1>
        </div>
      </div>

      {/* Center: Global search */}
      <div ref={searchRef} className="relative flex-1 max-w-md">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={query}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="Rechercher un client, devis, facture..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-[#F3F4F6]/80 pl-9 pr-3 text-sm text-[#111827] placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-[#60A5FA] dark:focus:bg-slate-800"
          />
        </div>

        {searchOpen && query.trim().length > 0 && (
          <div className="absolute left-0 right-0 top-12 z-40 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-[#111827]">
            {!hasResults ? (
              <p className="px-3 py-4 text-center text-sm text-slate-500 dark:text-slate-400">
                Aucun résultat pour « {query.trim()} ».
              </p>
            ) : (
              <div className="space-y-2">
                {searchResults.clients.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-xs font-medium text-slate-400">Clients</p>
                    {searchResults.clients.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          navigateToItem('clients', c.id);
                          setSearchOpen(false);
                          setQuery('');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Building2 className="h-4 w-4 shrink-0 text-[#2563EB]" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-[#111827] dark:text-white">
                            {c.companyName}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {c.contactFirstName} {c.contactLastName} · {c.sector}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.employees.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-xs font-medium text-slate-400">Personnel</p>
                    {searchResults.employees.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => {
                          navigateToItem('employees', e.id);
                          setSearchOpen(false);
                          setQuery('');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Users className="h-4 w-4 shrink-0 text-[#10B981]" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-[#111827] dark:text-white">
                            {e.firstName} {e.lastName}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {e.position} · {e.department}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.packs.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-xs font-medium text-slate-400">Packs</p>
                    {searchResults.packs.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          navigateToItem('packs', p.id);
                          setSearchOpen(false);
                          setQuery('');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Layers className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-[#111827] dark:text-white">
                            {p.name}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.projects.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-xs font-medium text-slate-400">Projets</p>
                    {searchResults.projects.map((prj) => {
                      const clientName =
                        clients.find((c) => c.id === prj.clientId)?.companyName ?? 'Client supprimé';
                      return (
                        <button
                          key={prj.id}
                          type="button"
                          onClick={() => {
                            navigateToItem('projects', prj.id);
                            setSearchOpen(false);
                            setQuery('');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Briefcase className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-[#111827] dark:text-white">
                              {prj.code} · {prj.name}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {clientName} · {prj.status} · {prj.progress} %
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {searchResults.tasks.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-xs font-medium text-slate-400">Tâches</p>
                    {searchResults.tasks.map((tsk) => {
                      const emp = tsk.assigneeId
                        ? employees.find((e) => e.id === tsk.assigneeId)
                        : undefined;
                      return (
                        <button
                          key={tsk.id}
                          type="button"
                          onClick={() => {
                            navigateToItem('tasks', tsk.id);
                            setSearchOpen(false);
                            setQuery('');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <CheckSquare className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-[#111827] dark:text-white">
                              {tsk.code} · {tsk.title}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {tsk.status} · {tsk.priority}
                              {emp ? ` · ${emp.firstName} ${emp.lastName}` : ''}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {searchResults.events.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-xs font-medium text-slate-400">Calendrier</p>
                    {searchResults.events.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          navigateToItem('calendar', ev.id);
                          setSearchOpen(false);
                          setQuery('');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <CalendarDays className="h-4 w-4 shrink-0 text-[#2563EB]" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-[#111827] dark:text-white">
                            {ev.title}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {ev.type} · {ev.date} à {ev.startTime}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.quotes.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-xs font-medium text-slate-400">Devis</p>
                    {searchResults.quotes.map((qt) => {
                      const clientName =
                        clients.find((c) => c.id === qt.clientId)?.companyName ?? 'Client supprimé';
                      return (
                        <button
                          key={qt.id}
                          type="button"
                          onClick={() => {
                            navigateToItem('quotes', qt.id);
                            setSearchOpen(false);
                            setQuery('');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <FileText className="h-4 w-4 shrink-0 text-[#2563EB]" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-[#111827] dark:text-white">
                              {qt.number} · {qt.title}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {clientName} · {qt.status}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {searchResults.invoices.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-xs font-medium text-slate-400">Facturation</p>
                    {searchResults.invoices.map((inv) => {
                      const clientName =
                        clients.find((c) => c.id === inv.clientId)?.companyName ?? 'Client supprimé';
                      return (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => {
                            navigateToItem('invoices', inv.id);
                            setSearchOpen(false);
                            setQuery('');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Receipt className="h-4 w-4 shrink-0 text-[#10B981]" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-[#111827] dark:text-white">
                              {inv.number} · {inv.title}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {clientName} · {inv.status}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {searchResults.payments.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-xs font-medium text-slate-400">Paiements</p>
                    {searchResults.payments.map((p) => {
                      const clientName =
                        clients.find((c) => c.id === p.clientId)?.companyName ?? 'Client supprimé';
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            navigateToItem('payments', p.id);
                            setSearchOpen(false);
                            setQuery('');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <CreditCard className="h-4 w-4 shrink-0 text-[#10B981]" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-[#111827] dark:text-white">
                              {p.amount.toFixed(2)} € · {p.invoiceNumber}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {clientName} · {p.method}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {searchResults.finance.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-xs font-medium text-slate-400">Finances</p>
                    {searchResults.finance.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          navigateToItem('finance', f.id);
                          setSearchOpen(false);
                          setQuery('');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Wallet
                          className={`h-4 w-4 shrink-0 ${
                            f.type === 'Revenu' ? 'text-[#10B981]' : 'text-[#EF4444]'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-[#111827] dark:text-white">
                            {f.title}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {f.type} · {f.type === 'Revenu' ? '+' : '-'}
                            {f.amount.toFixed(2)} € · {f.category}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.documents.length > 0 && (
                  <div>
                    <p className="px-2.5 py-1 text-xs font-medium text-slate-400">Documents</p>
                    {searchResults.documents.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          navigateToItem('documents', d.id);
                          setSearchOpen(false);
                          setQuery('');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <FolderOpen className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-[#111827] dark:text-white">
                            {d.name}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {d.folder} · {d.fileName}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right actions: Theme toggle, Notifications, Profile */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            preferences.theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'
          }
          title={preferences.theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          {preferences.theme === 'dark' ? (
            <Sun className="h-[18px] w-[18px]" />
          ) : (
            <Moon className="h-[18px] w-[18px]" />
          )}
        </button>

        {/* Notifications */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label="Notifications"
            className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Bell className="h-[18px] w-[18px]" />
            {unreadCount > 0 && (
              <span
                className={`absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[11px] font-semibold text-white tabular-nums ${
                  urgentNotificationCount > 0 ? 'bg-[#EF4444]' : 'bg-[#2563EB]'
                }`}
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 top-12 z-40 w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-[#111827]">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-white">
                    Notifications
                  </h3>
                  {unreadCount > 0 && (
                    <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-[#2563EB] tabular-nums dark:bg-blue-500/15 dark:text-[#60A5FA]">
                      {unreadCount} non lue{unreadCount > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Tout lire
                  </button>
                )}
              </div>

              {preferences.notificationsEnabled && (
                <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                  {(
                    [
                      { id: 'all', label: 'Toutes', count: notifCatCounts.all },
                      { id: 'invoices', label: 'Factures', count: notifCatCounts.invoices },
                      { id: 'tasks', label: 'Tâches', count: notifCatCounts.tasks },
                      { id: 'deadlines', label: 'Échéances', count: notifCatCounts.deadlines },
                      { id: 'clients', label: 'Clients', count: notifCatCounts.clients },
                    ] as Array<{ id: NotificationCategory | 'all'; label: string; count: number }>
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setNotifCategory(tab.id)}
                      className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                        notifCategory === tab.id
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  ))}
                </div>
              )}

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {!preferences.notificationsEnabled ? (
                  <p className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    Les notifications sont désactivées dans les paramètres.
                  </p>
                ) : filteredDropdownNotifs.length === 0 ? (
                  <p className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    Aucune alerte dans cette catégorie.
                  </p>
                ) : (
                  filteredDropdownNotifs.map((item) => {
                    const iconBoxClass =
                      item.severity === 'urgent'
                        ? 'bg-red-50 text-[#EF4444] dark:bg-red-500/15 dark:text-red-400'
                        : item.severity === 'warning'
                          ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
                          : item.severity === 'success'
                            ? 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400'
                            : 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]';
                    const CatIcon =
                      item.category === 'invoices'
                        ? Receipt
                        : item.category === 'tasks'
                          ? CheckSquare
                          : item.category === 'deadlines'
                            ? CalendarDays
                            : item.category === 'clients'
                              ? Building2
                              : AlertCircle;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          markNotificationRead(item.id);
                          navigateToItem(item.targetPage, item.targetId);
                          setNotifOpen(false);
                        }}
                        className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                          !item.read ? 'bg-blue-50/40 dark:bg-blue-500/5' : ''
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconBoxClass}`}
                        >
                          <CatIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p
                              className={`truncate text-xs ${
                                !item.read
                                  ? 'font-semibold text-[#111827] dark:text-white'
                                  : 'font-medium text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {item.title}
                            </p>
                            {!item.read && (
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  item.severity === 'urgent' ? 'bg-[#EF4444]' : 'bg-[#2563EB]'
                                }`}
                              />
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                            {item.description}
                          </p>
                          <p className="mt-1 text-[10px] text-slate-400 tabular-nums">
                            {item.date.includes('T')
                              ? formatRelativeTime(item.date)
                              : item.date}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="border-t border-slate-100 px-3 py-2 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setActivePage('notifications');
                    setNotifOpen(false);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold text-[#2563EB] transition-colors hover:bg-blue-50 dark:text-[#60A5FA] dark:hover:bg-blue-500/10"
                >
                  Ouvrir le centre de notifications
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Admin profile */}
        <div ref={profileRef} className="relative">
          <button
            type="button"
            onClick={() => setProfileOpen((v) => !v)}
            className="flex h-10 items-center gap-2.5 rounded-xl border border-slate-200 pl-1.5 pr-3 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <SafeImage
              src={currentUser.avatarUrl}
              alt={currentUser.fullName}
              className="h-7 w-7 rounded-lg object-cover"
              fallback={
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#111827] text-xs font-semibold text-white dark:bg-[#2563EB]">
                  {userInitials}
                </span>
              }
            />
            <span className="hidden md:block max-w-[120px] truncate text-sm font-medium text-[#111827] dark:text-white whitespace-nowrap">
              {currentUser.fullName}
            </span>
          </button>

          {profileOpen && (
            <div className="absolute right-0 top-12 z-40 w-60 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-[#111827]">
              <div className="border-b border-slate-100 px-3 py-2.5 dark:border-slate-800">
                <p className="truncate text-sm font-semibold text-[#111827] dark:text-white">
                  {currentUser.fullName}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {currentUser.role} · {currentUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActivePage('settings');
                  setProfileOpen(false);
                }}
                className="mt-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Settings className="h-4 w-4 text-slate-400" />
                Paramètres du compte
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleTheme();
                  setProfileOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {preferences.theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-slate-400" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-400" />
                )}
                {preferences.theme === 'dark' ? 'Activer le mode clair' : 'Activer le mode sombre'}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
