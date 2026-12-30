import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeftRight,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import {
  exportFullReportToExcel,
  exportReportToPdf,
  exportRowsToCsv,
  formatCurrency,
  formatDate,
  getPackNames,
} from '../../utils/format.ts';

const MONTHS_FR = [
  { value: '01', label: 'Janvier' },
  { value: '02', label: 'Février' },
  { value: '03', label: 'Mars' },
  { value: '04', label: 'Avril' },
  { value: '05', label: 'Mai' },
  { value: '06', label: 'Juin' },
  { value: '07', label: 'Juillet' },
  { value: '08', label: 'Août' },
  { value: '09', label: 'Septembre' },
  { value: '10', label: 'Octobre' },
  { value: '11', label: 'Novembre' },
  { value: '12', label: 'Décembre' },
];

export const ReportsPage: React.FC = () => {
  const { clients, employees, packs, company, preferences, notify, setActivePage } = useStore();

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [monthFilter, setMonthFilter] = useState('Tous');
  const [yearFilter, setYearFilter] = useState('Toutes');
  const [packFilter, setPackFilter] = useState('Tous');

  const isDark = preferences.theme === 'dark';
  const gridStroke = isDark ? '#1E293B' : '#E5E7EB';
  const axisTick = isDark ? '#94A3B8' : '#6B7280';

  const tooltipStyle: React.CSSProperties = {
    backgroundColor: isDark ? '#111827' : '#FFFFFF',
    border: `1px solid ${isDark ? '#334155' : '#E5E7EB'}`,
    borderRadius: '12px',
    color: isDark ? '#F8FAFC' : '#111827',
    fontSize: '12px',
  };

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    const currentYear = String(new Date().getFullYear());
    set.add(currentYear);
    clients.forEach((c) => {
      if (c.registrationDate) set.add(c.registrationDate.slice(0, 4));
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [clients]);

  const filteredClients = useMemo(() => {
    return clients.filter((c) => {
      if (startDate && c.registrationDate < startDate) return false;
      if (endDate && c.registrationDate > endDate) return false;
      if (yearFilter !== 'Toutes' && c.registrationDate.slice(0, 4) !== yearFilter) return false;
      if (monthFilter !== 'Tous' && c.registrationDate.slice(5, 7) !== monthFilter) return false;
      if (packFilter !== 'Tous' && !c.packIds.includes(packFilter)) return false;
      return true;
    });
  }, [clients, startDate, endDate, monthFilter, yearFilter, packFilter]);

  const summary = useMemo(() => {
    const total = filteredClients.length;
    const actifs = filteredClients.filter((c) => c.status === 'Actif').length;
    const enAttente = filteredClients.filter((c) => c.status === 'En attente').length;
    const inactifs = filteredClients.filter((c) => c.status === 'Inactif').length;
    const totalRevenue = filteredClients.reduce((sum, c) => sum + c.contractAmount, 0);
    const avgContract = total > 0 ? Math.round(totalRevenue / total) : 0;

    const currentMonthKey = new Date().toISOString().slice(0, 7);
    const newThisMonth = filteredClients.filter(
      (c) => c.registrationDate.slice(0, 7) === currentMonthKey,
    ).length;

    const activeEmp = employees.filter((e) => e.status === 'Actif').length;
    const inactiveEmp = employees.length - activeEmp;

    return {
      total,
      actifs,
      enAttente,
      inactifs,
      totalRevenue,
      avgContract,
      newThisMonth,
      activeEmp,
      inactiveEmp,
    };
  }, [filteredClients, employees]);

  const packBreakdown = useMemo(() => {
    const totalLinks = Math.max(
      1,
      filteredClients.reduce((sum, c) => sum + c.packIds.length, 0),
    );
    return packs.map((pack) => {
      const linked = filteredClients.filter((c) => c.packIds.includes(pack.id));
      const revenue = linked.reduce(
        (sum, c) => sum + c.contractAmount / Math.max(1, c.packIds.length),
        0,
      );
      return {
        id: pack.id,
        name: pack.name,
        shortName: pack.name.length > 20 ? `${pack.name.slice(0, 18)}…` : pack.name,
        clients: linked.length,
        percentage: Math.round((linked.length / totalLinks) * 100),
        revenue: Math.round(revenue),
        color: pack.accentColor === '#111827' && isDark ? '#64748B' : pack.accentColor,
      };
    });
  }, [filteredClients, packs, isDark]);

  const statusBreakdown = useMemo(
    () => [
      { name: 'Actifs', value: summary.actifs, color: '#10B981' },
      { name: 'En attente', value: summary.enAttente, color: '#F59E0B' },
      { name: 'Inactifs', value: summary.inactifs, color: '#EF4444' },
    ].filter((s) => s.value > 0),
    [summary],
  );

  const filterSummaryText = useMemo(() => {
    const parts: string[] = [];
    if (startDate) parts.push(`À partir du ${formatDate(startDate, preferences.dateFormat)}`);
    if (endDate) parts.push(`Jusqu'au ${formatDate(endDate, preferences.dateFormat)}`);
    if (monthFilter !== 'Tous') {
      const m = MONTHS_FR.find((x) => x.value === monthFilter)?.label;
      if (m) parts.push(`Mois : ${m}`);
    }
    if (yearFilter !== 'Toutes') parts.push(`Année : ${yearFilter}`);
    if (packFilter !== 'Tous') {
      const p = packs.find((x) => x.id === packFilter)?.name;
      if (p) parts.push(`Pack : ${p}`);
    }
    return parts.length ? parts.join(' · ') : 'Toutes périodes et tous packs';
  }, [startDate, endDate, monthFilter, yearFilter, packFilter, packs, preferences.dateFormat]);

  const resetFilters = () => {
    setStartDate('');
    setEndDate('');
    setMonthFilter('Tous');
    setYearFilter('Toutes');
    setPackFilter('Tous');
  };

  const handleExportPdf = () => {
    exportReportToPdf({
      companyName: company.name || 'Expert Digital',
      filterSummary: filterSummaryText,
      clients: filteredClients,
      employees,
      packs,
      dateFormat: preferences.dateFormat,
    });
    notify('success', 'Rapport PDF généré', 'Le fichier PDF a été téléchargé.');
  };

  const handleExportExcel = () => {
    exportFullReportToExcel(
      company.name || 'Expert Digital',
      filteredClients,
      employees,
      packs,
      preferences.dateFormat,
    );
    notify('success', 'Rapport Excel généré', 'Le classeur XLSX multi-onglets a été téléchargé.');
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      `rapport-clients-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Entreprise', 'Responsable', 'Secteur', 'Packs', 'Montant (€)', 'Inscription', 'Statut'],
      filteredClients.map((c) => [
        c.companyName,
        `${c.contactFirstName} ${c.contactLastName}`.trim(),
        c.sector,
        getPackNames(c.packIds, packs),
        c.contractAmount,
        formatDate(c.registrationDate, preferences.dateFormat),
        c.status,
      ]),
    );
    notify('success', 'Export CSV téléchargé', `${filteredClients.length} ligne(s) exportée(s).`);
  };

  const handlePrint = () => {
    window.print();
  };

  const controlClass =
    'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100';
  const labelClass = 'mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Rapports & Analyses
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {filterSummaryText}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-3.5 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap"
          >
            <FileText className="h-4 w-4" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#10B981]" />
            Export Excel
          </button>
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
            onClick={handlePrint}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="h-4 w-4 text-slate-400" />
            Imprimer
          </button>
          <button
            type="button"
            onClick={() => setActivePage('import_export')}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <ArrowLeftRight className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
            Import / Export
          </button>
        </div>
      </div>

      {/* Filters bar */}
      <section className="no-print rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className={labelClass} htmlFor="rep-start">
              Date de début
            </label>
            <input
              id="rep-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={controlClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="rep-end">
              Date de fin
            </label>
            <input
              id="rep-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={controlClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="rep-month">
              Mois
            </label>
            <select
              id="rep-month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className={controlClass}
            >
              <option value="Tous">Tous les mois</option>
              {MONTHS_FR.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="rep-year">
              Année
            </label>
            <select
              id="rep-year"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className={controlClass}
            >
              <option value="Toutes">Toutes</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="rep-pack">
              Type de pack
            </label>
            <select
              id="rep-pack"
              value={packFilter}
              onChange={(e) => setPackFilter(e.target.value)}
              className={controlClass}
            >
              <option value="Tous">Tous les packs</option>
              {packs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
              Réinitialiser
            </button>
          </div>
        </div>
      </section>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="print-card rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Clients (sélection)
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {summary.total}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.actifs} actifs · {summary.enAttente} en attente · {summary.inactifs} inactifs
          </p>
        </div>

        <div className="print-card rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Chiffre d'affaires filtré
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {formatCurrency(summary.totalRevenue)}
          </p>
          <p className="mt-1 text-xs text-[#10B981] tabular-nums">
            Panier moyen : {formatCurrency(summary.avgContract)}
          </p>
        </div>

        <div className="print-card rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Nouveaux clients ce mois
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {summary.newThisMonth}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Dans le périmètre filtré
          </p>
        </div>

        <div className="print-card rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Effectif Expert Digital
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {employees.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.activeEmp} actifs · {summary.inactiveEmp} inactifs
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="print-card lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
          <h3 className="text-base font-semibold text-[#111827] dark:text-white">
            Revenus attribués par pack
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Répartition proportionnelle du chiffre d'affaires selon les offres souscrites
          </p>
          <div className="mt-5 h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={packBreakdown} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="shortName"
                  tick={{ fill: axisTick, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: axisTick, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: unknown) => [formatCurrency(Number(v)), 'CA attribué']}
                />
                <Bar dataKey="revenue" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {packBreakdown.map((entry) => (
                    <Cell key={entry.id} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="print-card rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827] flex flex-col">
          <h3 className="text-base font-semibold text-[#111827] dark:text-white">
            Statut des clients
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Actifs, en attente et inactifs
          </p>
          {statusBreakdown.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-10 text-sm text-slate-500 dark:text-slate-400">
              Aucune donnée pour ce filtre.
            </div>
          ) : (
            <div className="mt-4 flex flex-1 flex-col justify-between gap-4">
              <div className="h-[180px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusBreakdown}
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {statusBreakdown.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 text-xs">
                {statusBreakdown.map((s) => (
                  <div key={s.name} className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      {s.name}
                    </span>
                    <span className="font-semibold text-[#111827] dark:text-white tabular-nums">
                      {s.value} ({summary.total > 0 ? Math.round((s.value / summary.total) * 100) : 0}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Pack Breakdown Table */}
      <section className="print-card rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827] overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800">
          <h3 className="text-base font-semibold text-[#111827] dark:text-white">
            Rapport détaillé par pack
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                <th className="px-5 py-3 sm:px-6">Pack</th>
                <th className="px-4 py-3 text-right">Clients</th>
                <th className="px-4 py-3 text-right">Part</th>
                <th className="px-5 py-3 sm:px-6 text-right">CA attribué</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {packBreakdown.map((row) => (
                <tr key={row.id}>
                  <td className="px-5 py-3 sm:px-6 font-medium text-[#111827] dark:text-white">
                    {row.name}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-300 tabular-nums">
                    {row.clients}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-300 tabular-nums">
                    {row.percentage}%
                  </td>
                  <td className="px-5 py-3 sm:px-6 text-right font-semibold text-[#111827] dark:text-white tabular-nums">
                    {formatCurrency(row.revenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Personnel Summary Table */}
      <section className="print-card rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827] overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800">
          <h3 className="text-base font-semibold text-[#111827] dark:text-white">
            Rapport du personnel ({employees.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                <th className="px-5 py-3 sm:px-6">Collaborateur</th>
                <th className="px-4 py-3">Poste</th>
                <th className="px-4 py-3">Département</th>
                <th className="px-4 py-3">Contrat</th>
                <th className="px-5 py-3 sm:px-6">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {employees.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-500 dark:text-slate-400">
                    Aucun collaborateur enregistré.
                  </td>
                </tr>
              ) : (
                employees.map((e) => (
                  <tr key={e.id}>
                    <td className="px-5 py-3 sm:px-6 font-medium text-[#111827] dark:text-white whitespace-nowrap">
                      {e.firstName} {e.lastName}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {e.position}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {e.department}
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {e.contractType}
                    </td>
                    <td className="px-5 py-3 sm:px-6 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          e.status === 'Actif' ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {e.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
