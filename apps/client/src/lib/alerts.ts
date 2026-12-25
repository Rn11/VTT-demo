import { checkInfo, combatTurnKey } from '@vtt/shared';
import { sheetText, t } from '../i18n';
import { canRollCheck } from './check';
import { defending } from './percentAttack';
import { ownCrawlTurn } from './crawl';
import { incomingOffers, offerLabel } from './offers';
import { isOwn } from './ownTurn';
import { canRollSave } from './save';
import type { GameState } from './store';

/** Worauf der Tisch gerade beim Spieler wartet. */
export interface Alert {
  /** Eindeutig je Anlass: gleicher Schlüssel = schon gemeldet. */
  key: string;
  kind: 'turn' | 'roll' | 'offer' | 'safety' | 'scene' | 'return' | 'note';
  text: string;
  /** Protokolleintrag mit dem Würfelknopf (nur `roll`). */
  messageId?: string;
  /** Notiz eines Spielers (nur `note`). */
  noteId?: string;
  /** Szene, zu der der Hinweis führt (nur `scene`). */
  sceneId?: string;
}

/** DOM-ID eines Protokolleintrags, damit ein Hinweis dorthin springen kann. */
export const logEntryId = (messageId: string): string => `log-${messageId}`;

function turnAlert(s: GameState): Alert[] {
  if (ownCrawlTurn(s))
    return [
      {
        key: `crawl:${s.crawl!.round}:${s.crawl!.currentId}`,
        kind: 'turn',
        text: t('combatYourTurn'),
      },
    ];
  const { combat } = s;
  const current = combat.active ? combat.combatants.find((c) => c.id === combat.currentId) : null;
  if (!current || !isOwn(s, current)) return [];
  return [{ key: `turn:${combatTurnKey(combat)}`, kind: 'turn', text: t('combatYourTurn') }];
}

const rollAlert = (messageId: string, text: string): Alert => ({
  key: `roll:${messageId}`,
  kind: 'roll',
  text,
  messageId,
});

function rollAlerts(s: GameState): Alert[] {
  return s.messages.flatMap((m): Alert[] => {
    if (m.check?.targets.some((x) => canRollCheck(s, x))) {
      const label = checkInfo(m.check.templateId, m.check.field)?.label ?? m.text;
      return [rollAlert(m.id, t('alertCheck', { name: sheetText(label) }))];
    }
    if (defending(s, m)) return [rollAlert(m.id, t('alertDefend', { name: m.text }))];
    if (m.reactions?.saving) return [rollAlert(m.id, t('alertCounterSave'))];
    if (!m.reactions?.countered?.ok && m.save?.targets.some((x) => canRollSave(s, x)))
      return [rollAlert(m.id, t('alertSave'))];
    return [];
  });
}

const offerAlerts = (s: GameState): Alert[] =>
  incomingOffers(s).map((o) => ({
    key: `offer:${o.id}`,
    kind: 'offer',
    text: t('alertOffer', { from: s.characters[o.fromId]?.name ?? '?', item: offerLabel(o) }),
  }));

/** X-Karte bei der SL; jede neue Meldung zählt neu. */
const safetyAlerts = ({ safetyCard }: GameState): Alert[] =>
  safetyCard ? [{ key: `safety:${safetyCard.at}`, kind: 'safety', text: t('safetyBarTitle') }] : [];

const returnAlerts = ({ seatReturns = [] }: GameState): Alert[] =>
  seatReturns.map((r) => ({
    key: `return:${r.id}`,
    kind: 'return',
    text: t('returnAsks', { name: r.name }),
  }));

/** SL: Ein Spieler hat eine Notiz neu geteilt. */
const noteAlerts = ({ me, unseenNotes = [], playerNotes, players }: GameState): Alert[] =>
  me?.role !== 'gm'
    ? []
    : unseenNotes.flatMap((id): Alert[] => {
        const n = playerNotes[id];
        if (!n) return [];
        const name = players[n.playerId]?.name ?? '?';
        return [
          {
            key: `note:${id}`,
            kind: 'note',
            noteId: id,
            text: t('alertNote', { name, title: n.title }),
          },
        ];
      });

/** Offene Anlässe: beim Spieler, was auf ihn wartet; bei der SL X-Karte, Rückkehrer und neu geteilte Notizen. Zuschauer bekommen keine. */
export function openAlerts(s: GameState): Alert[] {
  const lead = [...safetyAlerts(s), ...returnAlerts(s), ...noteAlerts(s)];
  if (lead.length > 0) return lead;
  if (s.me?.role !== 'player' || s.me.spectator || s.me.preview) return [];
  return [...turnAlert(s), ...rollAlerts(s), ...offerAlerts(s)];
}

/** Szene, in der ein Spieler gerade ist (aufgeteilt: seine eigene, sonst die aktive). */
const sceneOf = (s: GameState, playerId: string): string | null =>
  s.players[playerId]?.sceneId ?? s.adventure?.activeSceneId ?? null;

/** SL: Spieler haben die Szene gewechselt (Übergang, Reise), die eigene Ansicht blieb zurück. */
export function groupMoved(prev: GameState, next: GameState): Alert | null {
  if (next.me?.role !== 'gm' || prev.adventure?.id !== next.adventure?.id) return null;
  const party = Object.values(next.players).filter((p) => !p.spectator);
  const moved = party.find((p) => {
    const now = sceneOf(next, p.id);
    return prev.players[p.id] && now !== next.viewSceneId && now !== sceneOf(prev, p.id);
  });
  const sceneId = moved && sceneOf(next, moved.id);
  const name = sceneId && next.scenes[sceneId]?.name;
  if (!name) return null;
  const there = party.filter((p) => sceneOf(next, p.id) === sceneId);
  const text =
    there.length === party.length
      ? t('alertScene', { name })
      : t('alertSceneSome', { name, who: there.map((p) => p.name).join(', ') });
  return { key: `scene:${sceneId}`, kind: 'scene', text, sceneId };
}

/** Kann sich an den offenen Anlässen etwas geändert haben? Spart das Durchsuchen des Protokolls. */
export const alertsTouched = (prev: GameState, next: GameState): boolean =>
  prev.me !== next.me ||
  prev.safetyCard !== next.safetyCard ||
  prev.seatReturns !== next.seatReturns ||
  prev.unseenNotes !== next.unseenNotes ||
  prev.combat !== next.combat ||
  prev.crawl !== next.crawl ||
  prev.messages !== next.messages ||
  prev.offers !== next.offers ||
  prev.characters !== next.characters ||
  prev.tokens !== next.tokens;
