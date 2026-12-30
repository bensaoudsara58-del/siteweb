import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { ContractType, Employee, EmployeeStatus } from '../../types/index.ts';
import { formatCurrency, formatDate, getInitials, isValidEmail } from '../../utils/format.ts';
import { Modal } from '../ui/Modal.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';

const DEPARTMENTS = [
  'Direction',
  'Réseaux sociaux',
  'Développement Web',
  'SEO / SEA',
  'Création & Design',
  'Commercial',
  'Support client',
];

const CONTRACT_TYPES: ContractType[] = ['CDI', 'CDD', 'Freelance', 'Stage', 'Alternance'];
const PAGE_SIZE = 6;

type SortField = 'fullName' | 'position' | 'department' | 'hireDate' | 'status';

interface EmployeeFormState {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  position: string;
  department: string;
  hireDate: string;
  contractType: ContractType;
  monthlySalary: string;
  status: EmployeeStatus;
  address: string;
  notes: string;
  photoUrl: string;
}

const emptyForm = (): EmployeeFormState => ({
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  position: '',
  department: DEPARTMENTS[1],
  hireDate: new Date().toISOString().slice(0, 10),
  contractType: 'CDI',
  monthlySalary: '',
  status: 'Actif',
  address: '',
  notes: '',
  photoUrl: '',
});

export const EmployeesPage: React.FC = () => {
  const {
    employees,
    addEmployee,
    updateEmployee,
    deleteEmployee,
    currentUser,
    preferences,
    askConfirm,
    focusTarget,
    clearFocusTarget,
  } = useStore();

  const isAdmin = currentUser.role === 'Administrateur';
  const formRef = useRef<HTMLDivElement>(null);

  const [form, setForm] = useState<EmployeeFormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('Tous');
  const [statusFilter, setStatusFilter] = useState('Tous');
  const [sortField, setSortField] = useState<SortField>('hireDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [detailEmployee, setDetailEmployee] = useState<Employee | null>(null);

  useEffect(() => {
    if (focusTarget?.page === 'employees') {
      const target = employees.find((e) => e.id === focusTarget.id);
      if (target) setDetailEmployee(target);
      clearFocusTarget();
    }
  }, [focusTarget, employees, clearFocusTarget]);

  const inputClass =
    'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-[#60A5FA]';
  const labelClass = 'mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300';
  const cellPad = preferences.density === 'Compact' ? 'py-2.5' : 'py-3.5';

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      setFormError('La photo doit peser moins de 1,5 Mo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, photoUrl: reader.result as string }));
        setFormError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const resetForm = () => {
    setForm(emptyForm());
    setEditingId(null);
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.lastName.trim() || !form.firstName.trim()) {
      setFormError('Veuillez renseigner le nom et le prénom du collaborateur.');
      return;
    }
    if (!form.email.trim() || !isValidEmail(form.email)) {
      setFormError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (!form.position.trim()) {
      setFormError('Veuillez indiquer le poste occupé.');
      return;
    }
    if (!form.hireDate) {
      setFormError("Veuillez sélectionner la date d'embauche.");
      return;
    }

    const parsedSalary =
      form.monthlySalary.trim() === '' ? null : Number(form.monthlySalary.replace(',', '.'));
    if (parsedSalary !== null && (Number.isNaN(parsedSalary) || parsedSalary < 0)) {
      setFormError('Le salaire mensuel doit être un nombre positif.');
      return;
    }

    const payload = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      position: form.position.trim(),
      department: form.department,
      hireDate: form.hireDate,
      contractType: form.contractType,
      monthlySalary: isAdmin ? parsedSalary : editingId ? employees.find((x) => x.id === editingId)?.monthlySalary ?? null : null,
      status: form.status,
      address: form.address.trim(),
      notes: form.notes.trim(),
      photoUrl: form.photoUrl.trim() || undefined,
    };

    const result = editingId ? updateEmployee(editingId, payload) : addEmployee(payload);
    if (!result.ok) {
      setFormError(result.error ?? 'Une erreur est survenue.');
      return;
    }
    resetForm();
  };

  const startEdit = (emp: Employee) => {
    setEditingId(emp.id);
    setFormError(null);
    setForm({
      firstName: emp.firstName,
      lastName: emp.lastName,
      email: emp.email,
      phone: emp.phone,
      position: emp.position,
      department: emp.department,
      hireDate: emp.hireDate,
      contractType: emp.contractType,
      monthlySalary: emp.monthlySalary != null ? String(emp.monthlySalary) : '',
      status: emp.status,
      address: emp.address,
      notes: emp.notes,
      photoUrl: emp.photoUrl ?? '',
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDelete = (emp: Employee) => {
    askConfirm({
      title: 'Supprimer ce collaborateur ?',
      description: `Vous êtes sur le point de supprimer définitivement la fiche de ${emp.firstName} ${emp.lastName} (${emp.position}).`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        deleteEmployee(emp.id);
        if (editingId === emp.id) resetForm();
        if (detailEmployee?.id === emp.id) setDetailEmployee(null);
      },
    });
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const allDepartments = useMemo(() => {
    const set = new Set([...DEPARTMENTS, ...employees.map((e) => e.department)]);
    return Array.from(set);
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees
      .filter((emp) => {
        if (deptFilter !== 'Tous' && emp.department !== deptFilter) return false;
        if (statusFilter !== 'Tous' && emp.status !== statusFilter) return false;
        if (!q) return true;
        return (
          `${emp.firstName} ${emp.lastName}`.toLowerCase().includes(q) ||
          emp.email.toLowerCase().includes(q) ||
          emp.position.toLowerCase().includes(q) ||
          emp.department.toLowerCase().includes(q) ||
          emp.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const valA =
          sortField === 'fullName'
            ? `${a.lastName} ${a.firstName}`.toLowerCase()
            : String(a[sortField] ?? '').toLowerCase();
        const valB =
          sortField === 'fullName'
            ? `${b.lastName} ${b.firstName}`.toLowerCase()
            : String(b[sortField] ?? '').toLowerCase();
        const cmp = valA.localeCompare(valB, 'fr');
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [employees, searchQuery, deptFilter, statusFilter, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedEmployees = filteredEmployees.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  useEffect(() => {
    setPage(1);
  }, [searchQuery, deptFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
          Personnels Expert Digital
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Gérez les collaborateurs, les départements, les contrats et l'effectif de l'agence.
        </p>
      </div>

      {/* Add / Edit Form */}
      <section
        ref={formRef}
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]"
      >
        <div className="mb-5 flex items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-[#111827] dark:text-white">
              {editingId ? 'Modifier un collaborateur' : 'Ajouter un collaborateur'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {editingId
                ? 'Mettez à jour les informations puis enregistrez les modifications.'
                : 'Les champs marqués d’un astérisque (*) sont obligatoires.'}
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
          {/* Photo row */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
              <SafeImage
                src={form.photoUrl}
                alt="Aperçu profil"
                className="h-full w-full object-cover"
                fallback={
                  <div className="flex h-full w-full items-center justify-center text-sm font-semibold text-slate-500 dark:text-slate-300">
                    {getInitials(form.firstName, form.lastName)}
                  </div>
                }
              />
            </div>
            <div className="flex-1 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="emp-photo-url">
                  Photo de profil (URL)
                </label>
                <input
                  id="emp-photo-url"
                  type="url"
                  value={form.photoUrl}
                  onChange={(e) => setForm((p) => ({ ...p, photoUrl: e.target.value }))}
                  placeholder="https://..."
                  className={inputClass}
                />
              </div>
              <div className="flex items-end gap-2">
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                  <Upload className="h-4 w-4" />
                  Importer une photo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="sr-only"
                  />
                </label>
                {form.photoUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, photoUrl: '' }))}
                    className="h-10 rounded-xl px-3 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Retirer
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="emp-last">
                Nom *
              </label>
              <input
                id="emp-last"
                type="text"
                required
                value={form.lastName}
                onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))}
                placeholder="Ex. Moreau"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="emp-first">
                Prénom *
              </label>
              <input
                id="emp-first"
                type="text"
                required
                value={form.firstName}
                onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))}
                placeholder="Ex. Lucas"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="emp-email">
                Adresse e-mail *
              </label>
              <input
                id="emp-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="prenom.nom@expertdigital.fr"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="emp-phone">
                Numéro de téléphone
              </label>
              <input
                id="emp-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+33 6 00 00 00 00"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="emp-position">
                Poste occupé *
              </label>
              <input
                id="emp-position"
                type="text"
                required
                value={form.position}
                onChange={(e) => setForm((p) => ({ ...p, position: e.target.value }))}
                placeholder="Ex. Consultant SEO"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="emp-dept">
                Département
              </label>
              <select
                id="emp-dept"
                value={form.department}
                onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                className={inputClass}
              >
                {allDepartments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="emp-hire">
                Date d'embauche *
              </label>
              <input
                id="emp-hire"
                type="date"
                required
                value={form.hireDate}
                onChange={(e) => setForm((p) => ({ ...p, hireDate: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="emp-contract">
                Type de contrat
              </label>
              <select
                id="emp-contract"
                value={form.contractType}
                onChange={(e) =>
                  setForm((p) => ({ ...p, contractType: e.target.value as ContractType }))
                }
                className={inputClass}
              >
                {CONTRACT_TYPES.map((ct) => (
                  <option key={ct} value={ct}>
                    {ct}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="emp-status">
                Statut
              </label>
              <select
                id="emp-status"
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({ ...p, status: e.target.value as EmployeeStatus }))
                }
                className={inputClass}
              >
                <option value="Actif">Actif</option>
                <option value="Inactif">Inactif</option>
              </select>
            </div>

            {isAdmin && (
              <div>
                <label className={labelClass} htmlFor="emp-salary">
                  Salaire mensuel (€, admin uniquement)
                </label>
                <input
                  id="emp-salary"
                  type="number"
                  min="0"
                  step="50"
                  value={form.monthlySalary}
                  onChange={(e) => setForm((p) => ({ ...p, monthlySalary: e.target.value }))}
                  placeholder="Facultatif"
                  className={inputClass}
                />
              </div>
            )}

            <div className={isAdmin ? 'sm:col-span-2' : 'sm:col-span-2 lg:col-span-3'}>
              <label className={labelClass} htmlFor="emp-address">
                Adresse
              </label>
              <input
                id="emp-address"
                type="text"
                value={form.address}
                onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                placeholder="Numéro, rue, code postal et ville"
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className={labelClass} htmlFor="emp-notes">
                Description ou notes
              </label>
              <textarea
                id="emp-notes"
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Compétences clés, missions principales, disponibilités..."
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
              {editingId ? 'Mettre à jour le personnel' : 'Enregistrer le personnel'}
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

      {/* Employees Table */}
      <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827] overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-[#111827] dark:text-white">
              Collaborateurs enregistrés ({filteredEmployees.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Recherche instantanée, filtres multicritères et tri des colonnes
            </p>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher..."
                className="h-9 w-full sm:w-52 rounded-xl border border-slate-200 bg-[#F3F4F6]/80 pl-9 pr-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Filtrer par département"
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
            >
              <option value="Tous">Tous départements</option>
              {allDepartments.map((d) => (
                <option key={d} value={d}>
                  {d}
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
              <option value="Inactif">Inactif</option>
            </select>
          </div>
        </div>

        {paginatedEmployees.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-[#111827] dark:text-white">
              Aucun collaborateur trouvé
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Ajustez vos filtres ou ajoutez un nouveau membre via le formulaire ci-dessus.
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
                      onClick={() => toggleSort('fullName')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Collaborateur
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('position')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Poste
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('department')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Département
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3">E-mail</th>
                  <th className="px-4 py-3">Téléphone</th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('hireDate')}
                      className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                    >
                      Embauche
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
                {paginatedEmployees.map((emp) => (
                  <tr
                    key={emp.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className={`px-5 ${cellPad} sm:px-6 whitespace-nowrap`}>
                      <div className="flex items-center gap-3">
                        <SafeImage
                          src={emp.photoUrl}
                          alt={`${emp.firstName} ${emp.lastName}`}
                          className="h-9 w-9 shrink-0 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                          fallback={
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-semibold text-[#111827] dark:bg-slate-800 dark:text-slate-200">
                              {getInitials(emp.firstName, emp.lastName)}
                            </span>
                          }
                        />
                        <span className="font-medium text-[#111827] dark:text-white">
                          {emp.firstName} {emp.lastName}
                        </span>
                      </div>
                    </td>
                    <td className={`px-4 ${cellPad} text-slate-600 dark:text-slate-300 whitespace-nowrap`}>
                      {emp.position}
                    </td>
                    <td className={`px-4 ${cellPad} text-slate-600 dark:text-slate-300 whitespace-nowrap`}>
                      {emp.department}
                    </td>
                    <td className={`px-4 ${cellPad} text-slate-500 dark:text-slate-400 whitespace-nowrap`}>
                      {emp.email}
                    </td>
                    <td className={`px-4 ${cellPad} text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums`}>
                      {emp.phone || '—'}
                    </td>
                    <td className={`px-4 ${cellPad} text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums`}>
                      {formatDate(emp.hireDate, preferences.dateFormat)}
                    </td>
                    <td className={`px-4 ${cellPad} whitespace-nowrap`}>
                      <span
                        className={`text-xs font-semibold ${
                          emp.status === 'Actif' ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {emp.status}
                      </span>
                    </td>
                    <td className={`px-5 ${cellPad} sm:px-6 text-right whitespace-nowrap`}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailEmployee(emp)}
                          title="Voir les détails"
                          aria-label={`Voir ${emp.firstName} ${emp.lastName}`}
                          className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#2563EB] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-[#60A5FA]"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(emp)}
                          title="Modifier"
                          aria-label={`Modifier ${emp.firstName} ${emp.lastName}`}
                          className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#2563EB] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-[#60A5FA]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(emp)}
                          title="Supprimer"
                          aria-label={`Supprimer ${emp.firstName} ${emp.lastName}`}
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

        {/* Pagination */}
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
        open={Boolean(detailEmployee)}
        onClose={() => setDetailEmployee(null)}
        title={
          detailEmployee
            ? `${detailEmployee.firstName} ${detailEmployee.lastName}`
            : 'Fiche collaborateur'
        }
        subtitle={
          detailEmployee
            ? `${detailEmployee.position} · ${detailEmployee.department}`
            : undefined
        }
        footer={
          detailEmployee && (
            <>
              <button
                type="button"
                onClick={() => {
                  const target = detailEmployee;
                  setDetailEmployee(null);
                  startEdit(target);
                }}
                className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Modifier la fiche
              </button>
              <button
                type="button"
                onClick={() => setDetailEmployee(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Fermer
              </button>
            </>
          )
        }
      >
        {detailEmployee && (
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              <SafeImage
                src={detailEmployee.photoUrl}
                alt={`${detailEmployee.firstName} ${detailEmployee.lastName}`}
                className="h-16 w-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                fallback={
                  <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-lg font-semibold text-[#111827] dark:bg-slate-800 dark:text-white">
                    {getInitials(detailEmployee.firstName, detailEmployee.lastName)}
                  </span>
                }
              />
              <div>
                <p className="text-sm font-semibold text-[#111827] dark:text-white">
                  {detailEmployee.contractType} ·{' '}
                  <span
                    className={
                      detailEmployee.status === 'Actif' ? 'text-[#10B981]' : 'text-[#EF4444]'
                    }
                  >
                    {detailEmployee.status}
                  </span>
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Embauché(e) le {formatDate(detailEmployee.hireDate, preferences.dateFormat)}
                </p>
                {isAdmin && detailEmployee.monthlySalary != null && (
                  <p className="mt-1 text-xs font-medium text-[#111827] dark:text-slate-200 tabular-nums">
                    Salaire mensuel : {formatCurrency(detailEmployee.monthlySalary)}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-slate-100 pt-4 text-sm dark:border-slate-800">
              <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
                <Mail className="h-4 w-4 text-slate-400 shrink-0" />
                <span className="truncate">{detailEmployee.email}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
                <Phone className="h-4 w-4 text-slate-400 shrink-0" />
                <span className="tabular-nums">{detailEmployee.phone || 'Non renseigné'}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300 sm:col-span-2">
                <MapPin className="h-4 w-4 text-slate-400 shrink-0" />
                <span>{detailEmployee.address || 'Adresse non renseignée'}</span>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-400">Notes et description</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {detailEmployee.notes || 'Aucune note enregistrée.'}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
