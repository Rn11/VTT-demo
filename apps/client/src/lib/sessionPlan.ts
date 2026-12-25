import type { Encounter, PlanStep, PlanTarget, Quest } from '@vtt/shared';
import type { TextKey } from '../i18n';
import type { IconName } from '../components/Icon';
import type { GameState } from './store';

/** Was der Ablaufplan verlinken kann, aus dem Wissen der SL. */
type PlanSources = Pick<
  GameState,
  'scenes' | 'encounters' | 'handouts' | 'rollTables' | 'notes' | 'lore'
>;

export const PLAN_KIND: Record<PlanTarget, { label: TextKey; start: TextKey; icon: IconName }> = {
  scene: { label: 'tabScene', start: 'planStartScene', icon: 'map' },
  encounter: { label: 'planEncounter', start: 'planStartEncounter', icon: 'swords' },
  handout: { label: 'searchHandout', start: 'planStartHandout', icon: 'envelope' },
  table: { label: 'searchTable', start: 'planStartTable', icon: 'dice' },
  lore: { label: 'planLore', start: 'planStartLore', icon: 'people' },
  note: { label: 'searchNote', start: 'planStartNote', icon: 'quill' },
};

export interface PlanOption {
  id: string;
  name: string;
}

/** „Begegnung 1“ heißt es auf jeder Szene: deshalb mit Szenenname. */
const encounterName = (s: PlanSources, e: Encounter): string =>
  `${e.name} (${s.scenes[e.sceneId]?.name ?? ''})`;

/** Auswählbare Ziele einer Art, nach Name. */
export function planOptions(s: PlanSources, kind: PlanTarget): PlanOption[] {
  const options: Record<PlanTarget, () => PlanOption[]> = {
    scene: () => Object.values(s.scenes).map(({ id, name }) => ({ id, name })),
    encounter: () =>
      Object.values(s.encounters).map((e) => ({ id: e.id, name: encounterName(s, e) })),
    handout: () => Object.values(s.handouts).map(({ id, title }) => ({ id, name: title })),
    table: () => Object.values(s.rollTables).map(({ id, name }) => ({ id, name })),
    lore: () => Object.values(s.lore).map(({ id, name }) => ({ id, name })),
    note: () => Object.values(s.notes).map(({ id, title }) => ({ id, name: title })),
  };
  return options[kind]().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Name des Ziels; null = kein Ziel oder inzwischen gelöscht. */
export function planTargetName(s: PlanSources, { target }: PlanStep): string | null {
  if (!target) return null;
  const { kind, id } = target;
  switch (kind) {
    case 'scene':
      return s.scenes[id]?.name ?? null;
    case 'encounter': {
      const e = s.encounters[id];
      return e ? encounterName(s, e) : null;
    }
    case 'handout':
      return s.handouts[id]?.title ?? null;
    case 'table':
      return s.rollTables[id]?.name ?? null;
    case 'lore':
      return s.lore[id]?.name ?? null;
    case 'note':
      return s.notes[id]?.title ?? null;
  }
}

export const QUEST_LABEL: Record<Quest['status'], TextKey> = {
  open: 'questOpen',
  done: 'questDone',
  failed: 'questFailed',
};

/** Offene Aufgaben zuerst, sonst in der Reihenfolge der SL. */
export const sortQuests = (quests: readonly Quest[]): Quest[] =>
  quests.toSorted((a, b) => Number(a.status !== 'open') - Number(b.status !== 'open'));
