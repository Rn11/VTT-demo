import {
  castingCost,
  curable,
  curesOf,
  type Character,
  type CurePick,
  type ItemUse,
  type SheetItem,
} from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { useCastHidden } from '../lib/castHidden';
import { castCure } from '../lib/save';
import { targetNames } from '../lib/attack';
import { shownSceneId, useGame, type GameState } from '../lib/store';
import { emptyHint, slotLabel } from '../lib/uses';
import { t, type TextKey } from '../i18n';
import { CONDITION_ICONS } from './map/conditions';

interface Props {
  c: Character;
  it: SheetItem;
  editable: boolean;
  use?: ItemUse;
  usable?: boolean;
  /** Verdeckt wirken; fehlt = nur, wenn die Figur selbst verborgen ist. */
  hidden?: boolean;
}

const pickName = (p: CurePick): string =>
  t(p === 'exhaustion' ? 'cureExhaustion' : (`cond_${p}` as TextKey));
const pickIcon = (p: CurePick): string => (p === 'exhaustion' ? '😓' : CONDITION_ICONS[p]);

/** Wer genesen soll: die einzige ausgewählte Figur, ohne Auswahl die eigene. */
function cureTarget(s: GameState, c: Character): string | null {
  const picked = s.selectedTokenIds.filter((id) => !!s.tokens[id]);
  if (picked.length > 1) return null;
  const here = shownSceneId(s);
  const own = Object.values(s.tokens).filter((tok) => tok.characterId === c.id);
  return picked[0] ?? (own.find((tok) => tok.sceneId === here) ?? own[0])?.id ?? null;
}

/** Was der Zauber am Ziel beenden kann; fremde Erschöpfung kennt der Spieler nicht, der Server prüft. */
function curesAt(s: GameState, targetId: string, picks: readonly CurePick[]): CurePick[] {
  const tok = s.tokens[targetId];
  if (!tok) return [];
  const sheet = tok.characterId ? s.characters[tok.characterId] : undefined;
  const known = curable(picks, tok.conditions, sheet?.values);
  const unsure = !!tok.characterId && !sheet && picks.includes('exhaustion');
  return unsure ? ['exhaustion', ...known] : known;
}

/** Schwache und Vollständige Genesung: ein Knopf je Zustand, den der Zauber am Ziel beendet. */
export function SheetCure({ c, it, editable, use, usable = true, hidden }: Props) {
  const secret = useCastHidden(c, hidden);
  const picks = it.kind === 'ability' && editable ? curesOf(it.name) : null;
  const target = useGame((s) => (picks ? cureTarget(s, c) : null));
  const names = useGame((s) => (target ? targetNames(s, [target]) : ''));
  const open = useGame(useShallow((s) => (target && picks ? curesAt(s, target, picks) : [])));
  if (!picks) return null;
  return (
    <div className="row wrap sheet-weapon sheet-spell" data-testid={`cure-${it.name}`}>
      <span className="small weapon-stats">
        🩹 {t('cureEffect', { list: picks.map(pickName).join(', ') })}
      </span>
      {target && <span className="small">🎯 {names}</span>}
      {!open.length && (
        <span className="small muted">{t(target ? 'cureNone' : 'cureNoTarget')}</span>
      )}
      {target &&
        open.map((pick) => (
          <button
            key={pick}
            type="button"
            className="small"
            disabled={!usable}
            title={usable ? t('buffCastHint', { names }) : emptyHint(use)}
            onClick={() =>
              castCure({
                label: slotLabel(it.name, use?.slot),
                as: c.id,
                targetId: target,
                pick,
                use,
                hidden: secret || undefined,
                cost: castingCost(it.note),
              })
            }
          >
            {pickIcon(pick)} {t('cureCast', { cond: pickName(pick) })}
          </button>
        ))}
    </div>
  );
}
