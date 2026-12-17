import { describe, expect, it } from 'vitest';
import type { Asset } from '../engine/types';
import { exposureOf, guessProfile } from './sectors';
import type { WItem } from './wealth';

const asset = (p: Partial<Asset>): Asset => ({ id: 'a', name: 'x', type: 'ETF', ...p });
const item = (assetId: string, value: number, name = assetId): WItem => ({ key: assetId, name, cls: 'etf', value, assetId });

describe('sectoren', () => {
  it('herkent fondsen en aandelen', () => {
    expect(guessProfile(asset({ isin: 'IE00B3YLTY66' }))).toBe('world');
    expect(guessProfile(asset({ isin: 'ie00b53szb19' }))).toBe('nasdaq100');
    expect(guessProfile(asset({ name: 'Tesla (TSLA)', type: 'Aandeel' }))).toBe('sector:cd');
    expect(guessProfile(asset({ name: 'iShares Core MSCI World', type: 'ETF' }))).toBe('world');
    expect(guessProfile(asset({ name: 'Iets onbekends', type: 'Aandeel' }))).toBeUndefined();
  });

  it('kijkt door naar sectoren en telt op tot het geheel', () => {
    const x = exposureOf([item('w', 1000), item('t', 500), item('u', 100)], (id) => ({ w: 'world', t: 'sector:energy' })[id]);
    expect(x.total).toBe(1600);
    expect(x.sectors.reduce((s, r) => s + r.value, 0)).toBeCloseTo(1600, 6);
    expect(x.sectors.at(-1)?.key).toBe('unknown');
    expect(x.sectors.find((s) => s.key === 'energy')!.value).toBeCloseTo(500 + 1000 * 0.0406, 0);
    expect(x.themes[0]).toEqual({ label: 'Wereldwijd breed', value: 1000 });
  });
});
