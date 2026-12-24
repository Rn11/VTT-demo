import { useState } from 'react';
import { healPoolLeft, healRoom, shareEvenly, shareFull, type Message } from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { lang, t } from '../i18n';

const num = (n: number) => n.toLocaleString(lang);
const digits = (text: string): number => Number(text.replace(/\D/g, '').slice(0, 5));

/**
 * Vorrat an Heilung (Massen-Heilung, Leben bewahren): Punkte je Figur eintragen, gleichmäßig oder
 * bis voll verteilen und als ein Schritt anwenden. Andere lesen nur, wer geheilt wurde.
 */
export function HealShare({ m, open }: { m: Message; open: readonly string[] }) {
  const [typed, setTyped] = useState<Readonly<Record<string, number>>>({});
  const heal = m.heal!;
  const pool = heal.pool!;
  // Flache Listen: So vergleicht der Store Wert für Wert.
  const hps = useGame(useShallow((s) => heal.targets.map((x) => s.tokens[x.tokenId]?.hp ?? null)));
  const maxes = useGame(
    useShallow((s) => heal.targets.map((x) => s.tokens[x.tokenId]?.hpMax ?? null)),
  );
  const dead = useGame(
    useShallow((s) => heal.targets.map((x) => !!s.tokens[x.tokenId]?.conditions.includes('dead'))),
  );
  const left = healPoolLeft(heal, m.roll!.total);
  const active = open.length > 0 && left > 0;
  const rows = heal.targets.map((x, i) => {
    const hp = hps[i] ?? null;
    const hpMax = maxes[i] ?? null;
    // Verdeckte LP: Grenze unbekannt, der Server rechnet.
    const room = x.immune || dead[i] ? 0 : hp === null ? null : healRoom({ hp, hpMax }, pool);
    const editable = active && open.includes(x.tokenId);
    const points = editable ? Math.min(typed[x.tokenId] ?? 0, room ?? left, left) : 0;
    return { x, hp, hpMax, room, editable, points };
  });
  const free = rows.filter((r) => r.editable);
  const rest = left - free.reduce((sum, r) => sum + r.points, 0);
  const shown = active ? rows.filter((r) => r.editable || r.x.done) : rows.filter((r) => r.x.done);
  const fill = (list: typeof free, points: readonly number[]) =>
    setTyped(Object.fromEntries(list.map((r, i) => [r.x.tokenId, points[i] ?? 0])));
  const evenly = () =>
    fill(
      free,
      shareEvenly(
        left,
        free.map((r) => r.room ?? left),
      ),
    );
  /** Wer am schlechtesten dasteht zuerst; Figuren mit verdeckten LP bleiben leer. */
  const full = () => {
    const known = free.filter((r) => r.room !== null).sort((a, b) => (a.hp ?? 0) - (b.hp ?? 0));
    fill(
      known,
      shareFull(
        left,
        known.map((r) => r.room ?? 0),
      ),
    );
  };
  const apply = () => {
    const shares = free
      .filter((r) => r.points > 0)
      .map((r) => ({ tokenId: r.x.tokenId, points: r.points }));
    if (send({ type: 'heal.share', messageId: m.id, shares })) setTyped({});
  };
  if (!shown.length) return null;
  return (
    <div className="heal-log" data-testid="heal-share">
      <ul className="attack-targets">
        {shown.map(({ x, hp, hpMax, room, editable, points }) => (
          <li key={x.tokenId} data-testid="heal-share-row">
            <span className="heal-share-name">
              💚 {x.name}{' '}
              {editable && hp !== null && hpMax !== null && (
                <span className="muted">
                  {num(hp)}/{num(hpMax)}{' '}
                </span>
              )}
              {x.immune && <span className="muted">{t('healShareImmune')} </span>}
              {x.far && (
                <span className="muted" data-testid="heal-far" title={t('healFarHint')}>
                  ⚠ {t('healFar', { dist: num(x.far.dist), max: num(x.far.max) })}{' '}
                </span>
              )}
            </span>
            {x.done && (
              <span className="outcome success" data-testid="heal-done">
                ✓ {x.given ? `+${num(x.given)}` : t('healApplied')}
              </span>
            )}
            {editable && (
              <input
                className="narrow"
                inputMode="numeric"
                aria-label={t('healSharePoints', { name: x.name })}
                placeholder="0"
                data-testid="heal-share-points"
                disabled={room === 0}
                value={points || ''}
                onChange={(e) => {
                  const n = Math.max(
                    0,
                    Math.min(digits(e.target.value), rest + points, room ?? left),
                  );
                  setTyped({ ...typed, [x.tokenId]: n });
                }}
              />
            )}
          </li>
        ))}
      </ul>
      {active && (
        <div className="caster-row">
          <span className="small" role="status" data-testid="heal-share-left">
            {t('healShareLeft', { n: num(rest), total: num(left) })}
          </span>
          <button
            type="button"
            className="small secondary"
            data-testid="heal-even"
            onClick={evenly}
          >
            {t('healShareEven')}
          </button>
          <button
            type="button"
            className="small secondary"
            data-testid="heal-full"
            title={t('healShareFullHint')}
            onClick={full}
          >
            {t(pool.half ? 'healShareHalf' : 'healShareFull')}
          </button>
          <button
            type="button"
            className="small"
            data-testid="heal-share-apply"
            disabled={rest === left || rest < 0}
            onClick={apply}
          >
            {t('healShareApply', { n: num(left - rest) })}
          </button>
        </div>
      )}
    </div>
  );
}
