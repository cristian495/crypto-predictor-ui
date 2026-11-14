import { z } from 'zod';
import { liveResultSchema, liveSummarySchema } from '@/lib/backtest/schemas';
import type { LiveResolvedSignal, LiveRun } from '@/lib/backtest/types';

// ── Schemas (downtrend.latest.json, export minimo) ────────────────────────────
const conditionSchema = z
  .object({ name: z.string(), passed: z.boolean(), detail: z.string() })
  .passthrough();

const candleSchema = z
  .object({
    timestamp: z.string(),
    open: z.number(),
    high: z.number(),
    low: z.number(),
    close: z.number(),
    volume: z.number().nullable().optional(),
  })
  .passthrough();

const historicalSignalSchema = z
  .object({
    timestamp: z.string(),
    signal: z.enum(['SHORT', 'NO_SIGNAL']),
    close: z.number(),
    ret_24h_pct: z.number(),
    ret_6h_pct: z.number().optional(),
    adx14: z.number().nullable().optional(),
    atr_pct_rank_90d: z.number().nullable().optional(),
    relative_volume_20: z.number().nullable().optional(),
    donchian_low: z.number().nullable().optional(),
    regime_bearish: z.boolean().optional(),
    probability: z.number().nullable().optional(),
    entry_reason: z.string().nullable().optional(),
    conditions: z.array(conditionSchema).optional(),
  })
  .passthrough();

const currentSignalSchema = z
  .object({
    signal: z.enum(['SHORT', 'NO_SIGNAL']),
    timestamp: z.string(),
    close: z.number(),
    ret_24h_pct: z.number(),
    adx14: z.number().nullable().optional(),
    regime_bearish: z.boolean().optional(),
    blocked_by: z.string().nullable().optional(),
    conditions: z.array(conditionSchema).optional(),
    entry_reason: z.string().nullable().optional(),
  })
  .passthrough();

const symbolResultSchema = z
  .object({
    symbol: z.string(),
    candles: z.array(candleSchema),
    historicalSignals: z.array(historicalSignalSchema),
    currentSignal: currentSignalSchema,
    signalParams: z.record(z.string(), z.number()).optional(),
  })
  .passthrough();

export const downtrendArtifactSchema = z
  .object({
    schemaVersion: z.string(),
    strategy: z.string(),
    source: z.string(),
    runId: z.string(),
    generatedAt: z.string(),
    symbolResults: z.array(symbolResultSchema),
  })
  .passthrough();

// ── Tipos de dominio ──────────────────────────────────────────────────────────
export type DowntrendCondition = { name: string; passed: boolean; detail: string };
export type DowntrendCandle = {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number | null;
};
export type DowntrendHistoricalSignal = z.infer<typeof historicalSignalSchema>;
export type DowntrendCurrentSignal = z.infer<typeof currentSignalSchema>;
export type DowntrendSymbolResult = {
  symbol: string;
  candles: DowntrendCandle[];
  historicalSignals: DowntrendHistoricalSignal[];
  currentSignal: DowntrendCurrentSignal;
  signalParams?: Record<string, number>;
};
export type DowntrendRun = {
  runId: string;
  generatedAt: string;
  symbolResults: DowntrendSymbolResult[];
};

const DEFAULT_BASE_URL = '/data/downtrend_breakout';

function getBaseUrl(): string {
  const raw = String(
    import.meta.env.VITE_DOWNTREND_DATA_BASE_URL ?? DEFAULT_BASE_URL,
  ).trim();
  return raw.replace(/\/+$/, '') || DEFAULT_BASE_URL;
}

export type DowntrendPageData = {
  data?: DowntrendRun;
  live?: LiveRun;
  message?: string;
  baseUrl: string;
};

/** Parsea live_results.jsonl (una señal resuelta por línea). */
function parseLiveResults(text: string): LiveResolvedSignal[] {
  const out: LiveResolvedSignal[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = liveResultSchema.safeParse(JSON.parse(trimmed));
      if (parsed.success) {
        const r = parsed.data;
        out.push({
          symbol: r.symbol,
          barTimestamp: r.bar_timestamp,
          entryPrice: r.entry_price,
          exitPrice: r.exit_price,
          exitReason: r.exit_reason,
          pnlPct: r.pnl_pct,
          durationBars: r.duration_bars,
          leverage: r.leverage,
          win: r.win,
        });
      }
    } catch {
      /* línea corrupta: saltar */
    }
  }
  out.sort((a, b) => (a.barTimestamp < b.barTimestamp ? 1 : -1));
  return out;
}

async function loadLive(baseUrl: string): Promise<LiveRun | undefined> {
  try {
    const [sumResp, resResp] = await Promise.all([
      fetch(`${baseUrl}/live_summary.json`, { cache: 'no-store' }),
      fetch(`${baseUrl}/live_results.jsonl`, { cache: 'no-store' }),
    ]);
    if (!sumResp.ok) return undefined; // 404 = aún sin datos
    const summary = liveSummarySchema.safeParse(await sumResp.json());
    if (!summary.success) return undefined;
    const results = resResp.ok ? parseLiveResults(await resResp.text()) : [];
    const s = summary.data;
    return {
      resolved: s.resolved,
      open: s.open,
      winRatePct: s.winRatePct,
      profitFactor: s.profitFactor,
      avgPnlPct: s.avgPnlPct,
      totalPnlPct: s.totalPnlPct,
      byExitReason: s.byExitReason,
      bySymbol: s.bySymbol
        ? Object.entries(s.bySymbol).reduce<LiveRun['bySymbol']>((acc, [sym, v]) => {
            acc![sym] = { trades: v.trades, wins: v.wins, pnlPct: v.pnl_pct, winRatePct: v.win_rate };
            return acc;
          }, {})
        : undefined,
      liveVsBacktest: s.liveVsBacktest ?? null,
      results,
    };
  } catch {
    return undefined;
  }
}

/** Carga downtrend.latest.json. Devuelve undefined con mensaje si no existe aun (404). */
export async function loadDowntrendData(): Promise<DowntrendPageData> {
  const baseUrl = getBaseUrl();
  const url = `${baseUrl}/downtrend.latest.json`;
  try {
    const resp = await fetch(url, { cache: 'no-store' });
    if (!resp.ok) {
      if (resp.status === 404) {
        return { baseUrl, message: 'Aún no hay datos de downtrend. Ejecuta el export en el worker.' };
      }
      throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
    }
    const json = await resp.json();
    const parsed = downtrendArtifactSchema.safeParse(json);
    if (!parsed.success) {
      const detail = parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
        .join(' | ');
      throw new Error(`downtrend.latest.json inválido: ${detail}`);
    }
    const live = await loadLive(baseUrl);

    return {
      baseUrl,
      live,
      data: {
        runId: parsed.data.runId,
        generatedAt: parsed.data.generatedAt,
        symbolResults: parsed.data.symbolResults as DowntrendSymbolResult[],
      },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'error desconocido';
    return { baseUrl, message: `No se pudo cargar downtrend: ${reason}` };
  }
}
