import { useState } from 'react';
import { MB_CLASSES, MB_RANDOM_CHOICE, type MbChoice } from '@vtt/shared';
import { lang, t } from '../../i18n';
import { send } from '../../lib/socket';
import {
  MB_BOOSTS,
  MbStepAbilities,
  MbStepClass,
  MbStepFlaws,
  MbStepGear,
  MbSummary,
  fitGear,
  type MbDraft,
} from './MbSteps';
import { WizardShell, type WizardStep } from './WizardShell';

const START: MbDraft = { ...MB_RANDOM_CHOICE, cls: 'nobody', boosts: [] };

const toChoice = (d: MbDraft): MbChoice => ({
  ...d,
  boosts: MB_CLASSES[d.cls].boosts ? d.boosts : null,
});

/**
 * Geführte Mörk-Borg-Erstellung: Werte, Klasse, Gebrechen, Ausrüstung. Was offen bleibt, würfelt
 * der Server (`character.buildMorkBorg`); „Alles auswürfeln“ schickt eine leere Wahl.
 */
export function MbWizard({ onDone }: { onDone: () => void }) {
  const [d, setD] = useState<MbDraft>(START);
  const set = (patch: Partial<MbDraft>) => setD((prev) => fitGear({ ...prev, ...patch }));

  const build = (name: string | null, ownerPlayerId: string | null, choice: MbChoice) => {
    send({ type: 'character.buildMorkBorg', name, ownerPlayerId, choice, lang });
    onDone();
  };

  const steps: WizardStep[] = [
    {
      key: 'abilities',
      title: t('chargenStepAbilities'),
      done: d.scores !== null,
      view: (
        <MbStepAbilities d={d} set={set} onRandom={() => build(null, null, MB_RANDOM_CHOICE)} />
      ),
    },
    {
      key: 'class',
      title: t('chargenStepClass'),
      done: !MB_CLASSES[d.cls].boosts || d.boosts.length === MB_BOOSTS,
      view: <MbStepClass d={d} set={set} />,
    },
    {
      key: 'flaws',
      title: t('chargenMbStepFlaws'),
      done: true,
      view: <MbStepFlaws d={d} set={set} />,
    },
    {
      key: 'gear',
      title: t('chargenMbStepGear'),
      done: true,
      view: <MbStepGear d={d} set={set} />,
    },
    { key: 'summary', title: t('chargenStepSummary'), done: true, view: <MbSummary d={d} /> },
  ];

  return (
    <WizardShell
      steps={steps}
      note={t('chargenMbUnofficial')}
      onCreate={(name, owner) => build(name, owner, toChoice(d))}
      onCancel={onDone}
    />
  );
}
