// Kleine bewegingen die iets betekenen (geen versiering):
// - HoldButton: verwijderen door ingedrukt te houden. Laat je te vroeg los, dan loopt hij weer leeg.
// - ProgressButton: de knop wordt zelf de voortgangsbalk zolang er iets bezig is, en daarna weer knop.
// - useGlide: de markering van de actieve tab glijdt naar de nieuwe tab; de voorkant beweegt eerst, de achterkant volgt.
// Met "beweging beperken" op je toestel blijft de werking hetzelfde, zonder de animaties.
import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type DependencyList, type ReactNode, type RefObject } from 'react';

type BtnProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'>;

export function HoldButton({ onConfirm, ms = 800, className = '', children, label = 'Houd vast om te verwijderen', collapse, ...rest }: BtnProps & { collapse?: string; onConfirm: () => void; ms?: number; label?: string; children: ReactNode }) {
  const [p, setP] = useState(0);
  const el = useRef<HTMLButtonElement>(null);
  const [hint, setHint] = useState(false);
  const raf = useRef(0);
  const holding = useRef(false);
  const prog = useRef(0);
  const last = useRef(0);
  const started = useRef(0);
  const done = useRef(false);

  const tick = (now: number) => {
    const dt = now - (last.current || now);
    last.current = now;
    prog.current = holding.current ? Math.min(1, prog.current + dt / ms) : Math.max(0, prog.current - (dt / ms) * 2.5);
    setP(prog.current);
    if (holding.current && prog.current >= 1 && !done.current) {
      done.current = true;
      holding.current = false;
      navigator.vibrate?.(12);
      // collapse = selector van de rij rond de knop: die klapt eerst dicht, daarna pas verdwijnt ze echt.
      collapseOut(collapse ? el.current?.closest<HTMLElement>(collapse) : null, onConfirm);
      prog.current = 0;
      setP(0);
      return;
    }
    if (holding.current || prog.current > 0) raf.current = requestAnimationFrame(tick);
  };
  const start = (button = 0) => {
    if (button > 0 || rest.disabled) return;
    done.current = false;
    holding.current = true;
    started.current = performance.now();
    last.current = 0;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(tick);
  };
  const stop = () => {
    if (!holding.current) return;
    holding.current = false;
    if (performance.now() - started.current < 250 && !done.current) {
      setHint(true);
      window.setTimeout(() => setHint(false), 1400);
    }
    last.current = 0;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const aria = rest['aria-label'];
  return (
    <button
      ref={el}
      type="button"
      {...rest}
      className={`hold ${className} ${p > 0 ? 'holding' : ''}`}
      style={{ ...(rest.style || {}), ['--p' as string]: p }}
      title={rest.title ?? label}
      aria-label={aria ? `${aria} (houd vast)` : label}
      onPointerDown={(e) => start(e.button)}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={(e) => (e.key === ' ' || e.key === 'Enter') && stop()}
      onClick={(e) => e.preventDefault()}
    >
      {children}
      {hint && <span className="hold-hint">houd vast</span>}
    </button>
  );
}

export function ProgressButton({ busy, className = '', children, doneLabel = '✓ Bijgewerkt', busyLabel = 'Bezig…', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { busy: boolean; doneLabel?: ReactNode; busyLabel?: ReactNode }) {
  const [flash, setFlash] = useState(false);
  const was = useRef(busy);
  useEffect(() => {
    if (was.current && !busy) {
      setFlash(true);
      const t = window.setTimeout(() => setFlash(false), 1200);
      was.current = busy;
      return () => window.clearTimeout(t);
    }
    was.current = busy;
  }, [busy]);
  return (
    <button {...rest} className={`${className} pbtn ${busy ? 'is-busy' : ''} ${flash ? 'is-done' : ''}`} aria-busy={busy || undefined} disabled={rest.disabled || busy}>
      <span className="pbtn-label">{flash ? doneLabel : busy ? busyLabel : children}</span>
    </button>
  );
}

/** Glijdende markering in een tabbalk. ref = de balk (position: relative), selector = de actieve tab. */
export function useGlide(ref: RefObject<HTMLElement | null>, selector: string, deps: DependencyList) {
  const prev = useRef<{ left: number } | null>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    let pill = box.querySelector<HTMLElement>(':scope > .glide');
    if (!pill) {
      pill = document.createElement('span');
      pill.className = 'glide';
      pill.setAttribute('aria-hidden', 'true');
      box.prepend(pill);
    }
    const el = pill;
    const place = (animate: boolean) => {
      const tab = box.querySelector<HTMLElement>(selector);
      if (!tab) {
        el.style.opacity = '0';
        return;
      }
      const b = box.getBoundingClientRect();
      const r = tab.getBoundingClientRect();
      // in de coördinaten van de balk, ook als die horizontaal gescrold is
      const left = r.left - b.left - box.clientLeft + box.scrollLeft;
      const right = box.clientWidth - left - r.width;
      const before = prev.current;
      if (animate && before) {
        const toRight = left > before.left;
        el.style.transition = toRight
          ? 'right .22s cubic-bezier(.3,.7,.4,1), left .34s cubic-bezier(.3,.7,.4,1) .05s, opacity .2s'
          : 'left .22s cubic-bezier(.3,.7,.4,1), right .34s cubic-bezier(.3,.7,.4,1) .05s, opacity .2s';
      } else el.style.transition = 'none';
      el.style.left = `${left}px`;
      el.style.right = `${right}px`;
      el.style.top = `${r.top - b.top - box.clientTop + box.scrollTop}px`;
      el.style.height = `${r.height}px`;
      el.style.opacity = '1';
      prev.current = { left };
    };
    place(true);
    // alleen herplaatsen als de balk echt van grootte verandert (de eerste melding komt meteen en zou de animatie afbreken)
    let w = box.getBoundingClientRect().width;
    const ro = new ResizeObserver(() => {
      const nw = box.getBoundingClientRect().width;
      if (Math.abs(nw - w) < 0.5) return;
      w = nw;
      place(false);
    });
    ro.observe(box);
    const onResize = () => place(false);
    window.addEventListener('resize', onResize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

// Een rij die verdwijnt klapt eerst dicht, zodat de lijst zichtbaar de plaats inneemt in plaats van te verspringen.
// Tabelrijen kunnen niet dichtklappen en vervagen alleen. Wie minder beweging vraagt, krijgt de wijziging meteen.
export function collapseOut(el: HTMLElement | null | undefined, done: () => void) {
  if (!el || !el.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
  const cs = getComputedStyle(el);
  const from = { height: `${el.getBoundingClientRect().height}px`, opacity: 1, marginTop: cs.marginTop, marginBottom: cs.marginBottom, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom };
  const to = { height: '0px', opacity: 0, marginTop: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' };
  const row = cs.display === 'table-row';
  el.style.overflow = 'hidden';
  const a = row ? el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' }) : el.animate([from, to], { duration: 260, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'forwards' });
  let fired = false;
  const finish = () => {
    if (fired) return;
    fired = true;
    done();
  };
  a.onfinish = finish;
  a.oncancel = finish;
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
// Een getal waarvan elk cijfer naar zijn nieuwe waarde rolt als het verandert. De eerste keer staat het er gewoon.
// Met een id onthoudt het wat het laatst toonde: kom je terug op de pagina nadat het getal veranderde, dan rolt het
// van de vorige naar de nieuwe waarde. Schermlezers krijgen de gewone tekst; de kolommen zijn voor hen verborgen.
const lastShown = new Map<string, string>();
export function RollingNumber({ text, className = '', id }: { text: string; className?: string; id?: string }) {
  const [shown, setShown] = useState(() => (id && lastShown.get(id)) || text);
  useEffect(() => {
    if (id) lastShown.set(id, text);
    const r = requestAnimationFrame(() => setShown(text));
    return () => cancelAnimationFrame(r);
  }, [text, id]);
  const chars = [...String(shown)];
  const n = chars.length;
  return (
    <span className={`roll ${className}`}>
      <span className="sr-only">{text}</span>
      {chars.map((c, i) =>
        /\d/.test(c) ? (
          <span key={n - i} className="roll-col" aria-hidden="true">
            <span className="roll-strip" style={{ ['--d' as string]: c, transitionDelay: `${Math.min(n - 1 - i, 8) * 30}ms` }}>
              {DIGITS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </span>
          </span>
        ) : (
          <span key={`s${n - i}`} className="roll-sep" aria-hidden="true">
            {c === ' ' ? '\u00a0' : c}
          </span>
        ),
      )}
    </span>
  );
}
