import { checkField, combatTurnKey } from '@vtt/shared';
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
  kind: 'turn' | 'roll' | 'offer' | 'safety';
  text: string;
  /** Protokolleintrag mit dem Würfelknopf (nur `roll`). */
  messageId?: string;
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
      const label = checkField(m.check.templateId, m.check.field)?.label ?? m.text;
      return [rollAlert(m.id, t('alertCheck', { name: sheetText(label) }))];
    }
    if (defending(s, m)) return [rollAlert(m.id, t('alertDefend', { name: m.text }))];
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

/** Offene Anlässe: beim Spieler, was auf ihn wartet; bei der SL nur die X-Karte. Zuschauer bekommen keine. */
export function openAlerts(s: GameState): Alert[] {
  if (s.safetyCard) return safetyAlerts(s);
  if (s.me?.role !== 'player' || s.me.spectator || s.me.preview) return [];
  return [...turnAlert(s), ...rollAlerts(s), ...offerAlerts(s)];
}

/** Kann sich an den offenen Anlässen etwas geändert haben? Spart das Durchsuchen des Protokolls. */
export const alertsTouched = (prev: GameState, next: GameState): boolean =>
  prev.me !== next.me ||
  prev.safetyCard !== next.safetyCard ||
  prev.combat !== next.combat ||
  prev.crawl !== next.crawl ||
  prev.messages !== next.messages ||
  prev.offers !== next.offers ||
  prev.characters !== next.characters ||
  prev.tokens !== next.tokens;
