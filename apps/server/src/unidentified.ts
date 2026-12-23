import {
  IDENTIFY_TEMPLATES,
  STUDY_KEY,
  UseError,
  canStudy,
  identifySpell,
  isReady,
  maskGoods,
  maskItem,
  revealGoods,
  revealItem,
  spendUse,
  type Character,
  type ClientMessage,
  type ItemPlace,
  type SheetItem,
} from '@vtt/shared';
import { ActionError } from './actions';
import { newId } from './db';
import { commitParty, loadParty, memberSheet, partyLog, type PartyCtx, type Sheet } from './party';
import { getOne, toCharacter } from './repo';
import { changeWare } from './shops';

/**
 * Unerkannte Gegenstände (shared/unidentified.ts): Die SL verdeckt und erkennt überall; Spieler
 * erkennen in Spielerbögen und Gruppeninventar per Zauber, Ritual oder nach einer kurzen Rast.
 */

export type UnidentifiedMessage = Extract<ClientMessage, { type: 'item.mask' | 'item.identify' }>;
type IdentifyMessage = Extract<UnidentifiedMessage, { type: 'item.identify' }>;
type SheetPlace = Extract<ItemPlace, { in: 'sheet' }>;

interface Found {
  c: Character;
  it: SheetItem;
}

function sheetItem(ctx: PartyCtx, at: SheetPlace): Found {
  const c = getOne(ctx.db, 'characters', toCharacter, at.characterId, ctx.advId);
  // Unbekannt und NSC gleich beantworten (verrät keine NSC-IDs).
  if (!c || (ctx.viewer.role !== 'gm' && c.ownerPlayerId === null))
    throw new ActionError('notFound', { what: 'character' });
  const it = c.items[at.index];
  if (
    !it ||
    it.kind !== 'item' ||
    it.name !== at.name ||
    (at.secret && it.secret?.id !== at.secret)
  )
    throw new ActionError('itemGone');
  return { c, it };
}

const swapItem = (c: Pick<Character, 'items'>, index: number, it: SheetItem): SheetItem[] =>
  c.items.map((x, i) => (i === index ? it : x));

function mask(ctx: PartyCtx, msg: Extract<UnidentifiedMessage, { type: 'item.mask' }>): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  const { at } = msg;
  // Neue Kennung: Gleich benannte Stücke mit anderer Wahrheit dürfen nie stapeln.
  const cover = { id: newId(), name: msg.name, note: msg.note };
  if (at.in === 'shop') return changeWare(ctx, at.shopId, at.itemId, (w) => maskGoods(w, cover));
  if (at.in === 'party') {
    const party = loadParty(ctx.db, ctx.advId);
    if (!party.items.some((x) => x.id === at.itemId)) throw new ActionError('itemGone');
    const items = party.items.map((x) => (x.id === at.itemId ? maskGoods(x, cover) : x));
    return commitParty(ctx, { ...party, items }, new Map());
  }
  const { c, it } = sheetItem(ctx, at);
  const items = swapItem(c, at.index, maskItem(it, cover));
  commitParty(ctx, null, new Map([[c.id, { values: c.values, items }]]));
}

/** Zauber, Ritual oder Rast bezahlen; liefert den Bogen danach. */
function pay(c: Character, way: NonNullable<IdentifyMessage['by']>['way']): Sheet {
  if (!IDENTIFY_TEMPLATES.has(c.templateId)) throw new ActionError('noIdentifySpell');
  if (way === 'rest') {
    if (!canStudy(c)) throw new ActionError('noStudyRest');
    const { [STUDY_KEY]: _used, ...values } = c.values;
    return { values, items: c.items };
  }
  const spell = identifySpell(c);
  if (!spell) throw new ActionError('noIdentifySpell');
  // Als Ritual kostet er nur Zeit und muss nicht vorbereitet sein (Zauberbuch).
  if (way === 'ritual') return c;
  if (!isReady(c, spell)) throw new ActionError('spellNotPrepared');
  try {
    return spendUse(c, { item: spell.name });
  } catch (err) {
    if (err instanceof UseError) throw new ActionError(err.code);
    throw err;
  }
}

const HOW = {
  spell: 'mit „Identifizieren“',
  ritual: 'mit „Identifizieren“ als Ritual',
  rest: 'bei der kurzen Rast',
} as const;
const LOG_KEY = {
  spell: 'logIdentifiedSpell',
  ritual: 'logIdentifiedRitual',
  rest: 'logIdentifiedRest',
} as const;

function announce(
  ctx: PartyCtx,
  cover: string,
  item: string,
  holder: Character | null,
  by: { name: string; way: keyof typeof HOW } | null,
): void {
  const p = { cover, item, ...(by ? { name: by.name } : {}) };
  const log = by
    ? partyLog(`${by.name} erkennt ${HOW[by.way]}: „${cover}“ ist ${item}.`, LOG_KEY[by.way], p)
    : partyLog(`Erkannt: „${cover}“ ist ${item}.`, 'logIdentified', p);
  ctx.post({
    ...log,
    // NSC-Bögen kennen Spieler nicht.
    hidden: holder?.ownerPlayerId === null,
    ...(holder ? { about: holder.id } : {}),
  });
}

function identify(ctx: PartyCtx, msg: IdentifyMessage): void {
  const { at } = msg;
  const isGm = ctx.viewer.role === 'gm';
  if (at.in === 'shop') {
    if (!isGm) throw new ActionError('forbidden');
    return changeWare(ctx, at.shopId, at.itemId, revealGoods);
  }
  if (!isGm && !msg.by) throw new ActionError('forbidden');
  const caster = msg.by ? memberSheet(ctx, msg.by.characterId) : null;
  const by = caster && msg.by ? { name: caster.name, way: msg.by.way } : null;
  // Erst prüfen, ob es etwas zu erkennen gibt, dann bezahlen.
  const sheets = new Map<string, Sheet>();
  const payFor = () => {
    if (caster && msg.by) sheets.set(caster.id, pay(caster, msg.by.way));
  };
  if (at.in === 'party') {
    const party = loadParty(ctx.db, ctx.advId);
    const it = party.items.find((x) => x.id === at.itemId);
    if (!it) throw new ActionError('itemGone');
    if (!it.stats?.secret) throw new ActionError('notUnidentified');
    payFor();
    const shown = revealGoods(it);
    const items = party.items.map((x) => (x === it ? shown : x));
    commitParty(ctx, { ...party, items }, sheets);
    return announce(ctx, it.name, shown.name, null, by);
  }
  const { c, it } = sheetItem(ctx, at);
  if (!it.secret) throw new ActionError('notUnidentified');
  payFor();
  const shown = revealItem(it);
  // Bezahlt der Träger selbst, gelten seine neuen Werte.
  const paid = sheets.get(c.id) ?? c;
  sheets.set(c.id, { values: paid.values, items: swapItem(paid, at.index, shown) });
  commitParty(ctx, null, sheets);
  announce(ctx, it.name, shown.name, c, by);
}

export function handleUnidentified(ctx: PartyCtx, msg: UnidentifiedMessage): void {
  if (msg.type === 'item.mask') return mask(ctx, msg);
  identify(ctx, msg);
}
