import { describe, expect, it } from 'vitest';
import { project, rng, simulate } from './engine';
import { demoPlan, type Plan } from './types';

/** De trage maar simpele manier: elk verloop helemaal door project() laten rekenen. */
function slow(plan: Plan, value: number, runs: number, seed = 20261214) {
  const next = rng(seed);
  const n = project(plan, 2026, value)!.rows.length;
  const paths: number[][] = Array.from({ length: n }, () => []);
  let ok = 0;
  for (let i = 0; i < runs; i++) {
    const p = project(plan, 2026, value, Array.from({ length: n }, next))!;
    if (p.depletedAt === undefined) ok++;
    p.rows.forEach((r, t) => paths[t].push(r.liquid));
  }
  return { success: ok / runs, p50: paths.map((a) => a.sort((x, y) => x - y)[Math.floor(0.5 * runs)]) };
}

describe('simulatie', () => {
  const variants: [string, Partial<Plan>][] = [
    ['voorbeeld', {}],
    ['al met pensioen', { birthYear: 1950 }],
    ['pensioen dit jaar', { birthYear: 1959, retireAge: 67 }],
    ['eenmalige bedragen', { events: [{ id: 'a', label: 'erfenis', age: 50, amount: 80000 }, { id: 'b', label: 'auto', age: 67, amount: -20000 }, { id: 'c', label: 'verbouwing', age: 75, amount: -40000 }] as Plan['events'] }],
    ['lening loopt door, geen portefeuille', { includePortfolio: false, retireAge: 60, loans: [{ id: 'l', name: 'x', balance: 300000, ratePct: 3, monthly: 1200 }] }],
  ];
  it.each(variants)('geeft exact hetzelfde als de volledige projectie: %s', (_, patch) => {
    const plan = { ...demoPlan(), ...patch };
    const a = simulate(plan, 2026, 50000, 60)!;
    const b = slow(plan, 50000, 60);
    expect(a.success).toBe(b.success);
    a.band.forEach((r, t) => expect(r.p50).toBeCloseTo(b.p50[t], 4));
  });
});
