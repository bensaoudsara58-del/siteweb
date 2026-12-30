import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Download,
  Euro,
  Eye,
  FileDown,
  FileText,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type {
  Invoice,
  InvoiceStatus,
  PaymentMethod,
  QuoteLineItem,
} from '../../types/index.ts';
import { exportRowsToCsv, formatDate, generateId } from '../../utils/format.ts';
import {
  exportInvoiceToPdf,
  generateNextInvoiceNumber,
  getEffectiveInvoiceStatus,
  isInvoiceOverdue,
} from '../../utils/invoices.ts';
import {
  getInvoicePaidAmount,
  getInvoicePaymentProgress,
  getInvoiceRemainingAmount,
} from '../../utils/payments.ts';
import {
  computeLineTotalHt,
  computeQuoteTotals,
  formatCurrencyExact,
} from '../../utils/quotes.ts';
import { Modal } from '../ui/Modal.tsx';

const INVOICE_STATUSES: InvoiceStatus[] = [
  'Brouillon',
  'Émise',
  'Partiellement payée',
  'Payée',
  'En retard',
  'Annulée',
];
const PAYMENT_METHODS: PaymentMethod[] = [
  'Virement bancaire',
  'Carte bancaire',
  'Chèque',
  'Prélèvement',
  'Espèces',
];
const VAT_OPTIONS = [20, 10, 5.5, 0];
const PAGE_SIZE = 8;

type SortKey = 'date_desc' | 'due_asc' | 'number_desc' | 'total_desc' | 'status';

interface InvoiceDraft {
  editingId: string | null;
  number: string;
  quoteId?: string;
  quoteNumber?: string;
  title: string;
  clientId: string;
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
  paidDate: string;
  paymentMethod: PaymentMethod;
  items: QuoteLineItem[];
  globalDiscountPct: number;
  vatRate: number;
  paymentTerms: string;
  notes: string;
}

function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function createEmptyLine(): QuoteLineItem {
  return {
    id: generateId('ii'),
    description: '',
    details: '',
    quantity: 1,
    unitPrice: 0,
    discountPct: 0,
  };
}

function getStatusMeta(status: InvoiceStatus): {
  dotClass: string;
  textClass: string;
  bgClass: string;
} {
  switch (status) {
    case 'Payée':
      return {
        dotClass: 'bg-[#10B981]',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        bgClass: 'bg-emerald-50 dark:bg-emerald-500/10',
      };
    case 'Émise':
      return {
        dotClass: 'bg-[#2563EB]',
        textClass: 'text-blue-700 dark:text-[#60A5FA]',
        bgClass: 'bg-blue-50 dark:bg-blue-500/10',
      };
    case 'Partiellement payée':
      return {
        dotClass: 'bg-amber-500',
        textClass: 'text-amber-700 dark:text-amber-400',
        bgClass: 'bg-amber-50 dark:bg-amber-500/10',
      };
    case 'En retard':
      return {
        dotClass: 'bg-[#EF4444]',
        textClass: 'text-red-700 dark:text-red-400',
        bgClass: 'bg-red-50 dark:bg-red-500/10',
      };
    case 'Annulée':
      return {
        dotClass: 'bg-slate-400',
        textClass: 'text-slate-500 line-through dark:text-slate-400',
        bgClass: 'bg-slate-100 dark:bg-slate-800',
      };
    case 'Brouillon':
    default:
      return {
        dotClass: 'bg-slate-400',
        textClass: 'text-slate-600 dark:text-slate-300',
        bgClass: 'bg-slate-100 dark:bg-slate-800',
      };
  }
}

export const InvoicesPage: React.FC = () => {
  const {
    invoices,
    payments,
    quotes,
    clients,
    packs,
    company,
    preferences,
    addInvoice,
    updateInvoice,
    markInvoicePaid,
    deleteInvoice,
    askConfirm,
    notify,
    focusTarget,
    clearFocusTarget,
    setActivePage,
    navigateToItem,
  } = useStore();

  const todayIso = useMemo(() => getTodayIso(), []);
  const editorRef = useRef<HTMLDivElement>(null);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('date_desc');
  const [currentPage, setCurrentPage] = useState(1);

  // Editor, preview & payment modal state
  const [draft, setDraft] = useState<InvoiceDraft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<Invoice | null>(null);
  const [paymentDate, setPaymentDate] = useState<string>(todayIso);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Virement bancaire');

  // Open preview modal from global Topbar search or quote conversion
  useEffect(() => {
    if (focusTarget?.page === 'invoices') {
      const exists = invoices.some((inv) => inv.id === focusTarget.id);
      if (exists) {
        setPreviewId(focusTarget.id);
      }
      clearFocusTarget();
    }
  }, [focusTarget, invoices, clearFocusTarget]);

  const clientMap = useMemo(() => {
    const map = new Map<string, (typeof clients)[number]>();
    clients.forEach((c) => map.set(c.id, c));
    return map;
  }, [clients]);

  const acceptedQuotes = useMemo(
    () => quotes.filter((q) => q.status === 'Accepté'),
    [quotes],
  );

  const previewInvoice = useMemo(
    () => (previewId ? invoices.find((inv) => inv.id === previewId) ?? null : null),
    [previewId, invoices],
  );

  // --- Live KPIs ---
  const kpis = useMemo(() => {
    const activeInvoices = invoices.filter(
      (inv) => getEffectiveInvoiceStatus(inv, todayIso) !== 'Annulée',
    );
    const totalInvoicedTtc = activeInvoices.reduce((sum, inv) => sum + inv.totalTtc, 0);

    const paidInvoices = invoices.filter((inv) => inv.status === 'Payée');
    const paidTtc = payments.reduce((sum, p) => sum + p.amount, 0);
    const paidVat = paidInvoices.reduce((sum, inv) => sum + inv.vatAmount, 0);

    const pendingInvoices = activeInvoices.filter((inv) => {
      const rem = getInvoiceRemainingAmount(inv, payments);
      return rem > 0.01 && !isInvoiceOverdue(inv, todayIso);
    });
    const pendingTtc = pendingInvoices.reduce(
      (sum, inv) => sum + getInvoiceRemainingAmount(inv, payments),
      0,
    );

    const overdueInvoices = activeInvoices.filter(
      (inv) => getInvoiceRemainingAmount(inv, payments) > 0.01 && isInvoiceOverdue(inv, todayIso),
    );
    const overdueTtc = overdueInvoices.reduce(
      (sum, inv) => sum + getInvoiceRemainingAmount(inv, payments),
      0,
    );

    const collectionRate =
      totalInvoicedTtc > 0 ? Math.min(100, Math.round((paidTtc / totalInvoicedTtc) * 100)) : 0;

    return {
      totalCount: activeInvoices.length,
      totalInvoicedTtc,
      paidCount: paidInvoices.length,
      paidTtc,
      paidVat,
      collectionRate,
      pendingCount: pendingInvoices.length,
      pendingTtc,
      overdueCount: overdueInvoices.length,
      overdueTtc,
    };
  }, [invoices, payments, todayIso]);

  // --- Filtered & sorted list ---
  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = invoices.filter((inv) => {
      const effectiveStatus = getEffectiveInvoiceStatus(inv, todayIso);
      if (statusFilter !== 'all' && effectiveStatus !== statusFilter) return false;
      if (clientFilter !== 'all' && inv.clientId !== clientFilter) return false;
      if (!q) return true;
      const clientName = clientMap.get(inv.clientId)?.companyName ?? '';
      return (
        inv.number.toLowerCase().includes(q) ||
        inv.title.toLowerCase().includes(q) ||
        (inv.quoteNumber ?? '').toLowerCase().includes(q) ||
        clientName.toLowerCase().includes(q)
      );
    });

    const statusOrder: Record<InvoiceStatus, number> = {
      'En retard': 0,
      'Partiellement payée': 1,
      'Émise': 2,
      Brouillon: 3,
      'Payée': 4,
      'Annulée': 5,
    };

    return [...list].sort((a, b) => {
      const sa = getEffectiveInvoiceStatus(a, todayIso);
      const sb = getEffectiveInvoiceStatus(b, todayIso);
      switch (sortBy) {
        case 'due_asc':
          return a.dueDate.localeCompare(b.dueDate);
        case 'number_desc':
          return b.number.localeCompare(a.number);
        case 'total_desc':
          return b.totalTtc - a.totalTtc;
        case 'status':
          return statusOrder[sa] - statusOrder[sb] || b.issueDate.localeCompare(a.issueDate);
        case 'date_desc':
        default:
          return b.issueDate.localeCompare(a.issueDate) || b.number.localeCompare(a.number);
      }
    });
  }, [invoices, searchQuery, statusFilter, clientFilter, sortBy, clientMap, todayIso]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedInvoices = useMemo(
    () => filteredInvoices.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredInvoices, safePage],
  );

  const draftTotals = useMemo(() => {
    if (!draft) {
      return { subtotalHt: 0, globalDiscountAmount: 0, totalHt: 0, vatAmount: 0, totalTtc: 0 };
    }
    return computeQuoteTotals(draft.items, draft.globalDiscountPct, draft.vatRate);
  }, [draft]);

  const scrollToEditor = () => {
    window.setTimeout(() => {
      editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const openNewInvoice = () => {
    const issueDate = getTodayIso();
    setFormError(null);
    setDraft({
      editingId: null,
      number: generateNextInvoiceNumber(invoices),
      title: '',
      clientId: clients[0]?.id ?? '',
      issueDate,
      dueDate: addDaysIso(issueDate, 30),
      status: 'Émise',
      paidDate: issueDate,
      paymentMethod: 'Virement bancaire',
      items: [createEmptyLine()],
      globalDiscountPct: 0,
      vatRate: 20,
      paymentTerms: 'Règlement par virement bancaire sous 30 jours date de facture.',
      notes: '',
    });
    scrollToEditor();
  };

  const openEditInvoice = (inv: Invoice) => {
    setPreviewId(null);
    setFormError(null);
    setDraft({
      editingId: inv.id,
      number: inv.number,
      quoteId: inv.quoteId,
      quoteNumber: inv.quoteNumber,
      title: inv.title,
      clientId: inv.clientId,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      status: inv.status,
      paidDate: inv.paidDate ?? getTodayIso(),
      paymentMethod: inv.paymentMethod ?? 'Virement bancaire',
      items: inv.items.map((item) => ({ ...item })),
      globalDiscountPct: inv.globalDiscountPct,
      vatRate: inv.vatRate,
      paymentTerms: inv.paymentTerms,
      notes: inv.notes,
    });
    scrollToEditor();
  };

  const importQuoteIntoDraft = (quoteId: string) => {
    const quote = quotes.find((q) => q.id === quoteId);
    if (!quote || !draft) return;
    setDraft({
      ...draft,
      quoteId: quote.id,
      quoteNumber: quote.number,
      title: quote.title,
      clientId: quote.clientId,
      items: quote.items.map((item) => ({ ...item, id: generateId('ii') })),
      globalDiscountPct: quote.globalDiscountPct,
      vatRate: quote.vatRate,
      paymentTerms: quote.paymentTerms || draft.paymentTerms,
      notes: `Facture établie selon le devis ${quote.number}.`,
    });
    notify('info', 'Devis importé', `Les lignes de ${quote.number} ont été chargées.`);
  };

  const handleDuplicate = (inv: Invoice) => {
    const issueDate = getTodayIso();
    const res = addInvoice({
      number: generateNextInvoiceNumber(invoices),
      title: `${inv.title} (copie)`,
      clientId: inv.clientId,
      issueDate,
      dueDate: addDaysIso(issueDate, 30),
      status: 'Brouillon',
      items: inv.items.map((item) => ({ ...item, id: generateId('ii') })),
      globalDiscountPct: inv.globalDiscountPct,
      vatRate: inv.vatRate,
      paymentTerms: inv.paymentTerms,
      notes: inv.notes,
    });
    if (res.ok && res.invoice) {
      setPreviewId(res.invoice.id);
    } else if (!res.ok && res.error) {
      notify('error', 'Duplication impossible', res.error);
    }
  };

  const handleDelete = (inv: Invoice) => {
    askConfirm({
      title: `Supprimer la facture ${inv.number} ?`,
      description: `La facture « ${inv.title} » d'un montant de ${formatCurrencyExact(inv.totalTtc)} TTC sera définitivement retirée.`,
      confirmLabel: 'Supprimer',
      cancelLabel: 'Annuler',
      variant: 'danger',
      onConfirm: () => {
        if (previewId === inv.id) setPreviewId(null);
        if (draft?.editingId === inv.id) setDraft(null);
        deleteInvoice(inv.id);
      },
    });
  };

  const handleExportPdf = (inv: Invoice) => {
    try {
      exportInvoiceToPdf({
        invoice: inv,
        client: clientMap.get(inv.clientId),
        company,
        dateFormat: preferences.dateFormat,
        paidAmount: getInvoicePaidAmount(inv.id, payments),
        remainingAmount: getInvoiceRemainingAmount(inv, payments),
      });
      notify('success', 'PDF généré', `Le fichier ${inv.number.toLowerCase()}.pdf a été téléchargé.`);
    } catch {
      notify('error', 'Export PDF impossible', 'Une erreur est survenue lors de la génération du PDF.');
    }
  };

  const handleExportCsv = () => {
    if (filteredInvoices.length === 0) {
      notify('info', 'Aucune donnée', 'Aucune facture ne correspond aux filtres actuels.');
      return;
    }
    const headers = [
      'Numéro',
      'Réf. devis',
      'Objet',
      'Client',
      "Date d'émission",
      "Date d'échéance",
      'Statut',
      'Date paiement',
      'Mode règlement',
      'Sous-total HT (€)',
      'Remise globale (%)',
      'Total HT net (€)',
      'TVA (%)',
      'Montant TVA (€)',
      'Total TTC (€)',
    ];
    const rows = filteredInvoices.map((inv) => [
      inv.number,
      inv.quoteNumber ?? '',
      inv.title,
      clientMap.get(inv.clientId)?.companyName ?? 'Client supprimé',
      inv.issueDate,
      inv.dueDate,
      getEffectiveInvoiceStatus(inv, todayIso),
      inv.paidDate ?? '',
      inv.paymentMethod ?? '',
      inv.subtotalHt.toFixed(2),
      inv.globalDiscountPct,
      inv.totalHt.toFixed(2),
      inv.vatRate,
      inv.vatAmount.toFixed(2),
      inv.totalTtc.toFixed(2),
    ]);
    exportRowsToCsv(`expert-digital-factures-${todayIso}.csv`, headers, rows);
    notify('success', 'Export CSV prêt', `${filteredInvoices.length} facture(s) exportée(s).`);
  };

  const openMarkPaidModal = (inv: Invoice) => {
    setPaymentDate(getTodayIso());
    setPaymentMethod(inv.paymentMethod ?? 'Virement bancaire');
    setPaymentModalInvoice(inv);
  };

  const confirmMarkPaid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalInvoice) return;
    const res = markInvoicePaid(paymentModalInvoice.id, paymentMethod, paymentDate);
    if (res.ok) {
      setPaymentModalInvoice(null);
    } else if (res.error) {
      notify('error', 'Action impossible', res.error);
    }
  };

  // --- Draft line helpers ---
  const updateDraftLine = (lineId: string, patch: Partial<QuoteLineItem>) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((item) => (item.id === lineId ? { ...item, ...patch } : item)),
          }
        : prev,
    );
  };

  const addPackToDraft = (packId: string) => {
    const pack = packs.find((p) => p.id === packId);
    if (!pack) return;
    const newLine: QuoteLineItem = {
      id: generateId('ii'),
      packId: pack.id,
      description: pack.name,
      details: pack.services.slice(0, 3).join(' · '),
      quantity: 1,
      unitPrice: pack.startingPrice,
      discountPct: 0,
    };
    setDraft((prev) => {
      if (!prev) return prev;
      const isOnlyEmpty =
        prev.items.length === 1 &&
        !prev.items[0].description.trim() &&
        (prev.items[0].unitPrice === 0 || Number.isNaN(prev.items[0].unitPrice));
      return {
        ...prev,
        items: isOnlyEmpty ? [newLine] : [...prev.items, newLine],
      };
    });
  };

  const addBlankLineToDraft = () => {
    setDraft((prev) => (prev ? { ...prev, items: [...prev.items, createEmptyLine()] } : prev));
  };

  const removeDraftLine = (lineId: string) => {
    setDraft((prev) => {
      if (!prev || prev.items.length <= 1) return prev;
      return { ...prev, items: prev.items.filter((item) => item.id !== lineId) };
    });
  };

  const handleSaveDraft = (alsoExportPdf: boolean) => {
    if (!draft) return;
    setFormError(null);

    const payload = {
      number: draft.number,
      quoteId: draft.quoteId,
      quoteNumber: draft.quoteNumber,
      title: draft.title,
      clientId: draft.clientId,
      issueDate: draft.issueDate,
      dueDate: draft.dueDate,
      status: draft.status,
      paidDate: draft.status === 'Payée' ? draft.paidDate : undefined,
      paymentMethod: draft.status === 'Payée' ? draft.paymentMethod : undefined,
      items: draft.items,
      globalDiscountPct: draft.globalDiscountPct,
      vatRate: draft.vatRate,
      paymentTerms: draft.paymentTerms,
      notes: draft.notes,
    };

    const result = draft.editingId
      ? updateInvoice(draft.editingId, payload)
      : addInvoice(payload);

    if (!result.ok) {
      setFormError(result.error ?? 'Veuillez vérifier les informations saisies.');
      return;
    }

    const saved = result.invoice;
    setDraft(null);
    if (alsoExportPdf && saved) {
      handleExportPdf(saved);
    }
  };

  const handleQuickStatusChange = (inv: Invoice, nextStatus: InvoiceStatus) => {
    if (nextStatus === 'Payée' && inv.status !== 'Payée') {
      openMarkPaidModal(inv);
      return;
    }
    const res = updateInvoice(inv.id, { status: nextStatus });
    if (!res.ok && res.error) {
      notify('error', 'Modification impossible', res.error);
    }
  };

  const inputClass =
    'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:border-[#60A5FA]';
  const labelClass = 'mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300';

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Facturation
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Numérotation automatique, calcul de TVA, suivi des paiements et export PDF professionnel.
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
            onClick={openNewInvoice}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Nouvelle facture
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Chiffre facturé (TTC)
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]">
              <Receipt className="h-[18px] w-[18px]" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
            {formatCurrencyExact(kpis.totalInvoicedTtc)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {kpis.totalCount} facture{kpis.totalCount > 1 ? 's' : ''} active{kpis.totalCount > 1 ? 's' : ''}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Encaissé (Payées)
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10">
              <CheckCircle2 className="h-[18px] w-[18px]" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
            {formatCurrencyExact(kpis.paidTtc)}
          </p>
          <p className="mt-1 text-xs font-medium text-[#10B981] tabular-nums">
            {kpis.collectionRate} % encaissé · TVA : {formatCurrencyExact(kpis.paidVat)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              En attente de règlement
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-[#0EA5E9] dark:bg-sky-500/10">
              <Clock className="h-[18px] w-[18px]" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
            {formatCurrencyExact(kpis.pendingTtc)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {kpis.pendingCount} facture{kpis.pendingCount > 1 ? 's' : ''} émise{kpis.pendingCount > 1 ? 's' : ''}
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
              En retard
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
            {formatCurrencyExact(kpis.overdueTtc)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {kpis.overdueCount} facture{kpis.overdueCount > 1 ? 's' : ''} à relancer
          </p>
        </div>
      </div>

      {/* Interactive Invoice Builder / Editor */}
      <AnimatePresence>
        {draft && (
          <motion.div
            ref={editorRef}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-2xl border border-[#2563EB]/30 bg-white p-5 shadow-sm sm:p-6 dark:border-[#60A5FA]/30 dark:bg-[#111827]"
          >
            <div className="mb-5 flex items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-bold text-[#111827] dark:text-white">
                  {draft.editingId
                    ? `Modifier la facture ${draft.number}`
                    : 'Nouvelle facture professionnelle'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Numérotation automatique séquentielle, calcul de TVA et total TTC en temps réel.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraft(null);
                  setFormError(null);
                }}
                aria-label="Fermer l'éditeur"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {clients.length === 0 && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                <span>Ajoutez d&apos;abord un client pour pouvoir émettre une facture.</span>
                <button
                  type="button"
                  onClick={() => setActivePage('clients')}
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  Aller aux Clients
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Import from accepted quote */}
            {!draft.editingId && acceptedQuotes.length > 0 && (
              <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-blue-200/80 bg-blue-50/60 px-4 py-3 dark:border-blue-500/25 dark:bg-blue-500/10">
                <FileText className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                <span className="text-xs font-semibold text-[#111827] dark:text-white">
                  Importer depuis un devis accepté :
                </span>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      importQuoteIntoDraft(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="">Choisir un devis...</option>
                  {acceptedQuotes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.number} — {q.title} ({formatCurrencyExact(q.totalTtc)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Metadata grid */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className={labelClass}>Numéro de facture *</label>
                <input
                  type="text"
                  value={draft.number}
                  onChange={(e) => setDraft({ ...draft, number: e.target.value })}
                  placeholder="FAC-2026-004"
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className={labelClass}>Client facturé *</label>
                <select
                  value={draft.clientId}
                  onChange={(e) => setDraft({ ...draft, clientId: e.target.value })}
                  className={inputClass}
                >
                  <option value="">Sélectionner un client...</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className={labelClass}>Objet de la facture *</label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="Ex. Prestations SEO & SEA — T1 2026"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Date d&apos;émission *</label>
                <input
                  type="date"
                  value={draft.issueDate}
                  onChange={(e) => setDraft({ ...draft, issueDate: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Date d&apos;échéance *</label>
                <input
                  type="date"
                  value={draft.dueDate}
                  onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Statut</label>
                <select
                  value={draft.status}
                  onChange={(e) =>
                    setDraft({ ...draft, status: e.target.value as InvoiceStatus })
                  }
                  className={inputClass}
                >
                  {INVOICE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>TVA (%)</label>
                  <select
                    value={draft.vatRate}
                    onChange={(e) => setDraft({ ...draft, vatRate: Number(e.target.value) })}
                    className={`${inputClass} tabular-nums`}
                  >
                    {VAT_OPTIONS.map((rate) => (
                      <option key={rate} value={rate}>
                        {rate} %
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Remise (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={draft.globalDiscountPct}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        globalDiscountPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                      })
                    }
                    className={`${inputClass} tabular-nums`}
                  />
                </div>
              </div>

              {draft.status === 'Payée' && (
                <>
                  <div>
                    <label className={labelClass}>Date de paiement</label>
                    <input
                      type="date"
                      value={draft.paidDate}
                      onChange={(e) => setDraft({ ...draft, paidDate: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Mode de règlement</label>
                    <select
                      value={draft.paymentMethod}
                      onChange={(e) =>
                        setDraft({ ...draft, paymentMethod: e.target.value as PaymentMethod })
                      }
                      className={inputClass}
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm} value={pm}>
                          {pm}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>

            {/* Quick pack insertion */}
            <div className="mt-6 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 mr-1">
                Insérer un pack :
              </span>
              {packs.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => addPackToDraft(pack.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{pack.name}</span>
                  <span className="text-slate-400 tabular-nums">
                    ({pack.startingPrice.toLocaleString('fr-FR')} €)
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={addBlankLineToDraft}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-[#111827] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
              >
                <Plus className="h-3.5 w-3.5" />
                Ligne libre
              </button>
            </div>

            {/* Line items table */}
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2.5">Désignation &amp; détails</th>
                    <th className="w-24 px-3 py-2.5 text-center">Qté</th>
                    <th className="w-32 px-3 py-2.5 text-right">PU HT (€)</th>
                    <th className="w-24 px-3 py-2.5 text-right">Rem. %</th>
                    <th className="w-32 px-3 py-2.5 text-right">Total HT</th>
                    <th className="w-12 px-2 py-2.5 text-center"> </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {draft.items.map((item) => {
                    const lineTotal = computeLineTotalHt(item);
                    return (
                      <tr key={item.id} className="align-top">
                        <td className="p-2.5 space-y-1.5">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              updateDraftLine(item.id, { description: e.target.value })
                            }
                            placeholder="Intitulé de la prestation *"
                            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-medium text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
                          />
                          <input
                            type="text"
                            value={item.details ?? ''}
                            onChange={(e) =>
                              updateDraftLine(item.id, { details: e.target.value })
                            }
                            placeholder="Détails optionnels (période, livrables...)"
                            className="h-8 w-full rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 text-xs text-slate-600 placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-slate-700/80 dark:bg-slate-900/50 dark:text-slate-300"
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            value={item.quantity}
                            onChange={(e) =>
                              updateDraftLine(item.id, {
                                quantity: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-center text-sm tabular-nums text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            type="number"
                            min={0}
                            step={10}
                            value={item.unitPrice}
                            onChange={(e) =>
                              updateDraftLine(item.id, {
                                unitPrice: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-right text-sm tabular-nums text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={1}
                            value={item.discountPct}
                            onChange={(e) =>
                              updateDraftLine(item.id, {
                                discountPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                              })
                            }
                            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-right text-sm tabular-nums text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
                          />
                        </td>
                        <td className="px-3 py-4 text-right font-semibold text-[#111827] tabular-nums dark:text-white whitespace-nowrap">
                          {formatCurrencyExact(lineTotal)}
                        </td>
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => removeDraftLine(item.id)}
                            disabled={draft.items.length <= 1}
                            title="Supprimer cette ligne"
                            className="mt-1 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-[#EF4444] disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-red-500/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Terms + Live Totals */}
            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <div>
                  <label className={labelClass}>Conditions &amp; modalités de règlement</label>
                  <input
                    type="text"
                    value={draft.paymentTerms}
                    onChange={(e) => setDraft({ ...draft, paymentTerms: e.target.value })}
                    placeholder="Ex. Paiement par virement bancaire sous 30 jours."
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Notes &amp; mentions complémentaires</label>
                  <textarea
                    rows={3}
                    value={draft.notes}
                    onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                    placeholder="Référence commande, coordonnées de virement, remarques..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#111827] placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:border-[#60A5FA]"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Sous-total HT</span>
                    <span className="font-semibold text-[#111827] tabular-nums dark:text-white">
                      {formatCurrencyExact(draftTotals.subtotalHt)}
                    </span>
                  </div>
                  {draft.globalDiscountPct > 0 && (
                    <>
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                        <span>Remise globale ({draft.globalDiscountPct} %)</span>
                        <span className="font-medium text-[#EF4444] tabular-nums">
                          - {formatCurrencyExact(draftTotals.globalDiscountAmount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-slate-700 dark:border-slate-700 dark:text-slate-200">
                        <span className="font-medium">Total HT net</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrencyExact(draftTotals.totalHt)}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>TVA ({draft.vatRate} %)</span>
                    <span className="font-semibold text-[#111827] tabular-nums dark:text-white">
                      {formatCurrencyExact(draftTotals.vatAmount)}
                    </span>
                  </div>
                  <div
                    className={`mt-2 flex items-center justify-between rounded-xl px-4 py-3 text-white shadow-sm ${
                      draft.status === 'Payée' ? 'bg-[#10B981]' : 'bg-[#2563EB]'
                    }`}
                  >
                    <span className="text-sm font-semibold">
                      {draft.status === 'Payée' ? 'Total TTC payé' : 'Total TTC à payer'}
                    </span>
                    <span className="text-lg font-bold tabular-nums">
                      {formatCurrencyExact(draftTotals.totalTtc)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Action buttons */}
            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setDraft(null);
                  setFormError(null);
                }}
                className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => handleSaveDraft(false)}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#2563EB] bg-blue-50 px-4 text-sm font-semibold text-[#2563EB] transition-colors hover:bg-blue-100 dark:border-[#60A5FA] dark:bg-blue-500/10 dark:text-[#60A5FA] dark:hover:bg-blue-500/20"
              >
                Enregistrer la facture
              </button>
              <button
                type="button"
                onClick={() => handleSaveDraft(true)}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
              >
                <FileDown className="h-4 w-4" />
                Enregistrer &amp; Export PDF
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Filters & Invoices Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Rechercher par numéro, objet, client ou devis..."
              className={`${inputClass} pl-9`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | InvoiceStatus);
                setCurrentPage(1);
              }}
              aria-label="Filtrer par statut"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
            >
              <option value="all">Tous les statuts</option>
              {INVOICE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              value={clientFilter}
              onChange={(e) => {
                setClientFilter(e.target.value);
                setCurrentPage(1);
              }}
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

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="Trier les factures"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
            >
              <option value="date_desc">Plus récentes</option>
              <option value="due_asc">Échéance la plus proche</option>
              <option value="number_desc">Numéro décroissant</option>
              <option value="total_desc">Montant TTC décroissant</option>
              <option value="status">Par statut</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          {paginatedInvoices.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Receipt className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="mt-3 text-sm font-semibold text-[#111827] dark:text-white">
                Aucune facture trouvée
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {invoices.length === 0
                  ? 'Émettez votre première facture ou convertissez un devis accepté.'
                  : 'Modifiez vos filtres ou votre recherche.'}
              </p>
              {invoices.length === 0 && (
                <button
                  type="button"
                  onClick={openNewInvoice}
                  className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Créer une facture
                </button>
              )}
            </div>
          ) : (
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Numéro</th>
                  <th className="px-4 py-3">Objet</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Émission</th>
                  <th className="px-4 py-3">Échéance</th>
                  <th className="px-4 py-3 text-right">Total HT</th>
                  <th className="px-4 py-3 text-right">Total TTC</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedInvoices.map((inv) => {
                  const client = clientMap.get(inv.clientId);
                  const effectiveStatus = getEffectiveInvoiceStatus(inv, todayIso);
                  const statusMeta = getStatusMeta(effectiveStatus);
                  const paidAmount = getInvoicePaidAmount(inv.id, payments);
                  const remainingAmount = getInvoiceRemainingAmount(inv, payments);
                  const canMarkPaid =
                    (effectiveStatus === 'Émise' ||
                      effectiveStatus === 'Partiellement payée' ||
                      effectiveStatus === 'En retard') &&
                    remainingAmount > 0.01;

                  return (
                    <tr
                      key={inv.id}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPreviewId(inv.id)}
                          className="font-mono text-xs font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                        >
                          {inv.number}
                        </button>
                        {inv.quoteNumber && (
                          <p className="font-mono text-[11px] text-slate-400">
                            Devis {inv.quoteNumber}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 max-w-[260px]">
                        <button
                          type="button"
                          onClick={() => setPreviewId(inv.id)}
                          className="truncate block w-full text-left font-medium text-[#111827] hover:text-[#2563EB] dark:text-white dark:hover:text-[#60A5FA]"
                          title={inv.title}
                        >
                          {inv.title}
                        </button>
                        <p className="text-xs text-slate-400 tabular-nums">
                          {inv.items.length} ligne{inv.items.length > 1 ? 's' : ''} · TVA{' '}
                          {inv.vatRate} %
                        </p>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {client ? client.companyName : 'Client supprimé'}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {formatDate(inv.issueDate, preferences.dateFormat)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-xs tabular-nums">
                        <span
                          className={
                            effectiveStatus === 'En retard'
                              ? 'font-semibold text-[#EF4444]'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {formatDate(inv.dueDate, preferences.dateFormat)}
                        </span>
                        {inv.status === 'Payée' && inv.paidDate && (
                          <p className="text-[11px] text-[#10B981]">
                            Payée le {formatDate(inv.paidDate, preferences.dateFormat)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-300">
                        {formatCurrencyExact(inv.totalHt)}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap font-semibold text-[#111827] tabular-nums dark:text-white">
                        {formatCurrencyExact(inv.totalTtc)}
                        {paidAmount > 0 && remainingAmount > 0.01 && (
                          <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                            Reste {formatCurrencyExact(remainingAmount)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${statusMeta.bgClass} ${statusMeta.textClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                          {effectiveStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {canMarkPaid && (
                            <button
                              type="button"
                              onClick={() => openMarkPaidModal(inv)}
                              title="Marquer comme payée"
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#10B981] transition-colors hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewId(inv.id)}
                            title="Aperçu"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportPdf(inv)}
                            title="Exporter en PDF"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#2563EB] transition-colors hover:bg-blue-50 dark:text-[#60A5FA] dark:hover:bg-blue-500/10"
                          >
                            <FileDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(inv)}
                            title="Dupliquer"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditInvoice(inv)}
                            title="Modifier"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(inv)}
                            title="Supprimer"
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

        {filteredInvoices.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="tabular-nums">
              Affichage {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredInvoices.length)} sur {filteredInvoices.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 font-medium tabular-nums">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mark Invoice Paid Modal */}
      <Modal
        open={Boolean(paymentModalInvoice)}
        onClose={() => setPaymentModalInvoice(null)}
        title="Enregistrer le paiement"
        subtitle={
          paymentModalInvoice
            ? `${paymentModalInvoice.number} · ${formatCurrencyExact(paymentModalInvoice.totalTtc)} TTC`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={confirmMarkPaid} className="space-y-4">
          <div>
            <label className={labelClass}>Date de règlement *</label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Mode de règlement *</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              className={inputClass}
            >
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setPaymentModalInvoice(null)}
              className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#10B981] px-4 text-sm font-semibold text-white hover:bg-emerald-600"
            >
              <Euro className="h-4 w-4" />
              Confirmer le paiement
            </button>
          </div>
        </form>
      </Modal>

      {/* Invoice Preview Modal */}
      <Modal
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewId(null)}
        title={previewInvoice ? `Aperçu de la facture ${previewInvoice.number}` : 'Aperçu de la facture'}
        subtitle={previewInvoice?.title}
        maxWidthClass="max-w-4xl"
      >
        {previewInvoice && (() => {
          const client = clientMap.get(previewInvoice.clientId);
          const effectiveStatus = getEffectiveInvoiceStatus(previewInvoice, todayIso);
          return (
            <div className="space-y-5">
              {/* Action bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Statut :
                  </span>
                  <select
                    value={previewInvoice.status}
                    onChange={(e) =>
                      handleQuickStatusChange(previewInvoice, e.target.value as InvoiceStatus)
                    }
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {INVOICE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewId(null);
                      navigateToItem('payments', previewInvoice.id);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    Suivi paiements
                  </button>
                  {(effectiveStatus === 'Émise' ||
                    effectiveStatus === 'Partiellement payée' ||
                    effectiveStatus === 'En retard') && (
                    <button
                      type="button"
                      onClick={() => openMarkPaidModal(previewInvoice)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#10B981] px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-600"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Solder
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleExportPdf(previewInvoice)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Exporter PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicate(previewInvoice)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Dupliquer
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditInvoice(previewInvoice)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Modifier
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(previewInvoice)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-medium text-[#EF4444] hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Supprimer
                  </button>
                </div>
              </div>

              {/* A4-inspired document preview */}
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-[#111827] shadow-sm dark:border-slate-700">
                <div className="flex flex-col gap-4 bg-[#111827] px-6 py-5 text-white sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-xl font-bold tracking-tight">
                      {company.name || 'Expert Digital'}
                    </p>
                    <p className="mt-1 text-xs text-slate-300">{company.address}</p>
                    <p className="text-xs text-slate-300">
                      {[company.email, company.phone].filter(Boolean).join(' · ')}
                    </p>
                    {company.website && (
                      <p className="text-xs text-slate-400">{company.website}</p>
                    )}
                  </div>
                  <div className="sm:text-right">
                    <p className="text-2xl font-bold tracking-tight text-[#60A5FA]">FACTURE</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold">
                      N° {previewInvoice.number}
                    </p>
                    <p className="mt-1 text-xs text-slate-300 tabular-nums">
                      Émise le : {formatDate(previewInvoice.issueDate, preferences.dateFormat)}
                    </p>
                    <p className="text-xs text-slate-300 tabular-nums">
                      Échéance : {formatDate(previewInvoice.dueDate, preferences.dateFormat)}
                    </p>
                    {previewInvoice.quoteNumber && (
                      <p className="text-xs text-[#60A5FA] font-mono">
                        Réf. devis : {previewInvoice.quoteNumber}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-5 p-6">
                  {effectiveStatus === 'Payée' && (
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-center text-xs font-bold text-emerald-700">
                      FACTURE PAYÉE
                      {previewInvoice.paidDate
                        ? ` le ${formatDate(previewInvoice.paidDate, preferences.dateFormat)}`
                        : ''}
                      {previewInvoice.paymentMethod ? ` · ${previewInvoice.paymentMethod}` : ''}
                    </div>
                  )}
                  {effectiveStatus === 'En retard' && (
                    <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-center text-xs font-bold text-red-700">
                      ÉCHÉANCE DÉPASSÉE — En attente de règlement depuis le{' '}
                      {formatDate(previewInvoice.dueDate, preferences.dateFormat)}
                    </div>
                  )}
                  {effectiveStatus === 'Annulée' && (
                    <div className="rounded-xl border border-slate-300 bg-slate-100 px-4 py-2.5 text-center text-xs font-bold text-slate-600">
                      FACTURE ANNULÉE
                    </div>
                  )}

                  {/* Émetteur / Facturé à */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-[11px] font-bold tracking-wider text-slate-500">
                        ÉMETTEUR
                      </p>
                      <p className="mt-1 text-sm font-bold text-[#111827]">
                        {company.name || 'Expert Digital'}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">{company.address}</p>
                      <p className="text-xs text-slate-600">{company.email}</p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-[11px] font-bold tracking-wider text-slate-500">
                        FACTURÉ À
                      </p>
                      <p className="mt-1 text-sm font-bold text-[#111827]">
                        {client ? client.companyName : 'Client supprimé'}
                      </p>
                      {client && (
                        <>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {client.contactFirstName} {client.contactLastName}
                          </p>
                          <p className="text-xs text-slate-600">
                            {[client.address, client.city, client.country].filter(Boolean).join(', ')}
                          </p>
                          <p className="text-xs text-slate-600">
                            {[client.email, client.phone].filter(Boolean).join(' · ')}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Object */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#111827]">
                      Objet : {previewInvoice.title}
                    </p>
                    <p
                      className={`text-xs font-bold ${
                        effectiveStatus === 'Payée'
                          ? 'text-[#10B981]'
                          : effectiveStatus === 'En retard'
                            ? 'text-[#EF4444]'
                            : 'text-[#2563EB]'
                      }`}
                    >
                      Statut : {effectiveStatus}
                    </p>
                  </div>

                  {/* Line items */}
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[540px] text-left text-xs">
                      <thead className="bg-[#2563EB] text-white">
                        <tr>
                          <th className="px-3.5 py-2.5 font-semibold">Désignation</th>
                          <th className="px-3 py-2.5 text-center font-semibold">Qté</th>
                          <th className="px-3 py-2.5 text-right font-semibold">PU HT</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Remise</th>
                          <th className="px-3.5 py-2.5 text-right font-semibold">Total HT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {previewInvoice.items.map((item, idx) => (
                          <tr key={item.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                            <td className="px-3.5 py-3">
                              <p className="font-semibold text-[#111827]">{item.description}</p>
                              {item.details && (
                                <p className="mt-0.5 text-[11px] text-slate-500">{item.details}</p>
                              )}
                            </td>
                            <td className="px-3 py-3 text-center tabular-nums text-slate-700">
                              {item.quantity}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                              {formatCurrencyExact(item.unitPrice)}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-slate-500">
                              {item.discountPct > 0 ? `${item.discountPct} %` : '—'}
                            </td>
                            <td className="px-3.5 py-3 text-right font-semibold tabular-nums text-[#111827]">
                              {formatCurrencyExact(computeLineTotalHt(item))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Terms & Totals */}
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-12">
                    <div className="space-y-3 sm:col-span-7">
                      <div>
                        <p className="text-xs font-bold text-[#111827]">
                          Conditions &amp; modalités de règlement
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          {previewInvoice.paymentTerms ||
                            'Règlement à 30 jours par virement bancaire.'}
                        </p>
                      </div>
                      {previewInvoice.notes && (
                        <div>
                          <p className="text-xs font-bold text-[#111827]">Notes &amp; mentions</p>
                          <p className="mt-1 whitespace-pre-line text-xs text-slate-600">
                            {previewInvoice.notes}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 sm:col-span-5">
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>Sous-total HT</span>
                        <span className="font-semibold text-[#111827] tabular-nums">
                          {formatCurrencyExact(previewInvoice.subtotalHt)}
                        </span>
                      </div>
                      {previewInvoice.globalDiscountPct > 0 && (
                        <>
                          <div className="flex items-center justify-between text-xs text-slate-600">
                            <span>Remise globale ({previewInvoice.globalDiscountPct} %)</span>
                            <span className="font-semibold text-[#EF4444] tabular-nums">
                              - {formatCurrencyExact(previewInvoice.globalDiscountAmount)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs text-slate-700">
                            <span className="font-medium">Total HT net</span>
                            <span className="font-semibold tabular-nums">
                              {formatCurrencyExact(previewInvoice.totalHt)}
                            </span>
                          </div>
                        </>
                      )}
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>TVA ({previewInvoice.vatRate} %)</span>
                        <span className="font-semibold text-[#111827] tabular-nums">
                          {formatCurrencyExact(previewInvoice.vatAmount)}
                        </span>
                      </div>
                      <div
                        className={`flex items-center justify-between rounded-xl px-4 py-2.5 text-white ${
                          effectiveStatus === 'Payée' ? 'bg-[#10B981]' : 'bg-[#2563EB]'
                        }`}
                      >
                        <span className="text-sm font-bold">
                          {effectiveStatus === 'Payée' ? 'Total TTC payé' : 'Total TTC'}
                        </span>
                        <span className="text-base font-bold tabular-nums">
                          {formatCurrencyExact(previewInvoice.totalTtc)}
                        </span>
                      </div>
                      {(() => {
                        const paidAmt = getInvoicePaidAmount(previewInvoice.id, payments);
                        const remAmt = getInvoiceRemainingAmount(previewInvoice, payments);
                        const pct = getInvoicePaymentProgress(previewInvoice, payments);
                        if (paidAmt <= 0 || remAmt <= 0.01) return null;
                        return (
                          <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
                            <div className="flex items-center justify-between text-emerald-700">
                              <span>Déjà encaissé ({pct} %)</span>
                              <span className="font-semibold tabular-nums">
                                - {formatCurrencyExact(paidAmt)}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center justify-between font-bold text-[#111827]">
                              <span>Solde restant dû</span>
                              <span className="tabular-nums">{formatCurrencyExact(remAmt)}</span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Legal mention */}
                  <p className="border-t border-slate-200 pt-3 text-[11px] leading-relaxed text-slate-500">
                    En cas de retard de paiement, une pénalité au taux légal en vigueur ainsi qu&apos;une
                    indemnité forfaitaire de 40 € pour frais de recouvrement sont exigibles
                    (art. L441-10 du Code de commerce).
                  </p>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};
