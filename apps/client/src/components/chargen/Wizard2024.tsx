import { useMemo, useState } from 'react';
import { SRD_ATTRIBUTION, SRD_ATTRIBUTION_EN } from '@vtt/shared';
import { useBook } from '../../lib/book';
import { lang, t, type TextKey } from '../../i18n';
import {
  initialDraft2024,
  normalize2024,
  stepDone2024,
  stepsFor2024,
  toChoice2024,
  type Draft2024,
  type Step2024,
} from './draft2024';
import {
  Step2024Abilities,
  Step2024Background,
  Step2024Class,
  Step2024Species,
  type Step2024Props,
} from './Steps2024Origin';
import {
  Step2024Equipment,
  Step2024Feats,
  Step2024Skills,
  Step2024Spells,
  preview2024,
} from './Steps2024Choices';
import { useStartLevel } from './StartLevel';
import { useCreate } from './useCreate';
import { WizardShell } from './WizardShell';

const TITLES: Record<Step2024, TextKey> = {
  class: 'chargenStepClass',
  background: 'chargenStepBackground',
  species: 'chargenStepSpecies2024',
  abilities: 'chargenStepAbilities',
  skills: 'chargenStepSkills',
  equipment: 'chargenStepEquipment',
  spells: 'chargenStepSpells',
  feats: 'chargenStepFeats',
  summary: 'chargenStepSummary',
};

const VIEWS: Partial<Record<Step2024, (p: Step2024Props) => React.JSX.Element>> = {
  class: Step2024Class,
  background: Step2024Background,
  species: Step2024Species,
  abilities: Step2024Abilities,
  skills: Step2024Skills,
  equipment: Step2024Equipment,
  spells: Step2024Spells,
  feats: Step2024Feats,
};

/**
 * Geführte Erstellung D&D 5e nach dem Regelstand 2024 (SRD 5.2.1): Der Server prüft und baut den
 * Bogen (`character.build2024`).
 */
export function Wizard2024({ onDone }: { onDone: () => void }) {
  const book = useBook();
  const [draft, setD] = useState<Draft2024>(initialDraft2024);
  // Eigenes Material kann sich ändern, während der Assistent offen ist.
  const d = useMemo(() => normalize2024(draft, book), [draft, book]);
  const set = (patch: Partial<Draft2024>) =>
    setD((prev) => normalize2024({ ...prev, ...patch }, book));
  const built = useMemo(() => preview2024(d, book), [d, book]);
  const start = useStartLevel(built);
  const { create, busy } = useCreate(onDone);
  const steps = stepsFor2024(d, book).flatMap((key) => {
    const View = VIEWS[key];
    const step = {
      key,
      title: t(TITLES[key]),
      done: key === 'summary' ? start.done : stepDone2024(key, d, book),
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
      onCreate={(name, ownerPlayerId) => {
        create({
          type: 'character.build2024',
          name,
          ownerPlayerId,
          choice: toChoice2024(d, book),
          ...start.message,
          lang,
        });
      }}
      onCancel={onDone}
      busy={busy}
    />
  );
}
