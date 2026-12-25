import { useMemo, useState } from 'react';
import { SRD_ATTRIBUTION, SRD_ATTRIBUTION_EN } from '@vtt/shared';
import { useGame } from '../../lib/store';
import { editionOf } from '../../lib/edition';
import { useBook } from '../../lib/book';
import { lang, t, type TextKey } from '../../i18n';
import {
  initialDraft,
  normalize,
  stepDone,
  stepsFor,
  toChoice,
  type Draft,
  type Step,
} from './draft';
import { StepBackground, StepClass, StepSpecies, type StepProps } from './StepsBasics';
import { StepAbilities } from './StepAbilities';
import { StepEquipment, StepSkills, StepSpells, preview } from './StepsChoices';
import { useStartLevel } from './StartLevel';
import { useCreate } from './useCreate';
import { WizardShell } from './WizardShell';

const TITLES: Record<Step, TextKey> = {
  species: 'chargenStepSpecies',
  class: 'chargenStepClass',
  background: 'chargenStepBackground',
  abilities: 'chargenStepAbilities',
  skills: 'chargenStepSkills',
  equipment: 'chargenStepEquipment',
  spells: 'chargenStepSpells',
  summary: 'chargenStepSummary',
};

const VIEWS: Partial<Record<Step, (p: StepProps) => React.JSX.Element>> = {
  species: StepSpecies,
  class: StepClass,
  background: StepBackground,
  abilities: StepAbilities,
  skills: StepSkills,
  equipment: StepEquipment,
  spells: StepSpells,
};

/**
 * Geführte Charaktererstellung D&D 5e: Schritt für Schritt zur Wahl, der Server baut daraus
 * den fertigen Bogen (`character.build`).
 */
export function CharacterWizard({ onDone }: { onDone: () => void }) {
  const edition = useGame(editionOf);
  const book = useBook();
  const [draft, setD] = useState<Draft>(initialDraft);
  // Eigenes Material kann sich ändern, während der Assistent offen ist.
  const d = useMemo(() => normalize(draft, edition, book), [draft, edition, book]);
  const set = (patch: Partial<Draft>) =>
    setD((prev) => normalize({ ...prev, ...patch }, edition, book));
  const built = useMemo(() => preview(d, edition, book), [d, edition, book]);
  const start = useStartLevel(built);
  const { create, busy } = useCreate(onDone);
  const steps = stepsFor(d.cls, book).flatMap((key) => {
    const View = VIEWS[key];
    const step = {
      key,
      title: t(TITLES[key]),
      done: key === 'summary' ? start.done : stepDone(key, d, edition, book),
      view: View ? (
        <>
          {key === 'class' && start.pick}
          <View d={d} set={set} />
        </>
      ) : (
        start.summary
      ),
    };
    return key === 'summary' ? [...start.steps, step] : [step];
  });
  return (
    <WizardShell
      steps={steps}
      note={lang === 'en' ? SRD_ATTRIBUTION_EN : SRD_ATTRIBUTION}
      onCreate={(name, ownerPlayerId) =>
        create({
          type: 'character.build',
          name,
          ownerPlayerId,
          choice: toChoice(d, book),
          ...start.message,
          lang,
        })
      }
      onCancel={onDone}
      busy={busy}
    />
  );
}
