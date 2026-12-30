import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  Euro,
  FileDown,
  History,
  Plus,
  Receipt,
  Search,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { Invoice, Payment, PaymentMethod } from '../../types/index.ts';
import { exportRowsToCsv, formatDate } from '../../utils/format.ts';
import { isInvoiceOverdue } from '../../utils/invoices.ts';
import {
  exportPaymentReceiptPdf,
  getInvoicePaidAmount,
  getInvoicePaymentProgress,
  getInvoiceRemainingAmount,
  round2,
} from '../../utils/payments.ts';
import { formatCurrencyExact } from '../../utils/quotes.ts';
import { Modal } from '../ui/Modal.tsx';

const PAYMENT_METHODS: PaymentMethod[] = [
  'Virement bancaire',
  'Carte bancaire',
  'Chèque',
  'Prélèvement',
  'Espèces',
];

type TabId = 'balances' | 'history';
type BalanceFilter = 'all' | 'open' | 'partial' | 'paid' | 'overdue';

function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const PaymentsPage: React.FC = () => {
  const {
    invoices,
    payments,
    clients,
    company,
    preferences,
    addPayment,
    deletePayment,
    askConfirm,
    notify,
    focusTarget,
    clearFocusTarget,
    navigateToItem,
  } = useStore();

  const todayIso = useMemo(() => getTodayIso(), []);
  const [activeTab, setActiveTab] = useState<TabId>('balances');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<BalanceFilter>('open');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Record payment modal
  const [recordOpen, setRecordOpen] = useState(false);
  const [formInvoiceId, setFormInvoiceId] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formDate, setFormDate] = useState(todayIso);
  const [formMethod, setFormMethod] = useState<PaymentMethod>('Virement bancaire');
  const [formReference, setFormReference] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Invoice payment history detail modal
  const [detailInvoiceId, setDetailInvoiceId] = useState<string | null>(null);

  // Open linked invoice payment history or payment modal from Topbar search / InvoicesPage
  useEffect(() => {
    if (focusTarget?.page === 'payments') {
      const asInvoice = invoices.find((inv) => inv.id === focusTarget.id);
      const asPayment = payments.find((p) => p.id === focusTarget.id);
      if (asInvoice) {
        setDetailInvoiceId(asInvoice.id);
      } else if (asPayment) {
        setActiveTab('history');
        setDetailInvoiceId(asPayment.invoiceId);
      }
      clearFocusTarget();
    }
  }, [focusTarget, invoices, payments, clearFocusTarget]);

  const clientMap = useMemo(() => {
    const map = new Map<string, (typeof clients)[number]>();
    clients.forEach((c) => map.set(c.id, c));
    return map;
  }, [clients]);

  const invoiceMap = useMemo(() => {
    const map = new Map<string, Invoice>();
    invoices.forEach((inv) => map.set(inv.id, inv));
    return map;
  }, [invoices]);

  // Invoices eligible for payment (not cancelled, remaining > 0)
  const unpaidInvoices = useMemo(
    () =>
      invoices
        .filter(
          (inv) =>
            inv.status !== 'Annulée' && getInvoiceRemainingAmount(inv, payments) > 0.01,
        )
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [invoices, payments],
  );

  // --- Live KPIs ---
  const kpis = useMemo(() => {
    const activeInvoices = invoices.filter((inv) => inv.status !== 'Annulée');
    const totalInvoiced = round2(activeInvoices.reduce((sum, inv) => sum + inv.totalTtc, 0));
    const totalCollected = round2(payments.reduce((sum, p) => sum + p.amount, 0));

    let totalRemaining = 0;
    let openCount = 0;
    let overdueRemaining = 0;
    let overdueCount = 0;
    let partialCount = 0;

    for (const inv of activeInvoices) {
      const rem = getInvoiceRemainingAmount(inv, payments);
      const paid = getInvoicePaidAmount(inv.id, payments);
      if (rem > 0.01) {
        totalRemaining += rem;
        openCount += 1;
        if (paid > 0) partialCount += 1;
        if (isInvoiceOverdue(inv, todayIso)) {
          overdueRemaining += rem;
          overdueCount += 1;
        }
      }
    }

    const recoveryRate =
      totalInvoiced > 0 ? Math.min(100, Math.round((totalCollected / totalInvoiced) * 100)) : 0;

    return {
      totalCollected,
      paymentCount: payments.length,
      totalRemaining: round2(totalRemaining),
      openCount,
      partialCount,
      overdueRemaining: round2(overdueRemaining),
      overdueCount,
      recoveryRate,
      totalInvoiced,
    };
  }, [invoices, payments, todayIso]);

  // --- Filtered invoice balances ---
  const balanceRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices
      .filter((inv) => inv.status !== 'Annulée')
      .map((inv) => {
        const paid = getInvoicePaidAmount(inv.id, payments);
        const remaining = getInvoiceRemainingAmount(inv, payments);
        const progress = getInvoicePaymentProgress(inv, payments);
        const overdue = remIsOverdue(inv, remaining, todayIso);
        const txCount = payments.filter((p) => p.invoiceId === inv.id).length;
        return { inv, paid, remaining, progress, overdue, txCount };
      })
      .filter(({ inv, paid, remaining, overdue }) => {
        if (clientFilter !== 'all' && inv.clientId !== clientFilter) return false;
        if (balanceFilter === 'open' && remaining <= 0.01) return false;
        if (balanceFilter === 'partial' && !(paid > 0 && remaining > 0.01)) return false;
        if (balanceFilter === 'paid' && remaining > 0.01) return false;
        if (balanceFilter === 'overdue' && !overdue) return false;
        if (!q) return true;
        const clientName = clientMap.get(inv.clientId)?.companyName ?? '';
        return (
          inv.number.toLowerCase().includes(q) ||
          inv.title.toLowerCase().includes(q) ||
          clientName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
        if (a.remaining > 0.01 && b.remaining <= 0.01) return -1;
        if (a.remaining <= 0.01 && b.remaining > 0.01) return 1;
        return a.inv.dueDate.localeCompare(b.inv.dueDate);
      });
  }, [invoices, payments, searchQuery, balanceFilter, clientFilter, clientMap, todayIso]);

  // --- Filtered payment history ---
  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...payments]
      .filter((p) => {
        if (clientFilter !== 'all' && p.clientId !== clientFilter) return false;
        if (methodFilter !== 'all' && p.method !== methodFilter) return false;
        if (dateFrom && p.date < dateFrom) return false;
        if (dateTo && p.date > dateTo) return false;
        if (!q) return true;
        const clientName = clientMap.get(p.clientId)?.companyName ?? '';
        return (
          p.invoiceNumber.toLowerCase().includes(q) ||
          p.reference.toLowerCase().includes(q) ||
          p.method.toLowerCase().includes(q) ||
          p.notes.toLowerCase().includes(q) ||
          clientName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [payments, searchQuery, clientFilter, methodFilter, dateFrom, dateTo, clientMap]);

  const openRecordModal = (preselectedInvoice?: Invoice) => {
    const target = preselectedInvoice ?? unpaidInvoices[0];
    setFormError(null);
    setFormInvoiceId(target?.id ?? '');
    const rem = target ? getInvoiceRemainingAmount(target, payments) : 0;
    setFormAmount(rem > 0 ? rem.toFixed(2) : '');
    setFormDate(getTodayIso());
    setFormMethod('Virement bancaire');
    setFormReference('');
    setFormNotes('');
    setRecordOpen(true);
  };

  const selectedFormInvoice = formInvoiceId ? invoiceMap.get(formInvoiceId) ?? null : null;
  const selectedFormPaid = selectedFormInvoice
    ? getInvoicePaidAmount(selectedFormInvoice.id, payments)
    : 0;
  const selectedFormRemaining = selectedFormInvoice
    ? getInvoiceRemainingAmount(selectedFormInvoice, payments)
    : 0;
  const parsedFormAmount = round2(Number(formAmount) || 0);
  const projectedRemaining = round2(Math.max(0, selectedFormRemaining - parsedFormAmount));

  const handleSavePayment = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const res = addPayment({
      invoiceId: formInvoiceId,
      amount: parsedFormAmount,
      date: formDate,
      method: formMethod,
      reference: formReference,
      notes: formNotes,
    });
    if (!res.ok) {
      setFormError(res.error ?? 'Veuillez vérifier les informations saisies.');
      return;
    }
    setRecordOpen(false);
  };

  const handleDeletePayment = (payment: Payment) => {
    askConfirm({
      title: 'Supprimer ce paiement ?',
      description: `Le règlement de ${formatCurrencyExact(payment.amount)} (${payment.method}) sur la facture ${payment.invoiceNumber} sera annulé et le solde restant sera recalculé.`,
      confirmLabel: 'Supprimer',
      cancelLabel: 'Annuler',
      variant: 'danger',
      onConfirm: () => deletePayment(payment.id),
    });
  };

  const handleDownloadReceipt = (payment: Payment) => {
    const inv = invoiceMap.get(payment.invoiceId);
    const client = clientMap.get(payment.clientId);
    const paidTotal = inv ? getInvoicePaidAmount(inv.id, payments) : payment.amount;
    const remaining = inv ? getInvoiceRemainingAmount(inv, payments) : 0;
    try {
      exportPaymentReceiptPdf({
        payment,
        invoice: inv,
        client,
        company,
        dateFormat: preferences.dateFormat,
        paidTotal,
        remaining,
      });
      notify('success', 'Reçu PDF généré', `Le reçu pour ${payment.invoiceNumber} a été téléchargé.`);
    } catch {
      notify('error', 'Export PDF impossible', 'Une erreur est survenue lors de la création du reçu.');
    }
  };

  const handleExportCsv = () => {
    if (activeTab === 'history') {
      if (filteredPayments.length === 0) {
        notify('info', 'Aucune donnée', 'Aucun paiement à exporter.');
        return;
      }
      exportRowsToCsv(
        `expert-digital-paiements-${todayIso}.csv`,
        ['Date', 'Facture', 'Client', 'Mode', 'Référence', 'Montant (€)', 'Notes'],
        filteredPayments.map((p) => [
          p.date,
          p.invoiceNumber,
          clientMap.get(p.clientId)?.companyName ?? 'Client supprimé',
          p.method,
          p.reference,
          p.amount.toFixed(2),
          p.notes,
        ]),
      );
      notify('success', 'Export CSV prêt', `${filteredPayments.length} paiement(s) exporté(s).`);
    } else {
      if (balanceRows.length === 0) {
        notify('info', 'Aucune donnée', 'Aucun solde à exporter.');
        return;
      }
      exportRowsToCsv(
        `expert-digital-soldes-clients-${todayIso}.csv`,
        ['Facture', 'Client', 'Échéance', 'Total TTC (€)', 'Déjà payé (€)', 'Solde restant (€)', 'Avancement (%)', 'Statut'],
        balanceRows.map(({ inv, paid, remaining, progress, overdue }) => [
          inv.number,
          clientMap.get(inv.clientId)?.companyName ?? 'Client supprimé',
          inv.dueDate,
          inv.totalTtc.toFixed(2),
          paid.toFixed(2),
          remaining.toFixed(2),
          progress,
          overdue ? 'En retard' : inv.status,
        ]),
      );
      notify('success', 'Export CSV prêt', `${balanceRows.length} ligne(s) exportée(s).`);
    }
  };

  const detailInvoice = detailInvoiceId ? invoiceMap.get(detailInvoiceId) ?? null : null;
  const detailPayments = useMemo(
    () =>
      detailInvoiceId
        ? payments
            .filter((p) => p.invoiceId === detailInvoiceId)
            .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        : [],
    [detailInvoiceId, payments],
  );

  const inputClass =
    'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:border-[#60A5FA]';
  const labelClass = 'mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Paiements clients
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Suivez les règlements reçus, gérez les paiements partiels et contrôlez les soldes restants.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4 text-slate-500 dark:text-slate-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => openRecordModal()}
            disabled={unpaidInvoices.length === 0}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Enregistrer un paiement
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total encaissé
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10">
              <CheckCircle2 className="h-[18px] w-[18px]" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
            {formatCurrencyExact(kpis.totalCollected)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {kpis.paymentCount} règlement{kpis.paymentCount > 1 ? 's' : ''} enregistré{kpis.paymentCount > 1 ? 's' : ''}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Soldes restants dus
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]">
              <CreditCard className="h-[18px] w-[18px]" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
            {formatCurrencyExact(kpis.totalRemaining)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {kpis.openCount} facture{kpis.openCount > 1 ? 's' : ''} ouverte{kpis.openCount > 1 ? 's' : ''}
            {kpis.partialCount > 0 ? ` · ${kpis.partialCount} partielle${kpis.partialCount > 1 ? 's' : ''}` : ''}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-5 shadow-sm ${
            kpis.overdueCount > 0
              ? 'border-red-200 bg-red-50/40 dark:border-red-500/30 dark:bg-red-500/5'
              : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Impayés en retard
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-[#EF4444] dark:bg-red-500/10">
              <AlertTriangle className="h-[18px] w-[18px]" />
            </div>
          </div>
          <p
            className={`mt-3 text-2xl font-bold tracking-tight tabular-nums ${
              kpis.overdueCount > 0 ? 'text-[#EF4444]' : 'text-[#111827] dark:text-white'
            }`}
          >
            {formatCurrencyExact(kpis.overdueRemaining)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {kpis.overdueCount} échéance{kpis.overdueCount > 1 ? 's' : ''} dépassée{kpis.overdueCount > 1 ? 's' : ''}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Taux de recouvrement
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-[#0EA5E9] dark:bg-sky-500/10">
              <TrendingUp className="h-[18px] w-[18px]" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
            {kpis.recoveryRate} %
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-[#10B981] transition-all duration-300"
              style={{ width: `${kpis.recoveryRate}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Card with Tabs */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#111827]">
        {/* Tab switcher + filters */}
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setActiveTab('balances')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'balances'
                    ? 'bg-white text-[#111827] shadow-sm dark:bg-[#111827] dark:text-white'
                    : 'text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Receipt className="h-3.5 w-3.5" />
                Soldes par facture
                <span className="tabular-nums text-[11px] text-slate-400">
                  {kpis.openCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'history'
                    ? 'bg-white text-[#111827] shadow-sm dark:bg-[#111827] dark:text-white'
                    : 'text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <History className="h-3.5 w-3.5" />
                Historique des paiements
                <span className="tabular-nums text-[11px] text-slate-400">
                  {payments.length}
                </span>
              </button>
            </div>

            {activeTab === 'balances' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'open', label: 'À solder' },
                    { id: 'partial', label: 'Partielles' },
                    { id: 'overdue', label: 'En retard' },
                    { id: 'paid', label: 'Soldées' },
                    { id: 'all', label: 'Toutes' },
                  ] as Array<{ id: BalanceFilter; label: string }>
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setBalanceFilter(chip.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      balanceFilter === chip.id
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === 'balances'
                    ? 'Rechercher une facture ou un client...'
                    : 'Rechercher par client, facture, référence...'
                }
                className={`${inputClass} pl-9`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
                aria-label="Filtrer par client"
                className="h-10 max-w-[200px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
              >
                <option value="all">Tous les clients</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>

              {activeTab === 'history' && (
                <>
                  <select
                    value={methodFilter}
                    onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
                    aria-label="Filtrer par mode de règlement"
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
                  >
                    <option value="all">Tous les modes</option>
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    aria-label="Date de début"
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
                  />
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    aria-label="Date de fin"
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
                  />
                </>
              )}
            </div>
          </div>
        </div>

        {/* Tab 1: Balances per invoice */}
        {activeTab === 'balances' && (
          <div className="overflow-x-auto">
            {balanceRows.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                <p className="mt-3 text-sm font-semibold text-[#111827] dark:text-white">
                  Aucune facture dans cette vue
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Changez de filtre ou consultez l&apos;historique des paiements.
                </p>
              </div>
            ) : (
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Facture</th>
                    <th className="px-4 py-3">Client</th>
                    <th className="px-4 py-3">Échéance</th>
                    <th className="px-4 py-3 text-right">Total TTC</th>
                    <th className="px-4 py-3 text-right">Déjà payé</th>
                    <th className="px-4 py-3 text-right">Solde restant</th>
                    <th className="px-4 py-3 w-44">Progression</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {balanceRows.map(({ inv, paid, remaining, progress, overdue, txCount }) => {
                    const client = clientMap.get(inv.clientId);
                    return (
                      <tr
                        key={inv.id}
                        className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => navigateToItem('invoices', inv.id)}
                            className="font-mono text-xs font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                          >
                            {inv.number}
                          </button>
                          <p className="max-w-[200px] truncate text-xs text-slate-500 dark:text-slate-400">
                            {inv.title}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap font-medium text-[#111827] dark:text-white">
                          {client ? client.companyName : 'Client supprimé'}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-xs tabular-nums">
                          <span
                            className={
                              overdue
                                ? 'font-semibold text-[#EF4444]'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {formatDate(inv.dueDate, preferences.dateFormat)}
                          </span>
                          {overdue && (
                            <p className="text-[11px] font-medium text-[#EF4444]">En retard</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-300">
                          {formatCurrencyExact(inv.totalTtc)}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-medium text-[#10B981] tabular-nums">
                          {formatCurrencyExact(paid)}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-bold tabular-nums">
                          <span
                            className={
                              remaining <= 0.01
                                ? 'text-[#10B981]'
                                : overdue
                                  ? 'text-[#EF4444]'
                                  : 'text-[#111827] dark:text-white'
                            }
                          >
                            {formatCurrencyExact(remaining)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  remaining <= 0.01
                                    ? 'bg-[#10B981]'
                                    : overdue
                                      ? 'bg-[#EF4444]'
                                      : 'bg-[#2563EB]'
                                }`}
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                            <span className="w-9 text-right text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                              {progress} %
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                            {txCount} règlement{txCount > 1 ? 's' : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailInvoiceId(inv.id)}
                              title="Historique de la facture"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              <History className="h-3.5 w-3.5" />
                              Détail
                            </button>
                            {remaining > 0.01 && (
                              <button
                                type="button"
                                onClick={() => openRecordModal(inv)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Encaisser
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 2: Payment History */}
        {activeTab === 'history' && (
          <div className="overflow-x-auto">
            {filteredPayments.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <CreditCard className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-semibold text-[#111827] dark:text-white">
                  Aucun paiement trouvé
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Enregistrez un règlement ou ajustez vos filtres.
                </p>
              </div>
            ) : (
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Facture</th>
                    <th className="px-4 py-3">Client</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Référence</th>
                    <th className="px-4 py-3 text-right">Montant encaissé</th>
                    <th className="px-4 py-3 text-right">Solde actuel</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPayments.map((payment) => {
                    const inv = invoiceMap.get(payment.invoiceId);
                    const client = clientMap.get(payment.clientId);
                    const remaining = inv ? getInvoiceRemainingAmount(inv, payments) : 0;
                    return (
                      <tr
                        key={payment.id}
                        className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3.5 whitespace-nowrap text-xs font-medium text-slate-600 tabular-nums dark:text-slate-300">
                          {formatDate(payment.date, preferences.dateFormat)}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setDetailInvoiceId(payment.invoiceId)}
                            className="font-mono text-xs font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                          >
                            {payment.invoiceNumber}
                          </button>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap font-medium text-[#111827] dark:text-white">
                          {client ? client.companyName : 'Client supprimé'}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                          {payment.method}
                        </td>
                        <td className="px-4 py-3.5 max-w-[200px]">
                          <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                            {payment.reference || '—'}
                          </p>
                          {payment.notes && (
                            <p className="truncate text-[11px] text-slate-400">{payment.notes}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-bold text-[#10B981] tabular-nums">
                          + {formatCurrencyExact(payment.amount)}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap text-xs font-semibold tabular-nums">
                          {remaining <= 0.01 ? (
                            <span className="text-[#10B981]">Soldée</span>
                          ) : (
                            <span className="text-slate-600 dark:text-slate-300">
                              {formatCurrencyExact(remaining)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleDownloadReceipt(payment)}
                              title="Reçu PDF"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#2563EB] transition-colors hover:bg-blue-50 dark:text-[#60A5FA] dark:hover:bg-blue-500/10"
                            >
                              <FileDown className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePayment(payment)}
                              title="Supprimer ce paiement"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-[#EF4444] dark:hover:bg-red-500/10"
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
            )}
          </div>
        )}
      </div>

      {/* Record Payment Modal */}
      <Modal
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        title="Enregistrer un paiement"
        subtitle="Règlement intégral ou partiel avec mise à jour automatique du solde restant."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSavePayment} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className={labelClass}>Facture à régler *</label>
            <select
              value={formInvoiceId}
              onChange={(e) => {
                const id = e.target.value;
                setFormInvoiceId(id);
                const inv = invoiceMap.get(id);
                if (inv) {
                  setFormAmount(getInvoiceRemainingAmount(inv, payments).toFixed(2));
                }
              }}
              className={inputClass}
              required
            >
              <option value="">Sélectionner une facture...</option>
              {unpaidInvoices.map((inv) => {
                const clientName = clientMap.get(inv.clientId)?.companyName ?? 'Client supprimé';
                const rem = getInvoiceRemainingAmount(inv, payments);
                return (
                  <option key={inv.id} value={inv.id}>
                    {inv.number} — {clientName} (Reste : {formatCurrencyExact(rem)})
                  </option>
                );
              })}
            </select>
          </div>

          {selectedFormInvoice && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-800/60">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Total TTC</p>
                  <p className="mt-0.5 font-bold text-[#111827] tabular-nums dark:text-white">
                    {formatCurrencyExact(selectedFormInvoice.totalTtc)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Déjà payé</p>
                  <p className="mt-0.5 font-bold text-[#10B981] tabular-nums">
                    {formatCurrencyExact(selectedFormPaid)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Reste dû</p>
                  <p className="mt-0.5 font-bold text-[#2563EB] tabular-nums dark:text-[#60A5FA]">
                    {formatCurrencyExact(selectedFormRemaining)}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setFormAmount(selectedFormRemaining.toFixed(2))}
                  className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2563EB] border border-blue-200 hover:bg-blue-50 dark:bg-slate-900 dark:border-blue-500/30 dark:text-[#60A5FA]"
                >
                  Solde (100 %)
                </button>
                <button
                  type="button"
                  onClick={() => setFormAmount(round2(selectedFormRemaining * 0.5).toFixed(2))}
                  className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300"
                >
                  50 % du solde
                </button>
                <button
                  type="button"
                  onClick={() => setFormAmount(round2(selectedFormRemaining * 0.3).toFixed(2))}
                  className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300"
                >
                  Acompte 30 %
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Montant encaissé (€) *</label>
              <input
                type="number"
                required
                min={0.01}
                step={0.01}
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                placeholder="0.00"
                className={`${inputClass} font-semibold tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Date de règlement *</label>
              <input
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {selectedFormInvoice && parsedFormAmount > 0 && (
            <div className="flex items-center justify-between rounded-xl bg-emerald-50/70 px-3.5 py-2 text-xs dark:bg-emerald-500/10">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Statut après enregistrement :{' '}
                <strong className={projectedRemaining <= 0.01 ? 'text-[#10B981]' : 'text-[#2563EB] dark:text-[#60A5FA]'}>
                  {projectedRemaining <= 0.01 ? 'Payée' : 'Partiellement payée'}
                </strong>
              </span>
              <span className="font-bold tabular-nums text-[#111827] dark:text-white">
                Nouveau solde : {formatCurrencyExact(projectedRemaining)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Mode de règlement *</label>
              <select
                value={formMethod}
                onChange={(e) => setFormMethod(e.target.value as PaymentMethod)}
                className={inputClass}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Référence (virement / chèque)</label>
              <input
                type="text"
                value={formReference}
                onChange={(e) => setFormReference(e.target.value)}
                placeholder="Ex. VIR-2026-042"
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Notes</label>
            <input
              type="text"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Acompte, échéance 1/3, commentaire..."
              className={inputClass}
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setRecordOpen(false)}
              className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#10B981] px-4 text-sm font-semibold text-white hover:bg-emerald-600"
            >
              <Euro className="h-4 w-4" />
              Valider le paiement
            </button>
          </div>
        </form>
      </Modal>

      {/* Invoice Payment History Modal */}
      <Modal
        open={Boolean(detailInvoice)}
        onClose={() => setDetailInvoiceId(null)}
        title={detailInvoice ? `Paiements · ${detailInvoice.number}` : 'Détail des paiements'}
        subtitle={
          detailInvoice
            ? `${clientMap.get(detailInvoice.clientId)?.companyName ?? 'Client supprimé'} — ${detailInvoice.title}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {detailInvoice && (() => {
          const paid = getInvoicePaidAmount(detailInvoice.id, payments);
          const remaining = getInvoiceRemainingAmount(detailInvoice, payments);
          const progress = getInvoicePaymentProgress(detailInvoice, payments);
          return (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Total TTC</p>
                    <p className="mt-1 text-lg font-bold text-[#111827] tabular-nums dark:text-white">
                      {formatCurrencyExact(detailInvoice.totalTtc)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Total payé</p>
                    <p className="mt-1 text-lg font-bold text-[#10B981] tabular-nums">
                      {formatCurrencyExact(paid)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Solde restant</p>
                    <p
                      className={`mt-1 text-lg font-bold tabular-nums ${
                        remaining <= 0.01 ? 'text-[#10B981]' : 'text-[#2563EB] dark:text-[#60A5FA]'
                      }`}
                    >
                      {formatCurrencyExact(remaining)}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-2.5">
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div
                      className={`h-full rounded-full transition-all ${
                        remaining <= 0.01 ? 'bg-[#10B981]' : 'bg-[#2563EB]'
                      }`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <span className="text-xs font-bold tabular-nums text-slate-600 dark:text-slate-300">
                    {progress} %
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDetailInvoiceId(null);
                      navigateToItem('invoices', detailInvoice.id);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    Voir la facture
                  </button>
                  {remaining > 0.01 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailInvoiceId(null);
                        openRecordModal(detailInvoice);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Ajouter un paiement
                    </button>
                  )}
                </div>
              </div>

              <div>
                <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Historique des règlements ({detailPayments.length})
                </h4>
                {detailPayments.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    Aucun règlement enregistré pour cette facture.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {detailPayments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-[#10B981] tabular-nums text-sm">
                              + {formatCurrencyExact(p.amount)}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {p.method}
                            </span>
                            <span className="text-xs text-slate-400 tabular-nums">
                              · {formatDate(p.date, preferences.dateFormat)}
                            </span>
                          </div>
                          {(p.reference || p.notes) && (
                            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                              {p.reference ? `Réf. ${p.reference}` : ''}
                              {p.reference && p.notes ? ' — ' : ''}
                              {p.notes}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDownloadReceipt(p)}
                            title="Reçu PDF"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#2563EB] hover:bg-blue-50 dark:text-[#60A5FA] dark:hover:bg-blue-500/10"
                          >
                            <FileDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePayment(p)}
                            title="Supprimer"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-[#EF4444] dark:hover:bg-red-500/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};

function remIsOverdue(inv: Invoice, remaining: number, todayIso: string): boolean {
  return remaining > 0.01 && isInvoiceOverdue(inv, todayIso);
}
