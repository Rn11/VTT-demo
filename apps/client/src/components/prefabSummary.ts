import type { Prefab } from '@vtt/shared';
import { t } from '../i18n';

/** Inhalt in Worten, z. B. „Figuren (2) · Wände (8)“. */
export const prefabSummary = (p: Prefab): string =>
  (
    [
      [p.tokens, 'prefabTokens'],
      [p.drawings, 'prefabDrawings'],
      [p.regions, 'prefabRegions'],
      [p.props, 'prefabProps'],
      [p.lights, 'prefabLights'],
      [p.walls, 'prefabWalls'],
      [p.doors, 'prefabDoors'],
      [p.pins, 'prefabPins'],
      [p.loot, 'prefabLoot'],
    ] as const
  )
    .filter(([n]) => n > 0)
    .map(([n, label]) => t(label, { n }))
    .join(' · ');
