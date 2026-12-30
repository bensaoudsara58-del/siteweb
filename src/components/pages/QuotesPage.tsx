import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  FileDown,
  FileText,
  Pencil,
  Plus,
  Receipt,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { Quote, QuoteLineItem, QuoteStatus } from '../../types/index.ts';
import { exportRowsToCsv, formatDate, generateId } from '../../utils/format.ts';
import {
  computeLineTotalHt,
  computeQuoteTotals,
  exportQuoteToPdf,
  formatCurrencyExact,
  generateNextQuoteNumber,
} from '../../utils/quotes.ts';
import { AnimatedCounter } from '../ui/AnimatedCounter.tsx';
import { Modal } from '../ui/Modal.tsx';

const QUOTE_STATUSES: QuoteStatus[] = ['Brouillon', 'Envoyé', 'Accepté', 'Refusé', 'Expiré'];
const VAT_OPTIONS = [20, 10, 5.5, 0];
const PAGE_SIZE = 8;

type SortKey = 'date_desc' | 'number_desc' | 'total_desc' | 'status';

interface QuoteDraft {
  editingId: string | null;
  number: string;
  title: string;
  clientId: string;
  issueDate: string;
  validUntil: string;
  status: QuoteStatus;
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
    id: generateId('qli'),
    description: '',
    details: '',
    quantity: 1,
    unitPrice: 0,
    discountPct: 0,
  };
}

function getStatusMeta(status: QuoteStatus): {
  dotClass: string;
  textClass: string;
  bgClass: string;
} {
  switch (status) {
    case 'Accepté':
      return {
        dotClass: 'bg-[#10B981]',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        bgClass: 'bg-emerald-50 dark:bg-emerald-500/10',
      };
    case 'Envoyé':
      return {
        dotClass: 'bg-[#2563EB]',
        textClass: 'text-blue-700 dark:text-[#60A5FA]',
        bgClass: 'bg-blue-50 dark:bg-blue-500/10',
      };
    case 'Refusé':
      return {
        dotClass: 'bg-[#EF4444]',
        textClass: 'text-red-700 dark:text-red-400',
        bgClass: 'bg-red-50 dark:bg-red-500/10',
      };
    case 'Expiré':
      return {
        dotClass: 'bg-amber-500',
        textClass: 'text-amber-700 dark:text-amber-400',
        bgClass: 'bg-amber-50 dark:bg-amber-500/10',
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

export const QuotesPage: React.FC = () => {
  const {
    quotes,
    clients,
    packs,
    company,
    preferences,
    addQuote,
    updateQuote,
    deleteQuote,
    convertQuoteToInvoice,
    navigateToItem,
    updateClient,
    askConfirm,
    notify,
    focusTarget,
    clearFocusTarget,
    setActivePage,
  } = useStore();

  const todayIso = useMemo(() => getTodayIso(), []);
  const editorRef = useRef<HTMLDivElement>(null);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | QuoteStatus>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('date_desc');
  const [currentPage, setCurrentPage] = useState(1);

  // Editor & preview state
  const [draft, setDraft] = useState<QuoteDraft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  // Open preview modal from global Topbar search
  useEffect(() => {
    if (focusTarget?.page === 'quotes') {
      const exists = quotes.some((q) => q.id === focusTarget.id);
      if (exists) {
        setPreviewId(focusTarget.id);
      }
      clearFocusTarget();
    }
  }, [focusTarget, quotes, clearFocusTarget]);

  const clientMap = useMemo(() => {
    const map = new Map<string, (typeof clients)[number]>();
    clients.forEach((c) => map.set(c.id, c));
    return map;
  }, [clients]);

  const previewQuote = useMemo(
    () => (previewId ? quotes.find((q) => q.id === previewId) ?? null : null),
    [previewId, quotes],
  );

  // --- Live KPIs ---
  const kpis = useMemo(() => {
    const totalCount = quotes.length;
    const totalAmountTtc = quotes.reduce((sum, q) => sum + q.totalTtc, 0);

    const sentQuotes = quotes.filter((q) => q.status === 'Envoyé');
    const sentAmountTtc = sentQuotes.reduce((sum, q) => sum + q.totalTtc, 0);

    const acceptedQuotes = quotes.filter((q) => q.status === 'Accepté');
    const acceptedAmountTtc = acceptedQuotes.reduce((sum, q) => sum + q.totalTtc, 0);

    const decidedQuotes = quotes.filter(
      (q) => q.status === 'Accepté' || q.status === 'Refusé' || q.status === 'Envoyé',
    );
    const conversionRate =
      decidedQuotes.length > 0 ? Math.round((acceptedQuotes.length / decidedQuotes.length) * 100) : 0;

    const draftQuotes = quotes.filter((q) => q.status === 'Brouillon');
    const draftAmountTtc = draftQuotes.reduce((sum, q) => sum + q.totalTtc, 0);

    return {
      totalCount,
      totalAmountTtc,
      sentCount: sentQuotes.length,
      sentAmountTtc,
      acceptedCount: acceptedQuotes.length,
      acceptedAmountTtc,
      conversionRate,
      draftCount: draftQuotes.length,
      draftAmountTtc,
    };
  }, [quotes]);

  // --- Filtered & sorted list ---
  const filteredQuotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = quotes.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (clientFilter !== 'all' && item.clientId !== clientFilter) return false;
      if (!q) return true;
      const clientName = clientMap.get(item.clientId)?.companyName ?? '';
      return (
        item.number.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        clientName.toLowerCase().includes(q)
      );
    });

    const statusOrder: Record<QuoteStatus, number> = {
      Envoyé: 0,
      Brouillon: 1,
      Accepté: 2,
      Expiré: 3,
      Refusé: 4,
    };

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'number_desc':
          return b.number.localeCompare(a.number);
        case 'total_desc':
          return b.totalTtc - a.totalTtc;
        case 'status':
          return statusOrder[a.status] - statusOrder[b.status] || b.issueDate.localeCompare(a.issueDate);
        case 'date_desc':
        default:
          return b.issueDate.localeCompare(a.issueDate) || b.number.localeCompare(a.number);
      }
    });
  }, [quotes, searchQuery, statusFilter, clientFilter, sortBy, clientMap]);

  const totalPages = Math.max(1, Math.ceil(filteredQuotes.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedQuotes = useMemo(
    () => filteredQuotes.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredQuotes, safePage],
  );

  // Live totals inside the builder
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

  const openNewQuote = () => {
    const issueDate = getTodayIso();
    setFormError(null);
    setDraft({
      editingId: null,
      number: generateNextQuoteNumber(quotes),
      title: '',
      clientId: clients[0]?.id ?? '',
      issueDate,
      validUntil: addDaysIso(issueDate, 30),
      status: 'Brouillon',
      items: [createEmptyLine()],
      globalDiscountPct: 0,
      vatRate: 20,
      paymentTerms: '30 % à la commande, solde à réception de facture.',
      notes: 'Devis valable 30 jours à compter de la date d’émission.',
    });
    scrollToEditor();
  };

  const openEditQuote = (quote: Quote) => {
    setPreviewId(null);
    setFormError(null);
    setDraft({
      editingId: quote.id,
      number: quote.number,
      title: quote.title,
      clientId: quote.clientId,
      issueDate: quote.issueDate,
      validUntil: quote.validUntil,
      status: quote.status,
      items: quote.items.map((item) => ({ ...item })),
      globalDiscountPct: quote.globalDiscountPct,
      vatRate: quote.vatRate,
      paymentTerms: quote.paymentTerms,
      notes: quote.notes,
    });
    scrollToEditor();
  };

  const handleDuplicate = (quote: Quote) => {
    const issueDate = getTodayIso();
    const res = addQuote({
      number: generateNextQuoteNumber(quotes),
      title: `${quote.title} (copie)`,
      clientId: quote.clientId,
      issueDate,
      validUntil: addDaysIso(issueDate, 30),
      status: 'Brouillon',
      items: quote.items.map((item) => ({ ...item, id: generateId('qli') })),
      globalDiscountPct: quote.globalDiscountPct,
      vatRate: quote.vatRate,
      paymentTerms: quote.paymentTerms,
      notes: quote.notes,
    });
    if (res.ok && res.quote) {
      setPreviewId(res.quote.id);
    } else if (!res.ok && res.error) {
      notify('error', 'Duplication impossible', res.error);
    }
  };

  const handleDelete = (quote: Quote) => {
    askConfirm({
      title: `Supprimer le devis ${quote.number} ?`,
      description: `Le devis « ${quote.title} » d'un montant de ${formatCurrencyExact(quote.totalTtc)} TTC sera définitivement retiré.`,
      confirmLabel: 'Supprimer',
      cancelLabel: 'Annuler',
      variant: 'danger',
      onConfirm: () => {
        if (previewId === quote.id) setPreviewId(null);
        if (draft?.editingId === quote.id) setDraft(null);
        deleteQuote(quote.id);
      },
    });
  };

  const handleExportPdf = (quote: Quote) => {
    try {
      exportQuoteToPdf({
        quote,
        client: clientMap.get(quote.clientId),
        company,
        dateFormat: preferences.dateFormat,
      });
      notify('success', 'PDF généré', `Le fichier ${quote.number.toLowerCase()}.pdf a été téléchargé.`);
    } catch {
      notify('error', 'Export PDF impossible', 'Une erreur est survenue lors de la génération du PDF.');
    }
  };

  const handleExportCsv = () => {
    if (filteredQuotes.length === 0) {
      notify('info', 'Aucune donnée', 'Aucun devis ne correspond aux filtres actuels.');
      return;
    }
    const headers = [
      'Numéro',
      'Objet',
      'Client',
      "Date d'émission",
      "Valable jusqu'au",
      'Statut',
      'Sous-total HT (€)',
      'Remise globale (%)',
      'Total HT net (€)',
      'TVA (%)',
      'Montant TVA (€)',
      'Total TTC (€)',
    ];
    const rows = filteredQuotes.map((q) => [
      q.number,
      q.title,
      clientMap.get(q.clientId)?.companyName ?? 'Client supprimé',
      q.issueDate,
      q.validUntil,
      q.status,
      q.subtotalHt.toFixed(2),
      q.globalDiscountPct,
      q.totalHt.toFixed(2),
      q.vatRate,
      q.vatAmount.toFixed(2),
      q.totalTtc.toFixed(2),
    ]);
    exportRowsToCsv(`expert-digital-devis-${todayIso}.csv`, headers, rows);
    notify('success', 'Export CSV prêt', `${filteredQuotes.length} devis exporté(s).`);
  };

  const handleApplyToClientContract = (quote: Quote) => {
    const client = clientMap.get(quote.clientId);
    if (!client) {
      notify('error', 'Client introuvable', 'Ce client a été supprimé de la base.');
      return;
    }
    askConfirm({
      title: 'Mettre à jour le contrat client ?',
      description: `Le montant du contrat de ${client.companyName} passera de ${formatCurrencyExact(client.contractAmount)} à ${formatCurrencyExact(quote.totalHt)} HT (devis ${quote.number}).`,
      confirmLabel: 'Appliquer',
      cancelLabel: 'Annuler',
      variant: 'primary',
      onConfirm: () => {
        const res = updateClient(client.id, {
          companyName: client.companyName,
          contactLastName: client.contactLastName,
          contactFirstName: client.contactFirstName,
          email: client.email,
          phone: client.phone,
          address: client.address,
          city: client.city,
          country: client.country,
          sector: client.sector,
          website: client.website,
          registrationDate: client.registrationDate,
          packIds: client.packIds,
          contractAmount: quote.totalHt,
          startDate: client.startDate,
          endDate: client.endDate,
          status: client.status,
          description: client.description,
        });
        if (!res.ok && res.error) {
          notify('error', 'Mise à jour impossible', res.error);
        }
      },
    });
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
      id: generateId('qli'),
      packId: pack.id,
      description: pack.name,
      details: pack.services.slice(0, 3).join(' · '),
      quantity: 1,
      unitPrice: pack.startingPrice,
      discountPct: 0,
    };
    setDraft((prev) => {
      if (!prev) return prev;
      // Replace the single untouched empty row if present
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
      title: draft.title,
      clientId: draft.clientId,
      issueDate: draft.issueDate,
      validUntil: draft.validUntil,
      status: draft.status,
      items: draft.items,
      globalDiscountPct: draft.globalDiscountPct,
      vatRate: draft.vatRate,
      paymentTerms: draft.paymentTerms,
      notes: draft.notes,
    };

    const result = draft.editingId
      ? updateQuote(draft.editingId, payload)
      : addQuote(payload);

    if (!result.ok) {
      setFormError(result.error ?? 'Veuillez vérifier les informations saisies.');
      return;
    }

    const saved = result.quote;
    setDraft(null);
    if (alsoExportPdf && saved) {
      handleExportPdf(saved);
    }
  };

  const handleQuickStatusChange = (quote: Quote, nextStatus: QuoteStatus) => {
    const res = updateQuote(quote.id, { status: nextStatus });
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
            Devis
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Créez des devis professionnels avec calcul automatique HT/TVA/TTC et export PDF.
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
            onClick={openNewQuote}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Nouveau devis
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total devis
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]">
              <FileText className="h-[18px] w-[18px]" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
            <AnimatedCounter value={kpis.totalCount} />
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            Cumul : {formatCurrencyExact(kpis.totalAmountTtc)} TTC
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              En attente (Envoyés)
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-[#0EA5E9] dark:bg-sky-500/10">
              <Send className="h-[18px] w-[18px]" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
            {formatCurrencyExact(kpis.sentAmountTtc)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {kpis.sentCount} devis en attente de réponse
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Devis acceptés
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10">
              <CheckCircle2 className="h-[18px] w-[18px]" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
            {formatCurrencyExact(kpis.acceptedAmountTtc)}
          </p>
          <p className="mt-1 text-xs text-[#10B981] font-medium tabular-nums">
            {kpis.acceptedCount} accepté(s) · Taux : {kpis.conversionRate} %
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Brouillons
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <Clock className="h-[18px] w-[18px]" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[#111827] tabular-nums dark:text-white">
            <AnimatedCounter value={kpis.draftCount} />
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            Valeur : {formatCurrencyExact(kpis.draftAmountTtc)} TTC
          </p>
        </div>
      </div>

      {/* Interactive Quote Builder / Editor */}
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
                  {draft.editingId ? `Modifier le devis ${draft.number}` : 'Nouveau devis professionnel'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Les sous-totaux, remises, TVA et total TTC sont recalculés en temps réel.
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
                <span>Ajoutez d&apos;abord un client pour pouvoir émettre un devis.</span>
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

            {/* Metadata grid */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className={labelClass}>Numéro de devis *</label>
                <input
                  type="text"
                  value={draft.number}
                  onChange={(e) => setDraft({ ...draft, number: e.target.value })}
                  placeholder="DEV-2026-004"
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className={labelClass}>Client destinataire *</label>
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
                <label className={labelClass}>Objet du devis *</label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="Ex. Refonte e-commerce & campagne SEO"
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
                <label className={labelClass}>Valable jusqu&apos;au *</label>
                <input
                  type="date"
                  value={draft.validUntil}
                  onChange={(e) => setDraft({ ...draft, validUntil: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Statut</label>
                <select
                  value={draft.status}
                  onChange={(e) =>
                    setDraft({ ...draft, status: e.target.value as QuoteStatus })
                  }
                  className={inputClass}
                >
                  {QUOTE_STATUSES.map((st) => (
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
                            placeholder="Détails optionnels (livrables, durée, options...)"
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
                  <label className={labelClass}>Conditions de règlement</label>
                  <input
                    type="text"
                    value={draft.paymentTerms}
                    onChange={(e) => setDraft({ ...draft, paymentTerms: e.target.value })}
                    placeholder="Ex. 30 % à la commande, solde à 30 jours fin de mois."
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Notes &amp; mentions complémentaires</label>
                  <textarea
                    rows={3}
                    value={draft.notes}
                    onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                    placeholder="Précisions sur les délais, hébergement, livrables ou conditions particulières..."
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
                  <div className="mt-2 flex items-center justify-between rounded-xl bg-[#2563EB] px-4 py-3 text-white shadow-sm">
                    <span className="text-sm font-semibold">Total TTC</span>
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
                Enregistrer le devis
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

      {/* Filters & Quotes Table */}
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
              placeholder="Rechercher par numéro, objet ou client..."
              className={`${inputClass} pl-9`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | QuoteStatus);
                setCurrentPage(1);
              }}
              aria-label="Filtrer par statut"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
            >
              <option value="all">Tous les statuts</option>
              {QUOTE_STATUSES.map((st) => (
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
              aria-label="Trier les devis"
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
            >
              <option value="date_desc">Plus récents</option>
              <option value="number_desc">Numéro décroissant</option>
              <option value="total_desc">Montant TTC décroissant</option>
              <option value="status">Par statut</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          {paginatedQuotes.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <FileText className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="mt-3 text-sm font-semibold text-[#111827] dark:text-white">
                Aucun devis trouvé
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {quotes.length === 0
                  ? 'Créez votre premier devis professionnel en quelques clics.'
                  : 'Modifiez vos filtres ou votre recherche.'}
              </p>
              {quotes.length === 0 && (
                <button
                  type="button"
                  onClick={openNewQuote}
                  className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Créer un devis
                </button>
              )}
            </div>
          ) : (
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Numéro</th>
                  <th className="px-4 py-3">Objet</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Émission</th>
                  <th className="px-4 py-3">Validité</th>
                  <th className="px-4 py-3 text-right">Total HT</th>
                  <th className="px-4 py-3 text-right">Total TTC</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedQuotes.map((quote) => {
                  const client = clientMap.get(quote.clientId);
                  const statusMeta = getStatusMeta(quote.status);
                  const isOverdue = quote.status === 'Envoyé' && quote.validUntil < todayIso;

                  return (
                    <tr
                      key={quote.id}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPreviewId(quote.id)}
                          className="font-mono text-xs font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                        >
                          {quote.number}
                        </button>
                      </td>
                      <td className="px-4 py-3.5 max-w-[260px]">
                        <button
                          type="button"
                          onClick={() => setPreviewId(quote.id)}
                          className="truncate block w-full text-left font-medium text-[#111827] hover:text-[#2563EB] dark:text-white dark:hover:text-[#60A5FA]"
                          title={quote.title}
                        >
                          {quote.title}
                        </button>
                        <p className="text-xs text-slate-400 tabular-nums">
                          {quote.items.length} ligne{quote.items.length > 1 ? 's' : ''} · TVA{' '}
                          {quote.vatRate} %
                        </p>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {client ? client.companyName : 'Client supprimé'}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {formatDate(quote.issueDate, preferences.dateFormat)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-xs tabular-nums">
                        <span
                          className={
                            isOverdue
                              ? 'font-semibold text-[#EF4444]'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {formatDate(quote.validUntil, preferences.dateFormat)}
                        </span>
                        {isOverdue && (
                          <span className="ml-1.5 text-[11px] font-medium text-[#EF4444]">
                            (échue)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-300">
                        {formatCurrencyExact(quote.totalHt)}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap font-semibold text-[#111827] tabular-nums dark:text-white">
                        {formatCurrencyExact(quote.totalTtc)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${statusMeta.bgClass} ${statusMeta.textClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                          {quote.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewId(quote.id)}
                            title="Aperçu"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportPdf(quote)}
                            title="Exporter en PDF"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#2563EB] transition-colors hover:bg-blue-50 dark:text-[#60A5FA] dark:hover:bg-blue-500/10"
                          >
                            <FileDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(quote)}
                            title="Dupliquer"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditQuote(quote)}
                            title="Modifier"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(quote)}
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

        {filteredQuotes.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="tabular-nums">
              Affichage {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredQuotes.length)} sur {filteredQuotes.length}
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

      {/* Quote Preview Modal */}
      <Modal
        open={Boolean(previewQuote)}
        onClose={() => setPreviewId(null)}
        title={previewQuote ? `Aperçu du devis ${previewQuote.number}` : 'Aperçu du devis'}
        subtitle={previewQuote?.title}
        maxWidthClass="max-w-4xl"
      >
        {previewQuote && (() => {
          const client = clientMap.get(previewQuote.clientId);
          return (
            <div className="space-y-5">
              {/* Action bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Statut :
                  </span>
                  <select
                    value={previewQuote.status}
                    onChange={(e) =>
                      handleQuickStatusChange(previewQuote, e.target.value as QuoteStatus)
                    }
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {QUOTE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {previewQuote.status === 'Accepté' && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = convertQuoteToInvoice(previewQuote.id);
                        if (res.ok && res.invoice) {
                          setPreviewId(null);
                          navigateToItem('invoices', res.invoice.id);
                        } else if (res.error) {
                          notify('error', 'Conversion impossible', res.error);
                        }
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#111827] px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      Convertir en facture
                    </button>
                  )}
                  {previewQuote.status === 'Accepté' && client && (
                    <button
                      type="button"
                      onClick={() => handleApplyToClientContract(previewQuote)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#10B981] px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-600"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Appliquer au contrat client
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleExportPdf(previewQuote)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Exporter PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicate(previewQuote)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Dupliquer
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditQuote(previewQuote)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Modifier
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(previewQuote)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-medium text-[#EF4444] hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Supprimer
                  </button>
                </div>
              </div>

              {/* A4-inspired document preview */}
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-[#111827] shadow-sm dark:border-slate-700">
                {/* Dark navy banner matching PDF */}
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
                    <p className="text-2xl font-bold tracking-tight text-[#60A5FA]">DEVIS</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold">
                      N° {previewQuote.number}
                    </p>
                    <p className="mt-1 text-xs text-slate-300 tabular-nums">
                      Émis le : {formatDate(previewQuote.issueDate, preferences.dateFormat)}
                    </p>
                    <p className="text-xs text-slate-300 tabular-nums">
                      Valable jusqu&apos;au : {formatDate(previewQuote.validUntil, preferences.dateFormat)}
                    </p>
                  </div>
                </div>

                <div className="space-y-5 p-6">
                  {/* Émetteur / Destinataire */}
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
                        DESTINATAIRE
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
                      Objet : {previewQuote.title}
                    </p>
                    <p className="text-xs font-semibold text-[#2563EB]">
                      Statut : {previewQuote.status}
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
                        {previewQuote.items.map((item, idx) => (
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
                        <p className="text-xs font-bold text-[#111827]">Conditions de règlement</p>
                        <p className="mt-1 text-xs text-slate-600">
                          {previewQuote.paymentTerms ||
                            '30 % à la commande, solde à réception de facture.'}
                        </p>
                      </div>
                      {previewQuote.notes && (
                        <div>
                          <p className="text-xs font-bold text-[#111827]">Notes &amp; mentions</p>
                          <p className="mt-1 whitespace-pre-line text-xs text-slate-600">
                            {previewQuote.notes}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 sm:col-span-5">
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>Sous-total HT</span>
                        <span className="font-semibold text-[#111827] tabular-nums">
                          {formatCurrencyExact(previewQuote.subtotalHt)}
                        </span>
                      </div>
                      {previewQuote.globalDiscountPct > 0 && (
                        <>
                          <div className="flex items-center justify-between text-xs text-slate-600">
                            <span>Remise globale ({previewQuote.globalDiscountPct} %)</span>
                            <span className="font-semibold text-[#EF4444] tabular-nums">
                              - {formatCurrencyExact(previewQuote.globalDiscountAmount)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs text-slate-700">
                            <span className="font-medium">Total HT net</span>
                            <span className="font-semibold tabular-nums">
                              {formatCurrencyExact(previewQuote.totalHt)}
                            </span>
                          </div>
                        </>
                      )}
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>TVA ({previewQuote.vatRate} %)</span>
                        <span className="font-semibold text-[#111827] tabular-nums">
                          {formatCurrencyExact(previewQuote.vatAmount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl bg-[#2563EB] px-4 py-2.5 text-white">
                        <span className="text-sm font-bold">Total TTC</span>
                        <span className="text-base font-bold tabular-nums">
                          {formatCurrencyExact(previewQuote.totalTtc)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Signature block */}
                  <div className="flex justify-end pt-2">
                    <div className="w-full max-w-[260px] rounded-xl border border-slate-300 bg-slate-50 p-3.5">
                      <p className="text-xs font-bold text-[#111827]">Bon pour accord</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Date, signature et cachet du client :
                      </p>
                      <div className="h-12" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};
