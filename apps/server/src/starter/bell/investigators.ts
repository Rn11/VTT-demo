import {
  buildInvestigator,
  entryToSheetItem,
  suggestAgeLoss,
  type CocChoice,
  type CocScores,
  type SheetItem,
  type InvBuilt,
} from '@vtt/shared';
import { entryOf, type StarterLang } from '../build';
import type { BellTexts } from './texts';

/** Vier fertige Ermittler, gebaut und geprüft wie in der geführten Erstellung (Call of Cthulhu). */

export const INVESTIGATOR_KEYS = ['doctor', 'journalist', 'mechanic', 'scholar'] as const;
export type InvestigatorKey = (typeof INVESTIGATOR_KEYS)[number];

type Choice = Pick<CocChoice, 'scores' | 'age' | 'occupation' | 'work' | 'hobby'>;

interface Investigator {
  choice: Choice;
  /** Fest statt gewürfelt, damit jeder Abend gleich beginnt. */
  luck: number;
  /** Zusätzliche Ausrüstung aus dem Kompendium. */
  extra: readonly string[];
}

const INVESTIGATORS: Readonly<Record<InvestigatorKey, Investigator>> = {
  doctor: {
    luck: 55,
    extra: ['coc-i-first-aid'],
    choice: {
      scores: { str: 40, con: 50, dex: 50, app: 60, pow: 70, siz: 50, int: 60, edu: 80 },
      age: 38,
      occupation: 'doctor',
      work: {
        ...{ credit: 40, firstAid: 40, medicine: 59, science: 39 },
        ...{ psychology: 40, language: 29, persuade: 40, listen: 30 },
      },
      hobby: { spot: 25, drive: 20, dodge: 15, stealth: 20, climb: 20, swim: 20 },
    },
  },
  journalist: {
    luck: 60,
    extra: [],
    choice: {
      scores: { str: 40, con: 50, dex: 60, app: 60, pow: 50, siz: 50, int: 70, edu: 80 },
      age: 29,
      occupation: 'journalist',
      work: {
        ...{ credit: 20, library: 50, fastTalk: 50, psychology: 40 },
        ...{ history: 35, listen: 35, spot: 40, art: 45 },
      },
      hobby: { stealth: 30, dodge: 20, charm: 30, locksmith: 29, brawl: 15, sleight: 15 },
    },
  },
  mechanic: {
    luck: 45,
    extra: ['coc-i-revolver'],
    choice: {
      scores: { str: 70, con: 60, dex: 80, app: 40, pow: 50, siz: 60, int: 50, edu: 50 },
      age: 31,
      occupation: 'mechanic',
      work: {
        ...{ credit: 15, mechanics: 55, electrics: 30, drive: 30 },
        ...{ locksmith: 39, climb: 25, brawl: 35, handgun: 30 },
      },
      hobby: { dodge: 15, swim: 30, spot: 25, throw: 20, listen: 10 },
    },
  },
  scholar: {
    luck: 50,
    extra: [],
    choice: {
      scores: { str: 40, con: 50, dex: 50, app: 50, pow: 60, siz: 60, int: 70, edu: 80 },
      age: 47,
      occupation: 'scholar',
      work: {
        ...{ credit: 40, library: 50, language: 59, history: 55 },
        ...{ science: 29, occult: 50, psychology: 20, archaeology: 15 },
      },
      hobby: { spot: 35, persuade: 40, listen: 30, firstAid: 10, dodge: 20 },
    },
  },
};

const ageLoss = (scores: CocScores, age: number) => ({ ageLoss: suggestAgeLoss(scores, age) });

export function buildInvestigatorSheet(
  key: InvestigatorKey,
  t: BellTexts,
  lang: StarterLang,
): InvBuilt {
  const { choice, luck, extra } = INVESTIGATORS[key];
  const { occupation, residence } = t.investigators[key];
  const built = buildInvestigator(
    {
      ...{ system: 'coc7', method: 'standard', ...choice },
      ...ageLoss(choice.scores, choice.age),
      ...{ occupationName: occupation, residence },
    },
    luck,
    lang,
  );
  const gear = extra.map((id): SheetItem => entryToSheetItem(entryOf(id, lang)));
  return { ...built, items: [...gear, ...built.items] };
}
