import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { Pack, PackIconName } from '../../types/index.ts';
import { formatCurrency } from '../../utils/format.ts';
import { Modal } from '../ui/Modal.tsx';
import { PACK_ICON_OPTIONS, PackIcon } from '../ui/PackIcon.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';

const ACCENT_PRESETS = [
  { label: 'Bleu principal', value: '#2563EB' },
  { label: 'Bleu ciel', value: '#0EA5E9' },
  { label: 'Vert émeraude', value: '#10B981' },
  { label: 'Bleu nuit', value: '#111827' },
  { label: 'Indigo', value: '#4F46E5' },
  { label: 'Ardoise', value: '#475569' },
];

interface PackFormState {
  name: string;
  description: string;
  icon: PackIconName;
  accentColor: string;
  imageUrl: string;
  startingPrice: string;
  billingCycle: 'Mensuel' | 'Projet' | 'Trimestriel';
  services: string[];
  newService: string;
}

const emptyPackForm = (): PackFormState => ({
  name: '',
  description: '',
  icon: 'Layers',
  accentColor: '#2563EB',
  imageUrl: '',
  startingPrice: '1500',
  billingCycle: 'Mensuel',
  services: [],
  newService: '',
});

export const PacksPage: React.FC = () => {
  const {
    packs,
    clients,
    addPack,
    updatePack,
    deletePack,
    currentUser,
    askConfirm,
    focusTarget,
    clearFocusTarget,
  } = useStore();

  const isAdmin = currentUser.role === 'Administrateur';

  const [detailPack, setDetailPack] = useState<Pack | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PackFormState>(emptyPackForm);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (focusTarget?.page === 'packs') {
      const target = packs.find((p) => p.id === focusTarget.id);
      if (target) setDetailPack(target);
      clearFocusTarget();
    }
  }, [focusTarget, packs, clearFocusTarget]);

  const inputClass =
    'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-[#60A5FA]';
  const labelClass = 'mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300';

  const openCreateModal = () => {
    setEditingId(null);
    setForm(emptyPackForm());
    setFormError(null);
    setEditorOpen(true);
  };

  const openEditModal = (pack: Pack) => {
    setEditingId(pack.id);
    setForm({
      name: pack.name,
      description: pack.description,
      icon: pack.icon,
      accentColor: pack.accentColor,
      imageUrl: pack.imageUrl ?? '',
      startingPrice: String(pack.startingPrice),
      billingCycle: pack.billingCycle,
      services: [...pack.services],
      newService: '',
    });
    setFormError(null);
    setEditorOpen(true);
  };

  const handleAddServiceItem = () => {
    const val = form.newService.trim();
    if (!val) return;
    setForm((p) => ({
      ...p,
      services: [...p.services, val],
      newService: '',
    }));
  };

  const handleRemoveServiceItem = (idx: number) => {
    setForm((p) => ({
      ...p,
      services: p.services.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.name.trim()) {
      setFormError('Veuillez indiquer le nom du pack.');
      return;
    }
    if (!form.description.trim()) {
      setFormError('Veuillez rédiger une description commerciale.');
      return;
    }
    const price = Number(form.startingPrice.replace(',', '.'));
    if (Number.isNaN(price) || price < 0) {
      setFormError('Veuillez saisir un tarif valide.');
      return;
    }

    const pendingService = form.newService.trim();
    const finalServices = pendingService ? [...form.services, pendingService] : form.services;
    if (finalServices.length === 0) {
      setFormError('Ajoutez au moins une prestation incluse.');
      return;
    }

    const slug = form.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    const payload = {
      name: form.name.trim(),
      slug,
      icon: form.icon,
      accentColor: form.accentColor,
      imageUrl: form.imageUrl.trim() || undefined,
      description: form.description.trim(),
      services: finalServices,
      startingPrice: price,
      billingCycle: form.billingCycle,
    };

    const res = editingId ? updatePack(editingId, payload) : addPack(payload);
    if (!res.ok) {
      setFormError(res.error ?? 'Une erreur est survenue.');
      return;
    }
    setEditorOpen(false);
    setEditingId(null);
  };

  const handleDelete = (pack: Pack) => {
    const linkedCount = clients.filter((c) => c.packIds.includes(pack.id)).length;
    askConfirm({
      title: 'Supprimer ce pack ?',
      description:
        linkedCount > 0
          ? `L'offre « ${pack.name} » est actuellement associée à ${linkedCount} client(s). Elle sera retirée de leurs fiches.`
          : `Confirmez-vous la suppression définitive de l'offre « ${pack.name} » ?`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        deletePack(pack.id);
        if (detailPack?.id === pack.id) setDetailPack(null);
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Nos Packs
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Offres commerciales d'Expert Digital et suivi des souscriptions actives.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            Ajouter un pack
          </button>
        )}
      </div>

      {/* Responsive Grid: 1 col mobile / 2 col tablet / 4 col desktop */}
      {packs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center dark:border-slate-800 dark:bg-[#111827]">
          <p className="text-sm font-medium text-[#111827] dark:text-white">
            Aucun pack configuré
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ajoutez votre première offre commerciale pour l'associer à vos clients.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 2xl:grid-cols-4">
          {packs.map((pack, index) => {
            const assignedClients = clients.filter((c) => c.packIds.includes(pack.id));
            const estimatedRevenue = assignedClients.reduce(
              (sum, c) => sum + c.contractAmount / Math.max(1, c.packIds.length),
              0,
            );

            return (
              <motion.article
                key={pack.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: index * 0.05, ease: [0.16, 1, 0.3, 1] }}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg dark:border-slate-800 dark:bg-[#111827]"
              >
                {/* Visual Banner */}
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <SafeImage
                    src={pack.imageUrl}
                    alt={pack.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    fallback={
                      <div
                        className="flex h-full w-full items-center justify-center"
                        style={{
                          background: `linear-gradient(135deg, ${pack.accentColor}22 0%, ${pack.accentColor}08 100%)`,
                        }}
                      >
                        <div
                          className="flex h-16 w-16 items-center justify-center rounded-full text-white shadow-md"
                          style={{ backgroundColor: pack.accentColor }}
                        >
                          <PackIcon name={pack.icon} className="h-8 w-8" />
                        </div>
                      </div>
                    }
                  />
                  <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#111827]/55 to-transparent" />
                  <div
                    className="absolute bottom-3 left-4 flex h-10 w-10 items-center justify-center rounded-full text-white shadow-md ring-2 ring-white dark:ring-[#111827]"
                    style={{ backgroundColor: pack.accentColor }}
                  >
                    <PackIcon name={pack.icon} className="h-5 w-5" />
                  </div>
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-base font-semibold leading-snug text-[#111827] dark:text-white">
                    {pack.name}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {pack.description}
                  </p>

                  {/* Live stats line (zero pill metadata) */}
                  <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-y border-slate-100 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <span className="font-semibold text-[#111827] dark:text-white tabular-nums">
                      {formatCurrency(pack.startingPrice)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{pack.billingCycle}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {assignedClients.length} client{assignedClients.length > 1 ? 's' : ''}
                    </span>
                  </div>

                  {/* Prestations preview */}
                  <ul className="mt-4 flex-1 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                    {pack.services.slice(0, 5).map((service, idx) => (
                      <li key={`${pack.id}_srv_${idx}`} className="flex items-start gap-2">
                        <Check
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          style={{
                            color: pack.accentColor === '#111827' ? '#2563EB' : pack.accentColor,
                          }}
                        />
                        <span>{service}</span>
                      </li>
                    ))}
                    {pack.services.length > 5 && (
                      <li className="pl-5 text-slate-400 dark:text-slate-500">
                        + {pack.services.length - 5} autre{pack.services.length - 5 > 1 ? 's' : ''}{' '}
                        prestation{pack.services.length - 5 > 1 ? 's' : ''}
                      </li>
                    )}
                  </ul>

                  {/* Actions */}
                  <div className="mt-5 flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setDetailPack(pack)}
                      className="flex-1 rounded-xl bg-[#111827] px-3 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#2563EB] dark:bg-[#2563EB] dark:hover:bg-blue-600 whitespace-nowrap"
                    >
                      Voir les détails
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(pack)}
                          title="Modifier le pack"
                          aria-label={`Modifier ${pack.name}`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#2563EB] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(pack)}
                          title="Supprimer le pack"
                          aria-label={`Supprimer ${pack.name}`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-red-50 hover:text-[#EF4444] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-red-500/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                  <p className="mt-2.5 text-center text-[11px] text-slate-400 tabular-nums">
                    CA attribué : {formatCurrency(Math.round(estimatedRevenue))}
                  </p>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Pack Detail Modal */}
      <Modal
        open={Boolean(detailPack)}
        onClose={() => setDetailPack(null)}
        title={detailPack?.name ?? 'Détails du pack'}
        subtitle={
          detailPack
            ? `${formatCurrency(detailPack.startingPrice)} · ${detailPack.billingCycle}`
            : undefined
        }
        footer={
          detailPack && (
            <>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailPack;
                    setDetailPack(null);
                    openEditModal(target);
                  }}
                  className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Modifier le pack
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailPack(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Fermer
              </button>
            </>
          )
        }
      >
        {detailPack && (
          <div className="space-y-5">
            <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800">
              <SafeImage
                src={detailPack.imageUrl}
                alt={detailPack.name}
                className="h-full w-full object-cover"
                fallback={
                  <div
                    className="flex h-full w-full items-center justify-center"
                    style={{ background: `${detailPack.accentColor}15` }}
                  >
                    <PackIcon name={detailPack.icon} className="h-12 w-12" />
                  </div>
                }
              />
            </div>

            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {detailPack.description}
            </p>

            <div>
              <h4 className="mb-3 text-sm font-semibold text-[#111827] dark:text-white">
                Prestations incluses ({detailPack.services.length})
              </h4>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-sm text-slate-600 dark:text-slate-300">
                {detailPack.services.map((srv, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                    <span>{srv}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <h4 className="mb-2 text-sm font-semibold text-[#111827] dark:text-white">
                Clients associés (
                {clients.filter((c) => c.packIds.includes(detailPack.id)).length})
              </h4>
              {clients.filter((c) => c.packIds.includes(detailPack.id)).length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Aucun client n'a encore souscrit à cette offre.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                  {clients
                    .filter((c) => c.packIds.includes(detailPack.id))
                    .map((c) => (
                      <li key={c.id} className="flex items-center justify-between py-2">
                        <span className="font-medium text-[#111827] dark:text-white">
                          {c.companyName}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatCurrency(c.contractAmount)} · {c.status}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Pack Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? 'Modifier le pack' : 'Ajouter un nouveau pack'}
        subtitle="Personnalisez le contenu commercial et la liste des prestations."
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Annuler
            </button>
            <button
              type="submit"
              form="pack-editor-form"
              className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              {editingId ? 'Enregistrer les modifications' : 'Créer le pack'}
            </button>
          </>
        }
      >
        <form id="pack-editor-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
              {formError}
            </div>
          )}

          <div>
            <label className={labelClass} htmlFor="pack-name">
              Nom du pack *
            </label>
            <input
              id="pack-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass} htmlFor="pack-desc">
              Description *
            </label>
            <textarea
              id="pack-desc"
              rows={2}
              required
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="pack-price">
                Tarif indicatif (€) *
              </label>
              <input
                id="pack-price"
                type="number"
                min="0"
                step="50"
                required
                value={form.startingPrice}
                onChange={(e) => setForm((p) => ({ ...p, startingPrice: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="pack-cycle">
                Facturation
              </label>
              <select
                id="pack-cycle"
                value={form.billingCycle}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    billingCycle: e.target.value as 'Mensuel' | 'Projet' | 'Trimestriel',
                  }))
                }
                className={inputClass}
              >
                <option value="Mensuel">Mensuel</option>
                <option value="Trimestriel">Trimestriel</option>
                <option value="Projet">Projet</option>
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="pack-icon">
                Icône
              </label>
              <select
                id="pack-icon"
                value={form.icon}
                onChange={(e) => setForm((p) => ({ ...p, icon: e.target.value as PackIconName }))}
                className={inputClass}
              >
                {PACK_ICON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass} htmlFor="pack-accent">
                Couleur d'accent
              </label>
              <select
                id="pack-accent"
                value={form.accentColor}
                onChange={(e) => setForm((p) => ({ ...p, accentColor: e.target.value }))}
                className={inputClass}
              >
                {ACCENT_PRESETS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass} htmlFor="pack-img">
              URL du visuel (facultatif)
            </label>
            <input
              id="pack-img"
              type="text"
              value={form.imageUrl}
              onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))}
              placeholder="https://... ou /src/assets/images/..."
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass} htmlFor="pack-new-service">
              Prestations incluses *
            </label>
            <div className="flex gap-2">
              <input
                id="pack-new-service"
                type="text"
                value={form.newService}
                onChange={(e) => setForm((p) => ({ ...p, newService: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddServiceItem();
                  }
                }}
                placeholder="Ex. Audit SEO complet"
                className={inputClass}
              />
              <button
                type="button"
                onClick={handleAddServiceItem}
                className="shrink-0 rounded-xl bg-slate-100 px-4 text-sm font-medium text-[#111827] hover:bg-slate-200 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              >
                Ajouter
              </button>
            </div>

            {form.services.length > 0 && (
              <ul className="mt-3 space-y-1.5 max-h-44 overflow-y-auto">
                {form.services.map((srv, idx) => (
                  <li
                    key={`${srv}_${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
                  >
                    <span>{srv}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveServiceItem(idx)}
                      aria-label={`Retirer ${srv}`}
                      className="text-slate-400 hover:text-[#EF4444]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </form>
      </Modal>
    </div>
  );
};
