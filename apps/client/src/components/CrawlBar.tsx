import { useEffect, useRef } from 'react';
import type { Crawl, CrawlMember } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { useNarrow } from '../lib/narrow';
import { ownCrawlTurn } from '../lib/crawl';
import { centerCurrent } from '../lib/centerCurrent';
import { t } from '../i18n';

function Member({ m, current }: { m: CrawlMember; current: boolean }) {
  const hidden = useGame((s) => s.tokens[m.tokenId]?.hidden ?? false);
  const cls = [current && 'current', m.done && 'done', hidden && 'hidden']
    .filter(Boolean)
    .join(' ');
  return (
    <li className={cls} aria-current={current ? 'step' : undefined}>
      {m.done && <span aria-hidden>✓ </span>}
      {m.name}
      {m.done && <span className="sr-only">, {t('crawlDone')}</span>}
    </li>
  );
}

function Order({ crawl }: { crawl: Crawl }) {
  return (
    <>
      {crawl.currentId === null && <li className="current">{t('crawlGmTurn')}</li>}
      {crawl.members.map((m) => (
        <Member key={m.tokenId} m={m} current={m.tokenId === crawl.currentId} />
      ))}
    </>
  );
}

/** Handy: Zugfolge in einer wischbaren Zeile. */
function OrderStrip({ crawl }: { crawl: Crawl }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => centerCurrent(ref.current), [crawl]);
  return (
    <li className="order">
      <ol ref={ref} tabIndex={0} aria-label={t('crawlOrder')}>
        <Order crawl={crawl} />
      </ol>
    </li>
  );
}

/** Leiste über der Karte: wer in der Erkundungsrunde dran ist. Im Kampf gilt die Initiative-Leiste. */
export function CrawlBar() {
  const crawl = useGame((s) => (s.combat.active ? null : s.crawl));
  const isGm = useGame((s) => s.me?.role === 'gm');
  const own = useGame(ownCrawlTurn);
  const compact = useNarrow();
  if (!crawl) return null;
  const label = t('crawlRound', { n: crawl.round });
  return (
    <ol className={`initiative-bar crawl-bar${compact ? ' compact' : ''}`} aria-label={label}>
      <li className="round">{label}</li>
      {compact ? <OrderStrip crawl={crawl} /> : <Order crawl={crawl} />}
      {(isGm || own) && (
        <li className="next">
          <button
            type="button"
            className={own && !isGm ? 'small attention' : 'small'}
            onClick={() => send({ type: 'crawl.next', round: crawl.round, from: crawl.currentId })}
          >
            {isGm ? t('combatNext') : t('combatPass')} ▶
          </button>
        </li>
      )}
    </ol>
  );
}
