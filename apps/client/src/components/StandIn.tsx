import { ABSENT, GM_STANDS_IN, standInOf, type Character, type Player } from '@vtt/shared';
import { actorId } from '../lib/rights';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';

/* Vertretung für fehlende Spieler: SL stellt sie ein, Besitzer und Vertreter können sie beenden. */

/** Karte eines Spielers (SL): ist er da, fehlt er, wer spielt für ihn mit? */
export function StandInField({ p }: { p: Player }) {
  const players = useGame((s) => s.players);
  // Zuschauer führen keine Figur; wer selbst fehlt, kann niemanden vertreten.
  const fit = Object.values(players).filter((x) => x.id !== p.id && !x.spectator && !x.absence);
  if (p.spectator && !p.absence) return null;
  return (
    <div className="assign">
      <span className="assign-label">{t('standInToday')}</span>
      <select
        aria-label={`${t('standInToday')}: ${p.name}`}
        title={t('standInHint')}
        data-testid="player-absence"
        value={p.absence ?? ''}
        onChange={(e) =>
          send({ type: 'player.absence', id: p.id, absence: e.target.value || null })
        }
      >
        <option value="">{t('standInPresent')}</option>
        <option value={ABSENT}>{t('standInOut')}</option>
        <option value={GM_STANDS_IN}>{t('standInGm')}</option>
        {fit.map((x) => (
          <option key={x.id} value={x.id}>
            {t('standInBy', { name: x.name })}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Leiste für den Besitzer: Er gilt als abwesend oder wird vertreten, ein Klick beendet es. */
export function StandInBar() {
  const own = useGame((s) => s.players[actorId(s.me)]);
  const by = useGame((s) => s.players[standInOf(own) ?? '']?.name);
  if (!own?.absence) return null;
  const text =
    own.absence === ABSENT
      ? t('standInBarOut')
      : by
        ? t('standInBarBy', { name: by })
        : t('standInBarGm');
  return (
    <div className="safety-bar return-bar" role="status" data-testid="stand-in-bar">
      <span>{text}</span>
      <button
        type="button"
        className="small"
        onClick={() => send({ type: 'player.absence', id: own.id, absence: null })}
      >
        {t('standInBack')}
      </button>
    </div>
  );
}

/** Im Bogen des Vertreters: für wen er spielt, und abgeben. */
export function StandInNote({ c }: { c: Character }) {
  const owner = useGame((s) => (c.standInFor ? s.players[c.standInFor] : undefined));
  const mine = useGame((s) => actorId(s.me) !== '' && c.ownerPlayerId === actorId(s.me));
  if (!owner) return null;
  return (
    <p className="row small" data-testid="stand-in-note">
      <span className="grow">{t('standInNote', { name: owner.name })}</span>
      {mine && (
        <button
          type="button"
          className="secondary small"
          onClick={() => send({ type: 'player.absence', id: owner.id, absence: ABSENT })}
        >
          {t('standInGiveUp')}
        </button>
      )}
    </p>
  );
}
