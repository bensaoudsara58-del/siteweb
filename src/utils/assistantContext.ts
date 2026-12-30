import type {
  CalendarEvent,
  Client,
  CompanySettings,
  Employee,
  FinanceTransaction,
  Invoice,
  Pack,
  Payment,
  Quote,
  StoredDocument,
} from '../types/index.ts';
import { getMonthKeyFromDate, getMonthLongLabel, getRecentMonthKeys } from './finance.ts';
import { getEffectiveInvoiceStatus } from './invoices.ts';
import { getInvoicePaidAmount, getInvoiceRemainingAmount, round2 } from './payments.ts';

export interface SnapshotSourceData {
  company: CompanySettings;
  clients: Client[];
  employees: Employee[];
  packs: Pack[];
  quotes: Quote[];
  invoices: Invoice[];
  payments: Payment[];
  financeTransactions: FinanceTransaction[];
  events: CalendarEvent[];
  documents: StoredDocument[];
}

export function buildBusinessContextSnapshot(data: SnapshotSourceData): string {
  const {
    company,
    clients,
    employees,
    packs,
    quotes,
    invoices,
    payments,
    financeTransactions,
    events,
    documents,
  } = data;

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const clientMap = new Map(clients.map((c) => [c.id, c.companyName]));

  // Clients & Packs
  const activeClients = clients.filter((c) => c.status === 'Actif');
  const pendingClients = clients.filter((c) => c.status === 'En attente');
  const inactiveClients = clients.filter((c) => c.status === 'Inactif');
  const totalContractValue = round2(clients.reduce((s, c) => s + (Number(c.contractAmount) || 0), 0));

  const topClients = [...clients]
    .sort((a, b) => b.contractAmount - a.contractAmount)
    .slice(0, 8)
    .map(
      (c) =>
        `- ${c.companyName} (${c.status}) : contrat ${c.contractAmount.toFixed(2)} €, secteur ${c.sector}, packs=${c.packIds.length}, fin=${c.endDate || 'N/A'}`,
    )
    .join('\n');

  const packStats = packs
    .map((p) => {
      const assigned = clients.filter((c) => c.packIds.includes(p.id));
      const estRevenue = round2(
        assigned.reduce((s, c) => s + c.contractAmount / Math.max(1, c.packIds.length), 0),
      );
      return `- ${p.name} (${p.billingCycle}, base ${p.startingPrice} €) : ${assigned.length} clients, revenu attribué ~${estRevenue.toFixed(2)} €`;
    })
    .join('\n');

  // Employees
  const activeEmployees = employees.filter((e) => e.status === 'Actif');
  const monthlyPayroll = round2(
    activeEmployees.reduce((s, e) => s + (Number(e.monthlySalary) || 0), 0),
  );

  // Quotes
  const quotesByStatus = quotes.reduce<Record<string, { count: number; total: number }>>((acc, q) => {
    const entry = acc[q.status] ?? { count: 0, total: 0 };
    entry.count += 1;
    entry.total = round2(entry.total + q.totalTtc);
    acc[q.status] = entry;
    return acc;
  }, {});
  const quoteSummary = Object.entries(quotesByStatus)
    .map(([status, info]) => `${status}: ${info.count} (${info.total.toFixed(2)} € TTC)`)
    .join(', ');

  // Invoices & Payments
  const activeInvoices = invoices.filter((inv) => inv.status !== 'Annulée');
  const totalInvoicedTtc = round2(activeInvoices.reduce((s, inv) => s + inv.totalTtc, 0));
  const totalCollectedFromPayments = round2(payments.reduce((s, p) => s + p.amount, 0));
  const totalRemaining = round2(
    activeInvoices.reduce((s, inv) => s + getInvoiceRemainingAmount(inv, payments), 0),
  );
  const collectionRate =
    totalInvoicedTtc > 0 ? round2((totalCollectedFromPayments / totalInvoicedTtc) * 100) : 0;

  const invoiceLines = activeInvoices
    .map((inv) => {
      const status = getEffectiveInvoiceStatus(inv, todayIso);
      const paid = getInvoicePaidAmount(inv.id, payments);
      const rem = getInvoiceRemainingAmount(inv, payments);
      return `- ${inv.number} | ${clientMap.get(inv.clientId) ?? 'Client supprimé'} | Statut: ${status} | Total TTC: ${inv.totalTtc.toFixed(2)} € | Payé: ${paid.toFixed(2)} € | Reste dû: ${rem.toFixed(2)} € | Échéance: ${inv.dueDate}`;
    })
    .join('\n');

  // Finances (unified P&L over last 6 months without double-counting payments)
  const monthKeys = getRecentMonthKeys(6, now);
  const monthlyFinance = monthKeys
    .map((mk) => {
      const payRev = payments
        .filter((p) => getMonthKeyFromDate(p.date) === mk)
        .reduce((s, p) => s + p.amount, 0);
      const manualRev = financeTransactions
        .filter(
          (t) => t.status === 'Réalisé' && t.type === 'Revenu' && getMonthKeyFromDate(t.date) === mk,
        )
        .reduce((s, t) => s + t.amount, 0);
      const exp = financeTransactions
        .filter(
          (t) => t.status === 'Réalisé' && t.type === 'Dépense' && getMonthKeyFromDate(t.date) === mk,
        )
        .reduce((s, t) => s + t.amount, 0);
      const rev = round2(payRev + manualRev);
      const expenses = round2(exp);
      const profit = round2(rev - expenses);
      const margin = rev > 0 ? ((profit / rev) * 100).toFixed(1) : '0.0';
      return `- ${getMonthLongLabel(mk)} : Revenus ${rev.toFixed(2)} € (dont paiements clients ${payRev.toFixed(2)} €) | Dépenses ${expenses.toFixed(2)} € | Bénéfice net ${profit.toFixed(2)} € | Marge ${margin} %`;
    })
    .join('\n');

  const expByCat = new Map<string, number>();
  financeTransactions
    .filter((t) => t.type === 'Dépense' && t.status === 'Réalisé')
    .forEach((t) => {
      expByCat.set(t.category, round2((expByCat.get(t.category) ?? 0) + t.amount));
    });
  const expenseCatSummary = Array.from(expByCat.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([cat, val]) => `- ${cat} : ${val.toFixed(2)} €`)
    .join('\n');

  // Planned expenses
  const plannedExpenses = financeTransactions
    .filter((t) => t.type === 'Dépense' && t.status === 'Planifié')
    .map((t) => `- ${t.title} (${t.amount.toFixed(2)} €, échéance ${t.date})`)
    .join('\n');

  // Upcoming calendar events
  const upcomingEvents = events
    .filter((ev) => ev.status === 'Planifié' && ev.date >= todayIso)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6)
    .map((ev) => `- ${ev.date} ${ev.startTime} : [${ev.type}] ${ev.title}`)
    .join('\n');

  return [
    `Entreprise : ${company.name} | Date d'analyse : ${todayIso}`,
    '',
    '1. SYNTHÈSE PORTEFEUILLE CLIENTS',
    `- Total clients : ${clients.length} (Actifs: ${activeClients.length}, En attente: ${pendingClients.length}, Inactifs: ${inactiveClients.length})`,
    `- Valeur cumulée des contrats : ${totalContractValue.toFixed(2)} €`,
    topClients || '- Aucun client enregistré',
    '',
    '2. PERFORMANCE DES PACKS',
    packStats || '- Aucun pack',
    '',
    '3. ÉQUIPE & MASSE SALARIALE',
    `- Total collaborateurs : ${employees.length} (Actifs: ${activeEmployees.length})`,
    `- Masse salariale mensuelle estimée (actifs) : ${monthlyPayroll.toFixed(2)} €`,
    '',
    '4. DEVIS',
    `- Total devis : ${quotes.length} (${quoteSummary || 'aucun'})`,
    '',
    '5. FACTURATION & PAIEMENTS',
    `- Total facturé actif : ${totalInvoicedTtc.toFixed(2)} € TTC`,
    `- Total encaissé via paiements : ${totalCollectedFromPayments.toFixed(2)} € TTC`,
    `- Solde restant dû : ${totalRemaining.toFixed(2)} € TTC`,
    `- Taux de recouvrement : ${collectionRate.toFixed(1)} %`,
    invoiceLines || '- Aucune facture active',
    '',
    '6. FINANCES & RENTABILITÉ (6 DERNIERS MOIS)',
    monthlyFinance,
    'Dépenses réalisées par catégorie :',
    expenseCatSummary || '- Aucune dépense enregistrée',
    plannedExpenses ? `Dépenses planifiées :\n${plannedExpenses}` : '',
    '',
    '7. CALENDRIER & DOCUMENTS',
    `- Événements planifiés à venir :`,
    upcomingEvents || '- Aucun événement à venir',
    `- Documents stockés : ${documents.length} fichiers importés/classés (${documents.filter((d) => d.starred).length} favoris).`,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}
