import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  CreditCard,
  Euro,
  FileText,
  FolderOpen,
  Layers,
  PencilLine,
  PlusCircle,
  Receipt,
  Settings,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { ActivityType } from '../../types/index.ts';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/format.ts';
import { AnimatedCounter } from '../ui/AnimatedCounter.tsx';

type RangeFilter = '7d' | '30d' | '6m' | '12m';

const RANGE_OPTIONS: Array<{ value: RangeFilter; label: string }> = [
  { value: '7d', label: '7 jours' },
  { value: '30d', label: '30 jours' },
  { value: '6m', label: '6 mois' },
  { value: '12m', label: '12 mois' },
];

const DONUT_FALLBACK_COLORS = ['#2563EB', '#60A5FA', '#10B981', '#111827', '#0EA5E9', '#64748B'];

function getMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function getMonthShortLabel(date: Date): string {
  return new Intl.DateTimeFormat('fr-FR', { month: 'short' })
    .format(date)
    .replace('.', '')
    .replace(/^./, (ch) => ch.toUpperCase());
}

function getActivityMeta(type: ActivityType): {
  icon: React.ComponentType<{ className?: string }>;
  colorClass: string;
} {
  switch (type) {
    case 'client_added':
      return {
        icon: PlusCircle,
        colorClass: 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10',
      };
    case 'employee_added':
      return {
        icon: UserPlus,
        colorClass: 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]',
      };
    case 'pack_assigned':
    case 'pack_added':
    case 'pack_updated':
      return {
        icon: Layers,
        colorClass: 'bg-sky-50 text-[#0EA5E9] dark:bg-sky-500/10',
      };
    case 'client_deleted':
    case 'employee_deleted':
    case 'pack_deleted':
    case 'event_deleted':
    case 'quote_deleted':
    case 'invoice_deleted':
    case 'payment_deleted':
    case 'finance_deleted':
    case 'document_deleted':
      return {
        icon: Trash2,
        colorClass: 'bg-red-50 text-[#EF4444] dark:bg-red-500/10',
      };
    case 'event_added':
    case 'event_updated':
      return {
        icon: CalendarDays,
        colorClass: 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]',
      };
    case 'quote_added':
    case 'quote_updated':
      return {
        icon: FileText,
        colorClass: 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]',
      };
    case 'invoice_paid':
      return {
        icon: Receipt,
        colorClass: 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10',
      };
    case 'payment_added':
      return {
        icon: CreditCard,
        colorClass: 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10',
      };
    case 'finance_added':
    case 'finance_updated':
      return {
        icon: Wallet,
        colorClass: 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]',
      };
    case 'document_added':
    case 'document_updated':
      return {
        icon: FolderOpen,
        colorClass: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400',
      };
    case 'invoice_added':
    case 'invoice_updated':
      return {
        icon: Receipt,
        colorClass: 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]',
      };
    case 'settings_updated':
      return {
        icon: Settings,
        colorClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
      };
    default:
      return {
        icon: PencilLine,
        colorClass: 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]',
      };
  }
}

export const DashboardPage: React.FC = () => {
  const {
    clients,
    employees,
    packs,
    events,
    activities,
    preferences,
    setActivePage,
    navigateToItem,
  } = useStore();
  const [range, setRange] = useState<RangeFilter>('12m');

  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const upcomingCalendarEvents = useMemo(() => {
    return events
      .filter((ev) => ev.status === 'Planifié' && ev.date >= todayIso)
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
      .slice(0, 5);
  }, [events, todayIso]);

  const isDark = preferences.theme === 'dark';
  const gridStroke = isDark ? '#1E293B' : '#E5E7EB';
  const axisTick = isDark ? '#94A3B8' : '#6B7280';

  const tooltipStyle: React.CSSProperties = {
    backgroundColor: isDark ? '#111827' : '#FFFFFF',
    border: `1px solid ${isDark ? '#334155' : '#E5E7EB'}`,
    borderRadius: '12px',
    color: isDark ? '#F8FAFC' : '#111827',
    fontSize: '12px',
    boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.15)',
  };

  // --- Real computed KPIs ---
  const stats = useMemo(() => {
    const now = new Date();
    const curMonthKey = getMonthKey(now);
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonthKey = getMonthKey(prevDate);

    const totalClients = clients.length;
    const newThisMonth = clients.filter(
      (c) => c.registrationDate && c.registrationDate.slice(0, 7) === curMonthKey,
    ).length;
    const newLastMonth = clients.filter(
      (c) => c.registrationDate && c.registrationDate.slice(0, 7) === prevMonthKey,
    ).length;

    const clientsBeforeThisMonth = Math.max(0, totalClients - newThisMonth);
    const clientsGrowthPct =
      clientsBeforeThisMonth > 0
        ? Math.round((newThisMonth / clientsBeforeThisMonth) * 100)
        : totalClients > 0
          ? 100
          : 0;

    const totalEmployees = employees.length;
    const activeEmployees = employees.filter((e) => e.status === 'Actif').length;

    const activePacksCount = clients
      .filter((c) => c.status === 'Actif')
      .reduce((sum, c) => sum + c.packIds.length, 0);

    const totalRevenue = clients.reduce((sum, c) => sum + (Number(c.contractAmount) || 0), 0);
    const revThisMonth = clients
      .filter((c) => c.registrationDate && c.registrationDate.slice(0, 7) === curMonthKey)
      .reduce((sum, c) => sum + (Number(c.contractAmount) || 0), 0);
    const revLastMonth = clients
      .filter((c) => c.registrationDate && c.registrationDate.slice(0, 7) === prevMonthKey)
      .reduce((sum, c) => sum + (Number(c.contractAmount) || 0), 0);

    const revGrowthPct =
      revLastMonth > 0
        ? Math.round(((revThisMonth - revLastMonth) / revLastMonth) * 100)
        : revThisMonth > 0
          ? 100
          : 0;

    const newClientsDiff = newThisMonth - newLastMonth;

    return {
      totalClients,
      clientsGrowthPct,
      totalEmployees,
      activeEmployees,
      activePacksCount,
      totalRevenue,
      revThisMonth,
      revGrowthPct,
      newThisMonth,
      newLastMonth,
      newClientsDiff,
    };
  }, [clients, employees]);

  // --- Chart 1: Evolution des clients (Line Chart with filter) ---
  const clientEvolutionData = useMemo(() => {
    const now = new Date();
    if (range === '7d' || range === '30d') {
      const days = range === '7d' ? 7 : 30;
      const points: Array<{ label: string; total: number; nouveaux: number }> = [];
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const dateStr = d.toISOString().slice(0, 10);
        const total = clients.filter((c) => c.registrationDate <= dateStr).length;
        const nouveaux = clients.filter((c) => c.registrationDate === dateStr).length;
        const label =
          days === 7
            ? new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: '2-digit' }).format(d)
            : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
        points.push({ label, total, nouveaux });
      }
      return points;
    }

    const months = range === '6m' ? 6 : 12;
    const points: Array<{ label: string; total: number; nouveaux: number }> = [];
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const endOfMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0)
        .toISOString()
        .slice(0, 10);
      const key = getMonthKey(d);
      const total = clients.filter((c) => c.registrationDate && c.registrationDate <= endOfMonth).length;
      const nouveaux = clients.filter(
        (c) => c.registrationDate && c.registrationDate.slice(0, 7) === key,
      ).length;
      points.push({
        label: `${getMonthShortLabel(d)} ${String(d.getFullYear()).slice(2)}`,
        total,
        nouveaux,
      });
    }
    return points;
  }, [clients, range]);

  // --- Chart 2: Répartition des Packs (Donut Chart) ---
  const packDistributionData = useMemo(() => {
    const raw = packs.map((pack, idx) => {
      const count = clients.filter((c) => c.packIds.includes(pack.id)).length;
      return {
        id: pack.id,
        name: pack.name,
        shortName:
          pack.name.length > 26 ? `${pack.name.slice(0, 24).trim()}…` : pack.name,
        value: count,
        color:
          pack.accentColor === '#111827' && isDark
            ? '#64748B'
            : pack.accentColor || DONUT_FALLBACK_COLORS[idx % DONUT_FALLBACK_COLORS.length],
      };
    });
    const total = raw.reduce((s, item) => s + item.value, 0);
    return raw.map((item) => ({
      ...item,
      percentage: total > 0 ? Math.round((item.value / total) * 100) : 0,
    }));
  }, [clients, packs, isDark]);

  // --- Chart 3 & 4: Monthly Bar (New clients) & Area (Revenue 12m) ---
  const monthlyMetrics = useMemo(() => {
    const now = new Date();
    const data: Array<{
      month: string;
      nouveauxClients: number;
      revenu: number;
      revenuCumule: number;
    }> = [];
    let cumulative = 0;

    // Baseline revenue from older clients before the 12-month window
    const startWindow = new Date(now.getFullYear(), now.getMonth() - 11, 1)
      .toISOString()
      .slice(0, 10);
    cumulative = clients
      .filter((c) => c.registrationDate && c.registrationDate < startWindow)
      .reduce((sum, c) => sum + (Number(c.contractAmount) || 0), 0);

    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = getMonthKey(d);
      const monthClients = clients.filter(
        (c) => c.registrationDate && c.registrationDate.slice(0, 7) === key,
      );
      const monthRev = monthClients.reduce((sum, c) => sum + (Number(c.contractAmount) || 0), 0);
      cumulative += monthRev;
      data.push({
        month: getMonthShortLabel(d),
        nouveauxClients: monthClients.length,
        revenu: monthRev,
        revenuCumule: cumulative,
      });
    }
    return data;
  }, [clients]);

  const kpiCards = [
    {
      label: 'Total Clients',
      value: stats.totalClients,
      icon: Building2,
      iconBg: 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]',
      deltaText: `${stats.clientsGrowthPct >= 0 ? '+' : ''}${stats.clientsGrowthPct}% ce mois`,
      positive: stats.clientsGrowthPct >= 0,
      onClick: () => setActivePage('clients'),
    },
    {
      label: 'Total Personnel',
      value: stats.totalEmployees,
      icon: Users,
      iconBg: 'bg-slate-100 text-[#111827] dark:bg-slate-800 dark:text-slate-200',
      deltaText: `${stats.activeEmployees} actif${stats.activeEmployees > 1 ? 's' : ''}`,
      positive: true,
      onClick: () => setActivePage('employees'),
    },
    {
      label: 'Packs Actifs',
      value: stats.activePacksCount,
      icon: Layers,
      iconBg: 'bg-sky-50 text-[#0EA5E9] dark:bg-sky-500/10 dark:text-sky-400',
      deltaText: `${packs.length} offres au catalogue`,
      positive: true,
      onClick: () => setActivePage('packs'),
    },
    {
      label: "Chiffre d'affaires",
      value: stats.totalRevenue,
      formatter: formatCurrency,
      icon: Euro,
      iconBg: 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10',
      deltaText: `${stats.revGrowthPct >= 0 ? '+' : ''}${stats.revGrowthPct}% vs mois préc.`,
      positive: stats.revGrowthPct >= 0,
      onClick: () => setActivePage('reports'),
    },
    {
      label: 'Nouveaux Clients',
      value: stats.newThisMonth,
      icon: UserPlus,
      iconBg: 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]',
      deltaText: `${stats.newClientsDiff >= 0 ? '+' : ''}${stats.newClientsDiff} vs ${stats.newLastMonth} mois préc.`,
      positive: stats.newClientsDiff >= 0,
      onClick: () => setActivePage('clients'),
    },
  ];

  const totalPackAssignments = packDistributionData.reduce((s, d) => s + d.value, 0);

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Tableau de bord
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Vue globale et temps réel de l'activité de votre agence.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActivePage('clients')}
            className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            Nouveau client
          </button>
          <button
            type="button"
            onClick={() => setActivePage('reports')}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Rapports
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {kpiCards.map((card, index) => {
          const Icon = card.icon;
          return (
            <motion.button
              key={card.label}
              type="button"
              onClick={card.onClick}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: index * 0.04, ease: [0.16, 1, 0.3, 1] }}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left transition-all duration-150 hover:border-[#2563EB]/40 hover:shadow-md dark:border-slate-800 dark:bg-[#111827] dark:hover:border-[#60A5FA]/40"
            >
              <div className="flex items-center justify-between gap-3 w-full">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${card.iconBg}`}>
                  <Icon className="h-[18px] w-[18px]" />
                </div>
              </div>
              <div className="mt-4">
                <p className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
                  <AnimatedCounter value={card.value} formatter={card.formatter} />
                </p>
                <div className="mt-1.5 flex items-center gap-1 text-xs font-medium">
                  {card.positive ? (
                    <ArrowUpRight className="h-3.5 w-3.5 text-[#10B981] shrink-0" />
                  ) : (
                    <ArrowDownRight className="h-3.5 w-3.5 text-[#EF4444] shrink-0" />
                  )}
                  <span
                    className={
                      card.positive
                        ? 'text-[#10B981]'
                        : 'text-[#EF4444]'
                    }
                  >
                    {card.deltaText}
                  </span>
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Charts Row 1: Line Chart + Donut Chart */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Line Chart: Evolution des clients */}
        <section className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                Évolution des clients
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Progression du portefeuille client sur la période sélectionnée
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-xl bg-[#F3F4F6] p-1 dark:bg-slate-800/80 self-start sm:self-auto">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRange(opt.value)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    range === opt.value
                      ? 'bg-white text-[#111827] shadow-sm dark:bg-[#111827] dark:text-white'
                      : 'text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={clientEvolutionData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisTick, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: axisTick, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Line
                  type="monotone"
                  dataKey="total"
                  name="Total clients"
                  stroke="#2563EB"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#2563EB', strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: '#2563EB' }}
                  animationDuration={550}
                />
                <Line
                  type="monotone"
                  dataKey="nouveaux"
                  name="Nouveaux"
                  stroke="#10B981"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={{ r: 4, fill: '#10B981' }}
                  animationDuration={550}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Donut Chart: Répartition des Packs */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827] flex flex-col">
          <div>
            <h3 className="text-base font-semibold text-[#111827] dark:text-white">
              Répartition des Packs
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Part de chaque offre parmi les souscriptions actives
            </p>
          </div>

          {totalPackAssignments === 0 ? (
            <div className="flex flex-1 items-center justify-center py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Aucun pack attribué pour le moment.
            </div>
          ) : (
            <div className="mt-4 flex flex-1 flex-col justify-between gap-4">
              <div className="relative h-[195px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={packDistributionData}
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={82}
                      paddingAngle={3}
                      dataKey="value"
                      animationDuration={550}
                    >
                      {packDistributionData.map((entry) => (
                        <Cell key={entry.id} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(val: unknown, _name: unknown, props: { payload?: { percentage?: number } }) => [
                        `${String(val)} client${Number(val) > 1 ? 's' : ''} (${props.payload?.percentage ?? 0}%)`,
                        '',
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
                    {totalPackAssignments}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    souscriptions
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                {packDistributionData.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: entry.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-slate-600 dark:text-slate-300">
                        {entry.name}
                      </span>
                    </div>
                    <span className="shrink-0 font-semibold text-[#111827] dark:text-white tabular-nums">
                      {entry.percentage}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Charts Row 2: Bar Chart + Area Chart */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Bar Chart: Performance commerciale */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
          <div>
            <h3 className="text-base font-semibold text-[#111827] dark:text-white">
              Performance commerciale
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nouveaux clients acquis par mois sur les 12 derniers mois
            </p>
          </div>
          <div className="mt-6 h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyMetrics} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: axisTick, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: axisTick, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar
                  dataKey="nouveauxClients"
                  name="Nouveaux clients"
                  fill="#2563EB"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                  animationDuration={550}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Area Chart: Chiffre d'affaires */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
          <div>
            <h3 className="text-base font-semibold text-[#111827] dark:text-white">
              Chiffre d'affaires
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Évolution cumulée des revenus sur les 12 derniers mois
            </p>
          </div>
          <div className="mt-6 h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyMetrics} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="revenueAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#60A5FA" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#60A5FA" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: axisTick, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: axisTick, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(val: unknown) => [formatCurrency(Number(val)), '']}
                />
                <Area
                  type="monotone"
                  dataKey="revenuCumule"
                  name="CA cumulé"
                  stroke="#2563EB"
                  strokeWidth={2.5}
                  fill="url(#revenueAreaFill)"
                  animationDuration={600}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Bottom grid: Activités récentes + Prochains rendez-vous */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827] overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800">
            <div>
              <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                Activités récentes
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Historique des opérations effectuées dans l'application
              </p>
            </div>
            <span className="text-xs font-medium text-slate-400 tabular-nums">
              {activities.length} entrée{activities.length > 1 ? 's' : ''}
            </span>
          </div>

          {activities.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Aucune activité enregistrée. Ajoutez un client ou un collaborateur pour commencer.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                    <th className="px-5 py-3 sm:px-6">Action</th>
                    <th className="px-5 py-3">Description</th>
                    <th className="px-5 py-3 sm:px-6 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activities.slice(0, 8).map((activity) => {
                    const meta = getActivityMeta(activity.type);
                    const Icon = meta.icon;
                    return (
                      <tr
                        key={activity.id}
                        className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-5 py-3.5 sm:px-6 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.colorClass}`}
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="font-medium text-[#111827] dark:text-white">
                              {activity.title}
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">
                          {activity.description}
                        </td>
                        <td className="px-5 py-3.5 sm:px-6 text-right text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {formatDateTime(activity.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827] flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <div>
              <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                Prochains événements
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rendez-vous, réunions et échéances
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('calendar')}
              className="text-xs font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA] whitespace-nowrap"
            >
              Voir tout
            </button>
          </div>

          {upcomingCalendarEvents.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Aucun événement à venir.
              </p>
              <button
                type="button"
                onClick={() => setActivePage('calendar')}
                className="mt-3 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                Ouvrir le calendrier
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 px-5 dark:divide-slate-800">
              {upcomingCalendarEvents.map((ev) => {
                const clientName = ev.clientId
                  ? clients.find((c) => c.id === ev.clientId)?.companyName
                  : null;
                const typeColor =
                  ev.type === 'Rendez-vous'
                    ? 'text-[#2563EB] dark:text-[#60A5FA]'
                    : ev.type === 'Réunion'
                      ? 'text-[#059669] dark:text-[#10B981]'
                      : 'text-[#DC2626] dark:text-[#EF4444]';
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => navigateToItem('calendar', ev.id)}
                    className="w-full py-3.5 text-left transition-colors hover:opacity-80"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`font-semibold ${typeColor}`}>{ev.type}</span>
                      <span className="text-slate-400 tabular-nums">
                        {ev.date === todayIso
                          ? `Aujourd'hui · ${ev.startTime}`
                          : `${formatDate(ev.date, preferences.dateFormat)} · ${ev.startTime}`}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-medium text-[#111827] dark:text-white">
                      {ev.title}
                    </p>
                    {clientName && (
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {clientName}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
