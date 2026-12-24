import type { MapGroupPatch } from '@vtt/shared';
import { t } from '../i18n';
import type { MenuTargets } from './mapMenu';
import { send } from './socket';

const listOf = ({ tokens, props, lights }: MenuTargets) => ({
  tokens: [...tokens],
  props: [...props],
  lights: [...lights],
});

/** Alles auf einmal ändern: ein Schritt im Rückgängig. */
export const updateGroup = (sceneId: string, targets: MenuTargets, patch: MapGroupPatch): boolean =>
  send({ type: 'mapGroup.update', sceneId, ...listOf(targets), patch });

export const deleteGroup = (sceneId: string, targets: MenuTargets): boolean =>
  send({ type: 'mapGroup.delete', sceneId, ...listOf(targets) });

/** „Figuren: 2 · Objekte: 1“; was fehlt, steht nicht da. */
export function groupSummary({ tokens, props, lights }: MenuTargets): string {
  return [
    tokens.length ? t('pickedTokens', { n: tokens.length }) : '',
    props.length ? t('pickedProps', { n: props.length }) : '',
    lights.length ? t('pickedLights', { n: lights.length }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
