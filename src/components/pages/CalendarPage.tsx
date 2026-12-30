import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Building2,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type {
  CalendarEvent,
  CalendarEventStatus,
  CalendarEventType,
} from '../../types/index.ts';
import {
  exportEventToIcs,
  exportRowsToCsv,
  formatDate,
  sanitizeSafeUrl,
} from '../../utils/format.ts';
import { Modal } from '../ui/Modal.tsx';

type ViewMode = 'month' | 'week' | 'agenda';

const EVENT_TYPES: CalendarEventType[] = ['Rendez-vous', 'Réunion', 'Échéance'];
const EVENT_STATUSES: CalendarEventStatus[] = ['Planifié', 'Terminé', 'Annulé'];
const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function toIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseIsoDate(str: string): Date {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

function startOfWeekMonday(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = copy.getDay(); // 0 = Sun, 1 = Mon...
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function buildMonthGrid(anchor: Date): Array<{ date: Date; iso: string; inMonth: boolean }> {
  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const start = startOfWeekMonday(firstOfMonth);
  const cells: Array<{ date: Date; iso: string; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    cells.push({
      date: d,
      iso: toIsoDate(d),
      inMonth: d.getMonth() === anchor.getMonth(),
    });
  }
  return cells;
}

function buildWeekDays(anchor: Date): Array<{ date: Date; iso: string }> {
  const start = startOfWeekMonday(anchor);
  const days: Array<{ date: Date; iso: string }> = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    days.push({ date: d, iso: toIsoDate(d) });
  }
  return days;
}

function formatMonthTitle(date: Date): string {
  const formatted = new Intl.DateTimeFormat('fr-FR', {
    month: 'long',
    year: 'numeric',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function formatWeekTitle(anchor: Date): string {
  const days = buildWeekDays(anchor);
  const start = days[0].date;
  const end = days[6].date;
  const fmtDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
  return `${fmtDay.format(start)} — ${fmtDay.format(end)} ${end.getFullYear()}`;
}

function getTypeStyles(type: CalendarEventType): {
  chip: string;
  dot: string;
  text: string;
} {
  switch (type) {
    case 'Rendez-vous':
      return {
        chip: 'bg-blue-50 text-[#2563EB] hover:bg-blue-100/80 dark:bg-blue-500/15 dark:text-[#60A5FA] dark:hover:bg-blue-500/25',
        dot: 'bg-[#2563EB] dark:bg-[#60A5FA]',
        text: 'text-[#2563EB] dark:text-[#60A5FA]',
      };
    case 'Réunion':
      return {
        chip: 'bg-emerald-50 text-[#059669] hover:bg-emerald-100/80 dark:bg-emerald-500/15 dark:text-[#10B981] dark:hover:bg-emerald-500/25',
        dot: 'bg-[#10B981]',
        text: 'text-[#059669] dark:text-[#10B981]',
      };
    case 'Échéance':
    default:
      return {
        chip: 'bg-red-50 text-[#DC2626] hover:bg-red-100/80 dark:bg-red-500/15 dark:text-[#EF4444] dark:hover:bg-red-500/25',
        dot: 'bg-[#EF4444]',
        text: 'text-[#DC2626] dark:text-[#EF4444]',
      };
  }
}

function getStatusColorClass(status: CalendarEventStatus): string {
  if (status === 'Terminé') return 'text-[#10B981]';
  if (status === 'Annulé') return 'text-[#EF4444]';
  return 'text-[#2563EB] dark:text-[#60A5FA]';
}

interface EventFormState {
  title: string;
  type: CalendarEventType;
  status: CalendarEventStatus;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  clientId: string;
  employeeIds: string[];
  notes: string;
}

const emptyEventForm = (dateIso?: string): EventFormState => ({
  title: '',
  type: 'Rendez-vous',
  status: 'Planifié',
  date: dateIso || toIsoDate(new Date()),
  startTime: '10:00',
  endTime: '11:00',
  location: '',
  clientId: '',
  employeeIds: [],
  notes: '',
});

export const CalendarPage: React.FC = () => {
  const {
    events,
    clients,
    employees,
    company,
    addEvent,
    updateEvent,
    deleteEvent,
    preferences,
    askConfirm,
    notify,
    focusTarget,
    clearFocusTarget,
  } = useStore();

  const todayIso = useMemo(() => toIsoDate(new Date()), []);

  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [typeFilter, setTypeFilter] = useState<'Tous' | CalendarEventType>('Tous');
  const [statusFilter, setStatusFilter] = useState<'Tous' | CalendarEventStatus>('Tous');
  const [clientFilter, setClientFilter] = useState<string>('Tous');
  const [searchQuery, setSearchQuery] = useState('');

  // Drag & drop state
  const [draggingEventId, setDraggingEventId] = useState<string | null>(null);
  const [dropTargetIso, setDropTargetIso] = useState<string | null>(null);

  // Modals
  const [detailEvent, setDetailEvent] = useState<CalendarEvent | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EventFormState>(() => emptyEventForm(todayIso));
  const [formError, setFormError] = useState<string | null>(null);

  // Handle deep-link from global Topbar search
  useEffect(() => {
    if (focusTarget?.page === 'calendar') {
      const found = events.find((ev) => ev.id === focusTarget.id);
      if (found) {
        setDetailEvent(found);
        setAnchorDate(parseIsoDate(found.date));
      }
      clearFocusTarget();
    }
  }, [focusTarget, events, clearFocusTarget]);

  const inputClass =
    'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:border-[#60A5FA]';
  const labelClass = 'mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300';

  const getClientName = (clientId?: string) => {
    if (!clientId) return null;
    return clients.find((c) => c.id === clientId)?.companyName ?? null;
  };

  const getEmployeeNames = (ids: string[]) =>
    ids
      .map((id) => {
        const emp = employees.find((e) => e.id === id);
        return emp ? `${emp.firstName} ${emp.lastName}` : null;
      })
      .filter(Boolean) as string[];

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events
      .filter((ev) => {
        if (typeFilter !== 'Tous' && ev.type !== typeFilter) return false;
        if (statusFilter !== 'Tous' && ev.status !== statusFilter) return false;
        if (clientFilter !== 'Tous' && ev.clientId !== clientFilter) return false;
        if (!q) return true;
        const clientLabel = (getClientName(ev.clientId) ?? '').toLowerCase();
        const empLabels = getEmployeeNames(ev.employeeIds).join(' ').toLowerCase();
        return (
          ev.title.toLowerCase().includes(q) ||
          ev.type.toLowerCase().includes(q) ||
          ev.location.toLowerCase().includes(q) ||
          ev.notes.toLowerCase().includes(q) ||
          clientLabel.includes(q) ||
          empLabels.includes(q)
        );
      })
      .sort((a, b) => {
        const cmpDate = a.date.localeCompare(b.date);
        if (cmpDate !== 0) return cmpDate;
        return a.startTime.localeCompare(b.startTime);
      });
  }, [events, typeFilter, statusFilter, clientFilter, searchQuery, clients, employees]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    filteredEvents.forEach((ev) => {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    });
    return map;
  }, [filteredEvents]);

  // Summary counts computed from live store
  const summary = useMemo(() => {
    const weekDays = buildWeekDays(new Date());
    const weekStart = weekDays[0].iso;
    const weekEnd = weekDays[6].iso;
    return {
      today: events.filter((e) => e.date === todayIso && e.status !== 'Annulé').length,
      thisWeek: events.filter(
        (e) => e.date >= weekStart && e.date <= weekEnd && e.status !== 'Annulé',
      ).length,
      deadlines: events.filter(
        (e) => e.type === 'Échéance' && e.status === 'Planifié' && e.date >= todayIso,
      ).length,
      completed: events.filter((e) => e.status === 'Terminé').length,
    };
  }, [events, todayIso]);

  const upcomingEvents = useMemo(() => {
    return events
      .filter((e) => e.date >= todayIso && e.status === 'Planifié')
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
      .slice(0, 6);
  }, [events, todayIso]);

  // Navigation
  const goPrev = () => {
    if (viewMode === 'week') {
      setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7));
    } else {
      setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
    }
  };

  const goNext = () => {
    if (viewMode === 'week') {
      setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7));
    } else {
      setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));
    }
  };

  const goToday = () => setAnchorDate(new Date());

  // Editor handlers
  const openCreateModal = (dateIso?: string) => {
    setEditingId(null);
    setForm(emptyEventForm(dateIso || todayIso));
    setFormError(null);
    setEditorOpen(true);
  };

  const openEditModal = (ev: CalendarEvent) => {
    setEditingId(ev.id);
    setForm({
      title: ev.title,
      type: ev.type,
      status: ev.status,
      date: ev.date,
      startTime: ev.startTime,
      endTime: ev.endTime,
      location: ev.location,
      clientId: ev.clientId ?? '',
      employeeIds: [...ev.employeeIds],
      notes: ev.notes,
    });
    setFormError(null);
    setEditorOpen(true);
  };

  const toggleParticipant = (empId: string) => {
    setForm((prev) => ({
      ...prev,
      employeeIds: prev.employeeIds.includes(empId)
        ? prev.employeeIds.filter((id) => id !== empId)
        : [...prev.employeeIds, empId],
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.title.trim()) {
      setFormError("Veuillez saisir le titre de l'événement.");
      return;
    }
    if (!form.date) {
      setFormError('Veuillez sélectionner une date.');
      return;
    }
    if (form.startTime && form.endTime && form.endTime < form.startTime) {
      setFormError("L'heure de fin doit être postérieure à l'heure de début.");
      return;
    }

    const payload = {
      title: form.title.trim(),
      type: form.type,
      status: form.status,
      date: form.date,
      startTime: form.startTime || '09:00',
      endTime: form.endTime || '10:00',
      location: form.location.trim(),
      clientId: form.clientId || undefined,
      employeeIds: form.employeeIds,
      notes: form.notes.trim(),
    };

    const res = editingId ? updateEvent(editingId, payload) : addEvent(payload);
    if (!res.ok) {
      setFormError(res.error ?? "Impossible d'enregistrer l'événement.");
      return;
    }
    setEditorOpen(false);
    setEditingId(null);
    if (detailEvent && editingId === detailEvent.id) {
      setDetailEvent({ ...detailEvent, ...payload });
    }
  };

  const handleDelete = (ev: CalendarEvent) => {
    askConfirm({
      title: 'Supprimer cet événement ?',
      description: `Vous êtes sur le point de retirer définitivement « ${ev.title} » prévu le ${formatDate(ev.date, preferences.dateFormat)}.`,
      confirmLabel: 'Supprimer',
      onConfirm: () => {
        deleteEvent(ev.id);
        if (detailEvent?.id === ev.id) setDetailEvent(null);
      },
    });
  };

  const handleToggleDone = (ev: CalendarEvent) => {
    const nextStatus: CalendarEventStatus = ev.status === 'Terminé' ? 'Planifié' : 'Terminé';
    updateEvent(ev.id, { status: nextStatus });
    if (detailEvent?.id === ev.id) {
      setDetailEvent({ ...ev, status: nextStatus });
    }
  };

  // Drag and drop rescheduling
  const handleDragStart = (e: React.DragEvent, evId: string) => {
    setDraggingEventId(evId);
    e.dataTransfer.setData('text/plain', evId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOverDay = (e: React.DragEvent, targetIso: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dropTargetIso !== targetIso) setDropTargetIso(targetIso);
  };

  const handleDropOnDay = (e: React.DragEvent, targetIso: string) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || draggingEventId;
    setDraggingEventId(null);
    setDropTargetIso(null);
    if (!id) return;
    const ev = events.find((item) => item.id === id);
    if (!ev || ev.date === targetIso) return;
    updateEvent(ev.id, { date: targetIso });
  };

  const handleDragEnd = () => {
    setDraggingEventId(null);
    setDropTargetIso(null);
  };

  const monthCells = useMemo(() => buildMonthGrid(anchorDate), [anchorDate]);
  const weekDays = useMemo(() => buildWeekDays(anchorDate), [anchorDate]);

  // Group filtered events by date for Agenda view
  const agendaGroups = useMemo(() => {
    const groups: Array<{ iso: string; items: CalendarEvent[] }> = [];
    filteredEvents.forEach((ev) => {
      const existing = groups.find((g) => g.iso === ev.date);
      if (existing) {
        existing.items.push(ev);
      } else {
        groups.push({ iso: ev.date, items: [ev] });
      }
    });
    return groups;
  }, [filteredEvents]);

  const locationHref = detailEvent?.location
    ? /^https?:\/\//i.test(detailEvent.location)
      ? sanitizeSafeUrl(detailEvent.location)
      : null
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
            Calendrier
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Planifiez vos rendez-vous clients, réunions d'équipe et échéances de livraison.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              exportRowsToCsv(
                `expert-digital-calendrier-${new Date().toISOString().slice(0, 10)}.csv`,
                ['Titre', 'Type', 'Statut', 'Date', 'Début', 'Fin', 'Client', 'Participants', 'Lieu / Lien', 'Notes'],
                filteredEvents.map((ev) => [
                  ev.title,
                  ev.type,
                  ev.status,
                  formatDate(ev.date, preferences.dateFormat),
                  ev.startTime,
                  ev.endTime,
                  getClientName(ev.clientId) ?? '',
                  getEmployeeNames(ev.employeeIds).join(', '),
                  ev.location,
                  ev.notes,
                ]),
              );
              notify('success', 'Export CSV téléchargé', `${filteredEvents.length} événement(s) exporté(s).`);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-slate-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => openCreateModal(todayIso)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Nouvel événement
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Aujourd'hui
            </span>
            <CalendarDays className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {summary.today}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Cette semaine
            </span>
            <Clock className="h-4 w-4 text-[#0EA5E9]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {summary.thisWeek}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Échéances à venir
            </span>
            <CalendarClock className="h-4 w-4 text-[#EF4444]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {summary.deadlines}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Terminés
            </span>
            <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {summary.completed}
          </p>
        </div>
      </div>

      {/* Main layout: Calendar + Upcoming sidebar */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-4">
        <div className="xl:col-span-3 space-y-4">
          {/* Toolbar */}
          <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Période précédente"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={goToday}
                  className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-[#111827] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  Aujourd'hui
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Période suivante"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <h3 className="ml-2 text-base font-semibold text-[#111827] dark:text-white whitespace-nowrap">
                  {viewMode === 'week'
                    ? formatWeekTitle(anchorDate)
                    : formatMonthTitle(anchorDate)}
                </h3>
              </div>

              <div className="inline-flex items-center gap-1 rounded-xl bg-[#F3F4F6] p-1 dark:bg-slate-800 self-start sm:self-auto">
                {(
                  [
                    { id: 'month', label: 'Mois' },
                    { id: 'week', label: 'Semaine' },
                    { id: 'agenda', label: 'Agenda' },
                  ] as Array<{ id: ViewMode; label: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setViewMode(mode.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      viewMode === mode.id
                        ? 'bg-white text-[#111827] shadow-sm dark:bg-[#111827] dark:text-white'
                        : 'text-slate-500 hover:text-[#111827] dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2.5 border-t border-slate-100 pt-3 sm:flex-row sm:items-center dark:border-slate-800">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrer par titre, client, participant ou lieu..."
                  className="h-9 w-full rounded-xl border border-slate-200 bg-[#F3F4F6]/80 pl-9 pr-3 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'Tous' | CalendarEventType)}
                aria-label="Filtrer par type"
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
              >
                <option value="Tous">Tous les types</option>
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'Tous' | CalendarEventStatus)}
                aria-label="Filtrer par statut"
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
              >
                <option value="Tous">Tous statuts</option>
                {EVENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
                aria-label="Filtrer par client"
                className="h-9 max-w-[190px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
              >
                <option value="Tous">Tous clients</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* MONTH VIEW */}
          {viewMode === 'month' && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
              <div className="overflow-x-auto">
                <div className="min-w-[680px]">
                  <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40">
                    {WEEKDAY_LABELS.map((day) => (
                      <div
                        key={day}
                        className="px-3 py-2.5 text-center text-xs font-semibold text-slate-500 dark:text-slate-400"
                      >
                        {day}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
                    {monthCells.map((cell) => {
                      const dayEvents = eventsByDate.get(cell.iso) ?? [];
                      const isToday = cell.iso === todayIso;
                      const isDropTarget = dropTargetIso === cell.iso;

                      return (
                        <div
                          key={cell.iso}
                          onDragOver={(e) => handleDragOverDay(e, cell.iso)}
                          onDragLeave={() => {
                            if (dropTargetIso === cell.iso) setDropTargetIso(null);
                          }}
                          onDrop={(e) => handleDropOnDay(e, cell.iso)}
                          onClick={() => openCreateModal(cell.iso)}
                          className={`group min-h-[112px] cursor-pointer p-2 transition-colors ${
                            !cell.inMonth
                              ? 'bg-slate-50/60 dark:bg-slate-900/40'
                              : 'bg-white hover:bg-slate-50/60 dark:bg-[#111827] dark:hover:bg-slate-800/30'
                          } ${isDropTarget ? 'ring-2 ring-inset ring-[#2563EB] bg-blue-50/40 dark:bg-blue-500/10' : ''}`}
                        >
                          <div className="mb-1.5 flex items-center justify-between">
                            <span
                              className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-lg px-1.5 text-xs font-semibold tabular-nums ${
                                isToday
                                  ? 'bg-[#2563EB] text-white'
                                  : cell.inMonth
                                    ? 'text-[#111827] dark:text-slate-200'
                                    : 'text-slate-400 dark:text-slate-600'
                              }`}
                            >
                              {cell.date.getDate()}
                            </span>
                            <span className="opacity-0 text-[11px] font-medium text-[#2563EB] transition-opacity group-hover:opacity-100 dark:text-[#60A5FA]">
                              +
                            </span>
                          </div>

                          <div className="space-y-1">
                            {dayEvents.slice(0, 3).map((ev) => {
                              const style = getTypeStyles(ev.type);
                              const muted = ev.status === 'Terminé' || ev.status === 'Annulé';
                              return (
                                <div
                                  key={ev.id}
                                  role="button"
                                  tabIndex={0}
                                  draggable
                                  onDragStart={(e) => {
                                    e.stopPropagation();
                                    handleDragStart(e, ev.id);
                                  }}
                                  onDragEnd={handleDragEnd}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDetailEvent(ev);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setDetailEvent(ev);
                                    }
                                  }}
                                  className={`flex w-full cursor-grab active:cursor-grabbing items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[11px] font-medium transition-colors ${style.chip} ${
                                    muted ? 'opacity-60 line-through' : ''
                                  } ${draggingEventId === ev.id ? 'opacity-40' : ''}`}
                                  title={`${ev.startTime} · ${ev.title} (${ev.type})`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`}
                                    aria-hidden="true"
                                  />
                                  <span className="shrink-0 tabular-nums opacity-80">
                                    {ev.startTime}
                                  </span>
                                  <span className="truncate">{ev.title}</span>
                                </div>
                              );
                            })}
                            {dayEvents.length > 3 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAnchorDate(cell.date);
                                  setViewMode('agenda');
                                }}
                                className="w-full px-1.5 text-left text-[11px] font-medium text-slate-500 hover:text-[#2563EB] dark:text-slate-400"
                              >
                                +{dayEvents.length - 3} autre{dayEvents.length - 3 > 1 ? 's' : ''}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              <p className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400 dark:border-slate-800">
                Cliquez sur une case pour planifier un événement, ou glissez-déposez un événement pour le replanifier.
              </p>
            </section>
          )}

          {/* WEEK VIEW */}
          {viewMode === 'week' && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
              <div className="overflow-x-auto">
                <div className="grid min-w-[780px] grid-cols-7 divide-x divide-slate-100 dark:divide-slate-800">
                  {weekDays.map((day, idx) => {
                    const dayEvents = eventsByDate.get(day.iso) ?? [];
                    const isToday = day.iso === todayIso;
                    const isDropTarget = dropTargetIso === day.iso;

                    return (
                      <div
                        key={day.iso}
                        onDragOver={(e) => handleDragOverDay(e, day.iso)}
                        onDragLeave={() => {
                          if (dropTargetIso === day.iso) setDropTargetIso(null);
                        }}
                        onDrop={(e) => handleDropOnDay(e, day.iso)}
                        className={`flex min-h-[380px] flex-col ${
                          isDropTarget ? 'bg-blue-50/40 dark:bg-blue-500/10' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-3 dark:border-slate-800">
                          <div>
                            <p className="text-[11px] font-medium text-slate-400">
                              {WEEKDAY_LABELS[idx]}
                            </p>
                            <p
                              className={`mt-0.5 inline-flex h-7 min-w-[28px] items-center justify-center rounded-lg px-1.5 text-sm font-bold tabular-nums ${
                                isToday
                                  ? 'bg-[#2563EB] text-white'
                                  : 'text-[#111827] dark:text-white'
                              }`}
                            >
                              {day.date.getDate()}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => openCreateModal(day.iso)}
                            aria-label={`Ajouter un événement le ${day.iso}`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#2563EB] dark:hover:bg-slate-800"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="flex-1 space-y-2 p-2">
                          {dayEvents.length === 0 ? (
                            <p className="py-6 text-center text-[11px] text-slate-400">
                              Libre
                            </p>
                          ) : (
                            dayEvents.map((ev) => {
                              const style = getTypeStyles(ev.type);
                              const muted = ev.status === 'Terminé' || ev.status === 'Annulé';
                              const clientName = getClientName(ev.clientId);
                              return (
                                <div
                                  key={ev.id}
                                  role="button"
                                  tabIndex={0}
                                  draggable
                                  onDragStart={(e) => handleDragStart(e, ev.id)}
                                  onDragEnd={handleDragEnd}
                                  onClick={() => setDetailEvent(ev)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      setDetailEvent(ev);
                                    }
                                  }}
                                  className={`w-full cursor-grab active:cursor-grabbing rounded-xl p-2.5 text-left transition-colors ${style.chip} ${
                                    muted ? 'opacity-60' : ''
                                  } ${draggingEventId === ev.id ? 'opacity-40' : ''}`}
                                >
                                  <p className="text-[11px] font-semibold tabular-nums">
                                    {ev.startTime} — {ev.endTime}
                                  </p>
                                  <p
                                    className={`mt-1 text-xs font-semibold leading-snug ${
                                      muted ? 'line-through' : ''
                                    }`}
                                  >
                                    {ev.title}
                                  </p>
                                  {clientName && (
                                    <p className="mt-1 truncate text-[11px] opacity-80">
                                      {clientName}
                                    </p>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* AGENDA VIEW */}
          {viewMode === 'agenda' && (
            <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827] overflow-hidden">
              {agendaGroups.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <p className="text-sm font-medium text-[#111827] dark:text-white">
                    Aucun événement trouvé
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Ajustez vos filtres ou planifiez un nouveau rendez-vous, réunion ou échéance.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {agendaGroups.map((group) => {
                    const isToday = group.iso === todayIso;
                    const formatted = new Intl.DateTimeFormat('fr-FR', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    }).format(parseIsoDate(group.iso));

                    return (
                      <div key={group.iso} className="p-5">
                        <div className="mb-3 flex items-center gap-2">
                          <h4 className="text-sm font-semibold capitalize text-[#111827] dark:text-white">
                            {formatted}
                          </h4>
                          {isToday && (
                            <span className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA]">
                              · Aujourd'hui
                            </span>
                          )}
                        </div>
                        <div className="space-y-2.5">
                          {group.items.map((ev) => {
                            const style = getTypeStyles(ev.type);
                            const clientName = getClientName(ev.clientId);
                            const empNames = getEmployeeNames(ev.employeeIds);
                            const muted = ev.status === 'Terminé' || ev.status === 'Annulé';

                            return (
                              <motion.div
                                key={ev.id}
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="flex flex-col gap-3 rounded-xl border border-slate-100 bg-slate-50/50 p-4 transition-colors hover:border-slate-200 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-800/30 dark:hover:border-slate-700"
                              >
                                <button
                                  type="button"
                                  onClick={() => setDetailEvent(ev)}
                                  className="flex flex-1 items-start gap-3.5 text-left min-w-0"
                                >
                                  <span className="shrink-0 pt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums w-24">
                                    {ev.startTime} — {ev.endTime}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p
                                      className={`text-sm font-semibold text-[#111827] dark:text-white ${
                                        muted ? 'line-through opacity-65' : ''
                                      }`}
                                    >
                                      {ev.title}
                                    </p>
                                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                                      <span className={`font-medium ${style.text}`}>{ev.type}</span>
                                      <span aria-hidden="true">·</span>
                                      <span className={`font-medium ${getStatusColorClass(ev.status)}`}>
                                        {ev.status}
                                      </span>
                                      {clientName && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span>{clientName}</span>
                                        </>
                                      )}
                                      {empNames.length > 0 && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span>{empNames.join(', ')}</span>
                                        </>
                                      )}
                                    </p>
                                  </div>
                                </button>

                                <div className="flex shrink-0 items-center gap-1 self-end sm:self-center">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleDone(ev)}
                                    title={
                                      ev.status === 'Terminé'
                                        ? 'Marquer comme planifié'
                                        : 'Marquer comme terminé'
                                    }
                                    className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-emerald-50 hover:text-[#10B981] dark:text-slate-400 dark:hover:bg-emerald-500/10"
                                  >
                                    <CheckCircle2 className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(ev)}
                                    title="Modifier"
                                    className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-[#2563EB] dark:text-slate-400 dark:hover:bg-slate-700"
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(ev)}
                                    title="Supprimer"
                                    className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-50 hover:text-[#EF4444] dark:text-slate-400 dark:hover:bg-red-500/10"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </motion.div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right Sidebar: Upcoming events & Legend */}
        <aside className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <h3 className="text-sm font-semibold text-[#111827] dark:text-white">
              Prochains événements
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Rendez-vous et échéances planifiés
            </p>

            {upcomingEvents.length === 0 ? (
              <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Aucun événement à venir.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {upcomingEvents.map((ev) => {
                  const style = getTypeStyles(ev.type);
                  const clientName = getClientName(ev.clientId);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        setDetailEvent(ev);
                        setAnchorDate(parseIsoDate(ev.date));
                      }}
                      className="w-full py-3 text-left transition-colors hover:opacity-85"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={`font-semibold ${style.text}`}>{ev.type}</span>
                        <span className="text-slate-400 tabular-nums">
                          {ev.date === todayIso
                            ? `Aujourd'hui · ${ev.startTime}`
                            : `${formatDate(ev.date, preferences.dateFormat)} · ${ev.startTime}`}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-[#111827] dark:text-white">
                        {ev.title}
                      </p>
                      {clientName && (
                        <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                          {clientName}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111827] dark:text-white">
                Légende
              </h3>
              {typeFilter !== 'Tous' && (
                <button
                  type="button"
                  onClick={() => setTypeFilter('Tous')}
                  className="text-[11px] font-medium text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                >
                  Réinitialiser
                </button>
              )}
            </div>
            <ul className="mt-3 space-y-1.5 text-xs">
              {EVENT_TYPES.map((type) => {
                const style = getTypeStyles(type);
                const active = typeFilter === type;
                return (
                  <li key={type}>
                    <button
                      type="button"
                      onClick={() => setTypeFilter((cur) => (cur === type ? 'Tous' : type))}
                      className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 transition-colors ${
                        active
                          ? 'bg-slate-100 font-semibold text-[#111827] dark:bg-slate-800 dark:text-white'
                          : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${style.dot}`} />
                        {type}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {events.filter((e) => e.type === type).length}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </aside>
      </div>

      {/* Event Detail Modal */}
      <Modal
        open={Boolean(detailEvent)}
        onClose={() => setDetailEvent(null)}
        title={detailEvent?.title ?? 'Événement'}
        subtitle={
          detailEvent
            ? `${detailEvent.type} · ${detailEvent.status}`
            : undefined
        }
        footer={
          detailEvent && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const cName = getClientName(detailEvent.clientId);
                    const parts = getEmployeeNames(detailEvent.employeeIds);
                    const summaryLine = [
                      cName ? `Client : ${cName}` : '',
                      parts.length ? `Participants : ${parts.join(', ')}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    exportEventToIcs(detailEvent, company.name || 'Expert Digital', summaryLine);
                    notify('success', 'Fichier .ics téléchargé', 'Importable dans Google Agenda ou Outlook.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Exporter (.ics)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const clone = detailEvent;
                    setDetailEvent(null);
                    setEditingId(null);
                    setForm({
                      title: `${clone.title} (copie)`,
                      type: clone.type,
                      status: 'Planifié',
                      date: clone.date,
                      startTime: clone.startTime,
                      endTime: clone.endTime,
                      location: clone.location,
                      clientId: clone.clientId ?? '',
                      employeeIds: [...clone.employeeIds],
                      notes: clone.notes,
                    });
                    setFormError(null);
                    setEditorOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Dupliquer
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleDone(detailEvent)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-medium text-[#111827] hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                  {detailEvent.status === 'Terminé' ? 'Rouvrir' : 'Terminer'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = detailEvent;
                    setDetailEvent(null);
                    openEditModal(target);
                  }}
                  className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Modifier
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(detailEvent)}
                  className="rounded-xl border border-red-200 px-3.5 py-2 text-sm font-medium text-[#EF4444] hover:bg-red-50 dark:border-red-500/30 dark:hover:bg-red-500/10"
                >
                  Supprimer
                </button>
              </div>
            </div>
          )
        }
      >
        {detailEvent && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-[#F3F4F6]/80 p-4 dark:bg-slate-800/60">
              <div className="flex items-center gap-2 text-[#111827] dark:text-white font-medium tabular-nums">
                <CalendarDays className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                {formatDate(detailEvent.date, preferences.dateFormat)}
              </div>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 tabular-nums">
                <Clock className="h-4 w-4 text-slate-400" />
                {detailEvent.startTime} — {detailEvent.endTime}
              </div>
            </div>

            {detailEvent.location && (
              <div className="flex items-start gap-2.5 text-slate-600 dark:text-slate-300">
                {locationHref ? (
                  <>
                    <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                    <a
                      href={locationHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#2563EB] hover:underline dark:text-[#60A5FA] break-all"
                    >
                      {detailEvent.location}
                    </a>
                  </>
                ) : (
                  <>
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    <span>{detailEvent.location}</span>
                  </>
                )}
              </div>
            )}

            {getClientName(detailEvent.clientId) && (
              <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
                <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
                <span>Client : {getClientName(detailEvent.clientId)}</span>
              </div>
            )}

            {detailEvent.employeeIds.length > 0 && (
              <div className="flex items-start gap-2.5 text-slate-600 dark:text-slate-300">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <span>Participants : {getEmployeeNames(detailEvent.employeeIds).join(', ')}</span>
              </div>
            )}

            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-400">Ordre du jour & notes</p>
              <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                {detailEvent.notes || 'Aucune note enregistrée pour cet événement.'}
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Event Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? "Modifier l'événement" : 'Planifier un événement'}
        subtitle="Rendez-vous client, réunion interne ou échéance projet."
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
              form="calendar-event-form"
              className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              {editingId ? 'Enregistrer' : 'Ajouter au calendrier'}
            </button>
          </>
        }
      >
        <form id="calendar-event-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
              {formError}
            </div>
          )}

          <div>
            <label className={labelClass} htmlFor="evt-title">
              Titre *
            </label>
            <input
              id="evt-title"
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Ex. Présentation stratégie SEO"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="evt-type">
                Type d'événement
              </label>
              <select
                id="evt-type"
                value={form.type}
                onChange={(e) =>
                  setForm((p) => ({ ...p, type: e.target.value as CalendarEventType }))
                }
                className={inputClass}
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="evt-status">
                Statut
              </label>
              <select
                id="evt-status"
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({ ...p, status: e.target.value as CalendarEventStatus }))
                }
                className={inputClass}
              >
                {EVENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="evt-date">
                Date *
              </label>
              <input
                id="evt-date"
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="evt-start">
                Début
              </label>
              <input
                id="evt-start"
                type="time"
                value={form.startTime}
                onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="evt-end">
                Fin
              </label>
              <input
                id="evt-end"
                type="time"
                value={form.endTime}
                onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="evt-client">
                Client associé (facultatif)
              </label>
              <select
                id="evt-client"
                value={form.clientId}
                onChange={(e) => setForm((p) => ({ ...p, clientId: e.target.value }))}
                className={inputClass}
              >
                <option value="">Aucun client spécifique</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="evt-location">
                Lieu ou lien visio
              </label>
              <input
                id="evt-location"
                type="text"
                value={form.location}
                onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                placeholder="Bureau Paris ou https://..."
                className={inputClass}
              />
            </div>
          </div>

          {employees.length > 0 && (
            <div>
              <span className={labelClass}>Collaborateurs participants</span>
              <div className="flex flex-wrap gap-2">
                {employees.map((emp) => {
                  const selected = form.employeeIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => toggleParticipant(emp.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        selected
                          ? 'border-[#2563EB] bg-[#2563EB] text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-[#2563EB]/50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                      }`}
                    >
                      {emp.firstName} {emp.lastName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className={labelClass} htmlFor="evt-notes">
              Notes / Ordre du jour
            </label>
            <textarea
              id="evt-notes"
              rows={3}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Points à aborder, livrables attendus, préparation..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
