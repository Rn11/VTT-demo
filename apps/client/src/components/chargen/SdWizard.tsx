import { useState } from 'react';
import { sdSpellCounts, type SdChoice } from '@vtt/shared';
import { send } from '../../lib/socket';
import { lang, t, type TextKey } from '../../i18n';
import {
  SdStepAbilities,
  SdStepAncestry,
  SdStepClass,
  SdStepDetails,
  SdStepSpells,
  SdSummary,
  initialSdDraft,
  type SdDraft,
  type SdStepProps,
} from './SdSteps';
import { WizardShell } from './WizardShell';

type SdStep = 'abilities' | 'ancestry' | 'class' | 'details' | 'spells' | 'summary';

const TITLES: Record<SdStep, TextKey> = {
  abilities: 'chargenStepAbilities',
  ancestry: 'chargenSdStepAncestry',
  class: 'chargenStepClass',
  details: 'chargenSdStepDetails',
  spells: 'chargenStepSpells',
  summary: 'chargenStepSummary',
};

const VIEWS: Partial<Record<SdStep, (p: SdStepProps) => React.JSX.Element | null>> = {
  abilities: SdStepAbilities,
  ancestry: SdStepAncestry,
  class: SdStepClass,
  details: SdStepDetails,
  spells: SdStepSpells,
};

const stepsFor = (d: SdDraft): SdStep[] => [
  'abilities',
  'ancestry',
  'class',
  'details',
  ...(sdSpellCounts(d.cls).length ? (['spells'] as const) : []),
  'summary',
];

function stepDone(step: SdStep, d: SdDraft): boolean {
  if (step === 'abilities') return d.scores !== null;
  if (step === 'details') return d.background !== 'custom' || d.backgroundName.trim() !== '';
  if (step === 'spells')
    return d.spells.length === sdSpellCounts(d.cls, d.level).reduce((s, n) => s + n, 0);
  return true;
}

function toChoice(d: SdDraft): SdChoice | null {
  if (!d.scores) return null;
  const custom = d.background === 'custom';
  return {
    ancestry: d.ancestry,
    cls: d.cls,
    alignment: d.alignment,
    background: d.background,
    ...(custom ? { backgroundName: d.backgroundName.trim() } : {}),
    ...(d.deity.trim() ? { deity: d.deity.trim() } : {}),
    scores: d.scores,
    spells: d.spells,
    ...(d.level > 1 ? { level: d.level, levelHp: d.levelHp } : {}),
  };
}

/**
 * Geführte Shadowdark-Erstellung: 3W6 der Reihe nach, dann Abstammung, Klasse, Herkunft,
 * Zauber. TP, Talente und Gold würfelt der Server beim Anlegen (`character.buildShadowdark`).
 */
export function SdWizard({ onDone }: { onDone: () => void }) {
  const [d, setD] = useState<SdDraft>(initialSdDraft);
  const set = (patch: Partial<SdDraft>) => setD((prev) => ({ ...prev, ...patch }));
  const steps = stepsFor(d).map((key) => {
    const View = VIEWS[key];
    return {
      key,
      title: t(TITLES[key]),
      done: stepDone(key, d),
      view: View ? <View d={d} set={set} /> : <SdSummary d={d} />,
    };
  });

  const create = (name: string, ownerPlayerId: string | null) => {
    const choice = toChoice(d);
    if (!choice) return;
    send({ type: 'character.buildShadowdark', name, ownerPlayerId, choice, lang });
    onDone();
  };

  return (
    <WizardShell
      steps={steps}
      note={t('chargenSdUnofficial')}
      onCreate={create}
      onCancel={onDone}
    />
  );
}
