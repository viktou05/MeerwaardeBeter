// Korte lijst voor wie net begint: wat er al staat, en wat Later nog nodig heeft om iets zinnigs te tonen.
// Verdwijnt vanzelf als alles klaar is, en is altijd weg te klikken.
import { DismissButton, useDismiss } from '../components/ui';
import type { Section } from '../App';
import type { Plan } from '../plan/types';
import { readBackup } from './Keep';

export interface Step {
  text: string;
  done: boolean;
  to?: Section | 'account';
}

export function firstSteps(plan: Plan, positions: number, account: boolean, backup: boolean, today: string): Step[] {
  const earlier = plan.snapshots.some((s) => s.date < today);
  return [
    { text: 'Spaargeld, bezit of beleggingen ingevuld', done: plan.pots.length + plan.properties.length + plan.loans.length + positions > 0, to: 'bezit' },
    { text: 'Je geboortejaar, om je pensioen te berekenen', done: !!plan.birthYear, to: 'tijdlijn' },
    { text: 'Een account of back-up, zodat je niets kwijtraakt', done: account || backup, to: 'account' },
    { text: 'Een tweede dag terugkomen: dan begint je groeigrafiek', done: earlier },
  ];
}

export default function FirstSteps(props: { plan: Plan; positions: number; account: boolean; today: string; go: (s: Section) => void; openSync: () => void }) {
  const [gone, dismiss] = useDismiss('eerste-stappen', '1');
  const steps = firstSteps(props.plan, props.positions, props.account, !!readBackup().at, props.today);
  const left = steps.filter((s) => !s.done).length;
  // Wie al langer dan twee weken bezig is, kent de weg.
  const first = props.plan.snapshots[0]?.date;
  const old = !!first && new Date(props.today).getTime() - new Date(first).getTime() > 14 * 864e5;
  if (gone || left === 0 || old) return null;
  return (
    <div className="card notice first-steps">
      <DismissButton onClick={dismiss} />
      <strong>
        Je eerste stappen: {steps.length - left} van {steps.length} klaar
      </strong>
      <ul>
        {steps.map((s) => (
          <li key={s.text} className={s.done ? 'done' : ''}>
            <span aria-hidden="true">{s.done ? '✓' : '○'}</span>
            <span className="sr-only">{s.done ? 'Klaar: ' : 'Nog te doen: '}</span>
            {!s.done && s.to ? (
              <button className="link" onClick={() => (s.to === 'account' ? props.openSync() : props.go(s.to as Section))}>
                {s.text}
              </button>
            ) : (
              <span>{s.text}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
