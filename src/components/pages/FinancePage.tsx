import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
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
  CalendarClock,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileDown,
  Filter,
  PencilLine,
  Percent,
  PieChart as PieChartIcon,
  Plus,
  Repeat,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type {
  FinanceCategory,
  FinanceEntryType,
  FinanceRecurrence,
  FinanceStatus,
  FinanceTransaction,
  PaymentMethod,
} from '../../types/index.ts';
import { exportRowsToCsv, formatCurrency, formatDate } from '../../utils/format.ts';
import {
  CATEGORY_COLORS,
  EXPENSE_CATEGORIES,
  REVENUE_CATEGORIES,
  exportFinanceReportPdf,
  getAnnualizedAmount,
  getCategoriesForType,
  getMonthKeyFromDate,
  getMonthLabel,
  getMonthLongLabel,
  getMonthlyEquivalent,
  getRecentMonthKeys,
  type UnifiedFinanceEntry,
} from '../../utils/finance.ts';
import { round2 } from '../../utils/payments.ts';
import { formatCurrencyExact } from '../../utils/quotes.ts';
import { Modal } from '../ui/Modal.tsx';

type TabId = 'overview' | 'transactions' | 'recurring';
type PeriodFilter = '1m' | '3m' | '6m' | '12m' | 'all';
type SortOption = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';

const PERIOD_OPTIONS: Array<{ value: PeriodFilter; label: string }> = [
  { value: '1m', label: 'Ce mois' },
  { value: '3m', label: '3 mois' },
  { value: '6m', label: '6 mois' },
  { value: '12m', label: '12 mois' },
  { value: 'all', label: 'Tout' },
];

const PAYMENT_METHODS: PaymentMethod[] = [
  'Virement bancaire',
  'Carte bancaire',
  'Chèque',
  'Prélèvement',
  'Espèces',
];

const RECURRENCES: FinanceRecurrence[] = ['Ponctuel', 'Mensuel', 'Trimestriel', 'Annuel'];

function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const FinancePage: React.FC = () => {
  const {
    financeTransactions,
    payments,
    clients,
    employees,
    company,
    preferences,
    addFinanceTransaction,
    updateFinanceTransaction,
    deleteFinanceTransaction,
    askConfirm,
    notify,
    focusTarget,
    clearFocusTarget,
    navigateToItem,
  } = useStore();

  const todayIso = useMemo(() => getTodayIso(), []);
  const currentMonthKey = useMemo(() => todayIso.slice(0, 7), [todayIso]);

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [period, setPeriod] = useState<PeriodFilter>('6m');

  // Ledger filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | FinanceEntryType>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FinanceCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FinanceStatus>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'manual' | 'payment'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('date_desc');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formType, setFormType] = useState<FinanceEntryType>('Dépense');
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<FinanceCategory>('Outils & logiciels SaaS');
  const [formAmount, setFormAmount] = useState('');
  const [formDate, setFormDate] = useState(todayIso);
  const [formMethod, setFormMethod] = useState<PaymentMethod>('Virement bancaire');
  const [formStatus, setFormStatus] = useState<FinanceStatus>('Réalisé');
  const [formRecurrence, setFormRecurrence] = useState<FinanceRecurrence>('Ponctuel');
  const [formVendor, setFormVendor] = useState('');
  const [formReference, setFormReference] = useState('');
  const [formClientId, setFormClientId] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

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

  const clientMap = useMemo(() => {
    const map = new Map<string, (typeof clients)[number]>();
    clients.forEach((c) => map.set(c.id, c));
    return map;
  }, [clients]);

  // Handle focus navigation from Topbar search
  useEffect(() => {
    if (focusTarget?.page === 'finance') {
      const target = financeTransactions.find((t) => t.id === focusTarget.id);
      if (target) {
        setActiveTab('transactions');
        setSearchQuery(target.title);
      }
      clearFocusTarget();
    }
  }, [focusTarget, financeTransactions, clearFocusTarget]);

  // Unified entries = linked client payments (auto-synced revenue) + manual finance transactions
  const allUnifiedEntries = useMemo<UnifiedFinanceEntry[]>(() => {
    const paymentEntries: UnifiedFinanceEntry[] = payments.map((p) => {
      const client = clientMap.get(p.clientId);
      return {
        id: `paylink_${p.id}`,
        source: 'payment',
        type: 'Revenu',
        title: `Paiement ${p.invoiceNumber}`,
        category: 'Prestations clients',
        amount: p.amount,
        date: p.date,
        method: p.method,
        status: 'Réalisé',
        recurrence: 'Ponctuel',
        vendorOrSource: client?.companyName ?? 'Client supprimé',
        reference: p.reference,
        clientId: p.clientId,
        invoiceId: p.invoiceId,
        notes: p.notes,
      };
    });

    const manualEntries: UnifiedFinanceEntry[] = financeTransactions.map((t) => ({
      id: t.id,
      source: 'manual',
      type: t.type,
      title: t.title,
      category: t.category,
      amount: t.amount,
      date: t.date,
      method: t.method,
      status: t.status,
      recurrence: t.recurrence,
      vendorOrSource: t.vendorOrSource || (t.clientId ? clientMap.get(t.clientId)?.companyName ?? '' : ''),
      reference: t.reference,
      clientId: t.clientId,
      notes: t.notes,
    }));

    return [...paymentEntries, ...manualEntries].sort((a, b) => b.date.localeCompare(a.date));
  }, [payments, financeTransactions, clientMap]);

  // Period month keys
  const periodMonthKeys = useMemo<string[] | null>(() => {
    if (period === 'all') return null;
    const count = period === '1m' ? 1 : period === '3m' ? 3 : period === '6m' ? 6 : 12;
    return getRecentMonthKeys(count);
  }, [period]);

  const periodLabel = useMemo(
    () => PERIOD_OPTIONS.find((p) => p.value === period)?.label ?? '6 mois',
    [period],
  );

  // Entries within selected period
  const periodEntries = useMemo(() => {
    if (!periodMonthKeys) return allUnifiedEntries;
    const set = new Set(periodMonthKeys);
    return allUnifiedEntries.filter((e) => set.has(getMonthKeyFromDate(e.date)));
  }, [allUnifiedEntries, periodMonthKeys]);

  // KPIs
  const kpis = useMemo(() => {
    const realizedRev = round2(
      periodEntries
        .filter((e) => e.type === 'Revenu' && e.status === 'Réalisé')
        .reduce((s, e) => s + e.amount, 0),
    );
    const clientPaymentsRev = round2(
      periodEntries
        .filter((e) => e.source === 'payment' && e.status === 'Réalisé')
        .reduce((s, e) => s + e.amount, 0),
    );
    const plannedRev = round2(
      periodEntries
        .filter((e) => e.type === 'Revenu' && e.status === 'Planifié')
        .reduce((s, e) => s + e.amount, 0),
    );
    const realizedExp = round2(
      periodEntries
        .filter((e) => e.type === 'Dépense' && e.status === 'Réalisé')
        .reduce((s, e) => s + e.amount, 0),
    );
    const plannedExp = round2(
      periodEntries
        .filter((e) => e.type === 'Dépense' && e.status === 'Planifié')
        .reduce((s, e) => s + e.amount, 0),
    );
    const netProfit = round2(realizedRev - realizedExp);
    const marginPct = realizedRev > 0 ? (netProfit / realizedRev) * 100 : 0;

    // Previous period comparison (same length immediately before)
    let prevProfitDelta: number | null = null;
    let revGrowthPct: number | null = null;
    if (periodMonthKeys && periodMonthKeys.length > 0) {
      const len = periodMonthKeys.length;
      const [y, m] = periodMonthKeys[0].split('-').map(Number);
      const prevEnd = new Date(y, m - 2, 1);
      const prevKeys = new Set(getRecentMonthKeys(len, prevEnd));
      const prevEntries = allUnifiedEntries.filter(
        (e) => e.status === 'Réalisé' && prevKeys.has(getMonthKeyFromDate(e.date)),
      );
      const prevRev = prevEntries
        .filter((e) => e.type === 'Revenu')
        .reduce((s, e) => s + e.amount, 0);
      const prevExp = prevEntries
        .filter((e) => e.type === 'Dépense')
        .reduce((s, e) => s + e.amount, 0);
      if (prevRev > 0) {
        revGrowthPct = Math.round(((realizedRev - prevRev) / prevRev) * 100);
      }
      if (prevRev > 0 || prevExp > 0) {
        prevProfitDelta = round2(netProfit - (prevRev - prevExp));
      }
    }

    return {
      realizedRev,
      clientPaymentsRev,
      plannedRev,
      realizedExp,
      plannedExp,
      netProfit,
      marginPct,
      revGrowthPct,
      prevProfitDelta,
    };
  }, [allUnifiedEntries, periodEntries, periodMonthKeys]);

  // Monthly series for charts & P&L table
  const monthlySeries = useMemo(() => {
    const keys =
      periodMonthKeys && periodMonthKeys.length >= 2
        ? periodMonthKeys
        : periodMonthKeys?.length === 1
          ? getRecentMonthKeys(6)
          : (() => {
              const found = new Set<string>();
              allUnifiedEntries.forEach((e) => {
                if (e.date) found.add(getMonthKeyFromDate(e.date));
              });
              const sorted = Array.from(found).sort();
              return sorted.length >= 2 ? sorted : getRecentMonthKeys(6);
            })();

    return keys.map((key) => {
      const monthItems = allUnifiedEntries.filter(
        (e) => e.status === 'Réalisé' && getMonthKeyFromDate(e.date) === key,
      );
      const revenue = round2(
        monthItems.filter((e) => e.type === 'Revenu').reduce((s, e) => s + e.amount, 0),
      );
      const expenses = round2(
        monthItems.filter((e) => e.type === 'Dépense').reduce((s, e) => s + e.amount, 0),
      );
      const profit = round2(revenue - expenses);
      const marginPct = revenue > 0 ? (profit / revenue) * 100 : 0;
      return {
        key,
        label: getMonthLabel(key),
        longLabel: getMonthLongLabel(key),
        revenue,
        expenses,
        profit,
        marginPct,
      };
    });
  }, [allUnifiedEntries, periodMonthKeys]);

  // Expense breakdown by category
  const expenseByCategory = useMemo(() => {
    const map = new Map<FinanceCategory, number>();
    periodEntries
      .filter((e) => e.type === 'Dépense' && e.status === 'Réalisé')
      .forEach((e) => {
        map.set(e.category, round2((map.get(e.category) ?? 0) + e.amount));
      });
    const total = Array.from(map.values()).reduce((s, v) => s + v, 0);
    return Array.from(map.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        sharePct: total > 0 ? (amount / total) * 100 : 0,
        color: CATEGORY_COLORS[category] ?? '#64748B',
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [periodEntries]);

  // Revenue breakdown by category
  const revenueByCategory = useMemo(() => {
    const map = new Map<FinanceCategory, number>();
    periodEntries
      .filter((e) => e.type === 'Revenu' && e.status === 'Réalisé')
      .forEach((e) => {
        map.set(e.category, round2((map.get(e.category) ?? 0) + e.amount));
      });
    const total = Array.from(map.values()).reduce((s, v) => s + v, 0);
    return Array.from(map.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        sharePct: total > 0 ? (amount / total) * 100 : 0,
        color: CATEGORY_COLORS[category] ?? '#2563EB',
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [periodEntries]);

  // Recurring & payroll helpers
  const recurringItems = useMemo(
    () =>
      financeTransactions
        .filter((t) => t.recurrence !== 'Ponctuel')
        .sort((a, b) => {
          if (a.type !== b.type) return a.type === 'Revenu' ? -1 : 1;
          return getMonthlyEquivalent(b.amount, b.recurrence) - getMonthlyEquivalent(a.amount, a.recurrence);
        }),
    [financeTransactions],
  );

  const recurringSummary = useMemo(() => {
    const monthlyRev = round2(
      recurringItems
        .filter((t) => t.type === 'Revenu')
        .reduce((s, t) => s + getMonthlyEquivalent(t.amount, t.recurrence), 0),
    );
    const monthlyExp = round2(
      recurringItems
        .filter((t) => t.type === 'Dépense')
        .reduce((s, t) => s + getMonthlyEquivalent(t.amount, t.recurrence), 0),
    );
    const annualExp = round2(
      recurringItems
        .filter((t) => t.type === 'Dépense')
        .reduce((s, t) => s + getAnnualizedAmount(t.amount, t.recurrence), 0),
    );
    return {
      monthlyRev,
      monthlyExp,
      monthlyNet: round2(monthlyRev - monthlyExp),
      annualExp,
    };
  }, [recurringItems]);

  const activePayroll = useMemo(() => {
    const active = employees.filter((e) => e.status === 'Actif');
    const total = round2(active.reduce((s, e) => s + (Number(e.monthlySalary) || 0), 0));
    const alreadyLogged = financeTransactions.some(
      (t) =>
        t.type === 'Dépense' &&
        t.category === 'Salaires & charges' &&
        getMonthKeyFromDate(t.date) === currentMonthKey,
    );
    return { count: active.length, total, alreadyLogged };
  }, [employees, financeTransactions, currentMonthKey]);

  // Filtered ledger entries
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = periodEntries.filter((e) => {
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (sourceFilter !== 'all' && e.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.vendorOrSource.toLowerCase().includes(q) ||
        e.reference.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'date_asc':
          return a.date.localeCompare(b.date);
        case 'amount_desc':
          return b.amount - a.amount;
        case 'amount_asc':
          return a.amount - b.amount;
        case 'date_desc':
        default:
          return b.date.localeCompare(a.date);
      }
    });
  }, [periodEntries, searchQuery, typeFilter, categoryFilter, statusFilter, sourceFilter, sortBy]);

  // Handlers
  const openCreateModal = (defaultType: FinanceEntryType = 'Dépense') => {
    setEditingId(null);
    setFormType(defaultType);
    setFormCategory(defaultType === 'Revenu' ? 'Abonnements & maintenance' : 'Outils & logiciels SaaS');
    setFormTitle('');
    setFormAmount('');
    setFormDate(todayIso);
    setFormMethod('Virement bancaire');
    setFormStatus('Réalisé');
    setFormRecurrence('Ponctuel');
    setFormVendor('');
    setFormReference('');
    setFormClientId('');
    setFormNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (t: FinanceTransaction) => {
    setEditingId(t.id);
    setFormType(t.type);
    setFormCategory(t.category);
    setFormTitle(t.title);
    setFormAmount(String(t.amount));
    setFormDate(t.date);
    setFormMethod(t.method);
    setFormStatus(t.status);
    setFormRecurrence(t.recurrence);
    setFormVendor(t.vendorOrSource);
    setFormReference(t.reference);
    setFormClientId(t.clientId ?? '');
    setFormNotes(t.notes);
    setFormError(null);
    setModalOpen(true);
  };

  const handleTypeChange = (nextType: FinanceEntryType) => {
    setFormType(nextType);
    const allowed = getCategoriesForType(nextType);
    if (!allowed.includes(formCategory)) {
      setFormCategory(allowed[0]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsedAmount = Number(formAmount.replace(',', '.'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Veuillez saisir un montant valide supérieur à 0 €.');
      return;
    }

    const payload = {
      type: formType,
      title: formTitle,
      category: formCategory,
      amount: parsedAmount,
      date: formDate,
      method: formMethod,
      status: formStatus,
      recurrence: formRecurrence,
      vendorOrSource: formVendor,
      reference: formReference,
      clientId: formClientId || undefined,
      notes: formNotes,
    };

    const result = editingId
      ? updateFinanceTransaction(editingId, payload)
      : addFinanceTransaction(payload);

    if (!result.ok) {
      setFormError(result.error ?? 'Impossible d’enregistrer cette transaction.');
      return;
    }
    setModalOpen(false);
  };

  const handleDuplicate = (t: FinanceTransaction) => {
    addFinanceTransaction({
      type: t.type,
      title: `${t.title} (copie)`,
      category: t.category,
      amount: t.amount,
      date: todayIso,
      method: t.method,
      status: 'Planifié',
      recurrence: t.recurrence,
      vendorOrSource: t.vendorOrSource,
      reference: t.reference,
      clientId: t.clientId,
      notes: t.notes,
    });
  };

  const handleDelete = (t: FinanceTransaction) => {
    askConfirm({
      title: 'Supprimer cette écriture ?',
      description: `L’opération « ${t.title} » (${formatCurrencyExact(t.amount)}) sera définitivement retirée du suivi financier.`,
      confirmLabel: 'Supprimer',
      variant: 'danger',
      onConfirm: () => deleteFinanceTransaction(t.id),
    });
  };

  const handleLogPayroll = () => {
    if (activePayroll.total <= 0) {
      notify('info', 'Aucun salaire renseigné', "Renseignez les salaires mensuels dans la fiche du personnel.");
      return;
    }
    const res = addFinanceTransaction({
      type: 'Dépense',
      title: `Masse salariale — ${getMonthLongLabel(currentMonthKey)}`,
      category: 'Salaires & charges',
      amount: activePayroll.total,
      date: todayIso,
      method: 'Virement bancaire',
      status: 'Réalisé',
      recurrence: 'Mensuel',
      vendorOrSource: `Paie interne (${activePayroll.count} collaborateurs actifs)`,
      reference: `PAIE-${currentMonthKey}`,
      notes: 'Généré automatiquement depuis le module Personnel.',
    });
    if (!res.ok) notify('error', 'Erreur', res.error);
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      `finances-expert-digital-${todayIso}.csv`,
      [
        'Date',
        'Source',
        'Type',
        'Libellé',
        'Catégorie',
        'Tiers / Source',
        'Mode',
        'Récurrence',
        'Statut',
        'Référence',
        'Montant (€)',
      ],
      filteredEntries.map((e) => [
        formatDate(e.date, preferences.dateFormat),
        e.source === 'payment' ? 'Paiement client' : 'Saisie manuelle',
        e.type,
        e.title,
        e.category,
        e.vendorOrSource,
        e.method,
        e.recurrence,
        e.status,
        e.reference,
        e.type === 'Revenu' ? e.amount : -e.amount,
      ]),
    );
    notify('success', 'Export CSV généré', `${filteredEntries.length} écritures exportées.`);
  };

  const handleExportPdf = () => {
    exportFinanceReportPdf({
      company,
      periodLabel,
      dateFormat: preferences.dateFormat,
      totalRevenue: kpis.realizedRev,
      totalExpenses: kpis.realizedExp,
      netProfit: kpis.netProfit,
      marginPct: kpis.marginPct,
      monthlyRows: monthlySeries.map((m) => ({
        label: m.longLabel,
        revenue: m.revenue,
        expenses: m.expenses,
        profit: m.profit,
        marginPct: m.marginPct,
      })),
      entries: filteredEntries,
    });
    notify('success', 'Bilan PDF téléchargé', `Période : ${periodLabel}.`);
  };

  const availableCategories =
    typeFilter === 'all'
      ? [...REVENUE_CATEGORIES, ...EXPENSE_CATEGORIES]
      : getCategoriesForType(typeFilter);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Finances & Rentabilité
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Pilotez vos revenus (synchronisés avec les paiements clients), dépenses, bénéfices nets et marges.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Period selector */}
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-[#111827]">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPeriod(opt.value)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  period === opt.value
                    ? 'bg-[#2563EB] text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#111827] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4 text-slate-400" />
            CSV
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <FileDown className="h-4 w-4 text-slate-400" />
            PDF
          </button>

          <button
            type="button"
            onClick={() => openCreateModal('Dépense')}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Nouvelle transaction
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Revenus */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Revenus encaissés
              </p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
                {formatCurrencyExact(kpis.realizedRev)}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10">
              <TrendingUp className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              dont <span className="font-semibold text-[#111827] dark:text-slate-200 tabular-nums">{formatCurrency(kpis.clientPaymentsRev)}</span> paiements clients
            </span>
            {kpis.revGrowthPct !== null && (
              <span
                className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${
                  kpis.revGrowthPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {kpis.revGrowthPct >= 0 ? (
                  <ArrowUpRight className="h-3.5 w-3.5" />
                ) : (
                  <ArrowDownRight className="h-3.5 w-3.5" />
                )}
                {Math.abs(kpis.revGrowthPct)} %
              </span>
            )}
          </div>
        </div>

        {/* Dépenses */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Dépenses réalisées
              </p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
                {formatCurrencyExact(kpis.realizedExp)}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-[#EF4444] dark:bg-red-500/10">
              <TrendingDown className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Planifié :{' '}
              <span className="font-semibold text-[#111827] dark:text-slate-200 tabular-nums">
                {formatCurrency(kpis.plannedExp)}
              </span>
            </span>
            {kpis.realizedRev > 0 && (
              <span className="tabular-nums font-medium">
                {Math.round((kpis.realizedExp / kpis.realizedRev) * 100)} % du CA
              </span>
            )}
          </div>
        </div>

        {/* Bénéfice net */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Bénéfice net
              </p>
              <p
                className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
                  kpis.netProfit >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {kpis.netProfit >= 0 ? '+' : ''}
                {formatCurrencyExact(kpis.netProfit)}
              </p>
            </div>
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                kpis.netProfit >= 0
                  ? 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]'
                  : 'bg-red-50 text-[#EF4444] dark:bg-red-500/10'
              }`}
            >
              <Wallet className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            {kpis.prevProfitDelta !== null ? (
              <span
                className={`font-semibold tabular-nums ${
                  kpis.prevProfitDelta >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {kpis.prevProfitDelta >= 0 ? '+' : ''}
                {formatCurrency(kpis.prevProfitDelta)} vs période préc.
              </span>
            ) : (
              <span>Revenus réalisés − dépenses réalisées</span>
            )}
          </div>
        </div>

        {/* Marge nette */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Marge nette
              </p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
                {kpis.marginPct.toFixed(1)} %
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#111827] dark:bg-slate-800 dark:text-[#60A5FA]">
              <Percent className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  kpis.marginPct >= 20
                    ? 'bg-[#10B981]'
                    : kpis.marginPct >= 0
                      ? 'bg-[#2563EB]'
                      : 'bg-[#EF4444]'
                }`}
                style={{ width: `${Math.min(100, Math.max(0, Math.abs(kpis.marginPct)))}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {kpis.plannedRev > 0
                ? `+${formatCurrency(kpis.plannedRev)} de revenus planifiés`
                : 'Objectif agence conseillé : ≥ 20 %'}
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {(
          [
            { id: 'overview', label: "Vue d'ensemble & Statistiques", icon: PieChartIcon },
            { id: 'transactions', label: `Transactions (${periodEntries.length})`, icon: Wallet },
            { id: 'recurring', label: 'Charges & Rentabilité', icon: Repeat },
          ] as Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#111827] text-white shadow-sm dark:bg-[#2563EB]'
                  : 'text-slate-600 hover:bg-white hover:text-[#111827] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & STATISTICS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Main Composed Chart + Expense Donut */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <div className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                    Évolution Revenus, Dépenses & Bénéfice net
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Flux réalisés mois par mois (incluant les paiements clients enregistrés)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#10B981]" /> Revenus
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#EF4444]" /> Dépenses
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-[#2563EB]" /> Bénéfice net
                  </span>
                </div>
              </div>

              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={monthlySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: axisTick, fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: axisTick, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${Math.round(Number(v) / 1000)} k€`}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value, name) => [
                        formatCurrencyExact(Number(value) || 0),
                        name === 'revenue'
                          ? 'Revenus'
                          : name === 'expenses'
                            ? 'Dépenses'
                            : 'Bénéfice net',
                      ]}
                    />
                    <Bar dataKey="revenue" fill="#10B981" radius={[6, 6, 0, 0]} maxBarSize={32} />
                    <Bar dataKey="expenses" fill="#EF4444" radius={[6, 6, 0, 0]} maxBarSize={32} />
                    <Area
                      type="monotone"
                      dataKey="profit"
                      fill="#2563EB"
                      fillOpacity={0.08}
                      stroke="none"
                    />
                    <Line
                      type="monotone"
                      dataKey="profit"
                      stroke="#2563EB"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#2563EB' }}
                      activeDot={{ r: 6 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Expense Donut */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                Répartition des dépenses
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Par catégorie sur la période ({periodLabel})
              </p>

              {expenseByCategory.length === 0 ? (
                <div className="flex h-[260px] flex-col items-center justify-center text-center text-sm text-slate-400">
                  <p>Aucune dépense réalisée sur cette période.</p>
                </div>
              ) : (
                <>
                  <div className="mt-2 h-[190px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={expenseByCategory}
                          dataKey="amount"
                          nameKey="category"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={80}
                          paddingAngle={2}
                        >
                          {expenseByCategory.map((entry) => (
                            <Cell key={entry.category} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(value) => formatCurrencyExact(Number(value) || 0)}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="mt-3 space-y-2 max-h-[150px] overflow-y-auto pr-1">
                    {expenseByCategory.map((item) => (
                      <div key={item.category} className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="truncate text-slate-700 dark:text-slate-300">
                            {item.category}
                          </span>
                        </div>
                        <div className="shrink-0 tabular-nums text-right">
                          <span className="font-semibold text-[#111827] dark:text-white">
                            {formatCurrency(item.amount)}
                          </span>
                          <span className="ml-1.5 text-slate-400">{item.sharePct.toFixed(0)} %</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Revenue sources + Monthly P&L table */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
            <div className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                Sources de revenus
              </h3>
              <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
                Ventilation des entrées réalisées ({periodLabel})
              </p>

              {revenueByCategory.length === 0 ? (
                <div className="flex h-[200px] items-center justify-center text-sm text-slate-400">
                  Aucun revenu réalisé sur cette période.
                </div>
              ) : (
                <div className="h-[220px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={revenueByCategory}
                      layout="vertical"
                      margin={{ top: 0, right: 16, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fill: axisTick, fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                      />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={130}
                        tick={{ fill: axisTick, fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(value) => formatCurrencyExact(Number(value) || 0)}
                      />
                      <Bar dataKey="amount" radius={[0, 6, 6, 0]} maxBarSize={26}>
                        {revenueByCategory.map((item) => (
                          <Cell key={item.category} fill={item.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Compte de résultat mensuel */}
            <div className="xl:col-span-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                    Compte de résultat mensuel
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Synthèse des flux encaissés, décaissés et rentabilité nette
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="pb-3 pr-3">Mois</th>
                      <th className="pb-3 px-3 text-right">Revenus</th>
                      <th className="pb-3 px-3 text-right">Dépenses</th>
                      <th className="pb-3 px-3 text-right">Bénéfice net</th>
                      <th className="pb-3 pl-3 text-right">Marge</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[...monthlySeries].reverse().map((row) => (
                      <tr
                        key={row.key}
                        className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-3 pr-3 font-medium text-[#111827] dark:text-white whitespace-nowrap">
                          {row.longLabel}
                        </td>
                        <td className="py-3 px-3 text-right font-medium text-[#10B981] tabular-nums whitespace-nowrap">
                          +{formatCurrencyExact(row.revenue)}
                        </td>
                        <td className="py-3 px-3 text-right font-medium text-[#EF4444] tabular-nums whitespace-nowrap">
                          -{formatCurrencyExact(row.expenses)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                            row.profit >= 0 ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#EF4444]'
                          }`}
                        >
                          {row.profit >= 0 ? '+' : ''}
                          {formatCurrencyExact(row.profit)}
                        </td>
                        <td className="py-3 pl-3 text-right tabular-nums whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                              row.revenue === 0
                                ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                : row.marginPct >= 20
                                  ? 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10'
                                  : row.marginPct >= 0
                                    ? 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]'
                                    : 'bg-red-50 text-[#EF4444] dark:bg-red-500/10'
                            }`}
                          >
                            {row.revenue === 0 ? '—' : `${row.marginPct.toFixed(1)} %`}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: UNIFIED TRANSACTIONS LEDGER */}
      {activeTab === 'transactions' && (
        <div className="space-y-4">
          {/* Quick add + Filter toolbar */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un libellé, fournisseur, client, référence..."
                  className="h-10 w-full rounded-xl border border-slate-200 bg-[#F3F4F6]/60 pl-9 pr-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:focus:border-[#60A5FA]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <Filter className="h-3.5 w-3.5" />
                </div>

                <select
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value as 'all' | FinanceEntryType);
                    setCategoryFilter('all');
                  }}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="all">Tous types</option>
                  <option value="Revenu">Revenus</option>
                  <option value="Dépense">Dépenses</option>
                </select>

                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as 'all' | FinanceCategory)}
                  className="h-10 max-w-[200px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="all">Toutes catégories</option>
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | FinanceStatus)}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="all">Tous statuts</option>
                  <option value="Réalisé">Réalisé</option>
                  <option value="Planifié">Planifié</option>
                </select>

                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value as 'all' | 'manual' | 'payment')}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="all">Toutes sources</option>
                  <option value="payment">Paiements clients</option>
                  <option value="manual">Écritures manuelles</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="date_desc">Plus récentes</option>
                  <option value="date_asc">Plus anciennes</option>
                  <option value="amount_desc">Montant décroissant</option>
                  <option value="amount_asc">Montant croissant</option>
                </select>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-[#111827] dark:text-white tabular-nums">
                  {filteredEntries.length}
                </span>{' '}
                écriture{filteredEntries.length > 1 ? 's' : ''} · Les paiements clients enregistrés sont automatiquement synchronisés comme revenus pour éviter tout doublon.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openCreateModal('Revenu')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-[#10B981] transition-colors hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter un revenu
                </button>
                <button
                  type="button"
                  onClick={() => openCreateModal('Dépense')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-[#EF4444] transition-colors hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter une dépense
                </button>
              </div>
            </div>
          </div>

          {/* Ledger Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#111827]">
            {filteredEntries.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <Wallet className="h-10 w-10 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-semibold text-[#111827] dark:text-white">
                  Aucune transaction trouvée
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Ajustez vos filtres ou ajoutez une nouvelle écriture de revenu ou de dépense.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Libellé & Tiers</th>
                      <th className="px-4 py-3">Catégorie</th>
                      <th className="px-4 py-3">Statut</th>
                      <th className="px-4 py-3 text-right">Montant</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredEntries.map((entry) => {
                      const manualRef =
                        entry.source === 'manual'
                          ? financeTransactions.find((t) => t.id === entry.id)
                          : undefined;
                      return (
                        <tr
                          key={entry.id}
                          className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-4 py-3.5 text-slate-600 tabular-nums whitespace-nowrap dark:text-slate-300">
                            {formatDate(entry.date, preferences.dateFormat)}
                            {entry.recurrence !== 'Ponctuel' && (
                              <span className="mt-0.5 flex items-center gap-1 text-[11px] text-[#2563EB] dark:text-[#60A5FA]">
                                <Repeat className="h-3 w-3" />
                                {entry.recurrence}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-[#111827] dark:text-white">
                                {entry.title}
                              </span>
                              {entry.source === 'payment' && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]">
                                  <CreditCard className="h-3 w-3" />
                                  Paiement client
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {entry.vendorOrSource || '—'} · {entry.method}
                              {entry.reference ? ` · Réf. ${entry.reference}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: CATEGORY_COLORS[entry.category] ?? '#64748B' }}
                              />
                              {entry.category}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            {entry.status === 'Réalisé' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-[#10B981] dark:bg-emerald-500/10">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Réalisé
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
                                <CalendarClock className="h-3.5 w-3.5" />
                                Planifié
                              </span>
                            )}
                          </td>
                          <td
                            className={`px-4 py-3.5 text-right font-bold tabular-nums whitespace-nowrap ${
                              entry.type === 'Revenu' ? 'text-[#10B981]' : 'text-[#EF4444]'
                            }`}
                          >
                            {entry.type === 'Revenu' ? '+' : '-'}
                            {formatCurrencyExact(entry.amount)}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            {entry.source === 'payment' && entry.invoiceId ? (
                              <button
                                type="button"
                                onClick={() => navigateToItem('payments', entry.invoiceId!)}
                                title="Voir dans Paiements"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Paiements
                              </button>
                            ) : manualRef ? (
                              <div className="inline-flex items-center gap-1">
                                {manualRef.status === 'Planifié' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateFinanceTransaction(manualRef.id, { status: 'Réalisé' })
                                    }
                                    title="Marquer comme réalisé"
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10"
                                  >
                                    <CheckCircle2 className="h-4 w-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditModal(manualRef)}
                                  title="Modifier"
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#2563EB] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-[#60A5FA]"
                                >
                                  <PencilLine className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDuplicate(manualRef)}
                                  title="Dupliquer"
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                >
                                  <Copy className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(manualRef)}
                                  title="Supprimer"
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-red-50 hover:text-[#EF4444] dark:text-slate-400 dark:hover:bg-red-500/10"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: RECURRING CHARGES & PROFITABILITY */}
      {activeTab === 'recurring' && (
        <div className="space-y-6">
          {/* Payroll integration card */}
          <div className="flex flex-col gap-4 rounded-2xl border border-blue-200/80 bg-blue-50/50 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-blue-500/20 dark:bg-blue-500/5">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-sm">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                  Masse salariale mensuelle estimée
                </h3>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                  <span className="font-bold tabular-nums text-[#111827] dark:text-white">
                    {formatCurrencyExact(activePayroll.total)}
                  </span>{' '}
                  pour {activePayroll.count} collaborateur{activePayroll.count > 1 ? 's' : ''} actif{activePayroll.count > 1 ? 's' : ''} (données liées au module Personnel).
                </p>
              </div>
            </div>

            {activePayroll.alreadyLogged ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-[#10B981] dark:bg-emerald-500/10">
                <CheckCircle2 className="h-4 w-4" />
                Paie de {getMonthLongLabel(currentMonthKey)} enregistrée
              </span>
            ) : (
              <button
                type="button"
                onClick={handleLogPayroll}
                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                Enregistrer la paie du mois
              </button>
            )}
          </div>

          {/* Recurring KPI cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Revenus récurrents / mois
              </p>
              <p className="mt-2 text-2xl font-bold text-[#10B981] tabular-nums">
                +{formatCurrencyExact(recurringSummary.monthlyRev)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Base mensuelle lissée (MRR saisi)
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Charges fixes / mois
              </p>
              <p className="mt-2 text-2xl font-bold text-[#EF4444] tabular-nums">
                -{formatCurrencyExact(recurringSummary.monthlyExp)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Projection annuelle : {formatCurrency(recurringSummary.annualExp)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Solde récurrent net / mois
              </p>
              <p
                className={`mt-2 text-2xl font-bold tabular-nums ${
                  recurringSummary.monthlyNet >= 0 ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#EF4444]'
                }`}
              >
                {recurringSummary.monthlyNet >= 0 ? '+' : ''}
                {formatCurrencyExact(recurringSummary.monthlyNet)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Hors facturation ponctuelle clients
              </p>
            </div>
          </div>

          {/* Recurring list + Expense category bars */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                    Opérations récurrentes ({recurringItems.length})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Abonnements, salaires, loyers et forfaits réguliers
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openCreateModal('Dépense')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter
                </button>
              </div>

              {recurringItems.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">
                  Aucune opération récurrente enregistrée.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recurringItems.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#111827] dark:text-white">
                          {item.title}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {item.category} · {item.recurrence} · {item.status}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <div className="text-right tabular-nums">
                          <p
                            className={`text-sm font-bold ${
                              item.type === 'Revenu' ? 'text-[#10B981]' : 'text-[#EF4444]'
                            }`}
                          >
                            {item.type === 'Revenu' ? '+' : '-'}
                            {formatCurrencyExact(item.amount)}
                          </p>
                          {item.recurrence !== 'Mensuel' && (
                            <p className="text-[11px] text-slate-400">
                              ~{formatCurrency(getMonthlyEquivalent(item.amount, item.recurrence))}/mois
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          aria-label="Modifier"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#2563EB] dark:hover:bg-slate-800"
                        >
                          <PencilLine className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Category weight */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                Poids des catégories de dépenses ({periodLabel})
              </h3>
              <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
                Identifiez vos postes de coûts principaux pour optimiser votre marge nette
              </p>

              {expenseByCategory.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">
                  Aucune dépense réalisée sur la période sélectionnée.
                </p>
              ) : (
                <div className="space-y-4">
                  {expenseByCategory.map((item) => (
                    <div key={item.category}>
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#111827] dark:text-slate-200">
                          {item.category}
                        </span>
                        <span className="tabular-nums text-slate-600 dark:text-slate-400">
                          <span className="font-semibold text-[#111827] dark:text-white">
                            {formatCurrencyExact(item.amount)}
                          </span>{' '}
                          ({item.sharePct.toFixed(1)} %)
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(2, item.sharePct))}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Transaction Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Modifier la transaction' : 'Nouvelle transaction financière'}
        subtitle="Enregistrez un revenu hors paiement client ou une dépense d’exploitation."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
              {formError}
            </div>
          )}

          {/* Type switch */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {(['Revenu', 'Dépense'] as FinanceEntryType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleTypeChange(t)}
                className={`rounded-lg py-2 text-sm font-semibold transition-all ${
                  formType === t
                    ? t === 'Revenu'
                      ? 'bg-[#10B981] text-white shadow-sm'
                      : 'bg-[#EF4444] text-white shadow-sm'
                    : 'text-slate-600 hover:text-[#111827] dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Libellé *
              </label>
              <input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder={
                  formType === 'Revenu'
                    ? 'Ex. Forfait maintenance mensuel'
                    : 'Ex. Abonnement Semrush Pro'
                }
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Montant (€) *
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                placeholder="0.00"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] tabular-nums focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Date *
              </label>
              <input
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Catégorie
              </label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as FinanceCategory)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {getCategoriesForType(formType).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Mode de règlement
              </label>
              <select
                value={formMethod}
                onChange={(e) => setFormMethod(e.target.value as PaymentMethod)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Statut
              </label>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as FinanceStatus)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="Réalisé">Réalisé</option>
                <option value="Planifié">Planifié</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Récurrence
              </label>
              <select
                value={formRecurrence}
                onChange={(e) => setFormRecurrence(e.target.value as FinanceRecurrence)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {RECURRENCES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {formType === 'Revenu' ? 'Source / Tiers' : 'Fournisseur'}
              </label>
              <input
                type="text"
                value={formVendor}
                onChange={(e) => setFormVendor(e.target.value)}
                placeholder={formType === 'Revenu' ? 'Ex. Partenaire SaaS' : 'Ex. SCI Rivoli'}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Référence
              </label>
              <input
                type="text"
                value={formReference}
                onChange={(e) => setFormReference(e.target.value)}
                placeholder="Ex. FACT-2026-44"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Client associé (optionnel)
              </label>
              <select
                value={formClientId}
                onChange={(e) => setFormClientId(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">Aucun client spécifique</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Notes / Observations
              </label>
              <textarea
                rows={2}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Précisions comptables, numéro de contrat, justification..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Annuler
            </button>
            <button
              type="submit"
              className={`h-10 rounded-xl px-5 text-sm font-semibold text-white shadow-sm transition-colors ${
                formType === 'Revenu'
                  ? 'bg-[#10B981] hover:bg-emerald-600'
                  : 'bg-[#2563EB] hover:bg-blue-700'
              }`}
            >
              {editingId ? 'Enregistrer' : `Ajouter ${formType === 'Revenu' ? 'le revenu' : 'la dépense'}`}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
