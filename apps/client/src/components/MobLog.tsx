import { useEffect, useState, type ReactNode } from 'react';
import { baseName, type HpLogTarget, type Message, type MobSkips } from '@vtt/shared';
import { hpLogLine } from '../lib/hpLog';
import {
  isPending,
  isReacting,
  mobEntryId,
  mobLines,
  mobSkips,
  openHits,
  type LogRow,
  type MobLine,
} from '../lib/mob';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { afterDefense } from './AttackLog';
import { Icon } from './Icon';

const SKIP: Record<keyof MobSkips, TextKey> = {
  reach: 'mobSkipReach',
  spent: 'mobSkipSpent',
  unable: 'mobSkipUnable',
  dropped: 'mobSkipDropped',
};
/** Doppelklick wendete sonst auch die Treffer auf ein eben gefallenes Ziel an. */
const APPLY_COOLDOWN_MS = 1000;

/** Schaden eines Treffers nach der Abwehr des Ziels (Spieler kennen sie nicht). */
const damageOf = ({ attack }: Message): number =>
  attack?.damage && attack.targets[0] ? afterDefense(attack, attack.targets[0]) : 0;

function lineText(x: MobLine): string {
  const who = x.attackers
    .map(([name, n]) => (n > 1 ? t('mobCount', { n, name }) : name))
    .join(', ');
  if (x.target === null) return t('mobLineUnseen', { who });
  const main = x.hits
    ? t('mobLine', { who, target: x.target, hits: x.hits, damage: x.damage })
    : t('mobLineNone', { who, target: x.target });
  return [
    main,
    ...(x.crits ? [t('mobCrits', { n: x.crits })] : []),
    ...(x.unknown ? [t('mobUnknown', { n: x.unknown })] : []),
  ].join(', ');
}

/** „5 × Goblin gegen Ada: 3 Treffer, 14 Schaden“, je Ziel eine Zeile. */
export function MobLines({ attacks }: { attacks: readonly Message[] }) {
  return mobLines(attacks, baseName, damageOf).map((x) => (
    <span key={x.tokenId} data-testid="mob-line">
      <Icon name="swords" /> {lineText(x)}
    </span>
  ));
}

/** Angewendeter Schaden je Figur, zusammengezählt. */
function appliedTotals(hp: readonly Message[]): HpLogTarget[] {
  const sums = new Map<string, HpLogTarget>();
  for (const x of hp.flatMap((m) => (m.hp && !m.hp.undone ? m.hp.targets : [])))
    sums.set(x.tokenId, { ...x, delta: x.delta + (sums.get(x.tokenId)?.delta ?? 0) });
  return [...sums.values()];
}

function ApplyButton({
  id,
  hits,
  reacting,
}: {
  id: string;
  hits: readonly Message[];
  /** Ein Ziel kann noch reagieren (Schild): erst abwarten oder ausdrücklich übergehen. */
  reacting: boolean;
}) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setTimeout(() => setBusy(false), APPLY_COOLDOWN_MS);
    return () => window.clearTimeout(timer);
  }, [busy]);
  const n = hits.reduce((sum, m) => sum + damageOf(m), 0);
  return (
    <button
      type="button"
      className="small danger"
      title={t(reacting ? 'mobApplyForceHint' : 'mobApplyHint')}
      disabled={busy}
      data-testid="mob-apply"
      onClick={() => {
        setBusy(true);
        send({ type: 'mob.apply', mobId: id, ...(reacting ? { force: true } : {}) });
      }}
    >
      {t(reacting ? 'mobApplyForce' : 'mobApply', { n })}
    </button>
  );
}

/** Gruppenangriff im Protokoll: eine Zeile je Ziel, aufklappbar zu den einzelnen Würfen. */
export function MobItem({
  row,
  render,
}: {
  row: Extract<LogRow, { kind: 'mob' }>;
  /** Gewöhnlicher Protokolleintrag. */
  render: (m: Message) => ReactNode;
}) {
  const { id, attacks, hp } = row;
  const [open, setOpen] = useState(false);
  const combat = useGame((s) => s.combat);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const tokens = useGame((s) => s.tokens);
  const skips = mobSkips(attacks);
  const left = isGm
    ? openHits(attacks, hp).filter((m) =>
        m.attack!.targets.some((x) => typeof tokens[x.tokenId]?.hp === 'number'),
      )
    : [];
  const shown = open ? [...attacks, ...hp] : attacks.filter((m) => isPending(m, combat));
  const reasons = skips
    ? (Object.keys(SKIP) as (keyof MobSkips)[]).flatMap((k) =>
        skips[k] ? [t(SKIP[k], { n: skips[k] })] : [],
      )
    : [];
  return (
    <li id={mobEntryId(id)} className="msg msg-roll msg-mob" data-testid="log-mob">
      <div className="mob-lines">
        <MobLines attacks={attacks} />
        {appliedTotals(hp).map((x) => (
          <span key={x.tokenId} className="muted" data-testid="mob-applied">
            🩸 {hpLogLine(x)}
          </span>
        ))}
        {reasons.length > 0 && (
          <span className="muted small" data-testid="mob-skipped">
            {reasons.join(' · ')}
          </span>
        )}
      </div>
      <div className="row wrap">
        {left.length > 0 && (
          <ApplyButton id={id} hits={left} reacting={attacks.some((m) => isReacting(m, combat))} />
        )}
        <button
          type="button"
          className="small secondary"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {t('mobDetails', { n: attacks.length })} {open ? '▴' : '▾'}
        </button>
      </div>
      {shown.length > 0 && <ol className="mob-entries">{shown.map(render)}</ol>}
    </li>
  );
}
