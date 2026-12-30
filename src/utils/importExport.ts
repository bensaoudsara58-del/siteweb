import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  CalendarEvent,
  CalendarEventStatus,
  CalendarEventType,
  Client,
  ClientStatus,
  CompanySettings,
  ContractType,
  DateFormatOption,
  Employee,
  EmployeeStatus,
  FinanceCategory,
  FinanceEntryType,
  FinanceRecurrence,
  FinanceStatus,
  FinanceTransaction,
  Invoice,
  Pack,
  Payment,
  PaymentMethod,
  Quote,
  StoredDocument,
} from '../types/index.ts';
import { exportRowsToCsv, formatDate, getPackNames } from './format.ts';
import { EXPENSE_CATEGORIES, REVENUE_CATEGORIES } from './finance.ts';
import { getInvoicePaidAmount, getInvoiceRemainingAmount, round2 } from './payments.ts';
import { formatCurrencyExact } from './quotes.ts';

export type ImportEntityType = 'clients' | 'employees' | 'finance' | 'events';

export interface FieldDefinition {
  key: string;
  label: string;
  required?: boolean;
  aliases: string[];
  example: string;
}

export const ENTITY_LABELS: Record<ImportEntityType, string> = {
  clients: 'Clients',
  employees: 'Personnels',
  finance: 'Finances',
  events: 'Calendrier',
};

export const IMPORT_FIELDS: Record<ImportEntityType, FieldDefinition[]> = {
  clients: [
    { key: 'companyName', label: 'Entreprise', required: true, aliases: ['entreprise', 'societe', 'company', 'companyname', 'nom entreprise', 'client'], example: 'Studio Soleil' },
    { key: 'contactFirstName', label: 'Prénom contact', aliases: ['prenom', 'prenom contact', 'firstname', 'contactfirstname'], example: 'Camille' },
    { key: 'contactLastName', label: 'Nom contact', aliases: ['nom', 'nom contact', 'lastname', 'contactlastname', 'responsable'], example: 'Martin' },
    { key: 'email', label: 'E-mail', required: true, aliases: ['email', 'e-mail', 'mail', 'courriel'], example: 'contact@studiosoleil.fr' },
    { key: 'phone', label: 'Téléphone', aliases: ['telephone', 'tel', 'phone', 'mobile'], example: '+33 6 12 34 56 78' },
    { key: 'sector', label: 'Secteur', aliases: ['secteur', 'activite', 'sector', 'industrie'], example: 'Mode & E-commerce' },
    { key: 'city', label: 'Ville', aliases: ['ville', 'city'], example: 'Paris' },
    { key: 'country', label: 'Pays', aliases: ['pays', 'country'], example: 'France' },
    { key: 'address', label: 'Adresse', aliases: ['adresse', 'address'], example: '12 Rue de la Paix' },
    { key: 'website', label: 'Site web', aliases: ['site', 'site web', 'website', 'url'], example: 'https://studiosoleil.fr' },
    { key: 'contractAmount', label: 'Montant contrat (€)', aliases: ['montant', 'montant contrat', 'ca', 'budget', 'contractamount', 'prix'], example: '4500' },
    { key: 'status', label: 'Statut', aliases: ['statut', 'status', 'etat'], example: 'Actif' },
    { key: 'registrationDate', label: 'Date inscription', aliases: ['inscription', 'date inscription', 'registrationdate', 'date'], example: '2026-12-01' },
    { key: 'startDate', label: 'Début contrat', aliases: ['debut', 'debut contrat', 'startdate'], example: '2026-12-01' },
    { key: 'endDate', label: 'Fin contrat', aliases: ['fin', 'fin contrat', 'enddate'], example: '2027-12-01' },
    { key: 'packs', label: 'Packs', aliases: ['pack', 'packs', 'packs souscrits', 'services', 'offre'], example: 'SEO, SEA' },
    { key: 'description', label: 'Description', aliases: ['description', 'notes', 'commentaire'], example: 'Accompagnement acquisition digitale' },
  ],
  employees: [
    { key: 'firstName', label: 'Prénom', required: true, aliases: ['prenom', 'firstname', 'first name'], example: 'Julien' },
    { key: 'lastName', label: 'Nom', required: true, aliases: ['nom', 'lastname', 'last name'], example: 'Durand' },
    { key: 'email', label: 'E-mail', required: true, aliases: ['email', 'e-mail', 'mail', 'courriel'], example: 'j.durand@expertdigital.fr' },
    { key: 'phone', label: 'Téléphone', aliases: ['telephone', 'tel', 'phone'], example: '+33 6 98 76 54 32' },
    { key: 'position', label: 'Poste', aliases: ['poste', 'role', 'metier', 'position', 'fonction'], example: 'Consultant SEA' },
    { key: 'department', label: 'Département', aliases: ['departement', 'pole', 'equipe', 'department', 'service'], example: 'SEO / SEA' },
    { key: 'contractType', label: 'Type contrat', aliases: ['contrat', 'type contrat', 'contracttype'], example: 'CDI' },
    { key: 'monthlySalary', label: 'Salaire mensuel (€)', aliases: ['salaire', 'salaire mensuel', 'monthlysalary', 'remuneration'], example: '3800' },
    { key: 'hireDate', label: "Date d'embauche", aliases: ['embauche', 'date embauche', 'hiredate', 'date'], example: '2026-09-01' },
    { key: 'status', label: 'Statut', aliases: ['statut', 'status'], example: 'Actif' },
    { key: 'address', label: 'Adresse', aliases: ['adresse', 'address'], example: '5 Avenue Foch, Lyon' },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'description', 'commentaire'], example: 'Expert Google Ads & Meta Ads' },
  ],
  finance: [
    { key: 'type', label: 'Type (Revenu / Dépense)', required: true, aliases: ['type', 'nature', 'sens'], example: 'Dépense' },
    { key: 'title', label: 'Libellé', required: true, aliases: ['libelle', 'titre', 'title', 'nom', 'operation'], example: 'Licence Figma Pro' },
    { key: 'category', label: 'Catégorie', aliases: ['categorie', 'category', 'poste'], example: 'Outils & logiciels SaaS' },
    { key: 'amount', label: 'Montant (€)', required: true, aliases: ['montant', 'amount', 'prix', 'somme', 'total'], example: '450' },
    { key: 'date', label: 'Date', required: true, aliases: ['date', 'jour', 'echeance'], example: '2026-12-15' },
    { key: 'method', label: 'Mode règlement', aliases: ['mode', 'methode', 'paiement', 'method', 'reglement'], example: 'Carte bancaire' },
    { key: 'status', label: 'Statut (Réalisé / Planifié)', aliases: ['statut', 'status', 'etat'], example: 'Réalisé' },
    { key: 'recurrence', label: 'Récurrence', aliases: ['recurrence', 'frequence', 'periodicite'], example: 'Mensuel' },
    { key: 'vendorOrSource', label: 'Tiers / Fournisseur', aliases: ['tiers', 'fournisseur', 'source', 'vendor', 'vendororsource'], example: 'Figma Inc.' },
    { key: 'reference', label: 'Référence', aliases: ['reference', 'ref', 'numero'], example: 'FIG-2026-12' },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'description', 'observations'], example: 'Abonnement mensuel design' },
  ],
  events: [
    { key: 'title', label: 'Titre', required: true, aliases: ['titre', 'title', 'nom', 'objet', 'evenement'], example: 'Réunion bilan client' },
    { key: 'type', label: 'Type', aliases: ['type', 'categorie'], example: 'Rendez-vous' },
    { key: 'status', label: 'Statut', aliases: ['statut', 'status'], example: 'Planifié' },
    { key: 'date', label: 'Date', required: true, aliases: ['date', 'jour'], example: '2026-12-28' },
    { key: 'startTime', label: 'Heure début', aliases: ['heure debut', 'debut', 'starttime', 'heure'], example: '10:00' },
    { key: 'endTime', label: 'Heure fin', aliases: ['heure fin', 'fin', 'endtime'], example: '11:00' },
    { key: 'location', label: 'Lieu / Lien', aliases: ['lieu', 'location', 'lien', 'salle', 'visio'], example: 'Bureau Paris' },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'description', 'commentaire'], example: 'Point trimestriel' },
  ],
};

function normalizeHeader(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function autoMapColumns(
  headers: string[],
  entity: ImportEntityType,
): Record<string, string> {
  const mapping: Record<string, string> = {};
  const normalizedHeaders = headers.map((h) => ({ raw: h, norm: normalizeHeader(h) }));

  for (const field of IMPORT_FIELDS[entity]) {
    const candidates = [field.key, field.label, ...field.aliases].map(normalizeHeader);
    const exact = normalizedHeaders.find((h) => candidates.includes(h.norm));
    if (exact) {
      mapping[field.key] = exact.raw;
      continue;
    }
    const partial = normalizedHeaders.find((h) =>
      candidates.some((c) => c.length >= 3 && (h.norm.includes(c) || c.includes(h.norm))),
    );
    if (partial) {
      mapping[field.key] = partial.raw;
    }
  }
  return mapping;
}

export interface ParsedSpreadsheet {
  sheetNames: string[];
  activeSheet: string;
  headers: string[];
  rows: Array<Record<string, string>>;
}

export async function parseSpreadsheetFile(
  file: File,
  preferredSheet?: string,
): Promise<ParsedSpreadsheet> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetNames = workbook.SheetNames;
  if (!sheetNames.length) {
    throw new Error('Le fichier ne contient aucune feuille exploitable.');
  }
  const activeSheet =
    preferredSheet && sheetNames.includes(preferredSheet) ? preferredSheet : sheetNames[0];
  const sheet = workbook.Sheets[activeSheet];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (!rawMatrix.length) {
    return { sheetNames, activeSheet, headers: [], rows: [] };
  }

  const headerRow = (rawMatrix[0] as unknown[]).map((cell, i) => {
    const txt = String(cell ?? '').trim();
    return txt || `Colonne ${i + 1}`;
  });

  const rows: Array<Record<string, string>> = [];
  for (let r = 1; r < rawMatrix.length; r++) {
    const cells = rawMatrix[r] as unknown[];
    const obj: Record<string, string> = {};
    let hasValue = false;
    headerRow.forEach((h, idx) => {
      const val = cells[idx];
      let str = '';
      if (val instanceof Date && !Number.isNaN(val.getTime())) {
        str = `${val.getFullYear()}-${String(val.getMonth() + 1).padStart(2, '0')}-${String(val.getDate()).padStart(2, '0')}`;
      } else if (val !== null && val !== undefined) {
        str = String(val).trim();
      }
      if (str) hasValue = true;
      obj[h] = str;
    });
    if (hasValue) rows.push(obj);
  }

  return { sheetNames, activeSheet, headers: headerRow, rows };
}

function parseFlexibleDate(raw: string, fallback: string): string {
  const s = (raw || '').trim();
  if (!s) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const frMatch = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (frMatch) {
    const [, d, m, y] = frMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  }
  return fallback;
}

function parseNumber(raw: string): number {
  const cleaned = (raw || '')
    .replace(/\u202f|\u00a0|\s/g, '')
    .replace(/[€$£]/g, '')
    .replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface PreviewRowResult<T = unknown> {
  rowIndex: number;
  status: 'valid' | 'duplicate' | 'error';
  message: string;
  label: string;
  data?: T;
}

export function buildClientImportPreview(
  rows: Array<Record<string, string>>,
  mapping: Record<string, string>,
  existingClients: Client[],
  packs: Pack[],
): PreviewRowResult<Omit<Client, 'id' | 'createdAt'>>[] {
  const seenEmails = new Set(existingClients.map((c) => c.email.trim().toLowerCase()));
  const seenNames = new Set(existingClients.map((c) => c.companyName.trim().toLowerCase()));
  const today = todayIso();

  return rows.map((row, idx) => {
    const get = (key: string) => (mapping[key] ? (row[mapping[key]] ?? '').trim() : '');
    const companyName = get('companyName');
    const email = get('email');
    if (!companyName || !email) {
      return {
        rowIndex: idx + 2,
        status: 'error',
        label: companyName || email || `Ligne ${idx + 2}`,
        message: 'Entreprise et e-mail obligatoires.',
      };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return {
        rowIndex: idx + 2,
        status: 'error',
        label: companyName,
        message: `E-mail invalide (${email}).`,
      };
    }
    if (seenEmails.has(email.toLowerCase()) || seenNames.has(companyName.toLowerCase())) {
      return {
        rowIndex: idx + 2,
        status: 'duplicate',
        label: companyName,
        message: 'Doublon détecté (entreprise ou e-mail existant).',
      };
    }

    seenEmails.add(email.toLowerCase());
    seenNames.add(companyName.toLowerCase());

    const rawStatus = normalizeHeader(get('status'));
    const status: ClientStatus =
      rawStatus.includes('inact') ? 'Inactif' : rawStatus.includes('attent') ? 'En attente' : 'Actif';

    const rawPacks = get('packs');
    const packIds = rawPacks
      ? rawPacks
          .split(/[,;|]/)
          .map((token) => normalizeHeader(token))
          .filter(Boolean)
          .map((tok) =>
            packs.find(
              (p) =>
                normalizeHeader(p.name).includes(tok) ||
                normalizeHeader(p.slug).includes(tok) ||
                tok.includes(normalizeHeader(p.slug)),
            )?.id,
          )
          .filter((id): id is string => Boolean(id))
      : [];

    const regDate = parseFlexibleDate(get('registrationDate'), today);
    const amount = Math.max(0, round2(parseNumber(get('contractAmount'))));

    return {
      rowIndex: idx + 2,
      status: 'valid',
      label: companyName,
      message: `${email} · ${amount} € · ${status}`,
      data: {
        companyName,
        contactFirstName: get('contactFirstName'),
        contactLastName: get('contactLastName'),
        email,
        phone: get('phone'),
        address: get('address'),
        city: get('city'),
        country: get('country') || 'France',
        sector: get('sector') || 'Services',
        website: get('website'),
        registrationDate: regDate,
        packIds: Array.from(new Set(packIds)),
        contractAmount: amount,
        startDate: parseFlexibleDate(get('startDate'), regDate),
        endDate: parseFlexibleDate(get('endDate'), ''),
        status,
        description: get('description'),
      },
    };
  });
}

export function buildEmployeeImportPreview(
  rows: Array<Record<string, string>>,
  mapping: Record<string, string>,
  existingEmployees: Employee[],
): PreviewRowResult<Omit<Employee, 'id' | 'createdAt'>>[] {
  const seenEmails = new Set(existingEmployees.map((e) => e.email.trim().toLowerCase()));
  const today = todayIso();

  return rows.map((row, idx) => {
    const get = (key: string) => (mapping[key] ? (row[mapping[key]] ?? '').trim() : '');
    const firstName = get('firstName');
    const lastName = get('lastName');
    const email = get('email');
    if (!firstName || !lastName || !email) {
      return {
        rowIndex: idx + 2,
        status: 'error',
        label: `${firstName} ${lastName}`.trim() || email || `Ligne ${idx + 2}`,
        message: 'Prénom, nom et e-mail obligatoires.',
      };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return {
        rowIndex: idx + 2,
        status: 'error',
        label: `${firstName} ${lastName}`,
        message: `E-mail invalide (${email}).`,
      };
    }
    if (seenEmails.has(email.toLowerCase())) {
      return {
        rowIndex: idx + 2,
        status: 'duplicate',
        label: `${firstName} ${lastName}`,
        message: 'Un collaborateur utilise déjà cet e-mail.',
      };
    }
    seenEmails.add(email.toLowerCase());

    const rawContract = normalizeHeader(get('contractType'));
    const contractType: ContractType =
      rawContract === 'cdd'
        ? 'CDD'
        : rawContract.includes('free')
          ? 'Freelance'
          : rawContract.includes('stag')
            ? 'Stage'
            : rawContract.includes('alt')
              ? 'Alternance'
              : 'CDI';

    const rawStatus = normalizeHeader(get('status'));
    const status: EmployeeStatus = rawStatus.includes('inact') ? 'Inactif' : 'Actif';
    const salary = parseNumber(get('monthlySalary'));

    return {
      rowIndex: idx + 2,
      status: 'valid',
      label: `${firstName} ${lastName}`,
      message: `${get('position') || 'Collaborateur'} · ${contractType} · ${status}`,
      data: {
        firstName,
        lastName,
        email,
        phone: get('phone'),
        position: get('position') || 'Collaborateur',
        department: get('department') || 'Général',
        hireDate: parseFlexibleDate(get('hireDate'), today),
        contractType,
        monthlySalary: salary > 0 ? round2(salary) : null,
        status,
        address: get('address'),
        notes: get('notes'),
      },
    };
  });
}

export function buildFinanceImportPreview(
  rows: Array<Record<string, string>>,
  mapping: Record<string, string>,
): PreviewRowResult<Omit<FinanceTransaction, 'id' | 'createdAt'>>[] {
  const today = todayIso();

  return rows.map((row, idx) => {
    const get = (key: string) => (mapping[key] ? (row[mapping[key]] ?? '').trim() : '');
    const title = get('title');
    const amount = round2(Math.abs(parseNumber(get('amount'))));
    if (!title || amount <= 0) {
      return {
        rowIndex: idx + 2,
        status: 'error',
        label: title || `Ligne ${idx + 2}`,
        message: 'Libellé et montant > 0 € obligatoires.',
      };
    }

    const rawType = normalizeHeader(get('type'));
    const type: FinanceEntryType =
      rawType.includes('rev') || rawType.includes('entr') || rawType.includes('income') || parseNumber(get('amount')) > 0 && rawType === ''
        ? rawType.includes('dep') || rawType.includes('char') || rawType.includes('exp')
          ? 'Dépense'
          : rawType.includes('rev') || rawType.includes('entr') || rawType.includes('income')
            ? 'Revenu'
            : 'Dépense'
        : 'Dépense';

    const allowedCats: FinanceCategory[] =
      type === 'Revenu' ? REVENUE_CATEGORIES : EXPENSE_CATEGORIES;
    const rawCat = normalizeHeader(get('category'));
    const matchedCat =
      allowedCats.find((c) => normalizeHeader(c).includes(rawCat) && rawCat.length >= 3) ??
      allowedCats[allowedCats.length - 1];

    const rawMethod = normalizeHeader(get('method'));
    const method: PaymentMethod = rawMethod.includes('cart')
      ? 'Carte bancaire'
      : rawMethod.includes('cheq')
        ? 'Chèque'
        : rawMethod.includes('prel')
          ? 'Prélèvement'
          : rawMethod.includes('esp')
            ? 'Espèces'
            : 'Virement bancaire';

    const rawStatus = normalizeHeader(get('status'));
    const status: FinanceStatus = rawStatus.includes('plan') || rawStatus.includes('prev') ? 'Planifié' : 'Réalisé';

    const rawRec = normalizeHeader(get('recurrence'));
    const recurrence: FinanceRecurrence = rawRec.includes('mens')
      ? 'Mensuel'
      : rawRec.includes('trim')
        ? 'Trimestriel'
        : rawRec.includes('annu')
          ? 'Annuel'
          : 'Ponctuel';

    const date = parseFlexibleDate(get('date'), today);

    return {
      rowIndex: idx + 2,
      status: 'valid',
      label: title,
      message: `${type} · ${type === 'Revenu' ? '+' : '-'}${amount.toFixed(2)} € · ${date}`,
      data: {
        type,
        title,
        category: matchedCat,
        amount,
        date,
        method,
        status,
        recurrence,
        vendorOrSource: get('vendorOrSource'),
        reference: get('reference'),
        notes: get('notes'),
      },
    };
  });
}

export function buildEventImportPreview(
  rows: Array<Record<string, string>>,
  mapping: Record<string, string>,
): PreviewRowResult<Omit<CalendarEvent, 'id' | 'createdAt'>>[] {
  const today = todayIso();

  return rows.map((row, idx) => {
    const get = (key: string) => (mapping[key] ? (row[mapping[key]] ?? '').trim() : '');
    const title = get('title');
    if (!title) {
      return {
        rowIndex: idx + 2,
        status: 'error',
        label: `Ligne ${idx + 2}`,
        message: "Le titre de l'événement est obligatoire.",
      };
    }
    const rawType = normalizeHeader(get('type'));
    const type: CalendarEventType = rawType.includes('reun')
      ? 'Réunion'
      : rawType.includes('eche') || rawType.includes('dead')
        ? 'Échéance'
        : 'Rendez-vous';

    const rawStatus = normalizeHeader(get('status'));
    const status: CalendarEventStatus = rawStatus.includes('term')
      ? 'Terminé'
      : rawStatus.includes('annu')
        ? 'Annulé'
        : 'Planifié';

    const date = parseFlexibleDate(get('date'), today);
    const startTime = /^\d{2}:\d{2}$/.test(get('startTime')) ? get('startTime') : '09:00';
    const endTime = /^\d{2}:\d{2}$/.test(get('endTime')) ? get('endTime') : '10:00';

    return {
      rowIndex: idx + 2,
      status: 'valid',
      label: title,
      message: `${type} · ${date} (${startTime}–${endTime})`,
      data: {
        title,
        type,
        status,
        date,
        startTime,
        endTime,
        location: get('location'),
        employeeIds: [],
        notes: get('notes'),
      },
    };
  });
}

// --- Download Import Templates ---
export function downloadImportTemplate(entity: ImportEntityType, format: 'xlsx' | 'csv'): void {
  const fields = IMPORT_FIELDS[entity];
  const headers = fields.map((f) => f.label);
  const exampleRow = fields.map((f) => f.example);

  if (format === 'csv') {
    exportRowsToCsv(`modele-import-${entity}.csv`, headers, [exampleRow]);
    return;
  }

  const obj: Record<string, string> = {};
  fields.forEach((f) => {
    obj[f.label] = f.example;
  });
  const ws = XLSX.utils.json_to_sheet([obj]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, ENTITY_LABELS[entity]);
  XLSX.writeFile(wb, `modele-import-${entity}.xlsx`);
}

// --- Export Helpers (Full & Per-Entity Excel / CSV / PDF) ---
export interface FullDatabaseSnapshot {
  company: CompanySettings;
  dateFormat: DateFormatOption;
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

export function exportAllDataToExcel(db: FullDatabaseSnapshot): void {
  const wb = XLSX.utils.book_new();
  const clientName = (id?: string) =>
    id ? db.clients.find((c) => c.id === id)?.companyName ?? '' : '';

  const totalRevPay = round2(db.payments.reduce((s, p) => s + p.amount, 0));
  const totalRevManual = round2(
    db.financeTransactions
      .filter((t) => t.type === 'Revenu' && t.status === 'Réalisé')
      .reduce((s, t) => s + t.amount, 0),
  );
  const totalExp = round2(
    db.financeTransactions
      .filter((t) => t.type === 'Dépense' && t.status === 'Réalisé')
      .reduce((s, t) => s + t.amount, 0),
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet([
      { Indicateur: 'Entreprise', Valeur: db.company.name },
      { Indicateur: "Date d'export", Valeur: formatDate(todayIso(), db.dateFormat) },
      { Indicateur: 'Clients', Valeur: db.clients.length },
      { Indicateur: 'Personnels', Valeur: db.employees.length },
      { Indicateur: 'Packs', Valeur: db.packs.length },
      { Indicateur: 'Devis', Valeur: db.quotes.length },
      { Indicateur: 'Factures', Valeur: db.invoices.length },
      { Indicateur: 'Paiements clients (€)', Valeur: totalRevPay },
      { Indicateur: 'Autres revenus réalisés (€)', Valeur: totalRevManual },
      { Indicateur: 'Dépenses réalisées (€)', Valeur: totalExp },
      { Indicateur: 'Bénéfice net réalisé (€)', Valeur: round2(totalRevPay + totalRevManual - totalExp) },
      { Indicateur: 'Événements calendrier', Valeur: db.events.length },
      { Indicateur: 'Documents classés', Valeur: db.documents.length },
    ]),
    'Synthèse',
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      db.clients.map((c) => ({
        Entreprise: c.companyName,
        'Prénom contact': c.contactFirstName,
        'Nom contact': c.contactLastName,
        'E-mail': c.email,
        Téléphone: c.phone,
        Secteur: c.sector,
        Ville: c.city,
        Pays: c.country,
        Packs: getPackNames(c.packIds, db.packs),
        'Montant contrat (€)': c.contractAmount,
        Inscription: formatDate(c.registrationDate, db.dateFormat),
        Statut: c.status,
      })),
    ),
    'Clients',
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      db.employees.map((e) => ({
        Prénom: e.firstName,
        Nom: e.lastName,
        'E-mail': e.email,
        Téléphone: e.phone,
        Poste: e.position,
        Département: e.department,
        Contrat: e.contractType,
        'Salaire mensuel (€)': e.monthlySalary ?? '',
        Embauche: formatDate(e.hireDate, db.dateFormat),
        Statut: e.status,
      })),
    ),
    'Personnels',
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      db.quotes.map((q) => ({
        Numéro: q.number,
        Objet: q.title,
        Client: clientName(q.clientId),
        Émission: formatDate(q.issueDate, db.dateFormat),
        Validité: formatDate(q.validUntil, db.dateFormat),
        'Total HT (€)': q.totalHt,
        'TVA (€)': q.vatAmount,
        'Total TTC (€)': q.totalTtc,
        Statut: q.status,
      })),
    ),
    'Devis',
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      db.invoices.map((inv) => ({
        Numéro: inv.number,
        Objet: inv.title,
        Client: clientName(inv.clientId),
        Émission: formatDate(inv.issueDate, db.dateFormat),
        Échéance: formatDate(inv.dueDate, db.dateFormat),
        'Total TTC (€)': inv.totalTtc,
        'Payé (€)': getInvoicePaidAmount(inv.id, db.payments),
        'Reste dû (€)': getInvoiceRemainingAmount(inv, db.payments),
        Statut: inv.status,
      })),
    ),
    'Factures',
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      db.payments.map((p) => ({
        Date: formatDate(p.date, db.dateFormat),
        Facture: p.invoiceNumber,
        Client: clientName(p.clientId),
        'Montant (€)': p.amount,
        Mode: p.method,
        Référence: p.reference,
      })),
    ),
    'Paiements',
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      db.financeTransactions.map((t) => ({
        Date: formatDate(t.date, db.dateFormat),
        Type: t.type,
        Libellé: t.title,
        Catégorie: t.category,
        'Montant (€)': t.type === 'Revenu' ? t.amount : -t.amount,
        Mode: t.method,
        Statut: t.status,
        Récurrence: t.recurrence,
        Tiers: t.vendorOrSource,
        Référence: t.reference,
      })),
    ),
    'Finances',
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      db.events.map((ev) => ({
        Date: formatDate(ev.date, db.dateFormat),
        Début: ev.startTime,
        Fin: ev.endTime,
        Titre: ev.title,
        Type: ev.type,
        Statut: ev.status,
        Client: clientName(ev.clientId),
        Lieu: ev.location,
      })),
    ),
    'Calendrier',
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      db.documents.map((d) => ({
        Nom: d.name,
        Dossier: d.folder,
        Client: clientName(d.clientId),
        Référence: d.reference,
        Fichier: d.fileName,
        'Taille (o)': d.sizeBytes,
        Tags: d.tags.join(', '),
      })),
    ),
    'Documents',
  );

  XLSX.writeFile(wb, `export-complet-expert-digital-${todayIso()}.xlsx`);
}

export function exportAllDataToPdf(db: FullDatabaseSnapshot): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  const pageWidth = 210;
  const pdfMoney = (v: number) => formatCurrencyExact(v).replace(/\u202f|\u00a0/g, ' ');
  const clientName = (id?: string) =>
    id ? db.clients.find((c) => c.id === id)?.companyName ?? '—' : '—';

  // Header
  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(`${db.company.name || 'Expert Digital'} — Export global`, margin, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(191, 219, 254);
  doc.text(`Généré le ${formatDate(todayIso(), db.dateFormat)} · Synthèse complète de la base`, margin, 24);

  const totalRevPay = round2(db.payments.reduce((s, p) => s + p.amount, 0));
  const totalRevManual = round2(
    db.financeTransactions
      .filter((t) => t.type === 'Revenu' && t.status === 'Réalisé')
      .reduce((s, t) => s + t.amount, 0),
  );
  const totalExp = round2(
    db.financeTransactions
      .filter((t) => t.type === 'Dépense' && t.status === 'Réalisé')
      .reduce((s, t) => s + t.amount, 0),
  );
  const totalNet = round2(totalRevPay + totalRevManual - totalExp);

  autoTable(doc, {
    startY: 42,
    head: [['Indicateur', 'Valeur']],
    body: [
      ['Clients enregistrés (actifs)', `${db.clients.length} (${db.clients.filter((c) => c.status === 'Actif').length} actifs)`],
      ['Collaborateurs (actifs)', `${db.employees.length} (${db.employees.filter((e) => e.status === 'Actif').length} actifs)`],
      ['Devis / Factures / Paiements', `${db.quotes.length} devis · ${db.invoices.length} factures · ${db.payments.length} paiements`],
      ['Revenus encaissés cumulés', pdfMoney(totalRevPay + totalRevManual)],
      ['Dépenses réalisées cumulées', pdfMoney(totalExp)],
      ['Bénéfice net réalisé', pdfMoney(totalNet)],
      ['Événements / Documents', `${db.events.length} événements · ${db.documents.length} documents`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [37, 99, 235] },
    styles: { fontSize: 9 },
  });

  const afterKpi = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 100;
  doc.setTextColor(17, 24, 39);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Portefeuille clients', margin, afterKpi + 10);

  autoTable(doc, {
    startY: afterKpi + 14,
    head: [['Entreprise', 'Contact', 'Secteur', 'Contrat', 'Statut']],
    body: db.clients.slice(0, 40).map((c) => [
      c.companyName,
      `${c.contactFirstName} ${c.contactLastName}`.trim(),
      c.sector,
      pdfMoney(c.contractAmount),
      c.status,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [17, 24, 39], fontSize: 8 },
    styles: { fontSize: 7.8 },
  });

  doc.addPage();
  doc.setTextColor(17, 24, 39);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Facturation & soldes clients', margin, 18);

  autoTable(doc, {
    startY: 22,
    head: [['N°', 'Client', 'Échéance', 'Total TTC', 'Payé', 'Reste dû', 'Statut']],
    body: db.invoices.map((inv) => [
      inv.number,
      clientName(inv.clientId),
      formatDate(inv.dueDate, db.dateFormat),
      pdfMoney(inv.totalTtc),
      pdfMoney(getInvoicePaidAmount(inv.id, db.payments)),
      pdfMoney(getInvoiceRemainingAmount(inv, db.payments)),
      inv.status,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235], fontSize: 8 },
    styles: { fontSize: 7.8 },
  });

  const afterInv = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 90;
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Équipe Expert Digital', margin, afterInv + 10);

  autoTable(doc, {
    startY: afterInv + 14,
    head: [['Collaborateur', 'Poste', 'Département', 'Contrat', 'Statut']],
    body: db.employees.map((e) => [
      `${e.firstName} ${e.lastName}`,
      e.position,
      e.department,
      e.contractType,
      e.status,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [17, 24, 39], fontSize: 8 },
    styles: { fontSize: 7.8 },
  });

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`${db.company.name || 'Expert Digital'} · Export global confidentiel`, margin, 290);
    doc.text(`Page ${i} / ${pageCount}`, pageWidth - margin, 290, { align: 'right' });
  }

  doc.save(`export-global-expert-digital-${todayIso()}.pdf`);
}

export function exportEntityTable(
  entity: 'clients' | 'employees' | 'quotes' | 'invoices' | 'payments' | 'finance' | 'events' | 'documents',
  format: 'xlsx' | 'csv' | 'pdf',
  db: FullDatabaseSnapshot,
): void {
  const clientName = (id?: string) =>
    id ? db.clients.find((c) => c.id === id)?.companyName ?? '' : '';
  const pdfMoney = (v: number) => formatCurrencyExact(v).replace(/\u202f|\u00a0/g, ' ');

  let title = '';
  let headers: string[] = [];
  let rows: Array<Array<string | number>> = [];

  switch (entity) {
    case 'clients':
      title = 'Clients';
      headers = ['Entreprise', 'Contact', 'E-mail', 'Téléphone', 'Secteur', 'Contrat (€)', 'Statut'];
      rows = db.clients.map((c) => [
        c.companyName,
        `${c.contactFirstName} ${c.contactLastName}`.trim(),
        c.email,
        c.phone,
        c.sector,
        c.contractAmount,
        c.status,
      ]);
      break;
    case 'employees':
      title = 'Personnels';
      headers = ['Prénom', 'Nom', 'E-mail', 'Poste', 'Département', 'Contrat', 'Salaire (€)', 'Statut'];
      rows = db.employees.map((e) => [
        e.firstName,
        e.lastName,
        e.email,
        e.position,
        e.department,
        e.contractType,
        e.monthlySalary ?? '',
        e.status,
      ]);
      break;
    case 'quotes':
      title = 'Devis';
      headers = ['Numéro', 'Objet', 'Client', 'Émission', 'Validité', 'Total TTC (€)', 'Statut'];
      rows = db.quotes.map((q) => [
        q.number,
        q.title,
        clientName(q.clientId),
        formatDate(q.issueDate, db.dateFormat),
        formatDate(q.validUntil, db.dateFormat),
        q.totalTtc,
        q.status,
      ]);
      break;
    case 'invoices':
      title = 'Factures';
      headers = ['Numéro', 'Client', 'Échéance', 'Total TTC (€)', 'Payé (€)', 'Reste dû (€)', 'Statut'];
      rows = db.invoices.map((inv) => [
        inv.number,
        clientName(inv.clientId),
        formatDate(inv.dueDate, db.dateFormat),
        inv.totalTtc,
        getInvoicePaidAmount(inv.id, db.payments),
        getInvoiceRemainingAmount(inv, db.payments),
        inv.status,
      ]);
      break;
    case 'payments':
      title = 'Paiements';
      headers = ['Date', 'Facture', 'Client', 'Montant (€)', 'Mode', 'Référence'];
      rows = db.payments.map((p) => [
        formatDate(p.date, db.dateFormat),
        p.invoiceNumber,
        clientName(p.clientId),
        p.amount,
        p.method,
        p.reference,
      ]);
      break;
    case 'finance':
      title = 'Finances';
      headers = ['Date', 'Type', 'Libellé', 'Catégorie', 'Montant (€)', 'Statut', 'Tiers'];
      rows = db.financeTransactions.map((t) => [
        formatDate(t.date, db.dateFormat),
        t.type,
        t.title,
        t.category,
        t.type === 'Revenu' ? t.amount : -t.amount,
        t.status,
        t.vendorOrSource,
      ]);
      break;
    case 'events':
      title = 'Calendrier';
      headers = ['Date', 'Début', 'Fin', 'Titre', 'Type', 'Statut', 'Lieu'];
      rows = db.events.map((ev) => [
        formatDate(ev.date, db.dateFormat),
        ev.startTime,
        ev.endTime,
        ev.title,
        ev.type,
        ev.status,
        ev.location,
      ]);
      break;
    case 'documents':
      title = 'Documents';
      headers = ['Nom', 'Dossier', 'Client', 'Référence', 'Fichier', 'Tags'];
      rows = db.documents.map((d) => [
        d.name,
        d.folder,
        clientName(d.clientId),
        d.reference,
        d.fileName,
        d.tags.join(', '),
      ]);
      break;
  }

  const slug = `expert-digital-${entity}-${todayIso()}`;
  if (format === 'csv') {
    exportRowsToCsv(`${slug}.csv`, headers, rows);
    return;
  }
  if (format === 'xlsx') {
    const aoa = [headers, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, title);
    XLSX.writeFile(wb, `${slug}.xlsx`);
    return;
  }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, 297, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`${db.company.name || 'Expert Digital'} — Export ${title} (${rows.length})`, 14, 15);
  autoTable(doc, {
    startY: 30,
    head: [headers],
    body: rows.map((r) =>
      r.map((cell, idx) =>
        headers[idx].includes('(€)') && typeof cell === 'number' ? pdfMoney(cell) : String(cell ?? ''),
      ),
    ),
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235], fontSize: 8 },
    styles: { fontSize: 7.5 },
  });
  doc.save(`${slug}.pdf`);
}
