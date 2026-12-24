import {
  BOUT,
  BOUT_ROUNDS,
  CALM,
  DAY_LOSS,
  DAY_START,
  LUCID,
  careChance,
  carePlaces,
  careResult,
  handRng,
  mayCheckReality,
  MADNESS,
  MADNESS_LEFT,
  MIND_TRAITS,
  boutOf,
  boutText,
  byHand,
  fieldNumber,
  madnessOf,
  mindTable,
  mindTraits,
  packTraits,
  rollBout,
  rollDice,
  rollMadnessSeconds,
  rollTrait,
  shockOf,
  timeParts,
  turnMembers,
  type Character,
  type ClientMessage,
  type Combat,
  type Combatant,
  type HandThrow,
  type MadnessState,
  type Rng,
  type SanityApplied,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { ConditionCtx } from './conditions';
import { throwDice, type Hand } from './handDice';
import { sheetNumber } from './hplink';
import { getOne, toCharacter, toToken } from './repo';

/**
 * Wahnsinn in Call of Cthulhu (Regeln: shared/madness.ts): nach einem Stabilitätsverlust
 * Intelligenzprobe, Anfall und Nachwirkung; Ablauf über Spielzeit und Züge.
 */

export type MadnessMessage = Extract<ClientMessage, { type: `madness.${string}` }>;

type Sheets = Pick<ConditionCtx, 'db' | 'advId' | 'rooms'>;

export const loadSheet = (ctx: Pick<Sheets, 'db' | 'advId'>, id: string): Character | null =>
  getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);

export function writeSheet(ctx: Sheets, c: Character, values: Character['values']): Character {
  const next = { ...c, values: { ...c.values, ...values } };
  ctx.db
    .prepare('UPDATE characters SET data = ? WHERE id = ?')
    .run(JSON.stringify(next.values), c.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'character', next);
  return next;
}

/** Bogen und Meldungen einer Folge; `hidden` = verdeckte Probe oder NSC, liest nur die SL. */
interface Affected {
  ctx: ConditionCtx;
  hidden: boolean;
}

function announce(
  { ctx, hidden }: Affected,
  c: Character,
  key: string,
  text: string,
  params: Record<string, string | number> = {},
): void {
  ctx.post({
    kind: 'system',
    text: `${c.name}: ${text}`,
    i18n: { key, params: { name: c.name, ...params } },
    roll: null,
    hidden,
    about: c.id,
    target: null,
    characterName: null,
    who: { name: c.id },
  });
}

/** W100 gegen Intelligenz: Wer begreift, was da war, verliert den Verstand. */
function grasps(
  { ctx, hidden }: Affected,
  c: Character,
  rng: Rng,
  own: readonly HandThrow[],
): boolean {
  const target = fieldNumber(c.values['int']) ?? 0;
  const fallen = rollDice('d100', handRng(own, rng));
  const roll = own.length ? byHand(fallen) : fallen;
  ctx.post({
    kind: 'roll',
    text: 'Das Grauen begreifen (Intelligenz)',
    i18n: { key: 'logMadGrasp', params: {} },
    roll,
    hidden,
    about: c.id,
    characterName: c.name,
    who: { speaker: c.id },
    target,
  });
  return roll.total <= target;
}

const sheetIdOf = (ctx: Pick<ConditionCtx, 'db' | 'advId'>, c: Combatant): string | null =>
  c.characterId ??
  (c.tokenId
    ? (getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.advId)?.characterId ?? null)
    : null);

const fights = (ctx: ConditionCtx, combat: Combat, id: string): boolean =>
  combat.active && combat.combatants.some((x) => sheetIdOf(ctx, x) === id);

const STATE_TEXT: Record<MadnessState, { key: string; text: string }> = {
  temporary: { key: 'logMadTemporary', text: 'vorübergehend wahnsinnig' },
  indefinite: { key: 'logMadIndefinite', text: 'wahnsinnig auf unbestimmte Zeit' },
  permanent: { key: 'logMadPermanent', text: 'dauerhaft wahnsinnig' },
};

function traitGained(a: Affected, c: Character, trait: string): Character {
  const next = writeSheet(a.ctx, c, { [MIND_TRAITS]: packTraits([...mindTraits(c), trait]) });
  const text = mindTable(c.templateId)?.[trait]?.name[0] ?? trait;
  announce(a, c, 'logMindTrait', `behält zurück: ${text}`, {
    trait,
    templateId: c.templateId,
  });
  return next;
}

/** Anfall: im Kampf für Runden, sonst als verlorene Stunden (die Uhr stellt die SL). */
function startBout(a: Affected, c: Character, combat: Combat, rng: Rng): void {
  const bout = rollBout(c, rng);
  const now = fights(a.ctx, combat, c.id);
  const next = now ? writeSheet(a.ctx, c, { [BOUT]: bout.key, [BOUT_ROUNDS]: bout.n }) : c;
  const part = now ? 'now' : 'later';
  announce(
    a,
    c,
    now ? 'logBoutNow' : 'logBoutLater',
    `Anfall „${boutText(bout.key, 'name')[0]}“, ${bout.n} ${now ? 'Runde(n)' : 'Stunde(n)'}. ${boutText(bout.key, part)[0]}`,
    { bout: bout.key, n: bout.n },
  );
  if (bout.trait) traitGained(a, next, bout.trait);
}

function goMad(a: Affected, c: Character, state: MadnessState, combat: Combat, rng: Rng): void {
  const left = state === 'temporary' ? rollMadnessSeconds(rng) : 0;
  const next = writeSheet(a.ctx, c, {
    ...(state === 'permanent' ? CALM : {}),
    [MADNESS]: state,
    [MADNESS_LEFT]: left,
    [LUCID]: false,
  });
  const { key, text } = STATE_TEXT[state];
  announce(a, c, key, text);
  if (state === 'permanent') return;
  const trait = state === 'indefinite' ? rollTrait(next, rng) : null;
  startBout(a, trait ? traitGained(a, next, trait) : next, combat, rng);
}

/** Nach einem Stabilitätswurf: Tagesverlust, Intelligenzprobe, Wahnsinn, Anfall. */
export function afterSanityLoss(
  ctx: ConditionCtx,
  characterId: string,
  { loss, sanAfter }: Pick<SanityApplied, 'loss' | 'sanAfter'>,
  blind: boolean,
  combat: Combat,
  rng: Rng,
  /** Schon eingetragene Augen der Intelligenzprobe (echte Würfel). */
  grasp: readonly HandThrow[] = [],
): void {
  const sheet = loadSheet(ctx, characterId);
  if (sheet?.templateId !== 'coc7' || loss <= 0) return;
  const { shock, values } = shockOf(sheet, loss, sanAfter);
  const c = writeSheet(ctx, sheet, { ...values, [LUCID]: false });
  const a: Affected = { ctx, hidden: blind || c.ownerPlayerId === null };
  switch (shock) {
    case 'none':
      return;
    case 'bout':
      // Ein laufender Anfall wird nicht von einem neuen abgelöst.
      if (!boutOf(c)) startBout(a, c, combat, rng);
      return;
    case 'test':
      if (grasps(a, c, rng, grasp)) goMad(a, c, 'temporary', combat, rng);
      else announce(a, c, 'logMadRepressed', 'verdrängt das Erlebte');
      return;
    default:
      goMad(a, c, shock, combat, rng);
  }
}

const allSheets = (ctx: Pick<Sheets, 'db' | 'advId'>): Character[] =>
  (
    ctx.db.prepare('SELECT * FROM characters WHERE adventure_id = ?').all(ctx.advId) as Record<
      string,
      unknown
    >[]
  )
    .map(toCharacter)
    .filter((c) => c.templateId === 'coc7');

/** Uhr von `before` nach `after`: neuer Tag = neue Rechnung; `elapse` lässt Wahnsinn abklingen. */
export function passMadness(
  ctx: ConditionCtx,
  before: number,
  after: number,
  elapse: boolean,
): void {
  // Rückwärts (Rückgängig) bleibt die Rechnung, wie sie zurückgeholt wurde.
  const newDay = timeParts(after).day > timeParts(before).day;
  const seconds = elapse ? after - before : 0;
  for (const c of allSheets(ctx)) {
    const day = newDay && c.values[DAY_LOSS] ? { [DAY_LOSS]: 0, [DAY_START]: 0 } : null;
    if (madnessOf(c) !== 'temporary' || seconds <= 0) {
      if (day) writeSheet(ctx, c, day);
      continue;
    }
    const left = (sheetNumber(c.values[MADNESS_LEFT]) ?? 0) - seconds;
    writeSheet(ctx, c, { ...day, ...(left > 0 ? { [MADNESS_LEFT]: left } : CALM) });
    // NSC klingen still ab: Auch ein Spieler kann die Zeit weiterrücken.
    if (left <= 0 && c.ownerPlayerId !== null) sane({ ctx, hidden: false }, c);
  }
}

const sane = (a: Affected, c: Character): void =>
  announce(a, c, 'logMadOver', 'wieder bei klarem Verstand');

/** Zugende: eine Runde des Anfalls ist um. */
export function tickBouts(ctx: ConditionCtx, combat: Combat): void {
  const ids = new Set(turnMembers(combat).flatMap((c) => sheetIdOf(ctx, c) ?? []));
  for (const id of ids) {
    const c = loadSheet(ctx, id);
    const bout = c && boutOf(c);
    if (!bout) continue;
    writeSheet(ctx, c, { [BOUT_ROUNDS]: bout.rounds - 1 });
    if (bout.rounds === 1) boutOver({ ctx, hidden: c.ownerPlayerId === null }, c);
  }
}

const boutOver = (a: Affected, c: Character): void =>
  announce(a, c, 'logBoutOver', 'Der Anfall ist vorbei');

/** Kampfende: Anfälle enden mit. */
export function endBouts(ctx: ConditionCtx): void {
  for (const c of allSheets(ctx)) if (boutOf(c)) writeSheet(ctx, c, { [BOUT_ROUNDS]: 0 });
}

function rollFor(
  { ctx, hidden }: Affected,
  c: Character,
  target: number,
  rng: Rng,
  line: { key: string; text: string; params?: Record<string, string> },
  hand?: Hand,
): number {
  const roll = throwDice(hand, 'd100', rng, c.name);
  ctx.post({
    kind: 'roll',
    text: line.text,
    i18n: { key: line.key, params: line.params ?? {} },
    roll,
    hidden,
    about: c.id,
    characterName: c.name,
    who: { speaker: c.id },
    target,
  });
  return roll.total;
}

/** Realitätsprüfung: klar sehen, sonst 1 Stabilität weniger und ein Anfall. */
function checkReality(
  ctx: ConditionCtx,
  c: Character,
  combat: Combat,
  rng: Rng,
  hand?: Hand,
): void {
  if (!mayCheckReality(c)) throw new ActionError('realityNone');
  const a: Affected = { ctx, hidden: c.ownerPlayerId === null };
  const san = fieldNumber(c.values['san']) ?? 0;
  const total = rollFor(a, c, san, rng, { key: 'logReality', text: 'Realitätsprüfung' }, hand);
  if (total <= san) {
    writeSheet(ctx, c, { [LUCID]: true });
    announce(a, c, 'logRealityClear', 'erkennt, was wirklich ist');
    return;
  }
  const next = writeSheet(ctx, c, { san: san - 1 });
  announce(a, next, 'logRealityLost', 'verliert sich im Wahn (−1 Stabilität)');
  afterSanityLoss(ctx, c.id, { loss: 1, sanAfter: san - 1 }, false, combat, rng);
}

/** SL: ein Monat Behandlung; in Pflege entscheidet danach ein Stabilitätswurf über die Heilung. */
function care(
  a: Affected,
  c: Character,
  { place, skill }: Extract<MadnessMessage, { type: 'madness.care' }>,
  combat: Combat,
  rng: Rng,
): void {
  const san = fieldNumber(c.values['san']);
  if (san === null || !carePlaces(c).includes(place) || (place === 'analysis' && !skill))
    throw new ActionError('careNone');
  const chance = careChance(place, skill);
  const line = { key: 'logCare', text: 'Behandlung', params: { place } };
  const total = rollFor(a, c, chance, rng, line);
  const after = careResult(san, total, chance, rng);
  const next = after.san === san ? c : writeSheet(a.ctx, c, { san: after.san });
  const delta = after.san - san;
  if (delta)
    announce(a, next, 'logCareSan', `Stabilität ${delta > 0 ? '+' : '−'}${Math.abs(delta)}`, {
      n: `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`,
    });
  if (after.san <= 0) return goMad(a, next, 'permanent', combat, rng);
  if (!after.progress || place === 'analysis' || madnessOf(next) !== 'indefinite') return;
  const cured = rollFor(a, next, after.san, rng, { key: 'logCareCure', text: 'Zurück ins Leben' });
  if (cured > after.san) return;
  writeSheet(a.ctx, next, { ...CALM, [DAY_LOSS]: 0, [DAY_START]: 0 });
  sane(a, next);
}

/** SL: Wahnsinn auslösen, beenden, neuer Anfall, Behandlung; Realitätsprüfung auch der Spieler. */
export function handleMadness(
  ctx: ConditionCtx,
  msg: MadnessMessage,
  combat: Combat,
  rng: Rng,
  hand?: Hand,
): void {
  const c = loadSheet(ctx, msg.characterId);
  if (!c) throw new ActionError('notFound', { what: 'character' });
  if (c.templateId !== 'coc7') throw new ActionError('madnessCoc');
  const a: Affected = { ctx, hidden: c.ownerPlayerId === null };
  if (msg.type === 'madness.reality') return checkReality(ctx, c, combat, rng, hand);
  if (msg.type === 'madness.care') return care(a, c, msg, combat, rng);
  if (msg.type === 'madness.bout') return startBout(a, c, combat, rng);
  if (msg.state !== 'none') return goMad(a, c, msg.state, combat, rng);
  if (!madnessOf(c) && !boutOf(c)) return;
  // Geheilt: Der heutige Verlust soll nicht gleich wieder zum Wahnsinn führen.
  writeSheet(ctx, c, { ...CALM, [DAY_LOSS]: 0, [DAY_START]: 0 });
  sane(a, c);
}
