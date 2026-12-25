import {
  combineAdvantage,
  evades,
  expressionAdvantage,
  findSpellItem,
  hasTrait,
  inDarkZone,
  luckyExpression,
  magicOf,
  saveTraits,
  spellByLabel,
  sunlightHampers,
  withAdvantage,
  type Advantage,
  type Character,
  type Condition,
  type RollResult,
  type RollTrait,
  type SaveAbility,
  type SaveTarget,
  type SaveThreat,
  type SituationSource,
  type Token,
  type TraitKey,
} from '@vtt/shared';
import { currentDaylight } from './daylight';
import type { Db } from './db';
import { linkedTokens } from './hplink';
import { editionOf, getOne, toCharacter, toScene, toToken } from './repo';

/**
 * Merkmale, die von selbst zählen (shared/traits.ts), auf dem Server: Vorteil bzw. Nachteil und
 * Halblingsglück für einen Wurf ermitteln und den Grund am Ergebnis vermerken. Merkmale von
 * Gegnern sind `secret`: Den Grund liest nur die SL (visibility.ts).
 */

interface DbCtx {
  db: Db;
  advId: string;
}

interface Bearer {
  sheet: Character;
  figures: Token[];
  conditions: readonly Condition[];
  npc: boolean;
}

/** Bogen und Figuren hinter einer Figuren- oder Bogen-ID; null = kein D&D-Bogen. */
function bearerOf(ctx: DbCtx, id: string | null | undefined): Bearer | null {
  if (!id) return null;
  const tok = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
  const sheet = getOne(ctx.db, 'characters', toCharacter, tok?.characterId ?? id, ctx.advId);
  if (sheet?.templateId !== 'dnd5e') return null;
  return {
    sheet,
    figures: tok ? [tok] : linkedTokens(ctx.db, ctx.advId, sheet.id),
    conditions: tok?.conditions ?? sheet.conditions,
    npc: !sheet.ownerPlayerId && !tok?.ownerPlayerId,
  };
}

/** Steht die Figur im Sonnenlicht? Nur in Szenen, die der Tageszeit folgen, tagsüber bei klarem Himmel. */
export function inSunlight(ctx: DbCtx, tok: Token): boolean {
  const scene = getOne(ctx.db, 'scenes', toScene, tok.sceneId, ctx.advId);
  return (
    !!scene?.daylight &&
    scene.weather === 'none' &&
    currentDaylight(ctx.db, ctx.advId).phase === 'day' &&
    !inDarkZone(scene, tok.x, tok.y)
  );
}

/** Figuren auf der aktiven Szene; steht dort keine, alle. */
function present(ctx: DbCtx, figures: readonly Token[]): readonly Token[] {
  if (figures.length < 2) return figures;
  const row = ctx.db
    .prepare('SELECT active_scene_id FROM adventures WHERE id = ?')
    .get(ctx.advId) as { active_scene_id: string | null } | undefined;
  const here = figures.filter((t) => t.sceneId === row?.active_scene_id);
  return here.length ? here : figures;
}

export type TraitRoll =
  | { kind: 'attack' }
  | { kind: 'check'; field?: string | undefined }
  | ({ kind: 'save' } & Omit<SaveThreat, 'ability'> & { ability?: SaveAbility | undefined });

export interface TraitEdge {
  /** Vorteil bzw. Nachteil mit Grund. */
  sources: SituationSource[];
  /** Lage samt Merkmalen: Vorteil und Nachteil heben sich auf. */
  mode: (given: Advantage) => Advantage;
  /** Halblingsglück in den Ausdruck. */
  lucky: (expression: string) => string;
  /**
   * Lage und Glück in einen fertigen Ausdruck. `earlier` = Zwischenstände: Hoben sich Vorteil und
   * Nachteil dort schon auf, ändert ein weiterer Grund nichts mehr.
   */
  apply: (expression: string, ...earlier: string[]) => string;
  /** Gründe am Ergebnis vermerken. */
  note: (roll: RollResult) => RollResult;
}

const same = <T>(x: T): T => x;
const NO_EDGE: TraitEdge = { sources: [], mode: same, lucky: same, apply: same, note: same };

const cancelled = (expression: string, earlier: readonly string[]): boolean =>
  expressionAdvantage(expression) === 'normal' &&
  earlier.some((x) => expressionAdvantage(x) !== 'normal');

const luckUsed = (roll: RollResult): boolean =>
  roll.terms.some((t) => t.type === 'dice' && t.sides === 20 && t.rolls.some((d) => d.rerolled));

/** Merkmale eines Werfenden (Figur oder Bogen) für einen W20-Wurf. */
export function traitEdge(ctx: DbCtx, id: string | null | undefined, roll: TraitRoll): TraitEdge {
  const who = bearerOf(ctx, id);
  if (!who) return NO_EDGE;
  const { sheet, conditions, npc } = who;
  const secret = npc ? { secret: true as const } : {};
  const good: TraitKey[] =
    roll.kind === 'save' && roll.ability
      ? saveTraits(editionOf(ctx), sheet, { ...roll, ability: roll.ability }, conditions)
      : [];
  const figures = present(ctx, who.figures);
  const blinded =
    sunlightHampers(sheet, roll.kind, roll.kind === 'check' ? roll.field : undefined) &&
    figures.length > 0 &&
    figures.every((t) => inSunlight(ctx, t));
  const luck = hasTrait(sheet, 'halflingLuck');
  if (!good.length && !blinded && !luck) return NO_EDGE;
  const sources: SituationSource[] = [
    ...(good.length ? [{ reason: 'effect', effect: 'advantage', ...secret } as const] : []),
    ...(blinded ? [{ reason: 'sunlight', effect: 'disadvantage', ...secret } as const] : []),
  ];
  const keys: TraitKey[] = [...good, ...(blinded ? (['sunlight'] as const) : [])];
  const mode = (given: Advantage) => combineAdvantage(given, sources);
  const lucky = luck ? luckyExpression : same;
  return {
    sources,
    mode,
    lucky,
    apply: (expression, ...earlier) =>
      lucky(
        sources.length && !cancelled(expression, earlier)
          ? withAdvantage(expression, mode(expressionAdvantage(expression)))
          : expression,
      ),
    note: (result) => noteTraits(result, keys, luck, secret),
  };
}

function noteTraits(
  roll: RollResult,
  keys: readonly TraitKey[],
  luck: boolean,
  secret: Pick<RollTrait, 'secret'>,
): RollResult {
  const all = [...keys, ...(luck && luckUsed(roll) ? (['halflingLuck'] as const) : [])];
  return all.length ? { ...roll, traits: all.map((key) => ({ key, ...secret })) } : roll;
}

/** Entrinnt das Ziel dem halben Schaden eines GE-Rettungswurfs? */
export function evasionOf(
  ctx: DbCtx,
  tokenId: string,
  ability: SaveAbility,
): Pick<SaveTarget, 'evasion'> {
  if (ability !== 'dex') return {};
  const who = bearerOf(ctx, tokenId);
  if (!who || !evades(editionOf(ctx), who.sheet, who.conditions)) return {};
  return { evasion: who.npc ? 'secret' : 'open' };
}

/** „magisch“ im Text, nicht „nichtmagisch“. */
const MAGICAL = /(?<!\p{L})(?:magisch|magical)/iu;

/** Regeltext einer Fähigkeit im Bogen („Name: Text“ in Angriffen und Merkmalen). */
function abilityText({ values }: Character, label: string): string {
  const name = label.replace(/ ⚔$/, '').trim();
  if (!name) return '';
  return [values['attacks'], values['features']]
    .flatMap((v) => String(v ?? '').split('\n'))
    .filter((line) => line.startsWith(name))
    .join('\n');
}

const SPELL_ATTACK = /zauberangriff|spell attack/i;

/** Ist dieser Angriffswurf ein Zauber (Bogen, Kompendium oder so im Text des Monsters)? */
export function isSpellAttack(ctx: DbCtx, as: string | null | undefined, label: string): boolean {
  if (!label) return false;
  const sheet = bearerOf(ctx, as)?.sheet;
  if (sheet && (spellByLabel(sheet, label) || SPELL_ATTACK.test(abilityText(sheet, label))))
    return true;
  return findSpellItem(label.replace(/ \([^()]*\)$/, ''), { edition: editionOf(ctx) }) !== null;
}

/**
 * Ist, was unter diesem Namen einen Rettungswurf verlangt, Magie? Zauber (im Bogen oder im
 * Kompendium), magische Gegenstände und Fähigkeiten, deren Text sie magisch nennt.
 */
export function isMagicSource(
  ctx: DbCtx,
  as: string | null | undefined,
  label: string | undefined,
): boolean {
  if (!label) return false;
  const sheet = bearerOf(ctx, as)?.sheet;
  if (sheet) {
    if (spellByLabel(sheet, label)) return true;
    const name = label.replace(/ ⚔$/, '').trim();
    const item = sheet.items.find((it) => it.name === name);
    if (item) return magicOf(item) !== null || MAGICAL.test(item.note);
    if (sheet.items.some((it) => it.spells?.some((s) => s.name === name))) return true;
    const text = abilityText(sheet, label);
    if (text) return MAGICAL.test(text);
  }
  return findSpellItem(label.replace(/ \([^()]*\)$/, ''), { edition: editionOf(ctx) }) !== null;
}
