import { saveEffectOf, type QuickRoll } from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { useGame } from '../lib/store';
import { attackTargets, quickAttack, targetNames } from '../lib/attack';
import { castSpell, quickSave, saveTargets } from '../lib/save';
import { t } from '../i18n';
import { Icon } from './Icon';
import { withRider } from './SheetRider';

export type QuickAttack = ReturnType<typeof quickAttack>;

interface Props {
  rolls: readonly QuickRoll[];
  /** Sprecher (Charakter- oder Figuren-ID); null = Spielleitung. */
  speaker: string | null;
  hidden: boolean;
  onRoll: (expression: string, label: string, attack: QuickAttack) => void;
}

/** Zeigt die Ziel-Zeile (🎯 …) nur, wenn es Angriffe oder Zauber gibt. */
export function hasTargetedRolls(rolls: readonly QuickRoll[]): boolean {
  return rolls.some((q, i) => quickAttack(rolls, i, ['x']) !== undefined || quickSave(q) !== null);
}

/**
 * Schnellwurf-Knöpfe eines Bogens: Angriffe (W20, mit Ziel 🎯), Zauber mit Rettungswurf (🛡)
 * und sonstige Würfe. Ziele = ausgewählte Figuren.
 */
export function QuickRollButtons({ rolls, speaker, hidden, onRoll }: Props) {
  const targets = useGame(useShallow((s) => attackTargets(s, speaker)));
  const names = useGame((s) => targetNames(s, targets));
  // Zauber treffen auch Verbündete, daher eigene Zielliste.
  const spellIds = useGame(
    useShallow((s) => (rolls.some((q) => quickSave(q)) ? saveTargets(s, speaker) : NONE)),
  );
  const spellNames = useGame((s) => targetNames(s, spellIds));

  return (
    <>
      {rolls.map((q, i) => {
        const save = quickSave(q);
        if (save?.dc)
          return (
            <button
              key={`${i}-${q.label}`}
              type="button"
              className={`small ${spellIds.length ? '' : 'secondary'}`}
              data-testid="quick-spell"
              title={t(spellIds.length ? 'spellCastHint' : 'spellCastNoTargets', {
                names: spellNames,
                dc: save.dc,
              })}
              onClick={() =>
                castSpell({
                  label: q.label,
                  as: speaker,
                  ability: save.ability,
                  dc: save.dc!,
                  half: save.half,
                  ...saveEffectOf(save),
                  damage: q.expression,
                  targetIds: spellIds,
                  hidden,
                })
              }
            >
              <Icon name="dice" /> {q.label} 🛡{spellIds.length > 0 && ' 🎯'}
            </button>
          );
        const attack = quickAttack(rolls, i, targets);
        return (
          <button
            key={`${i}-${q.label}`}
            type="button"
            className={`small ${attack ? '' : 'secondary'}`}
            data-testid="quick-roll"
            title={withRider(attack ? t('attackHint', { names }) : q.expression, q)}
            onClick={() => onRoll(q.expression, q.label, attack)}
          >
            <Icon name="dice" /> {q.label}
            {q.onHit && ' ✦'}
            {attack && ' 🎯'}
          </button>
        );
      })}
    </>
  );
}

const NONE: string[] = [];
