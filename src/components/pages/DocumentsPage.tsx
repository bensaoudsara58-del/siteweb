import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Paperclip,
  PencilLine,
  Plus,
  Receipt,
  Search,
  Star,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { DocumentFolder, Invoice, Quote, StoredDocument } from '../../types/index.ts';
import {
  ACCEPTED_EXTENSIONS,
  DOCUMENT_FOLDERS,
  MAX_FILE_SIZE_BYTES,
  formatFileSize,
  getDocumentBlob,
  getFileKind,
  isPreviewableKind,
  saveDocumentBlob,
  triggerBlobDownload,
  validateUploadFile,
} from '../../utils/documentStorage.ts';
import { exportRowsToCsv, formatDate } from '../../utils/format.ts';
import { exportInvoiceToPdf } from '../../utils/invoices.ts';
import { getInvoicePaidAmount, getInvoiceRemainingAmount } from '../../utils/payments.ts';
import { exportQuoteToPdf, formatCurrencyExact } from '../../utils/quotes.ts';
import { Modal } from '../ui/Modal.tsx';

type FolderFilter = 'all' | 'starred' | DocumentFolder;
type SourceFilter = 'all' | 'uploaded' | 'synced';
type ViewMode = 'grid' | 'list';
type SortMode = 'date_desc' | 'name_asc' | 'size_desc';

interface UnifiedDocItem {
  key: string;
  source: 'uploaded' | 'quote' | 'invoice';
  name: string;
  folder: DocumentFolder;
  clientId?: string;
  clientName: string;
  reference: string;
  tags: string[];
  notes: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  hasBinaryBlob: boolean;
  starred: boolean;
  date: string;
  statusLabel?: string;
  amountLabel?: string;
  rawDoc?: StoredDocument;
  rawQuote?: Quote;
  rawInvoice?: Invoice;
}

const FOLDER_META: Record<
  DocumentFolder,
  { accent: string; bg: string; desc: string }
> = {
  Contrats: {
    accent: 'text-[#2563EB] dark:text-[#60A5FA]',
    bg: 'bg-blue-50 dark:bg-blue-500/10',
    desc: 'Contrats signés & avenants',
  },
  Devis: {
    accent: 'text-sky-600 dark:text-sky-400',
    bg: 'bg-sky-50 dark:bg-sky-500/10',
    desc: 'Devis générés & paraphés',
  },
  Factures: {
    accent: 'text-[#10B981]',
    bg: 'bg-emerald-50 dark:bg-emerald-500/10',
    desc: 'Factures clients & reçus',
  },
  'Fichiers clients': {
    accent: 'text-amber-600 dark:text-amber-400',
    bg: 'bg-amber-50 dark:bg-amber-500/10',
    desc: 'Briefs, chartes, audits & médias',
  },
  Autres: {
    accent: 'text-slate-600 dark:text-slate-300',
    bg: 'bg-slate-100 dark:bg-slate-800',
    desc: 'Documents internes divers',
  },
};

function renderFileIcon(mimeType: string, fileName: string, sizeClass = 'h-5 w-5') {
  const kind = getFileKind(mimeType, fileName);
  switch (kind) {
    case 'pdf':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-[#EF4444] dark:bg-red-500/10">
          <FileText className={sizeClass} />
        </div>
      );
    case 'image':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10">
          <ImageIcon className={sizeClass} />
        </div>
      );
    case 'sheet':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:text-teal-400">
          <FileSpreadsheet className={sizeClass} />
        </div>
      );
    case 'doc':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]">
          <FileText className={sizeClass} />
        </div>
      );
    case 'archive':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
          <FileArchive className={sizeClass} />
        </div>
      );
    case 'text':
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          <FileCode2 className={sizeClass} />
        </div>
      );
    default:
      return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          <Paperclip className={sizeClass} />
        </div>
      );
  }
}

function guessFolderFromName(name: string): DocumentFolder {
  const lower = name.toLowerCase();
  if (lower.includes('contrat') || lower.includes('avenant') || lower.includes('nda')) {
    return 'Contrats';
  }
  if (lower.includes('devis') || lower.includes('dev-')) return 'Devis';
  if (lower.includes('facture') || lower.includes('fac-') || lower.includes('recu')) {
    return 'Factures';
  }
  return 'Fichiers clients';
}

export const DocumentsPage: React.FC = () => {
  const {
    documents,
    quotes,
    invoices,
    payments,
    clients,
    company,
    preferences,
    addDocument,
    updateDocument,
    toggleDocumentStar,
    deleteDocument,
    askConfirm,
    notify,
    focusTarget,
    clearFocusTarget,
    navigateToItem,
  } = useStore();

  const [folderFilter, setFolderFilter] = useState<FolderFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortBy, setSortBy] = useState<SortMode>('date_desc');
  const [isDraggingPage, setIsDraggingPage] = useState(false);

  // Upload / edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<StoredDocument | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [formName, setFormName] = useState('');
  const [formFolder, setFormFolder] = useState<DocumentFolder>('Contrats');
  const [formClientId, setFormClientId] = useState('');
  const [formReference, setFormReference] = useState('');
  const [formTags, setFormTags] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const modalFileInputRef = useRef<HTMLInputElement>(null);

  // Preview modal
  const [previewItem, setPreviewItem] = useState<UnifiedDocItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const clientMap = useMemo(() => {
    const map = new Map<string, (typeof clients)[number]>();
    clients.forEach((c) => map.set(c.id, c));
    return map;
  }, [clients]);

  // Focus navigation from Topbar search
  useEffect(() => {
    if (focusTarget?.page === 'documents') {
      const target = documents.find((d) => d.id === focusTarget.id);
      if (target) {
        setFolderFilter('all');
        setSearchQuery(target.name);
      }
      clearFocusTarget();
    }
  }, [focusTarget, documents, clearFocusTarget]);

  // Load preview blob when opening PreviewModal and revoke URL on close
  useEffect(() => {
    let activeUrl: string | null = null;
    let cancelled = false;

    const load = async () => {
      setPreviewText(null);
      setPreviewUrl(null);
      if (!previewItem || previewItem.source !== 'uploaded' || !previewItem.rawDoc?.hasBinaryBlob) {
        return;
      }
      setPreviewLoading(true);
      const blob = await getDocumentBlob(previewItem.rawDoc.id);
      if (cancelled) return;
      if (!blob) {
        setPreviewLoading(false);
        return;
      }
      const kind = getFileKind(previewItem.mimeType, previewItem.fileName);
      if (kind === 'text') {
        try {
          const text = await blob.text();
          if (!cancelled) setPreviewText(text.slice(0, 60000));
        } catch {
          if (!cancelled) setPreviewText(null);
        }
      } else if (isPreviewableKind(kind)) {
        activeUrl = URL.createObjectURL(blob);
        setPreviewUrl(activeUrl);
      }
      setPreviewLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [previewItem]);

  // Unified items = uploaded StoredDocuments + auto-synced Quotes & Invoices
  const allItems = useMemo<UnifiedDocItem[]>(() => {
    const uploadedItems: UnifiedDocItem[] = documents.map((d) => ({
      key: `doc_${d.id}`,
      source: 'uploaded',
      name: d.name,
      folder: d.folder,
      clientId: d.clientId,
      clientName: d.clientId ? clientMap.get(d.clientId)?.companyName ?? 'Client supprimé' : 'Interne / Agence',
      reference: d.reference,
      tags: d.tags,
      notes: d.notes,
      fileName: d.fileName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      hasBinaryBlob: d.hasBinaryBlob,
      starred: d.starred,
      date: d.updatedAt.slice(0, 10),
      rawDoc: d,
    }));

    const syncedQuotes: UnifiedDocItem[] = quotes.map((q) => ({
      key: `quo_${q.id}`,
      source: 'quote',
      name: `Devis ${q.number} — ${q.title}`,
      folder: 'Devis',
      clientId: q.clientId,
      clientName: clientMap.get(q.clientId)?.companyName ?? 'Client supprimé',
      reference: q.number,
      tags: ['Devis', q.status],
      notes: q.notes,
      fileName: `${q.number.toLowerCase()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 0,
      hasBinaryBlob: false,
      starred: false,
      date: q.issueDate,
      statusLabel: q.status,
      amountLabel: formatCurrencyExact(q.totalTtc),
      rawQuote: q,
    }));

    const syncedInvoices: UnifiedDocItem[] = invoices.map((inv) => ({
      key: `inv_${inv.id}`,
      source: 'invoice',
      name: `Facture ${inv.number} — ${inv.title}`,
      folder: 'Factures',
      clientId: inv.clientId,
      clientName: clientMap.get(inv.clientId)?.companyName ?? 'Client supprimé',
      reference: inv.number,
      tags: ['Facture', inv.status],
      notes: inv.notes,
      fileName: `${inv.number.toLowerCase()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 0,
      hasBinaryBlob: false,
      starred: false,
      date: inv.issueDate,
      statusLabel: inv.status,
      amountLabel: formatCurrencyExact(inv.totalTtc),
      rawInvoice: inv,
    }));

    return [...uploadedItems, ...syncedQuotes, ...syncedInvoices];
  }, [documents, quotes, invoices, clientMap]);

  // Folder counts & storage metrics
  const stats = useMemo(() => {
    const counts: Record<DocumentFolder, number> = {
      Contrats: 0,
      Devis: 0,
      Factures: 0,
      'Fichiers clients': 0,
      Autres: 0,
    };
    allItems.forEach((item) => {
      counts[item.folder] += 1;
    });
    const totalBytes = documents.reduce((s, d) => s + (d.hasBinaryBlob ? d.sizeBytes : 0), 0);
    const catalogBytes = documents.reduce((s, d) => s + d.sizeBytes, 0);
    const starredCount = documents.filter((d) => d.starred).length;
    return {
      counts,
      totalCount: allItems.length,
      uploadedCount: documents.length,
      syncedCount: quotes.length + invoices.length,
      starredCount,
      totalBytes,
      catalogBytes,
    };
  }, [allItems, documents, quotes.length, invoices.length]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allItems.filter((item) => {
      if (folderFilter === 'starred' && !item.starred) return false;
      if (folderFilter !== 'all' && folderFilter !== 'starred' && item.folder !== folderFilter) {
        return false;
      }
      if (sourceFilter === 'uploaded' && item.source !== 'uploaded') return false;
      if (sourceFilter === 'synced' && item.source === 'uploaded') return false;
      if (clientFilter !== 'all' && item.clientId !== clientFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        item.clientName.toLowerCase().includes(q) ||
        item.reference.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        item.notes.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'name_asc':
          return a.name.localeCompare(b.name, 'fr');
        case 'size_desc':
          return b.sizeBytes - a.sizeBytes;
        case 'date_desc':
        default:
          return b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'fr');
      }
    });
  }, [allItems, folderFilter, sourceFilter, clientFilter, searchQuery, sortBy]);

  // Modal openers
  const openUploadModal = (initialFile?: File, presetFolder?: DocumentFolder) => {
    setEditingDoc(null);
    setFormError(null);
    if (initialFile) {
      const err = validateUploadFile(initialFile);
      if (err) {
        notify('error', 'Fichier refusé', err);
        return;
      }
      setSelectedFile(initialFile);
      const baseName = initialFile.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      setFormName(baseName);
      setFormFolder(presetFolder ?? guessFolderFromName(initialFile.name));
    } else {
      setSelectedFile(null);
      setFormName('');
      setFormFolder(
        presetFolder ??
          (folderFilter !== 'all' && folderFilter !== 'starred' ? folderFilter : 'Contrats'),
      );
    }
    setFormClientId(clientFilter !== 'all' ? clientFilter : '');
    setFormReference('');
    setFormTags('');
    setFormNotes('');
    setModalOpen(true);
  };

  const openEditModal = (doc: StoredDocument) => {
    setEditingDoc(doc);
    setSelectedFile(null);
    setFormName(doc.name);
    setFormFolder(doc.folder);
    setFormClientId(doc.clientId ?? '');
    setFormReference(doc.reference);
    setFormTags(doc.tags.join(', '));
    setFormNotes(doc.notes);
    setFormError(null);
    setModalOpen(true);
  };

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    const err = validateUploadFile(file);
    if (err) {
      setFormError(err);
      return;
    }
    setFormError(null);
    setSelectedFile(file);
    if (!formName.trim()) {
      setFormName(file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
    }
    if (!editingDoc) {
      setFormFolder(guessFolderFromName(file.name));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formName.trim()) {
      setFormError('Le nom du document est obligatoire.');
      return;
    }
    if (!editingDoc && !selectedFile) {
      setFormError('Veuillez sélectionner un fichier à importer.');
      return;
    }

    setSaving(true);
    try {
      const parsedTags = formTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      if (editingDoc) {
        let nextFileMeta = {
          fileName: editingDoc.fileName,
          mimeType: editingDoc.mimeType,
          sizeBytes: editingDoc.sizeBytes,
          hasBinaryBlob: editingDoc.hasBinaryBlob,
        };
        if (selectedFile) {
          await saveDocumentBlob(editingDoc.id, selectedFile);
          nextFileMeta = {
            fileName: selectedFile.name,
            mimeType: selectedFile.type || 'application/octet-stream',
            sizeBytes: selectedFile.size,
            hasBinaryBlob: true,
          };
        }
        const res = updateDocument(editingDoc.id, {
          name: formName,
          folder: formFolder,
          clientId: formClientId || undefined,
          reference: formReference,
          tags: parsedTags,
          notes: formNotes,
          ...nextFileMeta,
        });
        if (!res.ok) {
          setFormError(res.error ?? 'Erreur lors de la mise à jour.');
          return;
        }
      } else if (selectedFile) {
        const res = addDocument({
          name: formName,
          folder: formFolder,
          clientId: formClientId || undefined,
          reference: formReference,
          tags: parsedTags,
          notes: formNotes,
          fileName: selectedFile.name,
          mimeType: selectedFile.type || 'application/octet-stream',
          sizeBytes: selectedFile.size,
          hasBinaryBlob: true,
          starred: false,
        });
        if (!res.ok || !res.document) {
          setFormError(res.error ?? "Impossible d'enregistrer le document.");
          return;
        }
        await saveDocumentBlob(res.document.id, selectedFile);
      }

      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Une erreur est survenue lors de la sauvegarde du fichier.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = async (item: UnifiedDocItem) => {
    if (item.source === 'quote' && item.rawQuote) {
      exportQuoteToPdf({
        quote: item.rawQuote,
        client: clientMap.get(item.rawQuote.clientId),
        company,
        dateFormat: preferences.dateFormat,
      });
      notify('success', 'Devis PDF téléchargé', `${item.rawQuote.number}.pdf`);
      return;
    }
    if (item.source === 'invoice' && item.rawInvoice) {
      const paid = getInvoicePaidAmount(item.rawInvoice.id, payments);
      const remaining = getInvoiceRemainingAmount(item.rawInvoice, payments);
      exportInvoiceToPdf({
        invoice: item.rawInvoice,
        client: clientMap.get(item.rawInvoice.clientId),
        company,
        dateFormat: preferences.dateFormat,
        paidAmount: paid,
        remainingAmount: remaining,
      });
      notify('success', 'Facture PDF téléchargée', `${item.rawInvoice.number}.pdf`);
      return;
    }
    if (item.rawDoc) {
      if (!item.rawDoc.hasBinaryBlob) {
        notify(
          'info',
          'Fichier exemple',
          'Ouvrez « Modifier » pour rattacher le fichier réel (PDF, image, Word, Excel…) à cette fiche.',
        );
        return;
      }
      const blob = await getDocumentBlob(item.rawDoc.id);
      if (!blob) {
        notify('error', 'Fichier introuvable', 'Le contenu binaire n’est plus présent dans ce navigateur.');
        return;
      }
      triggerBlobDownload(blob, item.rawDoc.fileName);
    }
  };

  const handleDelete = (doc: StoredDocument) => {
    askConfirm({
      title: 'Supprimer ce document ?',
      description: `« ${doc.name} » (${doc.fileName}) sera définitivement supprimé de l'espace de stockage.`,
      confirmLabel: 'Supprimer',
      variant: 'danger',
      onConfirm: () => {
        if (previewItem?.rawDoc?.id === doc.id) setPreviewItem(null);
        deleteDocument(doc.id);
      },
    });
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      `documents-expert-digital-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Nom', 'Dossier', 'Source', 'Client', 'Référence', 'Fichier', 'Taille', 'Date', 'Tags'],
      filteredItems.map((item) => [
        item.name,
        item.folder,
        item.source === 'uploaded'
          ? 'Fichier importé'
          : item.source === 'quote'
            ? 'Devis synchronisé'
            : 'Facture synchronisée',
        item.clientName,
        item.reference,
        item.fileName,
        item.sizeBytes > 0 ? formatFileSize(item.sizeBytes) : 'PDF généré',
        formatDate(item.date, preferences.dateFormat),
        item.tags.join(', '),
      ]),
    );
    notify('success', 'Index CSV exporté', `${filteredItems.length} documents listés.`);
  };

  // Drag & Drop handlers on container
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingPage(true);
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDraggingPage(false);
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingPage(false);
    const file = e.dataTransfer.files?.[0];
    if (file) openUploadModal(file);
  };

  const storageQuotaBytes = 100 * 1024 * 1024; // 100 Mo indicative local browser quota
  const storagePct = Math.min(100, (stats.totalBytes / storageQuotaBytes) * 100);

  return (
    <div
      className="relative space-y-6"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {/* Hidden quick picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_EXTENSIONS.join(',')}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) openUploadModal(f);
        }}
      />

      {/* Full-page drag overlay */}
      {isDraggingPage && (
        <div className="pointer-events-none fixed inset-4 z-50 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[#2563EB] bg-blue-50/90 backdrop-blur-sm dark:bg-[#111827]/90">
          <UploadCloud className="h-14 w-14 text-[#2563EB]" />
          <p className="mt-3 text-lg font-bold text-[#111827] dark:text-white">
            Déposez votre fichier pour l’importer
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            PDF, image, Word, Excel, CSV, TXT ou ZIP (max. 15 Mo)
          </p>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Documents & Stockage
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Centralisez vos contrats, devis, factures et fichiers clients avec stockage local persistant.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4 text-slate-400" />
            Exporter CSV
          </button>

          <button
            type="button"
            onClick={() => openUploadModal()}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            <UploadCloud className="h-4 w-4" />
            Importer un fichier
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total documents
              </p>
              <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
                {stats.totalCount}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]">
              <FolderOpen className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            {stats.uploadedCount} importé{stats.uploadedCount > 1 ? 's' : ''} · {stats.syncedCount} synchronisé{stats.syncedCount > 1 ? 's' : ''}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Contrats classés
              </p>
              <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
                {stats.counts.Contrats}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
              <FileText className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            {stats.counts['Fichiers clients']} fichier{stats.counts['Fichiers clients'] > 1 ? 's' : ''} clients associé{stats.counts['Fichiers clients'] > 1 ? 's' : ''}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Devis & Factures
              </p>
              <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
                {stats.counts.Devis + stats.counts.Factures}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10">
              <Receipt className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            {stats.counts.Devis} devis · {stats.counts.Factures} facture{stats.counts.Factures > 1 ? 's' : ''}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Espace utilisé
              </p>
              <p className="mt-2 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
                {formatFileSize(stats.totalBytes)}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-[#111827] dark:bg-slate-800 dark:text-[#60A5FA]">
              <HardDrive className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
                style={{ width: `${Math.max(stats.totalBytes > 0 ? 3 : 0, storagePct)}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Stockage local persistant · max 15 Mo / fichier
            </p>
          </div>
        </div>
      </div>

      {/* Folder Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
        <button
          type="button"
          onClick={() => setFolderFilter('all')}
          className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
            folderFilter === 'all'
              ? 'border-[#2563EB] bg-blue-50/70 shadow-sm dark:border-[#60A5FA] dark:bg-blue-500/10'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-slate-700'
          }`}
        >
          <FolderOpen className="h-5 w-5 text-[#2563EB] dark:text-[#60A5FA]" />
          <p className="mt-2.5 text-xs font-semibold text-[#111827] dark:text-white">Tous</p>
          <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {stats.totalCount} fichier{stats.totalCount > 1 ? 's' : ''}
          </p>
        </button>

        {DOCUMENT_FOLDERS.map((folder) => {
          const meta = FOLDER_META[folder];
          const active = folderFilter === folder;
          const count = stats.counts[folder];
          return (
            <button
              key={folder}
              type="button"
              onClick={() => setFolderFilter(folder)}
              className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
                active
                  ? 'border-[#2563EB] bg-blue-50/70 shadow-sm dark:border-[#60A5FA] dark:bg-blue-500/10'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-slate-700'
              }`}
            >
              <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${meta.bg} ${meta.accent}`}>
                <Folder className="h-4 w-4" />
              </div>
              <p className="mt-2 text-xs font-semibold text-[#111827] dark:text-white truncate w-full">
                {folder}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {count} élément{count > 1 ? 's' : ''}
              </p>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setFolderFilter('starred')}
          className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
            folderFilter === 'starred'
              ? 'border-amber-500 bg-amber-50/70 shadow-sm dark:border-amber-400 dark:bg-amber-500/10'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-slate-700'
          }`}
        >
          <Star className="h-5 w-5 text-amber-500" />
          <p className="mt-2.5 text-xs font-semibold text-[#111827] dark:text-white">Favoris</p>
          <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {stats.starredCount} épinglé{stats.starredCount > 1 ? 's' : ''}
          </p>
        </button>
      </div>

      {/* Drop Zone Banner */}
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-200 bg-white/70 px-4 py-5 text-center transition-colors hover:border-[#2563EB] hover:bg-blue-50/30 dark:border-slate-700 dark:bg-[#111827]/60 dark:hover:border-[#60A5FA] dark:hover:bg-blue-500/5"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-[#111827] dark:text-white">
          <UploadCloud className="h-5 w-5 text-[#2563EB] dark:text-[#60A5FA]" />
          Glissez-déposez un fichier ici ou cliquez pour parcourir
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Contrats signés, devis, factures, chartes graphiques, audits… (PDF, images, Office, CSV, ZIP · max. 15 Mo)
        </p>
      </button>

      {/* Toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un document, client, référence ou tag..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-[#F3F4F6]/60 pl-9 pr-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:focus:border-[#60A5FA]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="h-10 max-w-[190px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="all">Tous les clients</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="all">Toutes sources</option>
              <option value="uploaded">Fichiers importés</option>
              <option value="synced">Devis & Factures auto</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="date_desc">Plus récents</option>
              <option value="name_asc">Nom (A–Z)</option>
              <option value="size_desc">Taille décroissante</option>
            </select>

            <div className="inline-flex rounded-xl border border-slate-200 p-1 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Vue grille"
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="Vue liste"
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  viewMode === 'list'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Results */}
      {filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <FolderOpen className="h-11 w-11 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-base font-semibold text-[#111827] dark:text-white">
            Aucun document dans cette sélection
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Importez un fichier ou modifiez vos filtres pour afficher vos documents.
          </p>
          <button
            type="button"
            onClick={() => openUploadModal()}
            className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Importer un fichier
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => {
            const meta = FOLDER_META[item.folder];
            return (
              <div
                key={item.key}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:border-blue-200 hover:shadow-md dark:border-slate-800 dark:bg-[#111827] dark:hover:border-slate-700"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    {renderFileIcon(item.mimeType, item.fileName)}
                    <div className="flex items-center gap-1">
                      {item.source === 'uploaded' && item.rawDoc ? (
                        <button
                          type="button"
                          onClick={() => toggleDocumentStar(item.rawDoc!.id)}
                          aria-label="Favori"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              item.starred ? 'fill-amber-400 text-amber-400' : ''
                            }`}
                          />
                        </button>
                      ) : (
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]">
                          Auto
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="mt-3 line-clamp-2 text-sm font-semibold text-[#111827] dark:text-white">
                    {item.name}
                  </h3>
                  <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                    {item.clientName}
                    {item.reference ? ` · ${item.reference}` : ''}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${meta.bg} ${meta.accent}`}
                    >
                      {item.folder}
                    </span>
                    {item.tags.slice(0, 2).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {tag}
                      </span>
                    ))}
                    {item.amountLabel && (
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#10B981] tabular-nums dark:bg-emerald-500/10">
                        {item.amountLabel}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="min-w-0 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    <p className="truncate">
                      {formatDate(item.date, preferences.dateFormat)}
                      {item.sizeBytes > 0 ? ` · ${formatFileSize(item.sizeBytes)}` : ' · PDF auto'}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {item.source === 'uploaded' && item.rawDoc ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          title="Aperçu"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#2563EB] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-[#60A5FA]"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownload(item)}
                          title="Télécharger"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#10B981] dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(item.rawDoc!)}
                          title="Modifier"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#111827] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          <PencilLine className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item.rawDoc!)}
                          title="Supprimer"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-[#EF4444] dark:text-slate-400 dark:hover:bg-red-500/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDownload(item)}
                          title="Télécharger PDF"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#10B981] dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            navigateToItem(
                              item.source === 'quote' ? 'quotes' : 'invoices',
                              item.source === 'quote' ? item.rawQuote!.id : item.rawInvoice!.id,
                            )
                          }
                          title={item.source === 'quote' ? 'Ouvrir dans Devis' : 'Ouvrir dans Facturation'}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#2563EB] dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#111827]">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">Dossier</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Taille</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredItems.map((item) => {
                  const meta = FOLDER_META[item.folder];
                  return (
                    <tr
                      key={item.key}
                      className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {renderFileIcon(item.mimeType, item.fileName, 'h-4 w-4')}
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#111827] dark:text-white max-w-[300px]">
                              {item.name}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {item.fileName}
                              {item.reference ? ` · ${item.reference}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${meta.bg} ${meta.accent}`}
                        >
                          {item.folder}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap dark:text-slate-300">
                        {item.clientName}
                      </td>
                      <td className="px-4 py-3 text-slate-500 tabular-nums whitespace-nowrap dark:text-slate-400">
                        {formatDate(item.date, preferences.dateFormat)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500 tabular-nums whitespace-nowrap dark:text-slate-400">
                        {item.sizeBytes > 0 ? formatFileSize(item.sizeBytes) : item.amountLabel ?? 'PDF auto'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {item.source === 'uploaded' && item.rawDoc ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setPreviewItem(item)}
                                title="Aperçu"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#2563EB] dark:hover:bg-slate-800"
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDownload(item)}
                                title="Télécharger"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#10B981] dark:hover:bg-slate-800"
                              >
                                <Download className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(item.rawDoc!)}
                                title="Modifier"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#111827] dark:hover:bg-slate-800"
                              >
                                <PencilLine className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item.rawDoc!)}
                                title="Supprimer"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-[#EF4444] dark:hover:bg-red-500/10"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleDownload(item)}
                                title="Télécharger PDF"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#10B981] dark:hover:bg-slate-800"
                              >
                                <Download className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  navigateToItem(
                                    item.source === 'quote' ? 'quotes' : 'invoices',
                                    item.source === 'quote' ? item.rawQuote!.id : item.rawInvoice!.id,
                                  )
                                }
                                title="Ouvrir la fiche source"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#2563EB] dark:hover:bg-slate-800"
                              >
                                <ExternalLink className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Upload / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingDoc ? 'Modifier le document' : 'Importer un document'}
        subtitle={`Stockage persistant dans ce navigateur (max. ${formatFileSize(MAX_FILE_SIZE_BYTES)} par fichier).`}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
              {formError}
            </div>
          )}

          {/* File picker */}
          <div>
            <input
              ref={modalFileInputRef}
              type="file"
              accept={ACCEPTED_EXTENSIONS.join(',')}
              className="hidden"
              onChange={(e) => {
                handleFilePick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => modalFileInputRef.current?.click()}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5 text-left transition-colors hover:border-[#2563EB] hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-[#60A5FA]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <UploadCloud className="h-6 w-6 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#111827] dark:text-white">
                    {selectedFile
                      ? selectedFile.name
                      : editingDoc
                        ? editingDoc.hasBinaryBlob
                          ? `Remplacer « ${editingDoc.fileName} »`
                          : `Attacher le fichier réel (${editingDoc.fileName})`
                        : 'Sélectionner un fichier…'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedFile
                      ? formatFileSize(selectedFile.size)
                      : 'PDF, image, Word, Excel, CSV, TXT, JSON ou ZIP'}
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-[#2563EB] shadow-sm dark:bg-slate-700 dark:text-[#60A5FA]">
                Parcourir
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Nom du document *
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Ex. Contrat de prestation signé 2026"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Dossier
              </label>
              <select
                value={formFolder}
                onChange={(e) => setFormFolder(e.target.value as DocumentFolder)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {DOCUMENT_FOLDERS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Client associé
              </label>
              <select
                value={formClientId}
                onChange={(e) => setFormClientId(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">Interne / Agence</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Référence / Version
              </label>
              <input
                type="text"
                value={formReference}
                onChange={(e) => setFormReference(e.target.value)}
                placeholder="Ex. CTR-2026-014"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Tags (séparés par virgule)
              </label>
              <input
                type="text"
                value={formTags}
                onChange={(e) => setFormTags(e.target.value)}
                placeholder="Ex. Signé, SEO, Urgent"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Notes / Description
              </label>
              <textarea
                rows={2}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Précisions utiles sur ce document..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 rounded-xl bg-[#2563EB] px-5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? 'Enregistrement…' : editingDoc ? 'Mettre à jour' : 'Enregistrer le fichier'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.name ?? 'Aperçu du document'}
        subtitle={
          previewItem
            ? `${previewItem.folder} · ${previewItem.clientName} · ${previewItem.fileName}`
            : ''
        }
        maxWidthClass="max-w-4xl"
      >
        {previewItem && (
          <div className="space-y-4">
            {previewLoading ? (
              <div className="flex h-64 items-center justify-center text-sm text-slate-500">
                Chargement de l’aperçu…
              </div>
            ) : previewUrl && getFileKind(previewItem.mimeType, previewItem.fileName) === 'image' ? (
              <div className="flex max-h-[60vh] items-center justify-center overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900">
                <img
                  src={previewUrl}
                  alt={previewItem.name}
                  className="max-h-[55vh] rounded-lg object-contain"
                />
              </div>
            ) : previewUrl && getFileKind(previewItem.mimeType, previewItem.fileName) === 'pdf' ? (
              <iframe
                src={previewUrl}
                title={previewItem.name}
                className="h-[62vh] w-full rounded-xl border border-slate-200 dark:border-slate-700"
              />
            ) : previewText !== null ? (
              <pre className="max-h-[60vh] overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-[#111827] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-pre-wrap">
                {previewText}
              </pre>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-700 dark:bg-slate-800/50">
                <div className="flex items-start gap-4">
                  {renderFileIcon(previewItem.mimeType, previewItem.fileName, 'h-6 w-6')}
                  <div className="space-y-1.5 text-sm">
                    <p className="font-semibold text-[#111827] dark:text-white">
                      {previewItem.hasBinaryBlob
                        ? 'Aperçu direct non disponible pour ce format'
                        : 'Fiche de démonstration (aucun fichier binaire attaché)'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {previewItem.hasBinaryBlob
                        ? 'Cliquez sur « Télécharger » pour ouvrir ce fichier avec votre application locale.'
                        : 'Cliquez sur « Attacher un fichier » pour importer le document réel (PDF, image, Word, Excel…) dans cette fiche.'}
                    </p>
                    {previewItem.notes && (
                      <p className="pt-2 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold">Notes :</span> {previewItem.notes}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Taille : {formatFileSize(previewItem.sizeBytes)} · Mis à jour le{' '}
                      {formatDate(previewItem.date, preferences.dateFormat)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="flex flex-wrap gap-1.5">
                {previewItem.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2">
                {previewItem.rawDoc && (
                  <button
                    type="button"
                    onClick={() => {
                      const d = previewItem.rawDoc!;
                      setPreviewItem(null);
                      openEditModal(d);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-[#111827] hover:bg-slate-50 dark:border-slate-700 dark:text-white dark:hover:bg-slate-800"
                  >
                    <PencilLine className="h-3.5 w-3.5" />
                    {previewItem.hasBinaryBlob ? 'Modifier' : 'Attacher un fichier'}
                  </button>
                )}
                {previewItem.hasBinaryBlob && (
                  <button
                    type="button"
                    onClick={() => void handleDownload(previewItem)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Télécharger
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
