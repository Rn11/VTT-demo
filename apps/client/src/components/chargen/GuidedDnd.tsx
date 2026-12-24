import { rulesOf } from '@vtt/shared';
import { editionOf } from '../../lib/edition';
import { useGame } from '../../lib/store';
import { CharacterWizard } from './CharacterWizard';
import { Wizard2024 } from './Wizard2024';

const WIZARDS = { species: CharacterWizard, background: Wizard2024 } as const;

/** Geführte D&D-Erstellung nach dem Regelstand des Abenteuers. */
export function GuidedDnd({ onDone }: { onDone: () => void }) {
  const Wizard = WIZARDS[rulesOf(useGame(editionOf)).creation];
  return <Wizard onDone={onDone} />;
}
