import { useEffect, useState } from 'react';
import { emptyPlan, type Plan } from './types';

const KEY = 'later.plan.v1';

export function normalizePlan(d: Partial<Plan>): Plan {
  const e = emptyPlan();
  return { ...e, ...d, version: 1, pots: d.pots ?? [], properties: d.properties ?? [], loans: d.loans ?? [], events: d.events ?? [], snapshots: d.snapshots ?? [], scenarios: d.scenarios ?? [], docsDone: d.docsDone ?? {} };
}

function load(): Plan {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? normalizePlan(JSON.parse(raw)) : emptyPlan();
  } catch {
    return emptyPlan();
  }
}

export function usePlan() {
  const [plan, setPlan] = useState<Plan>(load);
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(plan));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [plan]);
  return [plan, setPlan, saved] as const;
}
