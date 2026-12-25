import {
  averageRoll,
  finishRaised,
  applyLevelUp,
  levelHp,
  startWealth,
  type BuiltCharacter,
  type Edition,
  type LevelChoice,
  type Rulebook,
  type StartHpMode,
} from '@vtt/shared';
import { lang } from '../../i18n';
import {
  EMPTY_LEVEL,
  levelReady,
  viewLevel,
  type LevelDraft,
  type LevelSheet,
  type LevelView,
} from '../levelDraft';

/** Höher einsteigen: Entwürfe aller Stufen über 1 und der Bogen, der daraus wird. */

export interface StartDraft {
  level: number;
  hp: StartHpMode;
  /** Entwurf je Stufe, Index 0 = Stufe 2. */
  drafts: LevelDraft[];
}

export const START_LEVEL_ONE: StartDraft = { level: 1, hp: 'average', drafts: [] };

/** Entwurf einer Stufe ändern; Lücken davor bleiben leere Entwürfe. */
export const withLevel = (s: StartDraft, index: number, draft: LevelDraft): StartDraft => ({
  ...s,
  drafts: Array.from({ length: Math.max(s.drafts.length, index + 1) }, (_, i) =>
    i === index ? draft : (s.drafts[i] ?? EMPTY_LEVEL),
  ),
});

export interface LevelRow {
  /** Bogen vor dem Aufstieg. */
  sheet: LevelSheet;
  draft: LevelDraft;
  view: LevelView;
}

export interface StartLevels {
  /** Endet bei der ersten Stufe, die so nicht geht. */
  rows: LevelRow[];
  /** Fertiger Bogen (TP nach Durchschnitt, ohne gewürfeltes Gold); null = noch etwas offen. */
  built: BuiltCharacter | null;
  levels: LevelChoice[];
}

interface Step {
  draft: LevelDraft;
  edition: Edition;
  book: Rulebook;
  fallback: string | undefined;
  view: LevelView;
  next: LevelSheet | null;
}

/** Je Bogen das letzte Ergebnis: Eine Änderung auf Stufe 9 rechnet 2 bis 8 nicht neu. */
const steps = new WeakMap<LevelSheet, Step>();
const sheets = new WeakMap<BuiltCharacter, LevelSheet>();

function sheetOf(built: BuiltCharacter): LevelSheet {
  const sheet = sheets.get(built) ?? { id: 'start', templateId: 'dnd5e', ...built };
  sheets.set(built, sheet);
  return sheet;
}

function stepOf(
  sheet: LevelSheet,
  draft: LevelDraft,
  edition: Edition,
  book: Rulebook,
  fallback: string | undefined,
): Step {
  const old = steps.get(sheet);
  if (
    old?.draft === draft &&
    old.edition === edition &&
    old.book === book &&
    old.fallback === fallback
  )
    return old;
  const view = viewLevel(sheet, draft, edition, book, fallback);
  const { plan } = view;
  const next =
    levelReady(view) && typeof plan === 'object'
      ? {
          ...sheet,
          ...applyLevelUp(sheet, plan, levelHp(plan, averageRoll(plan.die)), {
            ...{ edition, book, lang },
          }),
        }
      : null;
  const step = { draft, edition, book, fallback, view, next };
  steps.set(sheet, step);
  return step;
}

/** Alle Stufen der Reihe nach planen; die Klasse bleibt, bis eine andere gewählt wird. */
export function startLevels(
  first: BuiltCharacter,
  s: StartDraft,
  edition: Edition,
  book: Rulebook,
): StartLevels {
  const rows: LevelRow[] = [];
  let sheet: LevelSheet | null = sheetOf(first);
  for (let i = 0; i < s.level - 1 && sheet; i++) {
    const draft = s.drafts[i] ?? EMPTY_LEVEL;
    const step: Step = stepOf(sheet, draft, edition, book, rows.at(-1)?.view.cls);
    rows.push({ sheet, draft, view: step.view });
    sheet = step.next;
  }
  const gold = startWealth(edition, s.level)?.gold ?? 0;
  return {
    rows,
    built: sheet && (s.level > 1 ? finishRaised(sheet, gold) : first),
    levels: rows.map((r) => r.view.choice),
  };
}
