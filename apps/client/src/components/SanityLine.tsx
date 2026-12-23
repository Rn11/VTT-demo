import { bondsOf, canProject, mindTable, type CheckTarget, type SanityNote } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { actorId, watching } from '../lib/rights';
import { pick, t, type TextKey } from '../i18n';

const NOTE: Record<SanityNote, TextKey> = {
  temporary: 'sanityTemporary',
  acute: 'sanityAcute',
  breakingPoint: 'sanityBreakingPoint',
  insane: 'sanityInsane',
};

/** Delta Green: Verlust auf eine Bindung abwälzen, Störung am Bruchpunkt auswürfeln. */
function SanityChoices({ messageId, x }: { messageId: string; x: CheckTarget }) {
  const c = useGame((s) => s.characters[x.characterId]);
  const mine = useGame(
    (s) =>
      s.me?.role === 'gm' ||
      (!!actorId(s.me) && !watching(s.me) && c?.ownerPlayerId === actorId(s.me)),
  );
  const s = x.sanity;
  if (!c || !s || !mine) return null;
  const ids = { messageId, characterId: c.id };
  const bonds = canProject(c, s) ? bondsOf(c).filter((b) => b.value > 0) : [];
  const disorder = s.notes.includes('breakingPoint') && !s.disorder;
  if (!bonds.length && !disorder) return null;
  return (
    <span className="row wrap sanity-choices">
      {bonds.length > 0 && (
        <span className="small muted" title={t('bondProjectHint')}>
          {t('bondProject')}
        </span>
      )}
      {bonds.map((b) => (
        <button
          key={b.line}
          type="button"
          className="secondary small"
          title={t('bondProjectHint')}
          data-testid="bond-project"
          onClick={() => send({ type: 'bond.project', ...ids, bond: b.name })}
        >
          💔 {b.name} {b.value}
        </button>
      ))}
      {disorder && (
        <button
          type="button"
          className="secondary small"
          title={t('disorderRollHint')}
          data-testid="disorder-roll"
          onClick={() => send({ type: 'disorder.roll', ...ids })}
        >
          🎲 {t('disorderRoll')}
        </button>
      )}
    </span>
  );
}

/** Stabilitätsverlust eines Eintrags: −Verlust → neue STA, Hinweise und was man noch tun kann. */
export function SanityLine({
  messageId,
  templateId,
  x,
}: {
  messageId: string;
  templateId: string;
  x: CheckTarget;
}) {
  const s = x.sanity;
  if (!s) return null;
  const disorder = s.disorder && mindTable(templateId)?.[s.disorder];
  return (
    <>
      <span className="sanity-line" data-testid="sanity-result">
        <span title={s.roll.expression}>{t('sanityLost', { n: s.loss, san: s.sanAfter })}</span>
        {s.adapted && <span className="muted">{t('sanityAdapted')}</span>}
        {!!s.bonded && <span className="muted">{t('sanityBonded', { n: s.bonded })}</span>}
        {s.notes.map((n) => (
          <span key={n} className="outcome failure">
            {t(NOTE[n], { bp: s.breakingPoint ?? 0 })}
          </span>
        ))}
        {disorder && (
          <span title={pick(disorder.text)}>
            🌀 {t('disorderGot', { name: pick(disorder.name) })}
          </span>
        )}
      </span>
      <SanityChoices messageId={messageId} x={x} />
    </>
  );
}
