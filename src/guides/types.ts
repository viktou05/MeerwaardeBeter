import type { Section } from '../App';

export type Category = 'overheid' | 'bank' | 'broker' | 'crypto';

export interface Doc {
  id: string;
  title: string;
  /** Bestandstype dat je krijgt, bv. PDF of CSV. */
  format: string;
  steps: string[];
  /** Wat je eruit haalt. */
  gives: string;
  /** Waar je het op deze site invult. */
  goesTo: Section;
  /** false = de klikweg is niet op een officiële hulppagina bevestigd. */
  verified?: boolean;
}

export interface Institution {
  id: string;
  name: string;
  category: Category;
  url: string;
  login: string;
  docs: Doc[];
}

export const CATEGORY_LABEL: Record<Category, string> = {
  overheid: 'Overheid',
  bank: 'Banken',
  broker: 'Beleggingsplatformen',
  crypto: 'Crypto',
};
