import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL = 'gemini-helium';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function mapGeminiError(err: unknown): { status: number; message: string; code: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        "Le quota de l'API Gemini est temporairement atteint. Vérifiez votre clé dans Settings > Secrets ou réessayez dans quelques instants.",
    };
  }
  if (
    lower.includes('403') ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key')
  ) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message:
        "Clé API Gemini invalide ou non autorisée. Vérifiez la configuration dans Settings > Secrets.",
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: "Le modèle IA demandé n'est pas disponible actuellement.",
    };
  }
  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: `Erreur lors de l'analyse IA : ${rawMessage}`,
  };
}

interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

const SYSTEM_INSTRUCTION = `Tu es l'assistant IA analytique officiel intégré à Expert Digital, une plateforme SaaS de gestion d'agence digitale (réseaux sociaux, création de sites web vitrines & e-commerce, SEO, SEA).

Règles strictes :
- Réponds TOUJOURS en français clair, structuré, professionnel et concis.
- Base toutes tes analyses, chiffres, pourcentages et recommandations EXCLUSIVEMENT sur les données réelles de l'entreprise fournies dans le contexte. N'invente jamais de données absentes.
- Si une information manque dans le contexte, dis-le clairement et explique où l'utilisateur peut la renseigner dans l'application.
- Présente les chiffres avec un formatage lisible (ex. 13 269,60 €, 24,5 %).
- Utilise des titres courts (##), listes à puces et mots en gras (**...**) pour rendre les réponses immédiatement actionnables par un dirigeant d'agence.
- Termine chaque analyse approfondie par 2 à 3 actions concrètes et priorisées (relances clients, optimisation de marge, suivi de devis, etc.).`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/assistant/status', (_req: Request, res: Response) => {
    res.json({ configured: Boolean(process.env.GEMINI_API_KEY?.trim()), model: MODEL });
  });

  app.post('/api/assistant/chat', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          "La clé GEMINI_API_KEY n'est pas encore configurée côté serveur. Ajoutez-la dans le panneau Settings > Secrets.",
      });
      return;
    }

    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const context = typeof req.body?.context === 'string' ? req.body.context : '';
    const rawHistory: ChatHistoryTurn[] = Array.isArray(req.body?.history)
      ? req.body.history
          .filter(
            (t: unknown): t is ChatHistoryTurn =>
              typeof t === 'object' &&
              t !== null &&
              ((t as ChatHistoryTurn).role === 'user' || (t as ChatHistoryTurn).role === 'assistant') &&
              typeof (t as ChatHistoryTurn).content === 'string' &&
              (t as ChatHistoryTurn).content.trim().length > 0,
          )
          .slice(-10)
      : [];

    if (!message) {
      res.status(400).json({ error: 'Veuillez saisir une question pour lancer l’analyse.' });
      return;
    }

    try {
      const conversationText = rawHistory
        .map((turn) => `${turn.role === 'user' ? 'Dirigeant' : 'Assistant'} : ${turn.content}`)
        .join('\n\n');

      const composedPrompt = [
        '### DONNÉES ACTUELLES DE L’ENTREPRISE (SOURCE UNIQUE DE VÉRITÉ)',
        context.slice(0, 45000),
        conversationText ? `\n### HISTORIQUE RÉCENT DE LA CONVERSATION\n${conversationText}` : '',
        `\n### QUESTION DU DIRIGEANT\n${message}`,
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: MODEL,
        input: composedPrompt,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({
          error: "L'assistant n'a retourné aucune réponse exploitable. Veuillez réessayer.",
        });
        return;
      }

      res.json({ reply, model: MODEL });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  app.post('/api/assistant/diagnostic', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          "La clé GEMINI_API_KEY n'est pas encore configurée côté serveur. Ajoutez-la dans le panneau Settings > Secrets.",
      });
      return;
    }

    const context = typeof req.body?.context === 'string' ? req.body.context : '';
    if (!context.trim()) {
      res.status(400).json({ error: 'Aucune donnée entreprise fournie pour le diagnostic.' });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: MODEL,
        input: `Analyse l'état global et les performances de l'agence Expert Digital à partir des données réelles ci-dessous, puis retourne un diagnostic exécutif structuré en JSON (tout en français).\n\n${context.slice(0, 45000)}`,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              healthScore: {
                type: 'integer',
                description: 'Score global de santé financière et opérationnelle de 0 à 100.',
              },
              executiveSummary: {
                type: 'string',
                description: 'Synthèse exécutive de 2 à 3 phrases s’appuyant sur les vrais chiffres.',
              },
              strengths: {
                type: 'array',
                description: '3 points forts factuels de l’agence.',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                  },
                  required: ['title', 'detail'],
                },
              },
              risks: {
                type: 'array',
                description: '2 à 3 risques ou alertes factuels.',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    severity: { type: 'string', enum: ['critique', 'attention'] },
                    detail: { type: 'string' },
                  },
                  required: ['title', 'severity', 'detail'],
                },
              },
              recommendations: {
                type: 'array',
                description: '3 à 4 actions prioritaires concrètes.',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    impact: { type: 'string', enum: ['élevé', 'moyen'] },
                    action: { type: 'string' },
                    targetPage: {
                      type: 'string',
                      enum: [
                        'dashboard',
                        'clients',
                        'employees',
                        'packs',
                        'calendar',
                        'quotes',
                        'invoices',
                        'payments',
                        'finance',
                        'documents',
                        'reports',
                      ],
                    },
                  },
                  required: ['title', 'impact', 'action', 'targetPage'],
                },
              },
            },
            required: [
              'healthScore',
              'executiveSummary',
              'strengths',
              'risks',
              'recommendations',
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Réponse vide du modèle lors du diagnostic.' });
        return;
      }

      const diagnostic = JSON.parse(raw);
      res.json({ diagnostic, model: MODEL, generatedAt: new Date().toISOString() });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  // Vite middleware in dev, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Route API introuvable.' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build introuvable.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Expert Digital server listening on http://localhost:${PORT}`);
  });
}

void startServer();
