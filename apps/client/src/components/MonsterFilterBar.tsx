import {
  CREATURE_KINDS,
  CR_STEPS,
  crValue,
  type CreatureKind,
  type MonsterFilter,
} from '@vtt/shared';
import { t, type TextKey } from '../i18n';

const KIND_LABEL: Record<CreatureKind, TextKey> = {
  aberration: 'creatureAberration',
  beast: 'creatureBeast',
  celestial: 'creatureCelestial',
  construct: 'creatureConstruct',
  dragon: 'creatureDragon',
  elemental: 'creatureElemental',
  fey: 'creatureFey',
  fiend: 'creatureFiend',
  giant: 'creatureGiant',
  humanoid: 'creatureHumanoid',
  monstrosity: 'creatureMonstrosity',
  ooze: 'creatureOoze',
  plant: 'creaturePlant',
  swarm: 'creatureSwarm',
  undead: 'creatureUndead',
};

function CrSelect(props: {
  value: string | undefined;
  label: TextKey;
  empty: TextKey;
  onChange: (cr: string | undefined) => void;
}) {
  return (
    <select
      value={props.value ?? ''}
      aria-label={t(props.label)}
      onChange={(e) => props.onChange(e.target.value || undefined)}
    >
      <option value="">{t(props.empty)}</option>
      {CR_STEPS.map((cr) => (
        <option key={cr} value={cr}>
          {t(props.empty)} {cr}
        </option>
      ))}
    </select>
  );
}

/** Kreaturenart und HG-Bereich; die andere Grenze zieht mit, damit der Bereich nie leer ist. */
export function MonsterFilterBar(props: {
  value: MonsterFilter;
  onChange: (f: MonsterFilter) => void;
}) {
  const { value, onChange } = props;
  const crossed = (min?: string, max?: string) => !!min && !!max && crValue(min) > crValue(max);
  return (
    <div className="row comp-monster-filter" role="group" aria-label={t('compMonsterFilter')}>
      <select
        className="grow"
        value={value.kind ?? ''}
        aria-label={t('compCreatureType')}
        onChange={(e) =>
          onChange({ ...value, kind: CREATURE_KINDS.find((k) => k === e.target.value) })
        }
      >
        <option value="">{t('compAllCreatures')}</option>
        {CREATURE_KINDS.map((k) => (
          <option key={k} value={k}>
            {t(KIND_LABEL[k])}
          </option>
        ))}
      </select>
      <CrSelect
        value={value.crMin}
        label="compCrMin"
        empty="compCrFrom"
        onChange={(crMin) =>
          onChange({ ...value, crMin, crMax: crossed(crMin, value.crMax) ? crMin : value.crMax })
        }
      />
      <CrSelect
        value={value.crMax}
        label="compCrMax"
        empty="compCrTo"
        onChange={(crMax) =>
          onChange({ ...value, crMax, crMin: crossed(value.crMin, crMax) ? crMax : value.crMin })
        }
      />
    </div>
  );
}
