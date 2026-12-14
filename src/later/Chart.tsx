import { useEffect, useRef, useState } from 'react';
import type { Projection, Simulation } from '../plan/engine';
import { fmtEUR0 } from '../format';
import type { LifeEvent } from '../plan/types';

const H = 320;
const M = { top: 28, right: 16, bottom: 30, left: 56 };

function niceStep(range: number, target = 4): number {
  const raw = range / target;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  return (n >= 5 ? 10 : n >= 2 ? 5 : n >= 1 ? 2 : 1) * pow;
}
const short = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1e6) return `€ ${(v / 1e6).toLocaleString('nl-BE', { maximumFractionDigits: 1 })} mln`;
  if (a >= 1e3) return `€ ${Math.round(v / 1e3)}k`;
  return `€ ${Math.round(v)}`;
};

/** Vermogen per leeftijd: spaargeld en beleggingen als vlak, totaal met vastgoed als lijn. */
export default function WealthChart({ p, showTotal, events = [], sim }: { p: Projection; showTotal: boolean; events?: LifeEvent[]; sim?: Simulation | null }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(300, el.clientWidth)));
    ro.observe(el);
    setW(Math.max(300, el.clientWidth));
    return () => ro.disconnect();
  }, []);

  const rows = p.rows;
  const total = (i: number) => rows[i].liquid + rows[i].propertyNet;
  const band = sim && sim.band.length === rows.length ? sim.band : null;
  const vals = rows.flatMap((r, i) => (showTotal ? [r.liquid, total(i)] : [r.liquid])).concat(band ? band.map((b) => b.p90) : []);
  const rawMax = Math.max(1000, ...vals);
  const rawMin = Math.min(0, ...vals);
  const step = niceStep(rawMax - rawMin);
  const yMax = Math.ceil(rawMax / step) * step;
  const yMin = Math.floor(rawMin / step) * step;
  const a0 = rows[0].age;
  const a1 = rows[rows.length - 1].age;
  const iw = w - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const x = (age: number) => M.left + ((age - a0) / Math.max(1, a1 - a0)) * iw;
  const y = (v: number) => M.top + (1 - (v - yMin) / (yMax - yMin)) * ih;
  const line = (f: (i: number) => number) => rows.map((r, i) => `${i ? 'L' : 'M'}${x(r.age).toFixed(1)},${y(f(i)).toFixed(1)}`).join(' ');
  const liquidLine = line((i) => rows[i].liquid);
  const area = `${liquidLine} L${x(a1).toFixed(1)},${y(0).toFixed(1)} L${x(a0).toFixed(1)},${y(0).toFixed(1)} Z`;

  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-6; v += step) ticks.push(v);
  const ageStep = a1 - a0 > 40 ? 10 : 5;
  const ageTicks: number[] = [];
  for (let a = Math.ceil(a0 / ageStep) * ageStep; a <= a1; a += ageStep) ageTicks.push(a);

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const age = Math.round(a0 + ((px - M.left) / iw) * (a1 - a0));
    setHover(Math.min(rows.length - 1, Math.max(0, age - a0)));
  };
  const h = hover !== null ? rows[hover] : null;
  const tipLeft = h ? Math.min(w - 190, Math.max(4, x(h.age) + 12)) : 0;
  const rx = x(p.retireAge);
  const labelRight = rx < w - 150;

  return (
    <div className="chart" ref={wrap}>
      <svg
        width={w}
        height={H}
        role="img"
        tabIndex={0}
        aria-label={`Vermogen per leeftijd, van ${a0} tot ${a1} jaar. Gebruik de pijltjestoetsen om per jaar te lezen; de tabel eronder bevat alle cijfers.`}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          setHover((i) => Math.min(rows.length - 1, Math.max(0, (i ?? p.retireAge - a0) + (e.key === 'ArrowRight' ? 1 : -1))));
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={w - M.right} y1={y(t)} y2={y(t)} className={t === 0 ? 'axis' : 'grid'} />
            <text x={M.left - 8} y={y(t) + 4} textAnchor="end" className="tick">
              {short(t)}
            </text>
          </g>
        ))}
        {ageTicks.map((a) => (
          <text key={a} x={x(a)} y={H - 8} textAnchor="middle" className="tick">
            {a}
          </text>
        ))}
        <text x={w - M.right} y={H - 8} textAnchor="end" className="tick axis-title">
          {ageTicks[ageTicks.length - 1] > a1 - 2 ? '' : 'leeftijd'}
        </text>
        {band && (
          <path
            className="band"
            d={`${band.map((b, i) => `${i ? 'L' : 'M'}${x(b.age).toFixed(1)},${y(b.p90).toFixed(1)}`).join(' ')} ${[...band].reverse().map((b) => `L${x(b.age).toFixed(1)},${y(b.p10).toFixed(1)}`).join(' ')} Z`}
          />
        )}
        {!band && <path d={area} className="area-capital" />}
        <path d={liquidLine} className="line-capital" />
        {showTotal && <path d={line(total)} className="line-total" />}
        <line x1={rx} x2={rx} y1={M.top - 8} y2={M.top + ih} className="marker" />
        <text x={labelRight ? rx + 6 : rx - 6} y={M.top - 12} textAnchor={labelRight ? 'start' : 'end'} className="marker-label">
          Pensioen op {p.retireAge}
        </text>
        {p.depletedAt !== undefined && (
          <g>
            <circle cx={x(p.depletedAt)} cy={y(0)} r={5} className="dot-out" />
            <text x={x(p.depletedAt)} y={y(0) - 12} textAnchor={x(p.depletedAt) > w - 120 ? 'end' : 'middle'} className="marker-label">
              Kapitaal op · {p.depletedAt}
            </text>
          </g>
        )}
        {events
          .filter((e) => e.age >= a0 && e.age <= a1)
          .map((e) => (
            <rect key={e.id} x={x(Math.round(e.age)) - 4.5} y={y(rows[Math.round(e.age) - a0].liquid) - 4.5} width={9} height={9} transform={`rotate(45 ${x(Math.round(e.age))} ${y(rows[Math.round(e.age) - a0].liquid)})`} className="dot-event" />
          ))}
        {h && (
          <g>
            <line x1={x(h.age)} x2={x(h.age)} y1={M.top} y2={M.top + ih} className="cross" />
            <circle cx={x(h.age)} cy={y(h.liquid)} r={4.5} className="dot-capital" />
            {showTotal && <circle cx={x(h.age)} cy={y(h.liquid + h.propertyNet)} r={4.5} className="dot-total" />}
          </g>
        )}
      </svg>
      {h && (
        <div className="tip" role="status" style={{ left: tipLeft }}>
          <strong>
            {h.age} jaar · {h.year}
          </strong>
          <span>
            <i className="key capital" /> Spaargeld en beleggingen <b>{fmtEUR0(h.liquid)}</b>
          </span>
          {band && hover !== null && (
            <span className="muted">
              slecht tot goed beursverloop: {fmtEUR0(band[hover].p10)} – {fmtEUR0(band[hover].p90)}
            </span>
          )}
          {events
            .filter((e) => Math.round(e.age) === h.age)
            .map((e) => (
              <span key={e.id}>
                <i className="key event" /> {e.label} <b>{e.amount < 0 ? `− ${fmtEUR0(-e.amount)}` : `+ ${fmtEUR0(e.amount)}`}</b>
              </span>
            ))}
          {showTotal && (
            <>
              <span>
                <i className="key total" /> Totaal met vastgoed <b>{fmtEUR0(h.liquid + h.propertyNet)}</b>
              </span>
              <span className="muted">
                vastgoed {fmtEUR0(h.property)} − leningen {fmtEUR0(h.debt)}
              </span>
            </>
          )}
        </div>
      )}
      <div className="legend">
        <span>
          <i className="key capital" /> Spaargeld, beleggingen en pensioenpotjes
        </span>
        {showTotal && (
          <span>
            <i className="key total" /> Totaal met vastgoed, na aftrek van leningen
          </span>
        )}
        {band && (
          <span>
            <i className="key band" /> 8 op de 10 beursverlopen vallen in deze band
          </span>
        )}
        {events.length > 0 && (
          <span>
            <i className="key event" /> Eenmalig bedrag
          </span>
        )}
      </div>
      <details className="help">
        <summary>Toon als tabel</summary>
        <div className="table-wrap tall">
          <table>
            <thead>
              <tr>
                <th>Leeftijd</th>
                <th>Jaar</th>
                <th className="r">Spaargeld en beleggingen</th>
                <th className="r">Vastgoed</th>
                <th className="r">Leningen</th>
                <th className="r">Totaal</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.age}>
                  <td>{r.age}</td>
                  <td>{r.year}</td>
                  <td className="r">{fmtEUR0(r.liquid)}</td>
                  <td className="r">{fmtEUR0(r.property)}</td>
                  <td className="r">{fmtEUR0(r.debt)}</td>
                  <td className="r">{fmtEUR0(r.liquid + r.propertyNet)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

export interface BarPart {
  key: string;
  label: string;
  v: number;
}

/** Eén liggende balk: waar het bedrag vandaan komt, tegenover wat nodig is. */
export function StackBar({ parts, want, wantLabel, extra }: { parts: BarPart[]; want: number; wantLabel: string; extra?: React.ReactNode }) {
  const shown = parts.filter((s) => s.v > 0.5);
  const sum = shown.reduce((s, x) => s + x.v, 0);
  const scale = Math.max(sum, want, 1) * 1.02;
  const wantPct = (want / scale) * 100;
  return (
    <div className="income">
      <div className="income-track">
        <div className="income-bar" role="img" aria-label={`Per maand: ${shown.map((s) => `${s.label} ${fmtEUR0(s.v)}`).join(', ')}. ${wantLabel}: ${fmtEUR0(want)}.`}>
          {shown.map((s) => (
            <div key={s.key} className={`seg-${s.key}`} style={{ width: `${(s.v / scale) * 100}%` }} title={`${s.label}: ${fmtEUR0(s.v)} per maand`} />
          ))}
        </div>
        {want > 0 && (
          <div className="want" style={{ left: `${wantPct}%` }}>
            <span className={wantPct > 60 ? 'flip' : ''}>
              {wantLabel} · {fmtEUR0(want)}
            </span>
          </div>
        )}
      </div>
      <div className="legend values">
        {shown.map((s) => (
          <span key={s.key}>
            <i className={`key ${s.key}`} /> {s.label} <b>{fmtEUR0(s.v)}</b>
          </span>
        ))}
        {extra}
        {shown.length === 0 && <span className="muted">Nog niets ingevuld.</span>}
      </div>
    </div>
  );
}

/** Waar je maandbedrag na je pensioen vandaan komt, tegenover wat je wil. */
export function IncomeBar({ p, want }: { p: Projection; want: number }) {
  return (
    <StackBar
      want={want}
      wantLabel="Wat je wil"
      parts={[
        { key: 'state', label: 'Wettelijk pensioen', v: p.income.state },
        { key: 'capital', label: 'Uit je kapitaal', v: p.income.capital },
        { key: 'rent', label: 'Huur', v: p.income.rent },
      ]}
      extra={p.income.loans > 0.5 ? <span>Lening die dan nog loopt <b>− {fmtEUR0(p.income.loans)}</b></span> : undefined}
    />
  );
}
