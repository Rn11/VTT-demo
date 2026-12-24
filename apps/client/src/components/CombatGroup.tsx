import { baseName, isOnTurn, isSurprised, type Combatant } from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { send } from '../lib/socket';
import { editionOf, editionText } from '../lib/edition';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';

/** „Goblin ×3“; bei Einzelnen der volle Name. */
export const unitName = (unit: readonly Combatant[]): string =>
  unit.length > 1 ? `${baseName(unit[0]!.name)} ×${unit.length}` : unit[0]!.name;

/** Überrascht-Marke; die SL schaltet per Klick um (auch für eine ganze Gruppe). */
export function SurpriseToggle({ list, name }: { list: readonly Combatant[]; name: string }) {
  const edition = useGame(editionOf);
  const on = list.every(isSurprised);
  const label = `${t(on ? 'surpriseOff' : 'surpriseOn')}: ${name}`;
  return (
    <button
      type="button"
      className={`icon${on ? ' active' : ''}`}
      title={`${label}. ${t(editionText('surprisedHint', edition))}`}
      aria-label={label}
      aria-pressed={on}
      onClick={() => send({ type: 'combat.surprise', ids: list.map((c) => c.id), on: !on })}
    >
      😲
    </button>
  );
}

export function SurpriseBadge({ c }: { c: Combatant }) {
  const edition = useGame(editionOf);
  if (!isSurprised(c)) return null;
  return (
    <span
      className="surprise-badge"
      title={t(editionText('surprisedHint', edition))}
      data-testid="surprised"
    >
      😲 {t('surprised')}
    </span>
  );
}

/** Mitglied aus seiner Gruppe lösen. */
export function UngroupButton({ c }: { c: Combatant }) {
  const label = `${t('combatUngroup')}: ${c.name}`;
  return (
    <button
      type="button"
      className="icon"
      title={label}
      aria-label={label}
      onClick={() => send({ type: 'combat.ungroup', id: c.id })}
    >
      ⛓
    </button>
  );
}

/** Kopfzeile einer Gruppe: ein Wurf und eine Überraschung für alle. */
export function GroupTools({ unit }: { unit: readonly Combatant[] }) {
  const name = unitName(unit);
  return (
    <div className="combatant-tools">
      <button
        type="button"
        className="icon"
        title={t('combatRoll')}
        aria-label={`${t('combatRoll')}: ${name}`}
        onClick={() => send({ type: 'combat.roll', ids: [unit[0]!.id] })}
      >
        <Icon name="dice" />
      </button>
      <SurpriseToggle list={unit} name={name} />
    </div>
  );
}

/** Spielleitung: welches Mitglied der Gruppe am Zug gerade handelt (Würfe, Spurt, Aktionen). */
export function GroupFocus() {
  const members = useGame(
    useShallow((s) =>
      s.me?.role === 'gm' && s.combat.active
        ? s.combat.combatants.filter((c) => isOnTurn(s.combat, c))
        : [],
    ),
  );
  const currentId = useGame((s) => s.combat.currentId);
  const tokens = useGame((s) => s.tokens);
  if (members.length < 2) return null;
  return (
    <div className="group-focus" role="group" aria-label={t('combatFocus')}>
      {members.map((c) => {
        const down = !!c.tokenId && tokens[c.tokenId]?.hp === 0;
        return (
          <button
            key={c.id}
            type="button"
            className={`small secondary${c.id === currentId ? ' active' : ''}`}
            aria-pressed={c.id === currentId}
            title={t('combatFocusHint', { name: c.name })}
            onClick={() => send({ type: 'combat.focus', id: c.id })}
          >
            {down && '💀 '}
            {c.name}
          </button>
        );
      })}
    </div>
  );
}
