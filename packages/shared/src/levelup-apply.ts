import { acAfterUpdate } from './armor';
import { gainFeatures } from './build-gain';
import { levelCasterItems } from './caster-features';
import { levelFeatureItems } from './class-features';
import { inRules, sheetEdition, type Edition } from './edition';
import { levelUpItems, profBonus, withHp, type LevelUpPlan } from './levelup';
import { growLand } from './lent-spells';
import { applyOwnRules, withOwnRules } from './own-rules-of';
import { preparationActive } from './prep-flags';
import { openPreparation } from './prepare';
import { ownSpeciesOf, type Rulebook } from './rulebook';
import { SPECIES_LEVELS } from './species-2024';
import type { Character, SheetItem } from './types';

/** Fertigen Aufstiegsplan auf den Bogen anwenden: rein, ohne Würfel. */

type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;

export interface LevelRules {
  /** Regelstand des Abenteuers. */
  edition: Edition;
  book: Rulebook;
  lang: 'de' | 'en';
}

/** Einträge nach dem Aufstieg: Neues, Zähler der Klasse (Regelstand des Abenteuers), Spezies. */
function itemsAfter(
  c: Sheet,
  after: Sheet,
  plan: LevelUpPlan,
  { edition, book, lang }: LevelRules,
): SheetItem[] {
  const [was, now] = [inRules(c, edition), inRules(after, edition)];
  const learned = levelUpItems(c.items, plan);
  const grown = growLand(edition, { ...after, items: learned }, lang, book);
  const counted = levelFeatureItems(grown, was, now, lang);
  const cast = levelCasterItems(counted, was, now, lang);
  const own = gainFeatures(cast, book, edition, c.values, after.values, lang);
  if (ownSpeciesOf(book, c.values['species'])) return own;
  const prof = plan.prof ?? { from: profBonus(plan.from), to: profBonus(plan.to) };
  return SPECIES_LEVELS[sheetEdition(c)].items(
    own,
    { values: c.values, level: plan.from, prof: prof.from },
    { values: after.values, level: plan.to, prof: prof.to },
    lang,
  );
}

/** Werte und Einträge nach dem Aufstieg; `hp` = Zuwachs samt `plan.hpBonus`. */
export function applyLevelUp(
  c: Sheet,
  plan: LevelUpPlan,
  hp: number,
  rules: LevelRules,
): Pick<Character, 'values' | 'items'> {
  // Neue Stufe: vorbereitende Klassen dürfen gleich neu vorbereiten (neue Zauber, höhere Grenze).
  const merged = { ...c.values, ...plan.values };
  const open = preparationActive(c)
    ? openPreparation(rules.edition, c, merged, rules.book)
    : merged;
  const next = withOwnRules({ ...open, ...withHp(open, hp) }, rules.book);
  const values = { ...next, ...acAfterUpdate(c, { ...c, values: next }) };
  return applyOwnRules({ values, items: itemsAfter(c, { ...c, values }, plan, rules) }, rules.book);
}
