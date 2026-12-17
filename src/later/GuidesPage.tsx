import { useState } from 'react';
import Icon from '../components/Icon';
import type { PlanCtx, Section } from '../App';
import { INSTITUTIONS, CHECKED_ON } from '../guides/data';
import { CATEGORY_LABEL, type Category } from '../guides/types';

const SECTION_LABEL: Record<Section, string> = {
  vermogen: 'Vermogen',
  tijdlijn: 'Pensioen',
  pensioen: 'Pensioengegevens',
  bezit: 'Bezit & schulden',
  bescherming: 'Bescherming',
  meerwaarde: 'Meerwaardebelasting',
  bestanden: 'Bestanden ophalen',
};

export default function GuidesPage({ plan, setPlan, go }: PlanCtx) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Category | 'alle'>('alle');
  const needle = q.trim().toLowerCase();
  const list = INSTITUTIONS.filter((i) => (cat === 'alle' || i.category === cat) && (!needle || i.name.toLowerCase().includes(needle) || i.docs.some((d) => d.title.toLowerCase().includes(needle))));
  const cats = (Object.keys(CATEGORY_LABEL) as Category[]).filter((c) => list.some((i) => i.category === c));
  const toggle = (id: string) => setPlan((d) => ({ ...d, docsDone: { ...d.docsDone, [id]: !d.docsDone[id] } }));

  return (
    <div>
      <div className="page-head">
        <h1>Bestanden ophalen</h1>
        <p>Per instelling: waar je inlogt, waar je klikt, welk bestand je krijgt en waar je het hier invult. Begin bij de overheid; die drie sites geven al het grootste deel.</p>
      </div>

      <div className="guide-filter">
        <input type="search" value={q} placeholder="Zoek je bank of platform" aria-label="Zoek je bank of platform" onChange={(e) => setQ(e.target.value)} />
        <div className="seg" role="group" aria-label="Soort instelling">
          {(['alle', ...(Object.keys(CATEGORY_LABEL) as Category[])] as const).map((c) => (
            <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>
              {c === 'alle' ? 'Alle' : CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
      </div>

      {list.length === 0 && <p className="muted">Niets gevonden. Staat je instelling er niet bij? Zoek in je online bankieren naar “Documenten”, “Afschriften” of “Exporteren”; een CSV- of Excel-bestand kan je altijd inlezen bij Meerwaardebelasting.</p>}

      {cats.map((c) => (
        <section key={c} className="guide-group">
          <h2 className="section-title">{CATEGORY_LABEL[c]}</h2>
          {list
            .filter((i) => i.category === c)
            .map((i) => {
              const done = i.docs.filter((d) => plan.docsDone[d.id]).length;
              return (
                <details key={i.id} className="guide" open={!!needle && list.length <= 3}>
                  <summary>
                    <span className="guide-name">{i.name}</span>
                    <span className="guide-meta">
                      {done > 0 ? `${done} van ${i.docs.length} opgehaald` : `${i.docs.length} ${i.docs.length === 1 ? 'document' : 'documenten'}`}
                    </span>
                    <Icon name="chevron" />
                  </summary>
                  <p className="guide-login">
                    <a href={i.url} target="_blank" rel="noreferrer noopener">
                      {i.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                    </a>{' '}
                    · inloggen met {i.login}
                  </p>
                  {i.docs.map((d) => (
                    <div key={d.id} className={`doc ${plan.docsDone[d.id] ? 'done' : ''}`}>
                      <div className="doc-head">
                        <h3>{d.title}</h3>
                        <span className="badge">{d.format}</span>
                      </div>
                      <ol className="steps">
                        {d.steps.map((s, n) => (
                          <li key={n}>{s}</li>
                        ))}
                      </ol>
                      <p className="doc-gives">
                        <strong>Wat je eruit haalt:</strong> {d.gives}
                      </p>
                      {d.verified === false && <p className="muted small">Deze klikweg is niet op een officiële hulppagina bevestigd; de knoppen kunnen anders heten.</p>}
                      <div className="doc-foot">
                        <button className="secondary" onClick={() => go(d.goesTo)}>
                          Invullen bij {SECTION_LABEL[d.goesTo]}
                        </button>
                        <label className="inline check">
                          <input type="checkbox" checked={!!plan.docsDone[d.id]} onChange={() => toggle(d.id)} /> Heb ik
                        </label>
                      </div>
                    </div>
                  ))}
                </details>
              );
            })}
        </section>
      ))}
      <p className="muted small note">Nagekeken in {CHECKED_ON}. Banken en platformen verplaatsen hun menu’s geregeld; klopt een stap niet meer, zoek dan op de naam van het document. Vind je de aflossingstabel van je lening niet online, dan zit ze bij je kredietakte of vraag je ze op bij je kantoor.</p>
    </div>
  );
}
