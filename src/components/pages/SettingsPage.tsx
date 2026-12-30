import React, { useEffect, useState } from 'react';
import {
  Building2,
  Moon,
  Plus,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { DateFormatOption, DensityOption, UserRole } from '../../types/index.ts';
import { getInitials, isValidEmail, isValidUrl } from '../../utils/format.ts';
import { SafeImage } from '../ui/SafeImage.tsx';

type SettingsTab = 'company' | 'account' | 'preferences';

const ROLES: UserRole[] = ['Administrateur', 'Manager', 'Collaborateur'];

export const SettingsPage: React.FC = () => {
  const {
    company,
    updateCompany,
    users,
    currentUser,
    setCurrentUserId,
    addUserAccount,
    updateUserAccount,
    deleteUserAccount,
    preferences,
    updatePreferences,
    resetDemoData,
    clearAllData,
    askConfirm,
    notify,
  } = useStore();

  const [tab, setTab] = useState<SettingsTab>('company');

  // Company form state
  const [companyForm, setCompanyForm] = useState({ ...company });
  const [companyError, setCompanyError] = useState<string | null>(null);

  // Account profile state
  const [profileName, setProfileName] = useState(currentUser.fullName);
  const [profileEmail, setProfileEmail] = useState(currentUser.email);

  // Password change state (client-side validation & feedback)
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);

  // New user form state
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('Collaborateur');
  const [userError, setUserError] = useState<string | null>(null);

  useEffect(() => {
    setCompanyForm({ ...company });
  }, [company]);

  useEffect(() => {
    setProfileName(currentUser.fullName);
    setProfileEmail(currentUser.email);
  }, [currentUser.id, currentUser.fullName, currentUser.email]);

  const inputClass =
    'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100';
  const labelClass = 'mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300';

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setCompanyError('Le logo doit peser moins de 1 Mo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCompanyForm((prev) => ({ ...prev, logoUrl: reader.result as string }));
        setCompanyError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();
    setCompanyError(null);
    if (!companyForm.name.trim()) {
      setCompanyError("Le nom de l'entreprise est obligatoire.");
      return;
    }
    if (!isValidEmail(companyForm.email)) {
      setCompanyError("Veuillez saisir une adresse e-mail professionnelle valide.");
      return;
    }
    if (companyForm.website.trim() && !isValidUrl(companyForm.website)) {
      setCompanyError('Veuillez saisir une URL de site web valide.');
      return;
    }
    updateCompany({
      ...companyForm,
      name: companyForm.name.trim(),
      email: companyForm.email.trim(),
    });
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim() || !isValidEmail(profileEmail)) {
      notify('error', 'Données invalides', 'Renseignez un nom complet et une adresse e-mail valide.');
      return;
    }
    updateUserAccount(currentUser.id, {
      fullName: profileName.trim(),
      email: profileEmail.trim(),
    });
  };

  const handlePasswordChange = (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    if (!currentPwd) {
      setPwdError('Veuillez saisir votre mot de passe actuel.');
      return;
    }
    if (newPwd.length < 8) {
      setPwdError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setCurrentPwd('');
    setNewPwd('');
    setConfirmPwd('');
    notify('success', 'Mot de passe mis à jour', 'Votre nouveau mot de passe a été enregistré localement.');
  };

  const handleAddUser = (e: React.FormEvent) => {
    e.preventDefault();
    setUserError(null);
    if (!newUserName.trim()) {
      setUserError("Le nom de l'utilisateur est requis.");
      return;
    }
    if (!isValidEmail(newUserEmail)) {
      setUserError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    const res = addUserAccount({
      fullName: newUserName.trim(),
      email: newUserEmail.trim(),
      role: newUserRole,
      active: true,
    });
    if (!res.ok) {
      setUserError(res.error ?? "Impossible d'ajouter cet utilisateur.");
      return;
    }
    setNewUserName('');
    setNewUserEmail('');
    setNewUserRole('Collaborateur');
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'company', label: "Profil de l'entreprise", icon: Building2 },
    { id: 'account', label: 'Compte & Rôles', icon: Shield },
    { id: 'preferences', label: 'Préférences', icon: SlidersHorizontal },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
          Paramètres
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Configurez l'identité d'Expert Digital, les comptes utilisateurs et vos préférences.
        </p>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap gap-1 rounded-xl bg-white p-1.5 border border-slate-200 dark:border-slate-800 dark:bg-[#111827]">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#111827] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Company Profile */}
      {tab === 'company' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
          <h3 className="text-base font-semibold text-[#111827] dark:text-white">
            Informations de l'entreprise
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Ces informations apparaissent dans la navigation et les rapports exportés en PDF.
          </p>

          {companyError && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
              {companyError}
            </div>
          )}

          <form onSubmit={handleSaveCompany} className="mt-5 space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-[#2563EB] text-white dark:border-slate-700">
                <SafeImage
                  src={companyForm.logoUrl}
                  alt={companyForm.name}
                  className="h-full w-full object-cover"
                  fallback={<span className="text-lg font-bold">ED</span>}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                  <Upload className="h-4 w-4" />
                  Importer un logo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="sr-only"
                  />
                </label>
                {companyForm.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setCompanyForm((p) => ({ ...p, logoUrl: '' }))}
                    className="h-10 rounded-xl px-3 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Réinitialiser le logo
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="set-name">
                  Nom de l'entreprise *
                </label>
                <input
                  id="set-name"
                  type="text"
                  required
                  value={companyForm.name}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, name: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="set-email">
                  E-mail professionnel *
                </label>
                <input
                  id="set-email"
                  type="email"
                  required
                  value={companyForm.email}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, email: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="set-phone">
                  Téléphone
                </label>
                <input
                  id="set-phone"
                  type="tel"
                  value={companyForm.phone}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, phone: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="set-website">
                  Site web
                </label>
                <input
                  id="set-website"
                  type="url"
                  value={companyForm.website}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, website: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass} htmlFor="set-address">
                  Adresse
                </label>
                <input
                  id="set-address"
                  type="text"
                  value={companyForm.address}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, address: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass} htmlFor="set-desc">
                  Description
                </label>
                <textarea
                  id="set-desc"
                  rows={3}
                  value={companyForm.description}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
                />
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Save className="h-4 w-4" />
              Enregistrer les informations
            </button>
          </form>
        </section>
      )}

      {/* Tab 2: Account & Roles */}
      {tab === 'account' && (
        <div className="space-y-6">
          {/* Active Admin profile & password */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
              <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                Profil actif
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Rôle actuel : <span className="font-semibold text-[#2563EB] dark:text-[#60A5FA]">{currentUser.role}</span>
              </p>
              <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
                <div>
                  <label className={labelClass} htmlFor="prof-name">
                    Nom complet
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="prof-email">
                    Adresse e-mail
                  </label>
                  <input
                    id="prof-email"
                    type="email"
                    value={profileEmail}
                    onChange={(e) => setProfileEmail(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  <Save className="h-4 w-4" />
                  Mettre à jour le profil
                </button>
              </form>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
              <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                Sécurité du mot de passe
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Minimum 8 caractères requis pour la mise à jour.
              </p>
              {pwdError && (
                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
                  {pwdError}
                </div>
              )}
              <form onSubmit={handlePasswordChange} className="mt-4 space-y-3">
                <div>
                  <label className={labelClass} htmlFor="pwd-cur">
                    Mot de passe actuel
                  </label>
                  <input
                    id="pwd-cur"
                    type="password"
                    value={currentPwd}
                    onChange={(e) => setCurrentPwd(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="pwd-new">
                    Nouveau mot de passe
                  </label>
                  <input
                    id="pwd-new"
                    type="password"
                    value={newPwd}
                    onChange={(e) => setNewPwd(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="pwd-conf">
                    Confirmer le mot de passe
                  </label>
                  <input
                    id="pwd-conf"
                    type="password"
                    value={confirmPwd}
                    onChange={(e) => setConfirmPwd(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-[#111827] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                >
                  Mettre à jour le mot de passe
                </button>
              </form>
            </section>
          </div>

          {/* Users & Roles management */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <h3 className="text-base font-semibold text-[#111827] dark:text-white">
              Gestion des utilisateurs et permissions
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Seuls les comptes Administrateur peuvent gérer les packs et consulter les salaires.
            </p>

            {userError && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
                {userError}
              </div>
            )}

            <form
              onSubmit={handleAddUser}
              className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4 border-b border-slate-100 pb-5 dark:border-slate-800"
            >
              <input
                type="text"
                placeholder="Nom complet"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                className={inputClass}
              />
              <input
                type="email"
                placeholder="E-mail"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                className={inputClass}
              />
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                className={inputClass}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                Ajouter
              </button>
            </form>

            <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((user) => {
                const isCurrent = user.id === currentUser.id;
                const parts = user.fullName.split(' ');
                return (
                  <div
                    key={user.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <SafeImage
                        src={user.avatarUrl}
                        alt={user.fullName}
                        className="h-9 w-9 shrink-0 rounded-xl object-cover"
                        fallback={
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-semibold text-[#111827] dark:bg-slate-800 dark:text-white">
                            {getInitials(parts[0] ?? '', parts.slice(1).join(' '))}
                          </span>
                        }
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#111827] dark:text-white">
                          {user.fullName}
                          {isCurrent && (
                            <span className="ml-2 text-xs font-normal text-[#2563EB] dark:text-[#60A5FA]">
                              (session active)
                            </span>
                          )}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {user.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={user.role}
                        onChange={(e) =>
                          updateUserAccount(user.id, { role: e.target.value as UserRole })
                        }
                        aria-label={`Rôle de ${user.fullName}`}
                        className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#111827] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>

                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentUserId(user.id);
                            setProfileName(user.fullName);
                            setProfileEmail(user.email);
                          }}
                          className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          Activer
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          askConfirm({
                            title: 'Supprimer cet utilisateur ?',
                            description: `Le compte de ${user.fullName} sera retiré de la liste des utilisateurs autorisés.`,
                            confirmLabel: 'Supprimer',
                            onConfirm: () => deleteUserAccount(user.id),
                          })
                        }
                        aria-label={`Supprimer ${user.fullName}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-[#EF4444] dark:hover:bg-red-500/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Tab 3: Preferences & Data */}
      {tab === 'preferences' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827] space-y-5">
            <h3 className="text-base font-semibold text-[#111827] dark:text-white">
              Préférences de l'application
            </h3>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <span className={labelClass}>Thème d'affichage</span>
                <div className="inline-flex w-full rounded-xl bg-[#F3F4F6] p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => updatePreferences({ theme: 'light' })}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition-colors ${
                      preferences.theme === 'light'
                        ? 'bg-white text-[#111827] shadow-sm'
                        : 'text-slate-500 hover:text-[#111827] dark:text-slate-400'
                    }`}
                  >
                    <Sun className="h-4 w-4" />
                    Clair
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePreferences({ theme: 'dark' })}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition-colors ${
                      preferences.theme === 'dark'
                        ? 'bg-[#111827] text-white shadow-sm'
                        : 'text-slate-500 hover:text-[#111827] dark:text-slate-400'
                    }`}
                  >
                    <Moon className="h-4 w-4" />
                    Sombre
                  </button>
                </div>
              </div>

              <div>
                <label className={labelClass} htmlFor="pref-lang">
                  Langue de l'interface
                </label>
                <select id="pref-lang" value="fr" disabled className={`${inputClass} opacity-80`}>
                  <option value="fr">Français (FR)</option>
                </select>
              </div>

              <div>
                <label className={labelClass} htmlFor="pref-date">
                  Format de date
                </label>
                <select
                  id="pref-date"
                  value={preferences.dateFormat}
                  onChange={(e) =>
                    updatePreferences({ dateFormat: e.target.value as DateFormatOption })
                  }
                  className={inputClass}
                >
                  <option value="DD/MM/YYYY">JJ/MM/AAAA (ex. 30/12/2026)</option>
                  <option value="DD MMM YYYY">JJ MMM AAAA (ex. 30 déc. 2026)</option>
                  <option value="YYYY-MM-DD">AAAA-MM-JJ (ex. 2026-12-30)</option>
                </select>
              </div>

              <div>
                <label className={labelClass} htmlFor="pref-density">
                  Densité des tableaux
                </label>
                <select
                  id="pref-density"
                  value={preferences.density}
                  onChange={(e) =>
                    updatePreferences({ density: e.target.value as DensityOption })
                  }
                  className={inputClass}
                >
                  <option value="Confort">Confort (espacement standard)</option>
                  <option value="Compact">Compact (plus de lignes visibles)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
              <div>
                <p className="text-sm font-medium text-[#111827] dark:text-white">
                  Notifications intégrées
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Afficher le compteur d'activités non lues dans la barre supérieure.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.notificationsEnabled}
                onClick={() =>
                  updatePreferences({ notificationsEnabled: !preferences.notificationsEnabled })
                }
                className={`relative h-6 w-11 rounded-full transition-colors ${
                  preferences.notificationsEnabled ? 'bg-[#2563EB]' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    preferences.notificationsEnabled ? 'translate-x-[22px]' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {preferences.notificationsEnabled && (
              <div className="space-y-3 rounded-xl border border-slate-100 bg-[#F3F4F6]/50 p-4 dark:border-slate-800 dark:bg-slate-800/30">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Types d’alertes surveillées
                </p>
                {(
                  [
                    { key: 'invoices', label: 'Factures impayées & en retard', desc: 'Rappels de soldes restants et factures échues.' },
                    { key: 'tasks', label: 'Tâches prioritaires & en retard', desc: 'Tâches urgentes ou dont la date limite approche.' },
                    { key: 'deadlines', label: 'Échéances (projets & calendrier)', desc: 'Fins de projets et rendez-vous/échéances planifiés.' },
                    { key: 'clients', label: 'Nouveaux clients', desc: 'Alertes lors des nouvelles inscriptions (14 derniers jours).' },
                  ] as const
                ).map((item) => {
                  const current = preferences.notificationSettings ?? {
                    clients: true,
                    deadlines: true,
                    tasks: true,
                    invoices: true,
                    deadlineWindowDays: 3,
                  };
                  const enabled = current[item.key];
                  return (
                    <div key={item.key} className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-[#111827] dark:text-white">
                          {item.label}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.desc}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() =>
                          updatePreferences({
                            notificationSettings: {
                              ...current,
                              [item.key]: !enabled,
                            },
                          })
                        }
                        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                          enabled ? 'bg-[#2563EB]' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                            enabled ? 'translate-x-[18px]' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-700">
                  <label
                    htmlFor="notif-window-days"
                    className="text-xs font-medium text-[#111827] dark:text-white"
                  >
                    Délai d’anticipation avant échéance
                  </label>
                  <select
                    id="notif-window-days"
                    value={preferences.notificationSettings?.deadlineWindowDays ?? 3}
                    onChange={(e) => {
                      const current = preferences.notificationSettings ?? {
                        clients: true,
                        deadlines: true,
                        tasks: true,
                        invoices: true,
                        deadlineWindowDays: 3,
                      };
                      updatePreferences({
                        notificationSettings: {
                          ...current,
                          deadlineWindowDays: Number(e.target.value),
                        },
                      });
                    }}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value={1}>1 jour avant</option>
                    <option value={3}>3 jours avant</option>
                    <option value={5}>5 jours avant</option>
                    <option value={7}>7 jours avant</option>
                    <option value={14}>14 jours avant</option>
                  </select>
                </div>
              </div>
            )}
          </section>

          {/* Data management */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <h3 className="text-base font-semibold text-[#111827] dark:text-white">
              Gestion des données
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Toutes vos opérations sont sauvegardées automatiquement dans votre navigateur.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  askConfirm({
                    title: 'Restaurer les données initiales ?',
                    description:
                      'Les clients, collaborateurs, packs et paramètres seront réinitialisés avec les exemples initiaux.',
                    confirmLabel: 'Restaurer',
                    variant: 'primary',
                    onConfirm: resetDemoData,
                  })
                }
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-[#111827] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                Restaurer les exemples
              </button>
              <button
                type="button"
                onClick={() =>
                  askConfirm({
                    title: 'Vider toutes les données ?',
                    description:
                      'Cette action supprimera tous les clients, collaborateurs et activités afin de démarrer avec une base vierge. Les quatre packs resteront disponibles.',
                    confirmLabel: 'Tout effacer',
                    onConfirm: clearAllData,
                  })
                }
                className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-[#EF4444] hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/10 dark:hover:bg-red-500/20"
              >
                <Trash2 className="h-4 w-4" />
                Démarrer à zéro
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
