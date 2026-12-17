import { useEffect, useRef, useState } from 'react';
import type { Section } from '../App';

const STEPS: { section: Section; title: string; text: string }[] = [
  { section: 'vermogen', title: 'Vermogen: wat je nu hebt', text: 'Je totaal van vandaag, hoe het verdeeld is over spaargeld, ETF’s, aandelen, crypto en de rest, en een schatting van waar je staat tegenover Belgen van jouw leeftijd.' },
  { section: 'bezit', title: 'Bezit & schulden: invullen', text: 'Spaarrekeningen, pensioenpotjes, vastgoed en leningen. Per rij wat het nu waard is. Hier leg je ook je stand vast om je groei te volgen.' },
  { section: 'meerwaarde', title: 'Meerwaardebelasting: je beleggingen', text: 'Laad de bestanden van je broker in of vul je aan- en verkopen in. Je ziet wat je verschuldigd bent en je posities tellen mee in je vermogen.' },
  { section: 'tijdlijn', title: 'Pensioen: voor later', text: 'Wat je per maand hebt als je stopt met werken en of dat genoeg is. Vul je geboortejaar en een paar bedragen in voor een eerste antwoord.' },
  { section: 'bescherming', title: 'Bescherming: als het misloopt', text: 'Wat komt er binnen als je lang ziek wordt of overlijdt, en is dat genoeg voor wie van je afhangt?' },
  { section: 'bestanden', title: 'Bestanden ophalen', text: 'Weet je een bedrag niet? Hier staat per overheidssite, bank en platform waar je klikt om het juiste document te vinden.' },
];

/** Korte rondleiding: een kaart die per stap naar het juiste onderdeel springt. De pagina erachter blijft bruikbaar. */
export default function Tour(props: { ask: boolean; section: Section; go: (s: Section) => void; onStart: () => void; onClose: () => void }) {
  const [i, setI] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const { ask, go, onClose } = props;

  useEffect(() => {
    if (!ask && props.section !== STEPS[i].section) go(STEPS[i].section);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, ask]);
  useEffect(() => {
    if (!ask) box.current?.focus();
  }, [i, ask]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (ask) {
    return (
      <div className="tour" role="dialog" aria-label="Rondleiding">
        <strong>Eerste keer hier?</strong>
        <p>Een rondleiding van zes korte stappen toont wat elk onderdeel doet.</p>
        <div className="tour-actions">
          <button onClick={props.onStart}>Toon hoe het werkt</button>
          <button className="secondary" onClick={onClose}>
            Nee, bedankt
          </button>
        </div>
      </div>
    );
  }
  const s = STEPS[i];
  const last = i === STEPS.length - 1;
  return (
    <div className="tour" role="dialog" aria-label={`Rondleiding, stap ${i + 1} van ${STEPS.length}`} tabIndex={-1} ref={box}>
      <span className="tour-step">
        Stap {i + 1} van {STEPS.length}
      </span>
      <strong>{s.title}</strong>
      <p>{s.text}</p>
      <div className="tour-actions">
        {i > 0 && (
          <button className="secondary" onClick={() => setI(i - 1)}>
            Vorige
          </button>
        )}
        <button
          onClick={() => {
            if (last) {
              go('vermogen');
              onClose();
            } else setI(i + 1);
          }}
        >
          {last ? 'Klaar, naar je vermogen' : 'Volgende'}
        </button>
        {!last && (
          <button className="link" onClick={onClose}>
            Sluiten
          </button>
        )}
      </div>
    </div>
  );
}
