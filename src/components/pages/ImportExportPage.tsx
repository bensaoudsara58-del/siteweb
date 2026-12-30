import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  CopyCheck,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Receipt,
  RefreshCw,
  Table2,
  Trash2,
  Upload,
  Users,
  Wallet,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type {
  CalendarEvent,
  Client,
  Employee,
  FinanceTransaction,
  PageId,
} from '../../types/index.ts';
import {
  autoMapColumns,
  buildClientImportPreview,
  buildEmployeeImportPreview,
  buildEventImportPreview,
  buildFinanceImportPreview,
  downloadImportTemplate,
  ENTITY_LABELS,
  exportAllDataToExcel,
  exportAllDataToPdf,
  exportEntityTable,
  IMPORT_FIELDS,
  parseSpreadsheetFile,
  type FullDatabaseSnapshot,
  type ImportEntityType,
  type ParsedSpreadsheet,
  type PreviewRowResult,
} from '../../utils/importExport.ts';

type TabMode = 'import' | 'export';
type PreviewFilter = 'all' | 'valid' | 'duplicate' | 'error';
type ExportModuleKey =
  | 'clients'
  | 'employees'
  | 'quotes'
  | 'invoices'
  | 'payments'
  | 'finance'
  | 'events'
  | 'documents';

const MAX_SPREADSHEET_BYTES = 15 * 1024 * 1024; // 15 MB

const ENTITY_META: Record<
  ImportEntityType,
  {
    description: string;
    targetPage: PageId;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  clients: {
    description: 'Entreprises, contacts, secteurs, packs et montants de contrat.',
    targetPage: 'clients',
    icon: Building2,
  },
  employees: {
    description: 'Collaborateurs, postes, départements, contrats et salaires.',
    targetPage: 'employees',
    icon: Users,
  },
  finance: {
    description: 'Revenus, dépenses, catégories, modes de règlement et dates.',
    targetPage: 'finance',
    icon: Wallet,
  },
  events: {
    description: 'Rendez-vous, réunions, échéances, horaires et lieux.',
    targetPage: 'calendar',
    icon: CalendarDays,
  },
};

export const ImportExportPage: React.FC = () => {
  const {
    company,
    preferences,
    clients,
    employees,
    packs,
    quotes,
    invoices,
    payments,
    financeTransactions,
    events,
    documents,
    importClientsBatch,
    importEmployeesBatch,
    importFinanceBatch,
    importEventsBatch,
    setActivePage,
    notify,
  } = useStore();

  const [activeTab, setActiveTab] = useState<TabMode>('import');
  const [entity, setEntity] = useState<ImportEntityType>('clients');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedSpreadsheet | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [isDragging, setIsDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all');
  const [lastImportResult, setLastImportResult] = useState<{
    entity: ImportEntityType;
    added: number;
    duplicates: number;
    errors: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const dbSnapshot = useMemo<FullDatabaseSnapshot>(
    () => ({
      company,
      dateFormat: preferences.dateFormat,
      clients,
      employees,
      packs,
      quotes,
      invoices,
      payments,
      financeTransactions,
      events,
      documents,
    }),
    [
      company,
      preferences.dateFormat,
      clients,
      employees,
      packs,
      quotes,
      invoices,
      payments,
      financeTransactions,
      events,
      documents,
    ],
  );

  const entityCounts: Record<ImportEntityType, number> = {
    clients: clients.length,
    employees: employees.length,
    finance: financeTransactions.length,
    events: events.length,
  };

  const resetImportState = () => {
    setSelectedFile(null);
    setParsed(null);
    setMapping({});
    setParseError(null);
    setPreviewFilter('all');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSelectEntity = (next: ImportEntityType) => {
    if (next === entity) return;
    setEntity(next);
    setLastImportResult(null);
    setPreviewFilter('all');
    if (parsed) {
      setMapping(autoMapColumns(parsed.headers, next));
    }
  };

  const loadFile = async (file: File, preferredSheet?: string) => {
    const ext = file.name.toLowerCase().split('.').pop() ?? '';
    if (!['xlsx', 'xls', 'csv'].includes(ext)) {
      setParseError('Format non pris en charge. Veuillez importer un fichier .xlsx, .xls ou .csv.');
      return;
    }
    if (file.size > MAX_SPREADSHEET_BYTES) {
      setParseError('Le fichier dépasse la taille maximale autorisée de 15 Mo.');
      return;
    }

    setParsing(true);
    setParseError(null);
    setLastImportResult(null);
    try {
      const result = await parseSpreadsheetFile(file, preferredSheet);
      if (result.rows.length === 0) {
        setParseError('La feuille sélectionnée ne contient aucune ligne de données.');
        setSelectedFile(file);
        setParsed(result);
        setMapping({});
        return;
      }
      setSelectedFile(file);
      setParsed(result);
      setMapping(autoMapColumns(result.headers, entity));
      setPreviewFilter('all');
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Impossible de lire ce fichier. Vérifiez qu’il n’est pas corrompu ou protégé.',
      );
      setSelectedFile(null);
      setParsed(null);
      setMapping({});
    } finally {
      setParsing(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void loadFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void loadFile(file);
    }
  };

  const handleSheetChange = (sheetName: string) => {
    if (selectedFile) {
      void loadFile(selectedFile, sheetName);
    }
  };

  const previewResults = useMemo<Array<PreviewRowResult<unknown>>>(() => {
    if (!parsed || parsed.rows.length === 0) return [];
    switch (entity) {
      case 'clients':
        return buildClientImportPreview(parsed.rows, mapping, clients, packs);
      case 'employees':
        return buildEmployeeImportPreview(parsed.rows, mapping, employees);
      case 'finance':
        return buildFinanceImportPreview(parsed.rows, mapping);
      case 'events':
        return buildEventImportPreview(parsed.rows, mapping);
    }
  }, [parsed, entity, mapping, clients, packs, employees]);

  const previewStats = useMemo(() => {
    let valid = 0;
    let duplicate = 0;
    let error = 0;
    for (const r of previewResults) {
      if (r.status === 'valid') valid += 1;
      else if (r.status === 'duplicate') duplicate += 1;
      else error += 1;
    }
    return { total: previewResults.length, valid, duplicate, error };
  }, [previewResults]);

  const filteredPreview = useMemo(() => {
    const base =
      previewFilter === 'all'
        ? previewResults
        : previewResults.filter((r) => r.status === previewFilter);
    return base.slice(0, 120);
  }, [previewResults, previewFilter]);

  const requiredFieldsMissing = useMemo(() => {
    return IMPORT_FIELDS[entity].filter((f) => f.required && !mapping[f.key]);
  }, [entity, mapping]);

  const handleCommitImport = () => {
    if (!parsed || previewStats.valid === 0) return;

    const validItems = previewResults
      .filter((r): r is PreviewRowResult<unknown> & { data: unknown } => r.status === 'valid' && Boolean(r.data))
      .map((r) => r.data);

    let added = 0;
    switch (entity) {
      case 'clients':
        added = importClientsBatch(validItems as Array<Omit<Client, 'id' | 'createdAt'>>);
        break;
      case 'employees':
        added = importEmployeesBatch(validItems as Array<Omit<Employee, 'id' | 'createdAt'>>);
        break;
      case 'finance':
        added = importFinanceBatch(validItems as Array<Omit<FinanceTransaction, 'id' | 'createdAt'>>);
        break;
      case 'events':
        added = importEventsBatch(validItems as Array<Omit<CalendarEvent, 'id' | 'createdAt'>>);
        break;
    }

    setLastImportResult({
      entity,
      added,
      duplicates: previewStats.duplicate,
      errors: previewStats.error,
    });
    resetImportState();
  };

  const handleDownloadTemplate = (format: 'xlsx' | 'csv') => {
    downloadImportTemplate(entity, format);
    notify(
      'success',
      'Modèle téléchargé',
      `Le modèle ${format.toUpperCase()} pour « ${ENTITY_LABELS[entity]} » est prêt.`,
    );
  };

  const handleExportAllExcel = () => {
    exportAllDataToExcel(dbSnapshot);
    notify(
      'success',
      'Export complet Excel généré',
      'Classeur multi-onglets téléchargé avec toutes vos données.',
    );
  };

  const handleExportAllPdf = () => {
    exportAllDataToPdf(dbSnapshot);
    notify(
      'success',
      'Export global PDF généré',
      'Le rapport exécutif complet a été téléchargé.',
    );
  };

  const handleExportModule = (key: ExportModuleKey, label: string, format: 'xlsx' | 'csv' | 'pdf') => {
    exportEntityTable(key, format, dbSnapshot);
    notify(
      'success',
      `Export ${format.toUpperCase()} prêt`,
      `Les données « ${label} » ont été téléchargées.`,
    );
  };

  const exportModules: Array<{
    key: ExportModuleKey;
    label: string;
    description: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
  }> = [
    {
      key: 'clients',
      label: 'Clients',
      description: 'Coordonnées, secteurs, montants de contrats et statuts.',
      count: clients.length,
      icon: Building2,
      accentClass: 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]',
    },
    {
      key: 'employees',
      label: 'Personnels',
      description: 'Collaborateurs, postes, départements, contrats et salaires.',
      count: employees.length,
      icon: Users,
      accentClass: 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10 dark:text-emerald-400',
    },
    {
      key: 'quotes',
      label: 'Devis',
      description: 'Numéros, clients, dates de validité, totaux TTC et statuts.',
      count: quotes.length,
      icon: FileText,
      accentClass: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400',
    },
    {
      key: 'invoices',
      label: 'Factures',
      description: 'Montants TTC, sommes encaissées, soldes restants et statuts.',
      count: invoices.length,
      icon: Receipt,
      accentClass: 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]',
    },
    {
      key: 'payments',
      label: 'Paiements',
      description: 'Historique des règlements clients, modes et références.',
      count: payments.length,
      icon: CreditCard,
      accentClass: 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/10 dark:text-emerald-400',
    },
    {
      key: 'finance',
      label: 'Finances',
      description: 'Écritures de revenus et dépenses, catégories et tiers.',
      count: financeTransactions.length,
      icon: Wallet,
      accentClass: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400',
    },
    {
      key: 'events',
      label: 'Calendrier',
      description: 'Rendez-vous, réunions, échéances, horaires et lieux.',
      count: events.length,
      icon: CalendarDays,
      accentClass: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400',
    },
    {
      key: 'documents',
      label: 'Documents',
      description: 'Index complet des contrats, dossiers, références et tags.',
      count: documents.length,
      icon: FolderOpen,
      accentClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    },
  ];

  const totalRecords =
    clients.length +
    employees.length +
    quotes.length +
    invoices.length +
    payments.length +
    financeTransactions.length +
    events.length +
    documents.length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Import / Export des données
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Importez vos fichiers Excel ou CSV avec contrôle des doublons et exportez vos données en PDF, Excel ou CSV.
          </p>
        </div>

        <div className="inline-flex self-start rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-[#111827]">
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'import'
                ? 'bg-[#2563EB] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#111827] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
            }`}
          >
            <Upload className="h-4 w-4" />
            Importation Excel / CSV
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'export'
                ? 'bg-[#2563EB] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#111827] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
            }`}
          >
            <Download className="h-4 w-4" />
            Exportation PDF / Excel
          </button>
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Base totale</p>
          <p className="mt-1 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {totalRecords}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">Enregistrements actifs</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Clients & Équipe</p>
          <p className="mt-1 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {clients.length + employees.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
            {clients.length} clients · {employees.length} collaborateurs
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Commerce & Finances</p>
          <p className="mt-1 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {quotes.length + invoices.length + payments.length + financeTransactions.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
            {quotes.length} devis · {invoices.length} factures
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Agenda & Coffre</p>
          <p className="mt-1 text-2xl font-bold text-[#111827] tabular-nums dark:text-white">
            {events.length + documents.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
            {events.length} événements · {documents.length} documents
          </p>
        </div>
      </div>

      {/* IMPORT TAB */}
      {activeTab === 'import' ? (
        <div className="space-y-6">
          {/* Confirmation banner after successful batch import */}
          {lastImportResult && (
            <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900/60 dark:bg-emerald-500/10">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#10B981]" />
                <div>
                  <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-200">
                    Importation terminée : {lastImportResult.added}{' '}
                    {ENTITY_LABELS[lastImportResult.entity].toLowerCase()} ajouté(s)
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-800/80 dark:text-emerald-300/80 tabular-nums">
                    {lastImportResult.duplicates} doublon(s) ignoré(s) · {lastImportResult.errors} ligne(s) en erreur écartée(s).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActivePage(ENTITY_META[lastImportResult.entity].targetPage)}
                className="inline-flex items-center gap-1.5 self-start rounded-xl bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-600 sm:self-center whitespace-nowrap"
              >
                Voir le module {ENTITY_LABELS[lastImportResult.entity]}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Step 1: Select destination entity */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                  1. Choisir la table de destination
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sélectionnez le module dans lequel intégrer vos données.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate('xlsx')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#10B981]" />
                  Modèle .xlsx
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate('csv')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 text-slate-400" />
                  Modèle .csv
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(Object.keys(ENTITY_META) as ImportEntityType[]).map((key) => {
                const meta = ENTITY_META[key];
                const Icon = meta.icon;
                const active = entity === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectEntity(key)}
                    className={`group flex flex-col items-start rounded-xl border p-4 text-left transition-all ${
                      active
                        ? 'border-[#2563EB] bg-blue-50/60 ring-1 ring-[#2563EB] dark:border-[#60A5FA] dark:bg-blue-500/10 dark:ring-[#60A5FA]'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-slate-700 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                          active
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-slate-100 text-slate-500 group-hover:text-[#2563EB] dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className="text-xs font-medium text-slate-400 tabular-nums">
                        {entityCounts[key]} existants
                      </span>
                    </div>
                    <p className="mt-3 text-sm font-semibold text-[#111827] dark:text-white">
                      {ENTITY_LABELS[key]}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {meta.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 2: Upload Excel / CSV */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-4">
              <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                2. Importer un fichier Excel ou CSV
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Formats acceptés : <span className="font-medium">.xlsx, .xls, .csv</span> (max. 15 Mo). Les colonnes sont détectées automatiquement.
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              onChange={handleFileInputChange}
              className="hidden"
              aria-label="Sélectionner un fichier Excel ou CSV"
            />

            {!selectedFile ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                  isDragging
                    ? 'border-[#2563EB] bg-blue-50/70 dark:border-[#60A5FA] dark:bg-blue-500/10'
                    : 'border-slate-200 bg-[#F3F4F6]/50 hover:border-[#2563EB]/60 hover:bg-blue-50/30 dark:border-slate-700 dark:bg-slate-800/30 dark:hover:border-[#60A5FA]/60'
                }`}
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]">
                  <Upload className="h-6 w-6" />
                </div>
                <p className="mt-4 text-sm font-semibold text-[#111827] dark:text-white">
                  {parsing
                    ? 'Analyse du fichier en cours...'
                    : 'Glissez-déposez votre fichier ici ou cliquez pour parcourir'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Vous pourrez vérifier et ajuster la correspondance des colonnes avant l’importation.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-[#F3F4F6]/60 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700 dark:bg-slate-800/40">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400">
                    <FileSpreadsheet className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#111827] dark:text-white">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {(selectedFile.size / 1024).toFixed(1)} Ko · {parsed?.rows.length ?? 0} ligne(s) détectée(s) · {parsed?.headers.length ?? 0} colonne(s)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {parsed && parsed.sheetNames.length > 1 && (
                    <div className="flex items-center gap-2">
                      <label htmlFor="sheet-select" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Feuille :
                      </label>
                      <select
                        id="sheet-select"
                        value={parsed.activeSheet}
                        onChange={(e) => handleSheetChange(e.target.value)}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {parsed.sheetNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Remplacer
                  </button>
                  <button
                    type="button"
                    onClick={resetImportState}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-[#EF4444] transition-colors hover:bg-red-50 dark:border-red-900/50 dark:bg-slate-900 dark:hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Retirer
                  </button>
                </div>
              </div>
            )}

            {parseError && (
              <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-[#EF4444] dark:border-red-900/50 dark:bg-red-500/10 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{parseError}</span>
              </div>
            )}
          </section>

          {/* Step 3: Column mapping */}
          {parsed && parsed.rows.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
              <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                    3. Associer les colonnes
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Vérifiez que chaque champ obligatoire (*) est relié à la bonne colonne de votre fichier.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMapping(autoMapColumns(parsed.headers, entity))}
                  className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:self-center dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Détection automatique
                </button>
              </div>

              {requiredFieldsMissing.length > 0 && (
                <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-500/10 dark:text-amber-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Champs obligatoires non associés :{' '}
                    <strong>{requiredFieldsMissing.map((f) => f.label).join(', ')}</strong>.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {IMPORT_FIELDS[entity].map((field) => {
                  const selectedCol = mapping[field.key] ?? '';
                  const missingRequired = field.required && !selectedCol;
                  return (
                    <div
                      key={field.key}
                      className={`rounded-xl border p-3 ${
                        missingRequired
                          ? 'border-amber-300 bg-amber-50/30 dark:border-amber-700/70 dark:bg-amber-500/5'
                          : 'border-slate-200 bg-[#F3F4F6]/40 dark:border-slate-800 dark:bg-slate-800/30'
                      }`}
                    >
                      <label
                        htmlFor={`map-${field.key}`}
                        className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#111827] dark:text-slate-200"
                      >
                        <span>
                          {field.label}
                          {field.required && <span className="ml-1 text-[#EF4444]">*</span>}
                        </span>
                        <span className="truncate pl-2 text-[11px] font-normal text-slate-400">
                          ex. {field.example}
                        </span>
                      </label>
                      <select
                        id={`map-${field.key}`}
                        value={selectedCol}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMapping((prev) => {
                            const next = { ...prev };
                            if (!val) delete next[field.key];
                            else next[field.key] = val;
                            return next;
                          });
                        }}
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="">— Ignorer ce champ —</option>
                        {parsed.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Step 4: Live preview & validation */}
          {parsed && parsed.rows.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
              <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
                <div>
                  <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                    4. Aperçu et validation avant import
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {previewStats.total} ligne(s) analysée(s) — seules les lignes valides seront ajoutées.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: 'all', label: `Toutes (${previewStats.total})` },
                      { id: 'valid', label: `Valides (${previewStats.valid})` },
                      { id: 'duplicate', label: `Doublons (${previewStats.duplicate})` },
                      { id: 'error', label: `Erreurs (${previewStats.error})` },
                    ] as Array<{ id: PreviewFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setPreviewFilter(f.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium tabular-nums transition-colors ${
                        previewFilter === f.id
                          ? 'bg-[#111827] text-white dark:bg-[#2563EB]'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Validation summary metrics */}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-500/5">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-[#10B981]" />
                  <div>
                    <p className="text-lg font-bold text-[#111827] tabular-nums dark:text-white">
                      {previewStats.valid}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">Prêtes à importer</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 dark:border-amber-900/50 dark:bg-amber-500/5">
                  <CopyCheck className="h-5 w-5 shrink-0 text-amber-500" />
                  <div>
                    <p className="text-lg font-bold text-[#111827] tabular-nums dark:text-white">
                      {previewStats.duplicate}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">Doublons ignorés</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50/50 p-3.5 dark:border-red-900/50 dark:bg-red-500/5">
                  <AlertCircle className="h-5 w-5 shrink-0 text-[#EF4444]" />
                  <div>
                    <p className="text-lg font-bold text-[#111827] tabular-nums dark:text-white">
                      {previewStats.error}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">Erreurs détectées</p>
                  </div>
                </div>
              </div>

              {/* Preview table */}
              <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                  <thead className="bg-[#F3F4F6]/80 text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">Ligne</th>
                      <th className="px-3.5 py-2.5 font-semibold">Élément</th>
                      <th className="px-3.5 py-2.5 font-semibold">Détails / Diagnostic</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredPreview.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                          Aucune ligne ne correspond à ce filtre.
                        </td>
                      </tr>
                    ) : (
                      filteredPreview.map((row) => (
                        <tr
                          key={row.rowIndex}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-3.5 py-2.5 font-medium text-slate-400 tabular-nums">
                            #{row.rowIndex}
                          </td>
                          <td className="px-3.5 py-2.5 font-semibold text-[#111827] dark:text-white">
                            {row.label}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-300">
                            {row.message}
                          </td>
                          <td className="px-3.5 py-2.5 text-right">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                row.status === 'valid'
                                  ? 'bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400'
                                  : row.status === 'duplicate'
                                    ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
                                    : 'bg-red-50 text-[#EF4444] dark:bg-red-500/15 dark:text-red-400'
                              }`}
                            >
                              {row.status === 'valid'
                                ? 'Valide'
                                : row.status === 'duplicate'
                                  ? 'Doublon'
                                  : 'Erreur'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {previewResults.length > 120 && (
                <p className="mt-2 text-xs text-slate-400">
                  Aperçu limité aux 120 premières lignes affichées ({previewResults.length} lignes seront bien traitées à l’import).
                </p>
              )}

              {/* Commit bar */}
              <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Les données valides sont enregistrées immédiatement dans la même base locale que le reste de l’application.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={resetImportState}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={previewStats.valid === 0}
                    onClick={handleCommitImport}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                  >
                    <Upload className="h-4 w-4" />
                    Importer {previewStats.valid} enregistrement{previewStats.valid > 1 ? 's' : ''}
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      ) : (
        /* EXPORT TAB */
        <div className="space-y-6">
          {/* Global Exports */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
              <div>
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981] dark:bg-emerald-500/15 dark:text-emerald-400">
                    <FileSpreadsheet className="h-6 w-6" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-[#111827] dark:text-white">
                      Export complet Excel (.xlsx)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Classeur structuré en 9 onglets prêts pour Excel / LibreOffice
                    </p>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Regroupe automatiquement la <strong className="font-semibold text-[#111827] dark:text-white">Synthèse</strong>, les Clients, Personnels, Devis, Factures (avec soldes), Paiements, Finances, Calendrier et Documents dans un seul fichier.
                </p>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
                <span className="text-xs font-medium text-slate-400 tabular-nums">
                  {totalRecords} enregistrements · 9 onglets
                </span>
                <button
                  type="button"
                  onClick={handleExportAllExcel}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-600 whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Télécharger .xlsx
                </button>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
              <div>
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-[#60A5FA]">
                    <FileText className="h-6 w-6" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-[#111827] dark:text-white">
                      Export global PDF exécutif (.pdf)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Document A4 multi-pages mis en page à votre identité
                    </p>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Idéal pour vos bilans et présentations : inclut vos indicateurs financiers clés, le portefeuille clients, le suivi des factures & soldes restants ainsi que l’effectif actif.
                </p>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
                <span className="text-xs font-medium text-slate-400">
                  Mise en page A4 · En-tête & pagination
                </span>
                <button
                  type="button"
                  onClick={handleExportAllPdf}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap"
                >
                  <FileText className="h-4 w-4" />
                  Télécharger .pdf
                </button>
              </div>
            </div>
          </div>

          {/* Per-module exports */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-4 flex items-center gap-2.5">
              <Table2 className="h-5 w-5 text-[#2563EB] dark:text-[#60A5FA]" />
              <div>
                <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                  Exports ciblés par module
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Téléchargez chaque table séparément au format Excel, CSV (sécurisé UTF-8) ou PDF paysage.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {exportModules.map((mod) => {
                const Icon = mod.icon;
                const disabled = mod.count === 0;
                return (
                  <div
                    key={mod.key}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-[#F3F4F6]/30 p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-800/20 dark:hover:border-slate-700"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`flex h-9 w-9 items-center justify-center rounded-xl ${mod.accentClass}`}
                        >
                          <Icon className="h-[18px] w-[18px]" />
                        </span>
                        <span className="text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                          {mod.count} ligne{mod.count > 1 ? 's' : ''}
                        </span>
                      </div>
                      <h4 className="mt-3 text-sm font-semibold text-[#111827] dark:text-white">
                        {mod.label}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {mod.description}
                      </p>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleExportModule(mod.key, mod.label, 'xlsx')}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-400 dark:hover:bg-emerald-500/10"
                      >
                        Excel
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleExportModule(mod.key, mod.label, 'csv')}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        CSV
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleExportModule(mod.key, mod.label, 'pdf')}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-[#2563EB] transition-colors hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-[#60A5FA] dark:hover:bg-blue-500/10"
                      >
                        PDF
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
