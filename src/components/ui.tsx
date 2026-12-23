import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { readNum, fmtNum } from '../format';
import type { Asset } from '../engine/types';
import Icon from './Icon';

const pretty = new Intl.NumberFormat('nl-BE', { maximumFractionDigits: 8 });

export function NumInput(props: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  /** Eenheid die naast het veld staat, bv. € of %. */
  unit?: string;
  id?: string;
  /** Zonder duizendtallen, bv. voor een jaartal. */
  plain?: boolean;
}) {
  const toStr = (v: number | undefined) => (v === undefined ? '' : String(Math.round(v * 1e8) / 1e8).replace('.', ','));
  const [s, setS] = useState(toStr(props.value));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (readNum(s) !== props.value) setS(toStr(props.value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value]);
  // Buiten focus met duizendtallen (12.000), tijdens het typen de ruwe invoer.
  const shown = focus || props.plain || props.value === undefined ? s : pretty.format(props.value);
  const input = (
    <input
      type="text"
      inputMode={props.plain ? "numeric" : "decimal"}
      id={props.id}
      className={`num ${props.className ?? ''}`}
      value={shown}
      placeholder={props.placeholder}
      aria-label={props.ariaLabel}
      autoFocus={props.autoFocus}
      onFocus={(e) => {
        setFocus(true);
        const el = e.currentTarget;
        requestAnimationFrame(() => el.select());
      }}
      onBlur={() => setFocus(false)}
      onChange={(e) => {
        setS(e.target.value);
        props.onChange(readNum(e.target.value));
      }}
    />
  );
  if (!props.unit) return input;
  return (
    <span className={`numwrap ${props.unit.length > 1 ? 'long' : ''}`}>
      {input}
      <span className="unit" aria-hidden="true">
        {props.unit}
      </span>
    </span>
  );
}

/** Effect kiezen of nieuw typen (naam, ticker of ISIN). */
export function AssetInput(props: { assets: Asset[]; value: string; onChange: (text: string) => void; placeholder?: string }) {
  const id = useId();
  return (
    <>
      <input
        type="text"
        list={id}
        value={props.value}
        placeholder={props.placeholder ?? 'Naam, ticker of ISIN'}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <datalist id={id}>
        {props.assets.map((a) => (
          <option key={a.id} value={a.name}>
            {[a.ticker, a.isin].filter(Boolean).join(' · ')}
          </option>
        ))}
      </datalist>
    </>
  );
}

export function Card(props: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`card ${props.className ?? ''}`}>
      {(props.title || props.actions) && (
        <header className="card-head">
          {props.title && <h2>{props.title}</h2>}
          {props.actions && <div className="card-actions">{props.actions}</div>}
        </header>
      )}
      {props.children}
    </section>
  );
}

export function Stat(props: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'pos' | 'neg' | 'accent' | '' }) {
  return (
    <div className={`stat ${props.tone ?? ''}`}>
      <div className="stat-label">{props.label}</div>
      <div className="stat-value">{props.value}</div>
      {props.sub && <div className="stat-sub">{props.sub}</div>}
    </div>
  );
}

export function Help(props: { title: string; children: ReactNode }) {
  return (
    <details className="help">
      <summary>{props.title}</summary>
      <div>{props.children}</div>
    </details>
  );
}

export function Qty({ n }: { n: number }) {
  return <>{fmtNum(n)}</>;
}

/**
 * Tabel die op een smal scherm kaarten wordt: elke rij een kaart, elk veld met zijn kolomtitel ervoor.
 * De kolomtitels komen vanzelf uit de kopregel; de eerste kolom wordt de titel van de kaart.
 */
export function TableWrap({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    for (const table of root.querySelectorAll('table')) {
      table.classList.add('cards', 'auto');
      const heads = [...table.querySelectorAll('thead th')].map((th) => (th.textContent ?? '').replace(/\s+/g, ' ').trim());
      for (const tr of table.querySelectorAll('tbody tr')) {
        [...tr.children].forEach((td, i) => {
          const label = heads[i] ?? '';
          const last = i === tr.children.length - 1;
          const empty = !td.textContent?.trim() && td.children.length === 0;
          td.setAttribute('data-label', label);
          td.setAttribute('data-card', empty ? 'empty' : i === 0 ? 'title' : !label && last ? 'actions' : 'field');
        });
      }
    }
  });
  return (
    <div className={`table-wrap ${className}`} ref={ref}>
      {children}
    </div>
  );
}

const DISMISSED = 'later.dismissed.v1';
const readDismissed = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED) || '{}') || {};
  } catch {
    return {};
  }
};
/**
 * Voor meldingen die je kan wegklikken. Een weggeklikte melding blijft weg tot haar inhoud verandert
 * (signature): komt er bijvoorbeeld een nieuwe positie zonder koers bij, dan verschijnt ze opnieuw.
 */
export function useDismiss(id: string, signature: string): [boolean, () => void] {
  const [gone, setGone] = useState(() => readDismissed()[id] === signature);
  useEffect(() => setGone(readDismissed()[id] === signature), [id, signature]);
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED, JSON.stringify({ ...readDismissed(), [id]: signature }));
    } catch {
      /* geen opslag: dan blijft ze weg tot je de pagina herlaadt */
    }
    setGone(true);
  };
  return [gone, dismiss];
}
export function DismissButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="icon dismiss" aria-label="Melding sluiten" title="Sluiten" onClick={onClick}>
      <Icon name="x" size={16} />
    </button>
  );
}
