import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { AssistantMessage, BusinessDiagnostic, PageId } from '../../types/index.ts';
import { buildBusinessContextSnapshot } from '../../utils/assistantContext.ts';
import { formatDateTime, generateId } from '../../utils/format.ts';

const MESSAGES_STORAGE_KEY = 'ed_assistant_messages_v1';
const DIAGNOSTIC_STORAGE_KEY = 'ed_assistant_diagnostic_v1';

const QUICK_PROMPTS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Rentabilité & marges',
    prompt:
      'Analyse en détail notre chiffre d’affaires, nos dépenses par catégorie, notre bénéfice net et notre marge sur les 6 derniers mois. Quelles optimisations prioritaires recommandes-tu ?',
  },
  {
    label: 'Factures & recouvrement',
    prompt:
      'Fais le point sur nos factures payées, partielles et en retard, calcule les risques de trésorerie et propose un plan de relance concret.',
  },
  {
    label: 'Performance des packs',
    prompt:
      'Quel pack (Réseaux sociaux, Création Web, SEO, SEA) contribue le plus à notre chiffre d’affaires et comment augmenter la valeur par client ?',
  },
  {
    label: 'Portefeuille & devis',
    prompt:
      'Identifie nos clients les plus rentables, ceux en attente ou inactifs, et les devis en cours à convertir rapidement.',
  },
  {
    label: 'Synthèse comité direction',
    prompt:
      'Rédige une synthèse exécutive complète de la performance globale d’Expert Digital prête pour une réunion de direction.',
  },
];

const PAGE_LABELS: Partial<Record<PageId, string>> = {
  dashboard: 'Tableau de bord',
  clients: 'Clients',
  employees: 'Personnels',
  packs: 'Nos Packs',
  projects: 'Projets',
  tasks: 'Tâches',
  calendar: 'Calendrier',
  quotes: 'Devis',
  invoices: 'Facturation',
  payments: 'Paiements',
  finance: 'Finances',
  documents: 'Documents',
  activity_log: 'Journal d’activité',
  reports: 'Rapports',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return (JSON.parse(raw) as T) ?? fallback;
  } catch {
    return fallback;
  }
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={keyIdx++} className="font-semibold text-[#111827] dark:text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={keyIdx++}
          className="rounded bg-slate-100 px-1.5 py-0.5 text-[12px] font-medium text-[#2563EB] dark:bg-slate-800 dark:text-[#60A5FA]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

const SafeMarkdown: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: React.ReactNode[] = [];
  let listOrdered = false;
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      blocks.push(
        <ol
          key={blockKey++}
          className="my-2 ml-5 list-decimal space-y-1 text-sm leading-relaxed text-slate-700 dark:text-slate-200"
        >
          {listItems}
        </ol>,
      );
    } else {
      blocks.push(
        <ul
          key={blockKey++}
          className="my-2 ml-5 list-disc space-y-1 text-sm leading-relaxed text-slate-700 dark:text-slate-200"
        >
          {listItems}
        </ul>,
      );
    }
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    if (line.startsWith('### ')) {
      flushList();
      blocks.push(
        <h4 key={blockKey++} className="mt-3 mb-1 text-sm font-bold text-[#111827] dark:text-white">
          {renderInlineMarkdown(line.slice(4))}
        </h4>,
      );
      continue;
    }
    if (line.startsWith('## ')) {
      flushList();
      blocks.push(
        <h3 key={blockKey++} className="mt-4 mb-1.5 text-[15px] font-bold text-[#111827] dark:text-white">
          {renderInlineMarkdown(line.slice(3))}
        </h3>,
      );
      continue;
    }
    if (line.startsWith('# ')) {
      flushList();
      blocks.push(
        <h3 key={blockKey++} className="mt-4 mb-1.5 text-base font-bold text-[#111827] dark:text-white">
          {renderInlineMarkdown(line.slice(2))}
        </h3>,
      );
      continue;
    }

    const bulletMatch = /^[-*•]\s+(.*)$/.exec(line);
    if (bulletMatch) {
      if (listItems.length > 0 && listOrdered) flushList();
      listOrdered = false;
      listItems.push(<li key={listItems.length}>{renderInlineMarkdown(bulletMatch[1])}</li>);
      continue;
    }

    const orderedMatch = /^\d+\.\s+(.*)$/.exec(line);
    if (orderedMatch) {
      if (listItems.length > 0 && !listOrdered) flushList();
      listOrdered = true;
      listItems.push(<li key={listItems.length}>{renderInlineMarkdown(orderedMatch[1])}</li>);
      continue;
    }

    flushList();
    blocks.push(
      <p key={blockKey++} className="my-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
        {renderInlineMarkdown(line)}
      </p>,
    );
  }
  flushList();

  return <div>{blocks}</div>;
};

export const AssistantPage: React.FC = () => {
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
    setActivePage,
    askConfirm,
    notify,
  } = useStore();

  const [messages, setMessages] = useState<AssistantMessage[]>(() =>
    readJson<AssistantMessage[]>(MESSAGES_STORAGE_KEY, []),
  );
  const [diagnostic, setDiagnostic] = useState<BusinessDiagnostic | null>(() =>
    readJson<BusinessDiagnostic | null>(DIAGNOSTIC_STORAGE_KEY, null),
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [diagnosing, setDiagnosing] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(MESSAGES_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    try {
      if (diagnostic) {
        window.localStorage.setItem(DIAGNOSTIC_STORAGE_KEY, JSON.stringify(diagnostic));
      } else {
        window.localStorage.removeItem(DIAGNOSTIC_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [diagnostic]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const contextSnapshot = useMemo(
    () =>
      buildBusinessContextSnapshot({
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
      }),
    [company, clients, employees, packs, quotes, invoices, payments, financeTransactions, events, documents],
  );

  const sendMessage = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || sending) return;

    setChatError(null);
    const userMsg: AssistantMessage = {
      id: generateId('msg'),
      role: 'user',
      content: clean,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const response = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: messages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
          context: contextSnapshot,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
      };

      if (!response.ok || !payload.reply) {
        setChatError(
          payload.error || "Impossible d'obtenir une réponse du serveur d'analyse IA.",
        );
        return;
      }

      const assistantMsg: AssistantMessage = {
        id: generateId('msg'),
        role: 'assistant',
        content: payload.reply,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      setChatError(
        "Erreur de connexion au service d'analyse. Vérifiez que l'application est active et réessayez.",
      );
    } finally {
      setSending(false);
    }
  };

  const runDiagnostic = async () => {
    if (diagnosing) return;
    setDiagError(null);
    setDiagnosing(true);

    try {
      const response = await fetch('/api/assistant/diagnostic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ context: contextSnapshot }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        diagnostic?: Omit<BusinessDiagnostic, 'generatedAt'>;
        generatedAt?: string;
        error?: string;
      };

      if (!response.ok || !payload.diagnostic) {
        setDiagError(payload.error || 'Impossible de générer le diagnostic exécutif.');
        return;
      }

      setDiagnostic({
        ...payload.diagnostic,
        healthScore: Math.min(100, Math.max(0, Math.round(payload.diagnostic.healthScore))),
        generatedAt: payload.generatedAt || new Date().toISOString(),
      });
      notify('success', 'Diagnostic généré', "L'analyse globale de votre entreprise est à jour.");
    } catch {
      setDiagError("Erreur de connexion au serveur lors de la génération du diagnostic.");
    } finally {
      setDiagnosing(false);
    }
  };

  const handleCopy = async (msg: AssistantMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1800);
    } catch {
      notify('error', 'Copie impossible', 'Veuillez sélectionner le texte manuellement.');
    }
  };

  const handleClearChat = () => {
    askConfirm({
      title: 'Réinitialiser la conversation ?',
      description: 'L’historique des échanges avec l’assistant IA sera effacé de ce navigateur.',
      confirmLabel: 'Effacer',
      variant: 'danger',
      onConfirm: () => {
        setMessages([]);
        setChatError(null);
      },
    });
  };

  const scoreColor =
    !diagnostic
      ? 'bg-slate-200 dark:bg-slate-700'
      : diagnostic.healthScore >= 75
        ? 'bg-[#10B981]'
        : diagnostic.healthScore >= 50
          ? 'bg-[#2563EB]'
          : 'bg-[#EF4444]';

  const scoreTextColor =
    !diagnostic
      ? 'text-slate-500'
      : diagnostic.healthScore >= 75
        ? 'text-[#10B981]'
        : diagnostic.healthScore >= 50
          ? 'text-[#2563EB] dark:text-[#60A5FA]'
          : 'text-[#EF4444]';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
              Assistant IA analytique
            </h2>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Posez des questions en langage naturel sur vos données réelles : rentabilité, facturation, clients, packs et équipe.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-4 w-4 text-slate-400" />
              Nouvelle conversation
            </button>
          )}
          <button
            type="button"
            onClick={() => void runDiagnostic()}
            disabled={diagnosing}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60"
          >
            {diagnosing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {diagnosing ? 'Analyse en cours…' : 'Diagnostic exécutif'}
          </button>
        </div>
      </div>

      {/* Main layout */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Conversation column */}
        <div className="xl:col-span-8 flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#111827] min-h-[600px]">
          {/* Messages area */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-[#111827] dark:text-white">
                  Comment puis-je analyser votre activité ?
                </h3>
                <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
                  J’analyse instantanément vos clients, devis, factures, paiements, écritures financières et effectifs pour vous fournir des recommandations chiffrées.
                </p>

                <div className="mt-6 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {QUICK_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => void sendMessage(item.prompt)}
                      disabled={sending}
                      className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left transition-all hover:border-[#2563EB] hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-[#60A5FA] dark:hover:bg-blue-500/10"
                    >
                      <div>
                        <p className="text-xs font-semibold text-[#111827] dark:text-white">
                          {item.label}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.prompt}
                        </p>
                      </div>
                      <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl px-4 py-3 sm:max-w-[82%] ${
                        msg.role === 'user'
                          ? 'bg-[#2563EB] text-white shadow-sm'
                          : 'border border-slate-200 bg-slate-50/80 text-[#111827] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100'
                      }`}
                    >
                      {msg.role === 'user' ? (
                        <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                      ) : (
                        <SafeMarkdown content={msg.content} />
                      )}
                      <div
                        className={`mt-2 flex items-center justify-between gap-3 text-[11px] ${
                          msg.role === 'user'
                            ? 'text-blue-100'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        <span className="tabular-nums">{formatDateTime(msg.createdAt)}</span>
                        {msg.role === 'assistant' && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(msg)}
                            className="inline-flex items-center gap-1 font-medium text-slate-500 transition-colors hover:text-[#2563EB] dark:text-slate-400 dark:hover:text-[#60A5FA]"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[#10B981]" />
                                Copié
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copier
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {sending && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                      Analyse de vos données en cours…
                    </div>
                  </div>
                )}
              </>
            )}

            {chatError && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{chatError}</span>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Quick chips bar when chat already active */}
          {messages.length > 0 && (
            <div className="flex gap-2 overflow-x-auto border-t border-slate-100 px-4 py-2.5 dark:border-slate-800">
              {QUICK_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendMessage(item.prompt)}
                  className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-[#60A5FA]"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="border-t border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/40"
          >
            <div className="flex items-end gap-2.5">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(input);
                  }
                }}
                placeholder="Ex. Quelle est notre marge nette ce mois-ci et quels clients relancer ?"
                className="max-h-32 min-h-[44px] flex-1 resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#111827] placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#60A5FA]"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Envoyer"
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">Analyser</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right column: Executive Diagnostic + Data Scope */}
        <div className="xl:col-span-4 space-y-5">
          {/* Diagnostic card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-[#2563EB] dark:text-[#60A5FA]" />
                <h3 className="text-base font-semibold text-[#111827] dark:text-white">
                  Diagnostic exécutif
                </h3>
              </div>
              {diagnostic && (
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {formatDateTime(diagnostic.generatedAt)}
                </span>
              )}
            </div>

            {diagError && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-[#EF4444] dark:border-red-500/30 dark:bg-red-500/10">
                {diagError}
              </div>
            )}

            {!diagnostic ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center dark:border-slate-700 dark:bg-slate-800/40">
                <p className="text-sm font-medium text-[#111827] dark:text-white">
                  Aucun diagnostic généré
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Obtenez un score de santé sur 100, vos points forts, risques détectés et actions prioritaires.
                </p>
                <button
                  type="button"
                  onClick={() => void runDiagnostic()}
                  disabled={diagnosing}
                  className="mt-4 inline-flex h-9 items-center gap-2 rounded-xl bg-[#111827] px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-blue-700"
                >
                  {diagnosing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Générer le diagnostic
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {/* Score */}
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Score de santé
                    </span>
                    <span className={`text-2xl font-bold tabular-nums ${scoreTextColor}`}>
                      {diagnostic.healthScore}
                      <span className="text-sm font-medium text-slate-400"> / 100</span>
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${scoreColor}`}
                      style={{ width: `${diagnostic.healthScore}%` }}
                    />
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {diagnostic.executiveSummary}
                  </p>
                </div>

                {/* Strengths */}
                {diagnostic.strengths.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#10B981]">
                      Points forts
                    </h4>
                    <div className="space-y-2">
                      {diagnostic.strengths.map((s, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-2.5 dark:border-emerald-500/20 dark:bg-emerald-500/5"
                        >
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111827] dark:text-white">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                            {s.title}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                            {s.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Risks */}
                {diagnostic.risks.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#EF4444]">
                      Points de vigilance
                    </h4>
                    <div className="space-y-2">
                      {diagnostic.risks.map((r, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-red-100 bg-red-50/50 p-2.5 dark:border-red-500/20 dark:bg-red-500/5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-[#111827] dark:text-white">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
                              {r.title}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                r.severity === 'critique'
                                  ? 'bg-red-100 text-[#EF4444] dark:bg-red-500/20'
                                  : 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400'
                              }`}
                            >
                              {r.severity}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                            {r.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Recommendations */}
                {diagnostic.recommendations.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#2563EB] dark:text-[#60A5FA]">
                      Actions recommandées
                    </h4>
                    <div className="space-y-2">
                      {diagnostic.recommendations.map((rec, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 p-2.5 dark:border-slate-700"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-[#111827] dark:text-white">
                              {rec.title}
                            </p>
                            <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB] dark:bg-blue-500/10 dark:text-[#60A5FA]">
                              Impact {rec.impact}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                            {rec.action}
                          </p>
                          <button
                            type="button"
                            onClick={() => setActivePage(rec.targetPage)}
                            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                          >
                            Ouvrir {PAGE_LABELS[rec.targetPage] ?? 'le module'}
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Data Scope Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-slate-400" />
              <h3 className="text-sm font-semibold text-[#111827] dark:text-white">
                Données analysées en direct
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Synchronisées automatiquement avec votre base locale Expert Digital.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              {[
                { label: 'Clients', val: clients.length },
                { label: 'Collaborateurs', val: employees.length },
                { label: 'Devis', val: quotes.length },
                { label: 'Factures', val: invoices.length },
                { label: 'Paiements', val: payments.length },
                { label: 'Écritures fin.', val: financeTransactions.length },
                { label: 'Événements', val: events.length },
                { label: 'Documents', val: documents.length },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-800/60"
                >
                  <span className="text-slate-500 dark:text-slate-400">{stat.label}</span>
                  <span className="font-bold text-[#111827] tabular-nums dark:text-white">
                    {stat.val}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
