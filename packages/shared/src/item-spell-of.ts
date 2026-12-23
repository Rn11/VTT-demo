import type { CompendiumEntry } from './compendium';
import { mentionsConcentration } from './concentration';
import { parseDamageType } from './damage';
import { itemSpellNote } from './item-spell-schema';
import { parseSave, saveEffectOf } from './save';
import type { ItemSpell } from './types';

/**
 * Zauber des Kompendiums als Zauber eines Gegenstands (D&D 5e). Eigene Datei ohne Weg zu
 * compendium.ts: srd.ts braucht sie schon beim Laden, sonst entstünde ein Importkreis.
 */

const SPELL_ATTACK = /zauberangriff|spell attack/i;

/** Rettungswurf eines Zaubers (SG kommt vom Bogen). */
export function spellSaveOf(text: string): Pick<ItemSpell, 'save'> {
  const s = parseSave(text);
  return s ? { save: { ability: s.ability, half: s.half, ...saveEffectOf(s) } } : {};
}

export interface ItemSpellOptions extends Pick<ItemSpell, 'cost' | 'at' | 'upTo' | 'dc'> {
  /** Fester Bonus auf Zauberangriffe; fehlt = Bonus des Trägers. */
  attack?: number;
}

export function itemSpellOf(e: CompendiumEntry, o: ItemSpellOptions): ItemSpell {
  const save = spellSaveOf(e.text);
  const damageType = e.roll ? parseDamageType(`${e.text} ${e.meta}`) : null;
  return {
    // Eigene Einträge kann die SL löschen oder ändern: Ihre Werte stehen ganz hier.
    ...(e.source === 'custom' ? {} : { id: e.id }),
    name: e.name.slice(0, 80),
    note: itemSpellNote(e.meta),
    level: e.level ?? 0,
    cost: o.cost,
    ...(o.at !== undefined ? { at: o.at } : {}),
    ...(o.upTo !== undefined ? { upTo: o.upTo } : {}),
    ...(o.dc !== undefined ? { dc: o.dc } : {}),
    ...(!save.save && SPELL_ATTACK.test(e.text) ? { attack: o.attack ?? ('own' as const) } : {}),
    roll: e.roll,
    ...(e.scale ? { scale: e.scale } : {}),
    ...save,
    ...(damageType ? { damageType } : {}),
    ...((e.concentration ?? mentionsConcentration(e.meta)) ? { concentration: true } : {}),
  };
}
