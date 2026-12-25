import {
  MB_FIELDS,
  mbCanSacrifice,
  mbNumber,
  mbOmenUses,
  mbShield,
  mbStrikeGifts,
  type Character,
  type MbAttack,
  type MbOmenUse,
  type Message,
} from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { isLatestAttack, mbOwnSheets } from '../lib/mbAttack';
import { defending } from '../lib/percentAttack';
import { booksItself } from '../lib/hpLog';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';

const OMEN: Record<MbOmenUse, TextKey> = {
  max: 'mbOmenMax',
  reroll: 'mbOmenReroll',
  less: 'mbOmenLess',
  calm: 'mbOmenCalm',
  ease: 'mbOmenEase',
};

/** Knopf des Angegriffenen (Besitzer oder SL): Abwehr würfeln. */
export function MbDefend({ m }: { m: Message }) {
  const mayDefend = useGame((s) => defending(s, m) !== null);
  const dr = m.attack?.mb?.dr ?? 0;
  if (!mayDefend) return null;
  return (
    <div className="reaction-offers">
      <button
        type="button"
        className="small"
        title={t('mbDefendHint', { dr })}
        data-testid="mb-defend"
        onClick={() => send({ type: 'mb.defend', messageId: m.id })}
      >
        🎲 {t('mbDefend')} ({t('mbDr', { dr })})
      </button>
    </div>
  );
}

const flag = (on: unknown, key: TextKey, params?: Record<string, string | number>): string[] =>
  on ? [t(key, params)] : [];

/** Wer gegen welche DR gewürfelt hat und was daraus folgt. */
export function MbNotes({ mb, hit }: { mb: MbAttack; hit: boolean }) {
  const { side, crit, fumble } = mb;
  const attacking = side === 'attack';
  const notes = [
    ...(mb.helpless
      ? [t('mbHelpless')]
      : [t(attacking ? 'mbAgainst' : 'mbDefended', { dr: mb.dr })]),
    ...flag(crit, attacking ? 'mbCritAttack' : 'mbCritDefense'),
    ...flag(fumble, attacking ? 'mbFumbleAttack' : 'mbFumbleDefense'),
    ...flag(mb.worn, 'mbWorn'),
    ...flag(mb.sacrificed, 'mbSacrificed'),
    ...flag(hit && mb.extra, 'mbExtra', { n: mb.extra ?? 0 }),
    ...flag(hit && mb.thick, 'mbThick'),
  ];
  const omens = [
    ...flag(mb.maxed, 'mbOmenMax'),
    ...flag(mb.less, 'mbLess', { n: mb.less ?? 0 }),
    ...flag(mb.calmed, 'mbOmenCalm'),
    ...flag(mb.eased, 'mbOmenEase'),
  ];
  return (
    <>
      <div className="roll-note" data-testid="mb-notes">
        {notes.join(' · ')}
      </div>
      {omens.length > 0 && (
        <div className="roll-note" data-testid="mb-omens-used">
          ✨ {t('omens')}: {omens.join(', ')}
        </div>
      )}
    </>
  );
}

/** Schild opfern und Omen einsetzen, solange der Schaden nicht angewendet ist. */
export function MbActions({ m }: { m: Message }) {
  const sheets = useGame(useShallow((s) => mbOwnSheets(s, m)));
  const messages = useGame((s) => (sheets.length ? s.messages : null));
  const auto = useGame((s) => booksItself(s, m));
  if (!messages) return null;
  const defender = sheets.find((c) => c.id === m.attack?.mb?.defender);
  const omens = sheets
    .filter((c) => isLatestAttack(messages, m, c.id))
    .flatMap((c) => mbOmenUses(c, m).map((use) => ({ c, use })));
  // Bucht der Server von selbst, geht beides nur noch am letzten Angriff.
  const late = (c: Character) => auto && !isLatestAttack(messages, m, c.id);
  const shield = defender && mbShield(defender) && mbCanSacrifice(m) && !late(defender);
  const gifts = sheets
    .filter((c) => !late(c))
    .flatMap((c) => mbStrikeGifts(c, m).map((it) => ({ c, it })));
  if (!shield && !omens.length && !gifts.length) return null;
  const left = (c: Character) => mbNumber(c, MB_FIELDS.omens);
  return (
    <div className="luck-actions" data-testid="mb-actions">
      {shield && (
        <button
          type="button"
          className="small secondary"
          title={t('mbShieldHint')}
          data-testid="mb-shield"
          onClick={() => send({ type: 'mb.shield', messageId: m.id })}
        >
          🛡 {t('mbShield')}
        </button>
      )}
      {omens.map(({ c, use }) => (
        <button
          key={`${c.id}-${use}`}
          type="button"
          className="small secondary"
          title={t('mbOmenHint', { name: c.name, n: left(c) })}
          data-testid={`mb-omen-${use}`}
          onClick={() => send({ type: 'mb.omen', messageId: m.id, characterId: c.id, use })}
        >
          ✨ {sheets.length > 1 && `${c.name}: `}
          {t(OMEN[use])}
        </button>
      ))}
      {gifts.map(({ c, it }) => (
        <button
          key={`${c.id}-${it.name}`}
          type="button"
          className="small secondary"
          title={it.note || t('mbGiftHint')}
          data-testid="mb-strike"
          onClick={() =>
            send({ type: 'mb.strike', messageId: m.id, characterId: c.id, item: it.name })
          }
        >
          🎁 {sheets.length > 1 && `${c.name}: `}
          {it.name}
        </button>
      ))}
      {[...new Set(omens.map(({ c }) => c))].map((c) => (
        <span key={c.id} className="small muted" data-testid="mb-omens-left">
          {sheets.length > 1 && `${c.name}: `}
          {t('mbOmensLeft', { n: left(c) })}
        </span>
      ))}
    </div>
  );
}
