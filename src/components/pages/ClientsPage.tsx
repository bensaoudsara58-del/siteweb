import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { Client, ClientStatus } from '../../types/index.ts';
import {
  exportClientsToExcel,
  exportRowsToCsv,
  formatCurrency,
  formatDate,
  getPackNames,
  isValidEmail,
  isValidUrl,
  sanitizeSafeUrl,
} from '../../utils/format.ts';
import { Modal } from '../ui/Modal.tsx';

const PAGE_SIZE = 7;

type SortField =
  | 'companyName'
  | 'sector'
  | 'contractAmount'
  | 'registrationDate'
  | 'status';

interface ClientFormState {
  companyName: string;
  contactLastName: string;
  contactFirstName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  country: string;
  sector: string;
  website: string;
  registrationDate: string;
  packIds: string[];
  contractAmount: string;
  startDate: string;
  endDate: string;
  status: ClientStatus;
  description: string;
}

const emptyClientForm = (defaultPackId?: string): ClientFormState => ({
  companyName: '',
  contactLastName: '',
  contactFirstName: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  country: 'France',
  sector: '',
  website: '',
  registrationDate: new Date().toISOString().slice(0, 10),
  packIds: defaultPackId ? [defaultPackId] : [],
  contractAmount: '',
  startDate: new Date().toISOString().slice(0, 10),
  endDate: '',
  status: 'Actif',
  description: '',
});

export const ClientsPage: React.FC = () => {
  const {
    clients,
    packs,
    addClient,
    updateClient,
    deleteClient,
    preferences,
    askConfirm,
    notify,
    focusTarget,
    clearFocusTarget,
  } = useStore();

  const formRef = useRef<HTMLDivElement>(null);

  const [form, setForm] = useState<ClientFormState>(() => emptyClientForm(packs[0]?.id));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [packFilter, setPackFilter] = useState('Tous');
  const [statusFilter, setStatusFilter] = useState('Tous');
  const [sortField, setSortField] = useState<SortField>('registrationDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [detailClient, setDetailClient] = useState<Client | null>(null);

  useEffect(() => {
    if (focusTarget?.page === 'clients') {
      const target = clients.find((c) => c.id === focusTarget.id);
      if (target) setDetailClient(target);
      clearFocusTarget();
    }
  }, [focusTarget, clients, clearFocusTarget]);

  const inputClass =
    'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-[#60A5FA]';
  const labelClass = 'mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300';
  const cellPad = preferences.density === 'Compact' ? 'py-2.5' : 'py-3.5';

  const resetForm = () => {
    setForm(emptyClientForm(packs[0]?.id));
    setEditingId(null);
    setFormError(null);
  };

  const togglePackSelection = (packId: string) => {
    setForm((prev) => ({
      ...prev,
      packIds: prev.packIds.includes(packId)
        ? prev.packIds.filter((id) => id !== packId)
        : [...prev.packIds, packId],
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.companyName.trim()) {
      setFormError("Veuillez renseigner le nom de l'entreprise.");
      return;
    }
    if (!form.contactLastName.trim() || !form.contactFirstName.trim()) {
      setFormError('Veuillez renseigner le nom et le prénom du responsable.');
      return;
    }
    if (!form.email.trim() || !isValidEmail(form.email)) {
      setFormError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (form.website.trim() && !isValidUrl(form.website)) {
      setFormError('Veuillez saisir une URL de site web valide.');
      return;
    }
    if (form.packIds.length === 0) {
      setFormError('Veuillez associer au moins un pack à ce client.');
      return;
    }
    const amount = Number(form.contractAmount.replace(',', '.'));
    if (form.contractAmount.trim() === '' || Number.isNaN(amount) || amount < 0) {
      setFormError('Veuillez indiquer un montant de contrat valide.');
      return;
    }
    if (form.startDate && form.endDate && form.endDate < form.startDate) {
      setFormError('La date de fin doit être postérieure à la date de début.');
      return;
    }

    const payload = {
      companyName: form.companyName.trim(),
      contactLastName: form.contactLastName.trim(),
      contactFirstName: form.contactFirstName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      address: form.address.trim(),
      city: form.city.trim(),
      country: form.country.trim() || 'France',
      sector: form.sector.trim(),
      website: form.website.trim(),
      registrationDate: form.registrationDate || new Date().toISOString().slice(0, 10),
      packIds: form.packIds,
      contractAmount: amount,
      startDate: form.startDate,
      endDate: form.endDate,
      status: form.status,
      description: form.description.trim(),
    };

    const result = editingId ? updateClient(editingId, payload) : addClient(payload);
    if (!result.ok) {
      setFormError(result.error ?? 'Une erreur est survenue.');
      return;
    }
    resetForm();
  };

  const startEdit = (client: Client) => {
    setEditingId(client.id);
    setFormError(null);
    setForm({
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
      contractAmount: String(client.contractAmount),
      startDate: client.startDate,
      endDate: client.endDate,
      status: client.status,
      description: client.description,
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDelete = (client: Client) => {
    askConfirm({
      title: 'Supprimer ce client ?',
      description: `Vous êtes sur le point de supprimer définitivement ${client.companyName}. Les statistiques du tableau de bord seront recalculées automatiquement.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        deleteClient(client.id);
        if (editingId === client.id) resetForm();
        if (detailClient?.id === client.id) setDetailClient(null);
      },
    });
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'contractAmount' ? 'desc' : 'asc');
    }
  };

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clients
      .filter((c) => {
        if (packFilter !== 'Tous' && !c.packIds.includes(packFilter)) return false;
        if (statusFilter !== 'Tous' && c.status !== statusFilter) return false;
        if (!q) return true;
        return (
          c.companyName.toLowerCase().includes(q) ||
          `${c.contactFirstName} ${c.contactLastName}`.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.sector.toLowerCase().includes(q) ||
          c.city.toLowerCase().includes(q) ||
          getPackNames(c.packIds, packs).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortField === 'contractAmount') {
          return sortDir === 'asc'
            ? a.contractAmount - b.contractAmount
            : b.contractAmount - a.contractAmount;
        }
        const valA = String(a[sortField] ?? '').toLowerCase();
        const valB = String(b[sortField] ?? '').toLowerCase();
        const cmp = valA.localeCompare(valB, 'fr');
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [clients, packs, searchQuery, packFilter, statusFilter, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredClients.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedClients = filteredClients.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, packFilter, statusFilter]);

  const handleExportCsv = () => {
    exportRowsToCsv(
      `expert-digital-clients-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Entreprise',
        'Responsable',
        'E-mail',
        'Téléphone',
        'Secteur',
        'Packs souscrits',
        'Montant contrat (€)',
        'Inscription',
        'Statut',
      ],
      filteredClients.map((c) => [
        c.companyName,
        `${c.contactFirstName} ${c.contactLastName}`.trim(),
        c.email,
        c.phone,
        c.sector,
        getPackNames(c.packIds, packs),
        c.contractAmount,
        formatDate(c.registrationDate, preferences.dateFormat),
        c.status,
      ]),
    );
    notify('success', 'Export CSV téléchargé', `${filteredClients.length} client(s) exporté(s).`);
  };

  const handleExportExcel = () => {
    exportClientsToExcel(filteredClients, packs, preferences.dateFormat);
    notify('success', 'Export Excel téléchargé', `${filteredClients.length} client(s) exporté(s).`);
  };

  const getStatusColorClass = (status: ClientStatus) => {
    if (status === 'Actif') return 'text-[#10B981]';
    if (status === 'Inactif') return 'text-[#EF4444]';
    return 'text-amber-600 dark:text-amber-400';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Clients
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Centralisez vos comptes clients, leurs contrats et les packs souscrits.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-slate-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#10B981]" />
            Export Excel
          </button>
        </div>
      </div>

      {/* Add / Edit Client Form */}
      <section
        ref={formRef}
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]"
      >
        <div className="mb-5 flex items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-[#111827] dark:text-white">
              {editingId ? 'Modifier un client' : 'Ajouter un client'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Associez un ou plusieurs packs commerciaux à chaque client.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA]"
            >
              Annuler la modification
            </button>
          )}
        </div>

        {formError && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="cli-company">
                Nom de l'entreprise *
              </label>
              <input
                id="cli-company"
                type="text"
                required
                value={form.companyName}
                onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
                placeholder="Ex. Atelier Nordique"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-last">
                Nom du responsable *
              </label>
              <input
                id="cli-last"
                type="text"
                required
                value={form.contactLastName}
                onChange={(e) => setForm((p) => ({ ...p, contactLastName: e.target.value }))}
                placeholder="Ex. Bernard"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-first">
                Prénom du responsable *
              </label>
              <input
                id="cli-first"
                type="text"
                required
                value={form.contactFirstName}
                onChange={(e) => setForm((p) => ({ ...p, contactFirstName: e.target.value }))}
                placeholder="Ex. Sophie"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-email">
                Adresse e-mail *
              </label>
              <input
                id="cli-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="contact@entreprise.fr"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-phone">
                Numéro de téléphone
              </label>
              <input
                id="cli-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+33 1 00 00 00 00"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-sector">
                Secteur d'activité
              </label>
              <input
                id="cli-sector"
                type="text"
                value={form.sector}
                onChange={(e) => setForm((p) => ({ ...p, sector: e.target.value }))}
                placeholder="Ex. E-commerce, Immobilier..."
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-address">
                Adresse
              </label>
              <input
                id="cli-address"
                type="text"
                value={form.address}
                onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                placeholder="Rue et numéro"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-city">
                Ville
              </label>
              <input
                id="cli-city"
                type="text"
                value={form.city}
                onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                placeholder="Ex. Paris"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-country">
                Pays
              </label>
              <input
                id="cli-country"
                type="text"
                value={form.country}
                onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}
                placeholder="France"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-web">
                Site web
              </label>
              <input
                id="cli-web"
                type="url"
                value={form.website}
                onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))}
                placeholder="https://entreprise.fr"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-amount">
                Montant du contrat (€) *
              </label>
              <input
                id="cli-amount"
                type="number"
                required
                min="0"
                step="50"
                value={form.contractAmount}
                onChange={(e) => setForm((p) => ({ ...p, contractAmount: e.target.value }))}
                placeholder="Ex. 4500"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-status">
                Statut du client
              </label>
              <select
                id="cli-status"
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as ClientStatus }))}
                className={inputClass}
              >
                <option value="Actif">Actif</option>
                <option value="En attente">En attente</option>
                <option value="Inactif">Inactif</option>
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-reg">
                Date d'inscription
              </label>
              <input
                id="cli-reg"
                type="date"
                value={form.registrationDate}
                onChange={(e) => setForm((p) => ({ ...p, registrationDate: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-start">
                Début de collaboration
              </label>
              <input
                id="cli-start"
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="cli-end">
                Fin de collaboration
              </label>
              <input
                id="cli-end"
                type="date"
                value={form.endDate}
                onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))}
                className={inputClass}
              />
            </div>

            {/* Multi-pack selector */}
            <div className="sm:col-span-2 lg:col-span-3">
              <span className={labelClass}>Packs souscrits (choix multiple) *</span>
              <div className="flex flex-wrap gap-2">
                {packs.map((pack) => {
                  const selected = form.packIds.includes(pack.id);
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => togglePackSelection(pack.id)}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        selected
                          ? 'border-[#2563EB] bg-[#2563EB] text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-[#2563EB]/50 hover:text-[#111827] dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {pack.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className={labelClass} htmlFor="cli-desc">
                Description ou commentaires
              </label>
              <textarea
                id="cli-desc"
                rows={2}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Objectifs de la mission, livrables convenus, notes internes..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#111827] placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-[#60A5FA]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700"
            >
              <Save className="h-4 w-4" />
              {editingId ? 'Mettre à jour le client' : 'Enregistrer le client'}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
              Réinitialiser le formulaire
            </button>
          </div>
        </form>
      </section>

      {/* Clients Table */}
      <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827] overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-[#111827] dark:text-white">
              Portefeuille clients ({filteredClients.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total filtré :{' '}
              <span className="font-semibold text-[#111827] dark:text-white tabular-nums">
                {formatCurrency(filteredClients.reduce((s, c) => s + c.contractAmount, 0))}
              </span>
            </p>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un client..."
                className="h-9 w-full sm:w-52 rounded-xl border border-slate-200 bg-[#F3F4F6]/80 pl-9 pr-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
              />
            </div>
            <select
              value={packFilter}
              onChange={(e) => setPackFilter(e.target.value)}
              aria-label="Filtrer par pack"
              className="h-9 max-w-[200px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
            >
              <option value="Tous">Tous les packs</option>
              {packs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrer par statut"
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
            >
              <option value="Tous">Tous statuts</option>
              <option value="Actif">Actif</option>
              <option value="En attente">En attente</option>
              <option value="Inactif">Inactif</option>
            </select>
          </div>
        </div>

        {paginatedClients.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-[#111827] dark:text-white">
              Aucun client trouvé
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Modifiez vos critères de recherche ou ajoutez votre premier client ci-dessus.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-5 py-3 sm:px-6">
                    <button
                      type="button"
                      onClick={() => toggleSort('companyName')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Entreprise
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Responsable</th>
                  <th className="px-4 py-3">E-mail</th>
                  <th className="px-4 py-3">Téléphone</th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('sector')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Secteur
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Pack(s)</th>
                  <th className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('contractAmount')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Montant
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('registrationDate')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Inscription
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Statut
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-5 py-3 sm:px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedClients.map((client) => (
                  <tr
                    key={client.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className={`px-5 ${cellPad} sm:px-6 font-medium text-[#111827] dark:text-white whitespace-nowrap`}>
                      {client.companyName}
                    </td>
                    <td className={`px-4 ${cellPad} text-slate-600 dark:text-slate-300 whitespace-nowrap`}>
                      {client.contactFirstName} {client.contactLastName}
                    </td>
                    <td className={`px-4 ${cellPad} text-slate-500 dark:text-slate-400 whitespace-nowrap`}>
                      {client.email}
                    </td>
                    <td className={`px-4 ${cellPad} text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums`}>
                      {client.phone || '—'}
                    </td>
                    <td className={`px-4 ${cellPad} text-slate-600 dark:text-slate-300 whitespace-nowrap`}>
                      {client.sector || '—'}
                    </td>
                    <td className={`px-4 ${cellPad} max-w-[210px] truncate text-slate-600 dark:text-slate-300`} title={getPackNames(client.packIds, packs)}>
                      {getPackNames(client.packIds, packs)}
                    </td>
                    <td className={`px-4 ${cellPad} text-right font-semibold text-[#111827] dark:text-white whitespace-nowrap tabular-nums`}>
                      {formatCurrency(client.contractAmount)}
                    </td>
                    <td className={`px-4 ${cellPad} text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums`}>
                      {formatDate(client.registrationDate, preferences.dateFormat)}
                    </td>
                    <td className={`px-4 ${cellPad} whitespace-nowrap`}>
                      <span className={`text-xs font-semibold ${getStatusColorClass(client.status)}`}>
                        {client.status}
                      </span>
                    </td>
                    <td className={`px-5 ${cellPad} sm:px-6 text-right whitespace-nowrap`}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailClient(client)}
                          title="Voir la fiche"
                          aria-label={`Voir ${client.companyName}`}
                          className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#2563EB] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-[#60A5FA]"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(client)}
                          title="Modifier"
                          aria-label={`Modifier ${client.companyName}`}
                          className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#2563EB] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-[#60A5FA]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(client)}
                          title="Supprimer"
                          aria-label={`Supprimer ${client.companyName}`}
                          className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-50 hover:text-[#EF4444] dark:text-slate-400 dark:hover:bg-red-500/10 dark:hover:text-[#EF4444]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3.5 sm:px-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="tabular-nums">
              Page {safePage} sur {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                aria-label="Page précédente"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                aria-label="Page suivante"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailClient)}
        onClose={() => setDetailClient(null)}
        title={detailClient?.companyName ?? 'Fiche client'}
        subtitle={
          detailClient
            ? `${detailClient.contactFirstName} ${detailClient.contactLastName} · ${detailClient.sector || 'Secteur non précisé'}`
            : undefined
        }
        footer={
          detailClient && (
            <>
              <button
                type="button"
                onClick={() => {
                  const target = detailClient;
                  setDetailClient(null);
                  startEdit(target);
                }}
                className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Modifier la fiche
              </button>
              <button
                type="button"
                onClick={() => setDetailClient(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Fermer
              </button>
            </>
          )
        }
      >
        {detailClient && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3 rounded-xl bg-[#F3F4F6]/80 p-4 dark:bg-slate-800/60">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Montant du contrat</p>
                <p className="mt-0.5 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
                  {formatCurrency(detailClient.contractAmount)}
                </p>
              </div>
              <div className="text-right">
                <p className={`text-sm font-semibold ${getStatusColorClass(detailClient.status)}`}>
                  {detailClient.status}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Du {formatDate(detailClient.startDate, preferences.dateFormat)} au{' '}
                  {formatDate(detailClient.endDate, preferences.dateFormat)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
              <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
                <Mail className="h-4 w-4 text-slate-400 shrink-0" />
                <span className="truncate">{detailClient.email}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
                <Phone className="h-4 w-4 text-slate-400 shrink-0" />
                <span className="tabular-nums">{detailClient.phone || 'Non renseigné'}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300 sm:col-span-2">
                <MapPin className="h-4 w-4 text-slate-400 shrink-0" />
                <span>
                  {[detailClient.address, detailClient.city, detailClient.country]
                    .filter(Boolean)
                    .join(', ') || 'Adresse non renseignée'}
                </span>
              </div>
              {sanitizeSafeUrl(detailClient.website) && (
                <div className="flex items-center gap-2.5 sm:col-span-2">
                  <ExternalLink className="h-4 w-4 text-slate-400 shrink-0" />
                  <a
                    href={sanitizeSafeUrl(detailClient.website)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#2563EB] hover:underline dark:text-[#60A5FA] truncate"
                  >
                    {detailClient.website}
                  </a>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-400">Packs souscrits</p>
              <p className="mt-1 text-sm font-medium text-[#111827] dark:text-white">
                {getPackNames(detailClient.packIds, packs)}
              </p>
            </div>

            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-400">Commentaires & contexte</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {detailClient.description || 'Aucun commentaire enregistré.'}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
