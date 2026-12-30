import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  FolderOpen,
  History,
  Layers,
  LayoutDashboard,
  Receipt,
  Settings,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { PageId } from '../../types/index.ts';
import { SafeImage } from '../ui/SafeImage.tsx';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'employees', label: 'Personnels Expert Digital', icon: Users },
  { id: 'clients', label: 'Clients', icon: Building2 },
  { id: 'packs', label: 'Nos Packs', icon: Layers },
  { id: 'projects', label: 'Projets', icon: Briefcase },
  { id: 'tasks', label: 'Tâches', icon: CheckSquare },
  { id: 'calendar', label: 'Calendrier', icon: CalendarDays },
  { id: 'quotes', label: 'Devis', icon: FileText },
  { id: 'invoices', label: 'Facturation', icon: Receipt },
  { id: 'payments', label: 'Paiements', icon: CreditCard },
  { id: 'finance', label: 'Finances', icon: Wallet },
  { id: 'documents', label: 'Documents', icon: FolderOpen },
  { id: 'assistant', label: 'Assistant IA', icon: Sparkles },
  { id: 'import_export', label: 'Import / Export', icon: ArrowLeftRight },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'activity_log', label: 'Journal d’activité', icon: History },
  { id: 'reports', label: 'Rapports', icon: BarChart3 },
  { id: 'settings', label: 'Paramètres', icon: Settings },
];

const ExpertDigitalMark: React.FC = () => (
  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-sm">
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 17l5-5 4 4 7-8" />
      <path d="M16 8h4v4" />
    </svg>
  </div>
);

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const { activePage, setActivePage, company, clients, employees, projects, tasks, events, quotes, invoices, payments, financeTransactions, documents, activities, unreadCount } = useStore();
  const upcomingCount = events.filter((e) => e.status === 'Planifié').length;
  const activeProjectsCount = projects.filter((p) => p.status !== 'Terminé' && p.status !== 'Annulé').length;
  const activeTasksCount = tasks.filter((t) => t.status !== 'Terminée').length;

  const handleSelect = (page: PageId) => {
    setActivePage(page);
    onCloseMobile();
  };

  const renderNavContent = (isMobile: boolean) => {
    const showLabels = isMobile || !collapsed;
    return (
      <div className="flex h-full flex-col">
        {/* Brand header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="flex min-w-0 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-[#2563EB] rounded-lg"
          >
            {company.logoUrl ? (
              <SafeImage
                src={company.logoUrl}
                alt={company.name}
                className="h-9 w-9 shrink-0 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                fallback={<ExpertDigitalMark />}
              />
            ) : (
              <ExpertDigitalMark />
            )}
            {showLabels && (
              <span className="truncate text-base font-bold tracking-tight text-[#111827] dark:text-white whitespace-nowrap">
                {company.name || 'Expert Digital'}
              </span>
            )}
          </button>

          {isMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Fermer le menu"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Navigation links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Navigation principale">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            const count =
              item.id === 'clients'
                ? clients.length
                : item.id === 'employees'
                  ? employees.length
                  : item.id === 'projects'
                    ? activeProjectsCount
                    : item.id === 'tasks'
                      ? activeTasksCount
                      : item.id === 'calendar'
                    ? upcomingCount
                    : item.id === 'quotes'
                      ? quotes.length
                      : item.id === 'invoices'
                        ? invoices.length
                        : item.id === 'payments'
                          ? payments.length
                          : item.id === 'finance'
                            ? financeTransactions.length
                            : item.id === 'documents'
                              ? documents.length + quotes.length + invoices.length
                              : item.id === 'notifications'
                                ? unreadCount > 0 ? unreadCount : null
                                : item.id === 'activity_log'
                                  ? activities.length
                                  : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                title={!showLabels ? item.label : undefined}
                className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                  active
                    ? 'bg-[#2563EB] text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#111827] dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                } ${!showLabels ? 'justify-center px-2' : ''}`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                    active ? 'text-white' : 'text-slate-400 group-hover:text-[#2563EB] dark:text-slate-400 dark:group-hover:text-[#60A5FA]'
                  }`}
                />
                {showLabels && (
                  <>
                    <span className="truncate whitespace-nowrap text-left flex-1">
                      {item.id === 'employees' ? 'Personnels' : item.label}
                    </span>
                    {count !== null && (
                      <span
                        className={`tabular-nums text-xs font-medium ${
                          active ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </nav>

        {/* Collapse toggle (Desktop only) */}
        {!isMobile && (
          <div className="border-t border-slate-200 p-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onToggleCollapse}
              className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white ${
                collapsed ? 'justify-center px-2' : ''
              }`}
              aria-label={collapsed ? 'Déplier la barre latérale' : 'Réduire la barre latérale'}
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4 shrink-0" />
              ) : (
                <>
                  <ChevronLeft className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Réduire le menu</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside
        className={`no-print hidden lg:flex fixed inset-y-0 left-0 z-30 flex-col border-r border-slate-200 bg-white transition-all duration-200 ease-out dark:border-slate-800 dark:bg-[#111827] ${
          collapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        {renderNavContent(false)}
      </aside>

      {/* Mobile & Tablet drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="no-print fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-[#111827]/50 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 left-0 z-10 w-72 max-w-[85vw] border-r border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#111827]"
            >
              {renderNavContent(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
