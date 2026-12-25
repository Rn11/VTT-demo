import {
  LevelUpError,
  acAfterUpdate,
  averageRoll,
  hpGain,
  SHEET_ITEMS_MAX,
  planLevelUp,
  levelFeatureItems,
  levelCasterItems,
  levelUpItems,
  growLand,
  withHp,
  openPreparation,
  inRules,
  profBonus,
  sheetEdition,
  SPECIES_LEVELS,
  gainFeatures,
  ownSpeciesOf,
  type Rulebook,
  type Edition,
  type SheetItem,
  preparationActive,
  type Character,
  type LevelUpPlan,
  type ClientMessage,
  type Rng,
} from '@vtt/shared';
import { editionOf, getOne, toCharacter } from './repo';
import { bookOf } from './compendium';
import { ActionError, SHEET_MAX_CHARS, type NewMessage } from './actions';
import { throwDice, type Hand } from './handDice';
import type { UsesCtx } from './uses';
import { owns } from './standIn';

/**
 * Stufenaufstieg eines Bogens (SL alle, Spieler eigene). Der TP-Wurf fällt hier auf dem Server;
 * „fixed“ übernimmt einen am Tisch gewürfelten Zuwachs unverändert.
 */

export type LevelUpMessage = Extract<ClientMessage, { type: 'character.levelUp' }>;

export interface LevelUpCtx extends UsesCtx {
  post: (m: NewMessage) => void;
  rng: Rng;
  hand?: Hand | undefined;
}

function gainOf(
  msg: LevelUpMessage,
  die: number,
  conMod: number,
  { rng, hand }: Pick<LevelUpCtx, 'rng' | 'hand'>,
  name: string,
) {
  if (msg.hp === 'fixed') return { gain: msg.hpFixed ?? 0, detail: '' };
  const thrown = msg.hp === 'roll' ? throwDice(hand, `1d${die}`, rng, name) : null;
  const base = thrown?.total ?? averageRoll(die);
  const own = !thrown?.hand ? '' : msg.lang === 'en' ? ', by hand' : ', von Hand';
  const con = conMod === 0 ? '' : conMod > 0 ? ` +${conMod}` : ` ${conMod}`;
  const w = msg.lang === 'en' ? 'd' : 'W';
  return { gain: hpGain(base, conMod), detail: `${w}${die}: ${base}${con}${own}` };
}

/** Neue Zauber fürs Protokoll; ein Tausch als „Alt → Neu“. */
function spellList(
  plan: Pick<LevelUpPlan, 'items' | 'swapOut' | 'swapIn' | 'discoverySwap'>,
): string {
  const found = plan.discoverySwap;
  return plan.items
    .map(({ name }) => {
      if (name === plan.swapIn) return `${plan.swapOut} → ${name}`;
      return name === found?.in ? `${found.out} → ${name}` : name;
    })
    .join(', ');
}

/** Einträge nach dem Aufstieg: Neues, Zähler der Klasse (Regelstand des Abenteuers), Spezies. */
function itemsAfter(
  edition: Edition,
  c: Character,
  after: Character,
  plan: LevelUpPlan,
  lang: 'de' | 'en',
  book: Rulebook,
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

export function handleLevelUp(ctx: LevelUpCtx, msg: LevelUpMessage): Character {
  const c = getOne(ctx.db, 'characters', toCharacter, msg.id, ctx.advId);
  if (!c || (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, c.ownerPlayerId)))
    throw new ActionError('notFound', { what: 'character' });
  if (c.form) throw new ActionError('formActive');
  const edition = editionOf(ctx);
  const book = bookOf(ctx.db, ctx.advId);
  let plan;
  try {
    plan = planLevelUp(
      c,
      {
        cls: msg.cls,
        die: msg.die,
        sub: msg.sub,
        asi: msg.asi,
        spells: msg.spells,
        swap: msg.swap,
        gains: msg.gains,
      },
      msg.lang ?? 'de',
      edition,
      book,
    );
  } catch (err) {
    if (err instanceof LevelUpError) throw new ActionError(err.code);
    throw err;
  }
  const rolled = gainOf(msg, plan.die, plan.conMod, ctx, c.name);
  // Drachenblut kommt zum Wurf; rückwirkende TP (KO-Erhöhung) stecken schon in plan.values.
  const gain = rolled.gain + plan.hpBonus;
  const detail = rolled.detail;
  // Neue Stufe: vorbereitende Klassen dürfen gleich neu vorbereiten (neue Zauber, höhere Grenze).
  const merged = { ...c.values, ...plan.values };
  const values = preparationActive(c) ? openPreparation(edition, c, merged, book) : merged;
  const next = { ...values, ...withHp(values, gain) };
  const withAc = { ...next, ...acAfterUpdate(c, { ...c, values: next }) };
  const data = JSON.stringify(withAc);
  const after = { ...c, values: withAc };
  const lang = msg.lang ?? 'de';
  const items = itemsAfter(edition, c, after, plan, lang, book);
  if (data.length > SHEET_MAX_CHARS || items.length > SHEET_ITEMS_MAX)
    throw new ActionError('sheetTooLarge');
  ctx.db
    .prepare('UPDATE characters SET data = ?, items = ? WHERE id = ?')
    .run(data, JSON.stringify(items), c.id);
  ctx.broadcastCharacter(c.id);

  const params = {
    name: c.name,
    level: String(plan.to),
    hp: String(gain + plan.hpRetro),
    detail: detail ? ` (${detail})` : '',
    ...(plan.items.length ? { spells: spellList(plan) } : {}),
  };
  const spells = params.spells ? ` Neue Zauber: ${params.spells}.` : '';
  ctx.post({
    kind: 'system',
    text: `${params.name} erreicht Stufe ${params.level}: +${params.hp} TP${params.detail}.${spells}`,
    i18n: { key: spells ? 'logLevelUpSpellsDone' : 'logLevelUpDone', params },
    roll: null,
    // NSC-Bögen kennen Spieler nicht.
    hidden: c.ownerPlayerId === null,
    characterName: null,
    target: null,
  });
  return c;
}
