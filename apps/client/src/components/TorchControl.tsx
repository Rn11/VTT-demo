import {
  ITEM_LIGHTS,
  burnIcon,
  burnItemIndex,
  burnText,
  isSpellLight,
  type BurnSource,
  type Character,
  type Token,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { realOwner } from '../lib/standIn';

const CLOCK_HINT = {
  game: 'torchGameHint',
  real: 'torchRealHint',
  never: 'torchNeverHint',
} as const;

/** Quellen, die sich anzünden lassen: SL alle, Spieler mit Vorrat im Bogen oder gelöschtem Rest. */
function sourcesFor(token: Token, gm: boolean, sheets: readonly Character[]): BurnSource[] {
  // Abgedeckter Zauber lässt sich wieder freigeben.
  const covered = token.burn && isSpellLight(token.burn.source) ? [token.burn.source] : [];
  if (gm) return [...covered, ...ITEM_LIGHTS];
  // Von der SL gestelltes Licht bleibt.
  if (!token.burn && token.light > 0) return [];
  if (covered.length > 0) return covered;
  const items = ITEM_LIGHTS.filter(
    (s) => token.burn?.source === s || sheets.some((c) => burnItemIndex(c.items, s) >= 0),
  );
  return items;
}

/** Fackel, Laterne oder Kerze der Figur anzünden und löschen, mit Restzeit. */
export function TorchControl({ token }: { token: Token }) {
  const me = useGame((s) => s.me);
  const characters = useGame((s) => s.characters);
  const burn = token.burn;
  if (burn?.lit)
    return (
      <div className="height-control" role="group" aria-label={t('torch')} data-testid="torch">
        <span title={t(CLOCK_HINT[burn.clock])}>
          {burnIcon(burn)} {t(`torch_${burn.source}`)} · {burnText(burn)}
        </span>
        <button
          type="button"
          className="secondary small"
          onClick={() => send({ type: 'torch.out', id: token.id })}
        >
          {t(isSpellLight(burn.source) ? 'torchCover' : 'torchOut')}
        </button>
      </div>
    );
  const own = Object.values(characters).filter(
    (c) =>
      c.ownerPlayerId !== null &&
      c.ownerPlayerId === me?.playerId &&
      realOwner(c) === realOwner(token),
  );
  const sources = sourcesFor(token, me?.role === 'gm', own);
  if (sources.length === 0) return null;
  return (
    <div className="height-control" role="group" aria-label={t('torch')} data-testid="torch">
      <span title={t('torchHint')}>{t('torch')}</span>
      {sources.map((source) => (
        <button
          key={source}
          type="button"
          className="secondary small"
          onClick={() => send({ type: 'torch.light', id: token.id, source })}
        >
          {t(`torch_${source}`)}
          {burn?.source === source && ` (${burnText(burn)})`}
        </button>
      ))}
    </div>
  );
}
