import { useEffect, useRef, useState } from 'react';
import type { Section } from '../App';

const STEPS: { section: Section; title: string; text: string }[] = [
  { section: 'tijdlijn', title: 'Tijdlijn: het antwoord', text: 'Hier staat wat je per maand hebt als je stopt met werken, of dat genoeg is, en hoe je vermogen verloopt tot je 90e. Alles wat je elders invult, komt hier samen.' },
  { section: 'pensioen', title: 'Pensioen: wanneer en hoeveel', text: 'Vul je geboortejaar, je pensioenleeftijd, je wettelijk pensioen en het bedrag dat je later wil uitgeven in. Dat is genoeg voor een eerste antwoord.' },
  { section: 'bezit', title: 'Bezit & schulden: wat je hebt', text: 'Spaargeld, beleggingen, pensioenpotjes, vastgoed en leningen. Per rij: wat het nu waard is en wat er elk jaar bijkomt. Hier leg je ook je stand vast om je groei te volgen.' },
  { section: 'bescherming', title: 'Bescherming: als het misloopt', text: 'Wat komt er binnen als je lang ziek wordt of overlijdt, en is dat genoeg voor je gezin? Je ziet meteen hoe groot het gat is.' },
  { section: 'meerwaarde', title: 'Meerwaardebelasting', text: 'Volg je aan- en verkopen op en zie wat je verschuldigd bent en hoeveel vrijstelling je nog hebt. De waarde van deze portefeuille telt mee in de tijdlijn.' },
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
              go('tijdlijn');
              onClose();
            } else setI(i + 1);
          }}
        >
          {last ? 'Klaar, naar de tijdlijn' : 'Volgende'}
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
