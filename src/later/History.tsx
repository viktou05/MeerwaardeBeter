// Je vermogen sinds je met Later begon: één punt per dag dat de app openging, plus de stand van nu.
import { useLayoutEffect, useRef, useState } from 'react';
import type { Snapshot } from '../plan/types';
import { fmtDate, fmtEUR0 } from '../format';

export interface HistoryPoint {
  date: string;
  /** Alles samen, na aftrek van leningen. */
  net: number;
  /** Spaargeld, beleggingen en pensioenpotjes. */
  financial: number;
}

/** De vastgelegde standen van vóór vandaag, met de stand van dit moment als laatste punt. */
export function historyPoints(snapshots: Snapshot[], today: string, net: number, financial: number): HistoryPoint[] {
  const past = snapshots.filter((s) => s.date < today).map((s) => ({ date: s.date, net: s.liquid + s.property - s.debt, financial: s.liquid }));
  return [...past, { date: today, net, financial }];
}

/**
 * Houdt de lijst klein: van de laatste 90 dagen blijft elke dag bewaard, van daarvoor één stand per week.
 * De allereerste stand blijft altijd staan: dat is het beginpunt van de grafiek.
 */
export function thinSnapshots(all: Snapshot[], today: string): Snapshot[] {
  const sorted = [...all].sort((a, b) => a.date.localeCompare(b.date));
  const limit = new Date(new Date(today).getTime() - 90 * 864e5).toISOString().slice(0, 10);
  const week = (d: string) => Math.floor(new Date(d).getTime() / (7 * 864e5));
  const out: Snapshot[] = [];
  sorted.forEach((s, i) => {
    const prev = out[out.length - 1];
    if (i === 0 || s.date >= limit || !prev || week(prev.date) !== week(s.date)) out.push(s);
  });
  return out;
}

const H = 240;
const M = { top: 16, right: 16, bottom: 30, left: 56 };
const short = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1e6) return `€ ${(v / 1e6).toLocaleString('nl-BE', { maximumFractionDigits: 2 })} mln`;
  if (a >= 1e4) return `€ ${Math.round(v / 1e3)}k`;
  if (a >= 1e3) return `€ ${(v / 1e3).toLocaleString('nl-BE', { maximumFractionDigits: 1 })}k`;
  return `€ ${Math.round(v)}`;
};
const day = (iso: string, today: string) => (iso === today ? 'vandaag' : fmtDate(iso));

export const RANGES = [
  { id: '1w', label: '1 week', days: 7, months: 0 },
  { id: '1m', label: '1 maand', days: 0, months: 1 },
  { id: '1j', label: '1 jaar', days: 0, months: 12 },
  { id: '5j', label: '5 jaar', days: 0, months: 60 },
  { id: 'alles', label: 'Alles', days: 0, months: 0 },
] as const;
export type RangeId = (typeof RANGES)[number]['id'];

/**
 * De punten binnen de gekozen periode. Valt het begin van de periode tussen twee standen, dan start de lijn op de
 * laatste stand van daarvoor, zodat je ook de groei over de hele periode ziet.
 */
export function inRange(all: HistoryPoint[], range: RangeId, today: string): HistoryPoint[] {
  const r = RANGES.find((x) => x.id === range);
  if (!r || (!r.days && !r.months)) return all;
  // Op de kalender terugtellen: "1 jaar" is dezelfde dag een jaar eerder, ook over een schrikkeljaar heen.
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - r.days);
  d.setUTCMonth(d.getUTCMonth() - r.months);
  const from = d.toISOString().slice(0, 10);
  const inside = all.filter((p) => p.date >= from);
  const before = all.filter((p) => p.date < from).pop();
  return before && inside.length < all.length ? [{ ...before, date: from }, ...inside] : inside;
}

export default function HistoryChart({ points: all, today }: { points: HistoryPoint[]; today: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [hover, setHover] = useState<number | null>(null);
  const [range, setRange] = useState<RangeId>('alles');
  const points = inRange(all, range, today);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const fit = () => setW(Math.max(280, el.clientWidth));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (all.length < 2) return null;
  const picker = (
    <div className="seg range" role="group" aria-label="Periode">
      {RANGES.map((r) => (
        <button key={r.id} type="button" className={range === r.id ? 'on' : ''} aria-pressed={range === r.id} onClick={() => { setRange(r.id); setHover(null); }}>
          {r.label}
        </button>
      ))}
    </div>
  );
  if (points.length < 2) {
    return (
      <div className="chart history" ref={wrap}>
        {picker}
        <p className="muted">Voor deze periode is er nog maar één stand. Kies een langere periode, of kom later terug.</p>
      </div>
    );
  }
  const first = points[0];
  const last = points[points.length - 1];
  const split = points.some((p) => Math.abs(p.net - p.financial) > 0.5);
  const iw = w - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const time = (d: string) => new Date(d).getTime();
  const t0 = time(first.date);
  const t1 = Math.max(time(last.date), t0 + 864e5);
  const x = (d: string) => M.left + ((time(d) - t0) / (t1 - t0)) * iw;
  // Eén lijn: alles samen. Zo vult je groei de hele hoogte, ook als vastgoed het grootste deel van je vermogen is.
  const vals = points.map((p) => p.net);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  // Wat ruimte boven en onder, en nooit een vlakke lijn tegen de rand als er nog weinig veranderde.
  const span = Math.max(max - min, Math.abs(max) * 0.04, 100);
  const lo = min - span * 0.2;
  const hi = max + span * 0.2;
  const y = (v: number) => M.top + (1 - (v - lo) / (hi - lo)) * ih;
  const path = (get: (p: HistoryPoint) => number) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(get(p)).toFixed(1)}`).join(' ');
  const area = `${path((p) => p.net)} L${x(last.date).toFixed(1)},${M.top + ih} L${x(first.date).toFixed(1)},${M.top + ih} Z`;
  const ticks = [lo + (hi - lo) * 0.15, (lo + hi) / 2, lo + (hi - lo) * 0.85];

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - px) < Math.abs(x(points[best].date) - px)) best = i;
    });
    setHover(best);
  };
  const h = hover !== null ? points[hover] : null;
  const tipLeft = h ? Math.min(w - 190, Math.max(4, x(h.date) + 12)) : 0;
  const diff = last.net - first.net;

  const pctChange = Math.abs(first.net) > 0.5 ? (diff / Math.abs(first.net)) * 100 : undefined;

  return (
    <div className="chart history" ref={wrap}>
      <div className="history-head">
        {picker}
        <p className={diff >= 0 ? 'pos' : 'neg'}>
          <strong>
            {diff >= 0 ? '+' : '−'} {fmtEUR0(Math.abs(diff))}
          </strong>
          {pctChange !== undefined && <> ({pctChange >= 0 ? '+' : '−'}{Math.abs(pctChange).toLocaleString('nl-BE', { maximumFractionDigits: 1 })}%)</>}
          <span className="muted"> sinds {fmtDate(first.date)}</span>
        </p>
      </div>
      <svg
        width={w}
        height={H}
        role="img"
        aria-label={`Je vermogen van ${fmtDate(first.date)} tot vandaag: van ${fmtEUR0(first.net)} naar ${fmtEUR0(last.net)}, ${diff >= 0 ? 'een stijging' : 'een daling'} van ${fmtEUR0(Math.abs(diff))}.`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={w - M.right} y1={y(t)} y2={y(t)} className="grid" />
            <text x={M.left - 8} y={y(t) + 4} textAnchor="end" className="tick">
              {short(t)}
            </text>
          </g>
        ))}
        <text x={M.left} y={H - 8} textAnchor="start" className="tick">
          {fmtDate(first.date)}
        </text>
        <text x={w - M.right} y={H - 8} textAnchor="end" className="tick">
          {day(last.date, today)}
        </text>
        <path d={area} className="area-capital" />
        <path d={path((p) => p.net)} className="line-capital" />
        {points.length <= 12 && points.map((p) => <circle key={p.date} cx={x(p.date)} cy={y(p.net)} r={3} className="dot-capital" />)}
        <circle cx={x(last.date)} cy={y(last.net)} r={4.5} className="dot-capital" />
        {h && (
          <>
            <line x1={x(h.date)} x2={x(h.date)} y1={M.top} y2={M.top + ih} className="cross" />
            <circle cx={x(h.date)} cy={y(h.net)} r={4.5} className="dot-capital" />
          </>
        )}
      </svg>
      {h && (
        <div className="tip" role="status" style={{ left: tipLeft, top: 8 }}>
          <strong>{day(h.date, today)}</strong>
          <span>
            <i className="key capital" /> Je vermogen <b>{fmtEUR0(h.net)}</b>
          </span>
          {split && (
            <span className="muted">
              waarvan spaargeld en beleggingen <b>{fmtEUR0(h.financial)}</b>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
