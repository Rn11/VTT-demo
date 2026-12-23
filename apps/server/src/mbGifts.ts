import {
  MB_FIELDS,
  SHEET_ITEMS_MAX,
  fieldNumber,
  isMb,
  mbEntryItem,
  mbEntryOf,
  mbGiftReady,
  mbGiftRule,
  mbImprove,
  mbNumber,
  MB_POWERS,
  partyMembers,
  refreshFightGifts,
  rollDice,
  spendMbGift,
  type Character,
  type ClientMessage,
  type Combat,
  type MbImproved,
  type Rng,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { ConditionCtx } from './conditions';
import { sheetNumber, syncTokensFromSheet } from './hplink';
import { brave, mbAfterHp } from './mbBroken';
import { getOne, toCharacter, toToken } from './repo';
import { buffTargets } from './save';
import { UNABLE, announce, requireBeside, sheetIdOf, writeValues, type AidCtx } from './sdDying';

/**
 * Mörk Borg: Gaben und Heilmittel anwenden (Regeln: shared/mb-gifts.ts) und Verbessern nach dem
 * Abenteuer (shared/mb-improve.ts). Gaben an Würfen und Treffern: reroll.ts und mbCombat.ts.
 */

type Msg<T extends ClientMessage['type']> = Extract<ClientMessage, { type: T }>;
export type MbSheet = Pick<Character, 'values' | 'items'>;

const load = (ctx: Pick<ConditionCtx, 'db' | 'advId'>, id: string): Character | null => {
  const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  return c && isMb(c) ? c : null;
};

/** Werte und Einträge eines Bogens speichern und verteilen. */
export function writeSheet(
  ctx: Pick<ConditionCtx, 'db' | 'rooms' | 'advId'>,
  c: Character,
  next: Partial<MbSheet>,
): void {
  const merged = { ...c, ...next };
  ctx.db
    .prepare('UPDATE characters SET data = ?, items = ? WHERE id = ?')
    .run(JSON.stringify(merged.values), JSON.stringify(merged.items), c.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'character', merged);
}

export interface GiftCtx extends AidCtx {
  combat: Combat;
  /** Sprecher prüfen: Spieler nur mit eigenem Bogen. */
  speaker: (as: string) => string | null;
}

/** Wen das Heilmittel trifft: sich selbst oder einen Spielercharakter direkt daneben. */
function patientOf(ctx: GiftCtx, me: Character, targetId: string | undefined): Character {
  if (!targetId) return me;
  // Verborgenes, Nebel, andere Szene: gilt für Spieler als nicht vorhanden.
  buffTargets(ctx, [targetId]);
  const token = getOne(ctx.db, 'tokens', toToken, targetId, ctx.advId);
  const c = token?.characterId ? load(ctx, token.characterId) : null;
  if (!token || !c?.ownerPlayerId) throw new ActionError('mbGiftGone');
  if (c.id !== me.id) requireBeside(ctx, me, token);
  return c;
}

/** Heilmittel oder Predigt anwenden. */
export function mbUse(ctx: GiftCtx, msg: Msg<'mb.use'>): void {
  // Prüft auch, ob der Betrachter für diesen Bogen handeln darf.
  ctx.speaker(msg.as);
  const token = getOne(ctx.db, 'tokens', toToken, msg.as, ctx.advId);
  const me = load(ctx, token?.characterId ?? msg.as);
  const it = me?.items.find((x) => x.name === msg.item && mbGiftReady(me, x));
  if (!me || !it) throw new ActionError('mbGiftGone');
  const { heal, cures, sermon } = mbGiftRule(me, it);
  if ((!heal && !sermon) || UNABLE.some((x) => me.conditions.includes(x)))
    throw new ActionError('mbGiftGone');
  const patient = heal ? patientOf(ctx, me, msg.targetId) : me;
  const before = sheetNumber(patient.values['hp']);
  if (heal && (before === null || patient.conditions.includes('dead')))
    throw new ActionError('mbGiftGone');
  if (sermon && !ctx.combat.active) throw new ActionError('mbNoFight');
  const max = fieldNumber(patient.values['hpMax']);
  const ill = cures && patient.values[MB_FIELDS.infected] === true;
  if (heal && !ill && max !== null && max > 0 && before! >= max) throw new ActionError('hpFull');
  const pay = ctx.planAction(msg.as);
  const spend = () => {
    pay();
    writeSheet(ctx, me, { items: spendMbGift(me.items, it.name) });
  };
  if (!heal) {
    spend();
    // Ob jemand zuhört, erfährt der Spieler nicht: Das verriete verdeckte Gegner.
    for (const foe of brave(ctx, ctx.combat).standing)
      writeValues(ctx, foe.id, { [MB_FIELDS.cowed]: sermon! });
    announce(ctx, me, 'mbSermon', `liest vor: ${it.name}.`, { item: it.name });
    return;
  }
  const rolled = Math.max(0, rollDice(it.roll, ctx.rng).total);
  const hp =
    max !== null && max > 0 ? Math.min(Math.max(before!, max), before! + rolled) : before! + rolled;
  spend();
  // Frisch gelesen (writeValues): Beim Selbstversorgen ist gerade die Nutzung abgebucht.
  writeValues(ctx, patient.id, { hp, ...(cures ? { [MB_FIELDS.infected]: false } : {}) });
  mbAfterHp(ctx, patient.id, before, 0, ctx.rng);
  syncTokensFromSheet(ctx, patient.id);
  const params = { target: patient.name, item: it.name, hp: hp - before! };
  announce(
    ctx,
    me,
    'mbHealed',
    `versorgt ${params.target} mit „${params.item}“: +${params.hp} TP.`,
    params,
  );
}

/** Kampfbeginn (auch für Nachzügler): Gaben „einmal je Kampf“ sind wieder da, alte Predigten vergessen. */
export function mbFightStart(ctx: ConditionCtx, combat: Pick<Combat, 'combatants'>): void {
  for (const id of new Set(combat.combatants.flatMap((x) => sheetIdOf(ctx, x) ?? []))) {
    const c = load(ctx, id);
    const items = c && refreshFightGifts(c);
    if (items) writeSheet(ctx, c, { items });
    if (c && mbNumber(c, MB_FIELDS.cowed)) writeValues(ctx, id, { [MB_FIELDS.cowed]: '' });
  }
}

const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

function announceImproved(ctx: ConditionCtx, c: Character, r: MbImproved, scroll: string | null) {
  const { strength, agility, presence, toughness } = r.changes;
  const params = {
    hp: signed(r.hp),
    strength: signed(strength),
    agility: signed(agility),
    presence: signed(presence),
    toughness: signed(toughness),
  };
  announce(
    ctx,
    c,
    'mbImproved',
    `verbessert sich: TP maximal ${params.hp}, Stärke ${params.strength}, Gewandtheit ${params.agility}, Präsenz ${params.presence}, Zähigkeit ${params.toughness}.`,
    params,
  );
  if (r.silver) announce(ctx, c, 'mbFindSilver', `findet ${r.silver} Silber.`, { n: r.silver });
  if (scroll)
    announce(ctx, c, 'mbFindScroll', `findet eine Schriftrolle: ${scroll}.`, { item: scroll });
}

/** Verbessern (Rechte prüft der Aufrufer): ein Bogen oder alle lebenden Spielercharaktere. */
export function mbImproveParty(ctx: ConditionCtx, msg: Msg<'mb.improve'>, rng: Rng): void {
  const rows = ctx.db
    .prepare('SELECT * FROM characters WHERE adventure_id = ?')
    .all(ctx.advId) as Record<string, unknown>[];
  const heroes = partyMembers(rows.map(toCharacter)).filter(
    (c) =>
      isMb(c) && !c.conditions.includes('dead') && (!msg.characterId || c.id === msg.characterId),
  );
  if (!heroes.length) throw new ActionError('mbNobody');
  for (const c of heroes) {
    const r = mbImprove(c, rng);
    if (!r) continue;
    const lang = msg.lang ?? 'de';
    const known = new Set(c.items.map((it) => it.name));
    const open = MB_POWERS.filter((p) => p.side === r.scroll && !p.name.some((n) => known.has(n)));
    const power =
      open.length && c.items.length < SHEET_ITEMS_MAX ? open[rng(open.length) - 1]! : null;
    const scroll = power && mbEntryItem(mbEntryOf('s', power.key), 1, lang);
    writeSheet(ctx, c, {
      values: { ...c.values, ...r.values },
      items: scroll ? [...c.items, scroll] : c.items,
    });
    syncTokensFromSheet(ctx, c.id);
    announceImproved(ctx, c, r, scroll?.name ?? null);
  }
}
