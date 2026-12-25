import {
  type Advantage,
  type CheckResult,
  type CheckTarget,
  type Message,
  type Rng,
  type Character,
  type SanityApplied,
  type SanityLoss,
  type StressKind,
  type HandPart,
  type HandThrow,
  madnessOf,
  byHand,
  rollDice,
  isAdapted,
  allowsTens,
  applySanity,
  checkInfo,
  hasCheck,
  checkOutcome,
  isSanityCheck,
  validSanityLoss,
} from '@vtt/shared';
import { checkWithEffects } from './effects';
import { partRng, partThrows, type Hand } from './handDice';
import type { Db } from './db';
import { ActionError } from './actions';
import { getOne, toCharacter, toMessage } from './repo';
import type { Rooms } from './rooms';
import { visibleMessage, type Viewer } from './visibility';
import { owns } from './standIn';

/** Proben anfordern (SL) und würfeln (Besitzer bzw. SL). */

interface CheckCtx {
  db: Db;
  advId: string;
  viewer: Viewer;
}

export interface CheckRequest {
  field: string;
  characterIds: string[];
  dc?: number;
  dcHidden?: boolean;
  blind?: boolean;
  group?: boolean;
  tens?: number;
  sanity?: SanityLoss;
  stress?: StressKind;
}

/** Zum Würfeln: Räume (Bogen nach Stabilitätsverlust verteilen). */
export interface CheckRollCtx extends CheckCtx {
  rooms: Rooms;
}

const notFound = (what: 'character' | 'message'): never => {
  throw new ActionError('notFound', { what });
};

/**
 * Anforderung bauen: alle Bögen müssen dieselbe Vorlage mit diesem würfelbaren Feld (oder dieser Textzeile) haben.
 * Liefert Ergebnis und Feldname (deutsch) für den Protokolltext.
 */
export function requestCheck(
  ctx: CheckCtx,
  req: CheckRequest,
): { check: CheckResult; label: string } {
  const sheets = [...new Set(req.characterIds)].map(
    (id) => getOne(ctx.db, 'characters', toCharacter, id, ctx.advId) ?? notFound('character'),
  );
  const templateId = sheets[0]!.templateId;
  const field = checkInfo(templateId, req.field);
  // Zeilen aus „Weitere Fertigkeiten“ muss jeder gewählte Bogen haben.
  if (!field || sheets.some((c) => c.templateId !== templateId || !hasCheck(c, req.field)))
    throw new ActionError('checkField');
  // Spieler sähen NSC-Ergebnisse nicht: Gruppenergebnis wäre für sie ein anderes.
  if (req.group && sheets.some((c) => !c.ownerPlayerId)) throw new ActionError('checkGroupNpc');
  const sanity = req.sanity;
  if (
    sanity &&
    (!isSanityCheck(templateId, req.field) ||
      !validSanityLoss(sanity.success) ||
      !validSanityLoss(sanity.fail))
  )
    throw new ActionError('sanityLoss');
  const { percent } = field;
  const targets = sheets.map((c): CheckTarget => ({
    characterId: c.id,
    name: c.name,
    outcome: 'pending',
    roll: null,
    ...(c.ownerPlayerId ? {} : { secret: true }),
  }));
  const check: CheckResult = {
    templateId,
    field: req.field,
    // Prozentwürfe haben keinen SG (Ziel = Wert des Bogens).
    ...(req.dc !== undefined && !percent ? { dc: req.dc } : {}),
    ...(req.dcHidden && req.dc !== undefined && !percent ? { dcHidden: true } : {}),
    ...(req.blind ? { blind: true } : {}),
    ...(req.group ? { group: true } : {}),
    ...(req.tens && allowsTens(templateId, req.field) ? { tens: req.tens } : {}),
    ...(sanity ? { sanity: { success: sanity.success, fail: sanity.fail } } : {}),
    ...(sanity && req.stress && templateId === 'deltagreen' ? { stress: req.stress } : {}),
    targets,
  };
  return { check, label: field.label };
}

/** Darf der Betrachter für diesen Bogen würfeln? SL immer, Spieler nur für eigene. */
function mayRoll(ctx: CheckCtx, characterId: string): boolean {
  if (ctx.viewer.role === 'gm') return true;
  const c = getOne(ctx.db, 'characters', toCharacter, characterId, ctx.advId);
  return !!c && owns(ctx.viewer, c.ownerPlayerId);
}

export interface RolledChecks {
  message: Message;
  rolled: CheckTarget[];
  /** Gleich mitgefragte Augen der Intelligenzprobe je Bogen (echte Würfel). */
  grasp: ReadonlyMap<string, readonly HandThrow[]>;
}

/**
 * Offene Proben würfeln: Ausdruck vom aktuellen Bogen, Ergebnis gegen SG bzw. Prozentziel.
 * Liefert die aktualisierte Nachricht samt neuen Würfen oder null, wenn nichts mehr offen war.
 */
export function rollChecks(
  ctx: CheckRollCtx,
  messageId: string,
  characterIds: string[],
  mode: Advantage,
  rng: Rng,
  hand?: Hand,
): RolledChecks | null {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(messageId, ctx.advId);
  const msg = row ? toMessage(row as Record<string, unknown>) : null;
  if (!msg?.check || !visibleMessage(ctx.viewer, msg)) return notFound('message');
  const check = msg.check;
  const wanted = new Set(characterIds);
  for (const id of wanted) {
    const target = check.targets.find((x) => x.characterId === id);
    // Spieler kennen NSC-Einträge nicht.
    if (!target || (target.secret && ctx.viewer.role !== 'gm')) notFound('character');
    if (!mayRoll(ctx, id)) throw new ActionError('forbidden');
  }
  const rolled: CheckTarget[] = [];
  const grasp = new Map<string, readonly HandThrow[]>();
  const targets = check.targets.map((x): CheckTarget => {
    if (!wanted.has(x.characterId) || x.outcome !== 'pending') return x;
    const c = getOne(ctx.db, 'characters', toCharacter, x.characterId, ctx.advId);
    // Bogen inzwischen gelöscht oder umgestellt: Eintrag bleibt offen.
    const plan =
      c && c.templateId === check.templateId
        ? checkWithEffects(ctx, c, check.field, mode, check.tens)
        : null;
    if (!plan) return x;
    const adapted = !!check.sanity && isAdapted(c!, check.stress);
    // Verdeckte Probe: Kein Spieler soll wissen, was gefallen ist.
    const parts = checkParts(plan, check, adapted, c!);
    const own =
      check.blind && ctx.viewer.role !== 'gm' ? null : (hand?.take(parts, x.name) ?? null);
    const at = parts.findIndex(({ part }) => part === 'grasp');
    if (own && at >= 0) grasp.set(x.characterId, partThrows(own, at));
    const fallen = plan.note(rollDice(plan.expression, partRng(own, 0, rng)));
    const thrown = own ? byHand(fallen) : fallen;
    const roll = plan.target === null ? thrown : { ...thrown, percent: { field: check.field } };
    const sanity =
      check.sanity && plan.target !== null
        ? loseSanity(ctx, c!, check, roll.total, plan.target, {
            adapted,
            pass: partRng(own, 1, rng),
            fail: partRng(own, 2, rng),
          })
        : undefined;
    const done: CheckTarget = {
      ...x,
      roll,
      outcome: sanity?.adapted ? 'success' : checkOutcome(roll.total, check.dc, plan.target),
      ...(plan.target !== null ? { target: plan.target } : {}),
      ...(sanity ? { sanity } : {}),
    };
    rolled.push(done);
    return done;
  });
  if (!rolled.length) return null;
  const next: CheckResult = { ...check, targets };
  ctx.db
    .prepare('UPDATE messages SET check_req = ? WHERE id = ?')
    .run(JSON.stringify(next), msg.id);
  return { message: { ...msg, check: next }, rolled, grasp };
}

/**
 * Welche Würfel die Probe braucht. Stabilität: Beide Verluste werden gleich mitgewürfelt, sonst
 * verriete die zweite Frage den Ausgang, bevor der Wurf gilt. Ebenso die Intelligenzprobe (Call of
 * Cthulhu), sobald einer der Verluste sie nach sich ziehen kann.
 */
function checkParts(
  plan: { expression: string; target: number | null },
  { sanity }: Pick<CheckResult, 'sanity'>,
  adapted: boolean,
  c: Character,
): HandPart[] {
  const roll: HandPart = { part: 'roll', expression: plan.expression };
  if (!sanity || plan.target === null) return [roll];
  return [
    roll,
    { part: 'lossPass', expression: sanity.success },
    ...(adapted ? [] : [{ part: 'lossFail' as const, expression: sanity.fail }]),
    ...(c.templateId === 'coc7' && !madnessOf(c)
      ? [{ part: 'grasp' as const, expression: 'd100' }]
      : []),
  ];
}

/** Stabilitätsverlust würfeln, in den Bogen schreiben und an alle verteilen. */
function loseSanity(
  ctx: CheckRollCtx,
  c: Character,
  check: Pick<CheckResult, 'sanity'>,
  total: number,
  target: number,
  /** Abgestumpft? Würfelquellen für den Verlust bei Erfolg und Misserfolg. */
  { adapted, pass, fail }: { adapted: boolean; pass: Rng; fail: Rng },
): SanityApplied {
  const { values, result } = applySanity(c, check.sanity!, total, target, pass, adapted, fail);
  ctx.db.prepare('UPDATE characters SET data = ? WHERE id = ?').run(JSON.stringify(values), c.id);
  ctx.rooms.broadcastChanged(ctx.advId, 'character', c, { ...c, values });
  return result;
}
