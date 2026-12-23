// Koersen automatisch bijwerken via /api/quotes (Yahoo Finance voor ETF's en aandelen, Bitvavo voor crypto).
// Gebeurt vanzelf bij het openen (hoogstens om de 3 uur) en met de knop "Koersen nu bijwerken".
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Holding } from './engine/tax';
import type { AppData, Asset } from './engine/types';

const KEY = 'later.prices.v1';
const AUTO_EVERY_MS = 3 * 60 * 60 * 1000;

export interface PriceStatus {
  state: 'idle' | 'busy' | 'ok' | 'error';
  at?: string; // ISO-tijd van de laatste geslaagde update
  updated?: number;
  missing?: { id: string; name: string; reason: string }[];
  error?: string;
}

export interface PriceCtl {
  status: PriceStatus;
  run: () => void;
}

const read = (): PriceStatus => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    return s ? { ...s, state: s.state === 'busy' ? 'idle' : s.state } : { state: 'idle' };
  } catch {
    return { state: 'idle' };
  }
};
const write = (s: PriceStatus) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* geen opslag */
  }
};

/** Effecten die je nu bezit en die automatisch een koers mogen krijgen. */
export function autoAssets(data: AppData, holdings: Holding[]): Asset[] {
  const held = new Set(holdings.filter((h) => h.quantity > 1e-12).map((h) => h.assetId));
  // Zonder ISIN, ticker of symbool valt er niets op te zoeken (bv. een hele portefeuille bij Curvo als één positie):
  // daar vul je zelf de waarde in.
  return data.assets.filter((a) => held.has(a.id) && !a.priceManual && a.type !== 'Andere' && a.type !== 'Obligatie' && !!(a.isin || a.ticker || a.quoteSymbol));
}

export function usePriceRefresh(data: AppData, setData: (fn: (d: AppData) => AppData) => void, holdings: Holding[], today: string): PriceCtl {
  const [status, setStatus] = useState<PriceStatus>(read);
  const busy = useRef(false);
  const latest = useRef({ data, holdings });
  latest.current = { data, holdings };

  const run = useCallback(async () => {
    if (busy.current) return;
    const assets = autoAssets(latest.current.data, latest.current.holdings);
    if (!assets.length) return;
    busy.current = true;
    setStatus((s) => ({ ...s, state: 'busy' }));
    try {
      const r = await fetch('/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: assets.map((a) => ({ id: a.id, isin: a.isin, ticker: a.ticker, name: a.name, type: a.type, symbol: a.quoteSymbol })) }),
      });
      const body = await r.json();
      if (!r.ok || !body.ok) throw new Error(body?.error || `HTTP ${r.status}`);
      const quotes: Record<string, { price: number; symbol?: string; exchange?: string }> = body.quotes || {};
      setData((d) => ({
        ...d,
        assets: d.assets.map((a) => {
          const q = quotes[a.id];
          if (!q || a.priceManual) return a;
          return { ...a, currentPrice: Math.round(q.price * 1e6) / 1e6, priceDate: today, quoteSymbol: q.symbol ?? a.quoteSymbol, quoteSource: q.exchange };
        }),
      }));
      const missing = Object.entries((body.missing || {}) as Record<string, string>).map(([id, reason]) => ({ id, reason, name: assets.find((a) => a.id === id)?.name ?? id }));
      const next: PriceStatus = { state: 'ok', at: body.at || new Date().toISOString(), updated: Object.keys(quotes).length, missing };
      write(next);
      setStatus(next);
    } catch (e) {
      const next: PriceStatus = { ...read(), state: 'error', error: navigator.onLine ? 'Koersen ophalen lukte niet. Probeer straks opnieuw.' : 'Offline: koersen niet bijgewerkt.' };
      setStatus(next);
      void e;
    } finally {
      busy.current = false;
    }
  }, [setData, today]);

  // Vanzelf bij het openen, hoogstens om de 3 uur
  useEffect(() => {
    const last = read().at;
    if (!last || Date.now() - new Date(last).getTime() > AUTO_EVERY_MS) void run();
  }, [run]);

  return { status, run };
}

export function priceStatusText(s: PriceStatus): string {
  if (s.state === 'busy') return 'Koersen worden opgehaald…';
  if (s.state === 'error') return s.error || 'Koersen ophalen lukte niet.';
  if (!s.at) return '';
  const d = new Date(s.at);
  const today = new Date();
  const same = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
  const when = same ? `vandaag om ${time}` : `${d.toLocaleDateString('nl-BE', { day: 'numeric', month: 'short' })} om ${time}`;
  return `Koersen automatisch bijgewerkt ${when}`;
}
