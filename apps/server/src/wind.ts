import { blownClouds, type Scene, type SpellArea } from '@vtt/shared';
import { ActionError } from './actions';
import { dropAreaIds } from './areas';
import { endConcentrationFor } from './concentration';
import type { ConditionCtx } from './conditions';
import { getOne, toScene } from './repo';

/** Wind löst Wolken auf (`SpellArea.air`, shared/areas.ts): Zauber wie Windstoß oder Knopf der SL. */

/** Wolken beenden samt Konzentration und Meldung. */
function dissolve(ctx: ConditionCtx, scene: Scene, clouds: readonly SpellArea[]): void {
  if (!clouds.length) return;
  dropAreaIds(ctx, new Set(clouds.map((a) => a.id)));
  for (const { name, castId, authorId } of clouds) {
    if (castId) endConcentrationFor(ctx, castId);
    ctx.post({
      kind: 'system',
      text: `Wind löst ${name} auf.`,
      i18n: { key: 'logWind', params: { name } },
      roll: null,
      // Wolken der SL können im Nebel oder verdeckt liegen: Die Meldung verriete sie.
      hidden: authorId === 'gm',
      // Sonst läse sie der Spieler, dessen Wind sie traf, als eigene Nachricht mit.
      author: { authorId: 'gm', authorName: 'Spielleitung' },
      characterName: null,
      target: null,
      sceneId: scene.id,
    });
  }
}

/** Nach Wirken, Versetzen und Wandern: Wo Wind und Wolke sich berühren, löst sich die Wolke auf. */
export function sweepClouds(ctx: ConditionCtx): void {
  const rows = ctx.db
    .prepare(`SELECT * FROM scenes WHERE adventure_id = ? AND areas <> '[]'`)
    .all(ctx.advId) as Record<string, unknown>[];
  for (const scene of rows.map(toScene)) dissolve(ctx, scene, blownClouds(scene));
}

/** Knopf der SL: Wind über die ganze Szene. */
export function blowScene(ctx: ConditionCtx, sceneId: string): void {
  const scene = getOne(ctx.db, 'scenes', toScene, sceneId, ctx.advId);
  if (!scene) throw new ActionError('notFound', { what: 'scene' });
  dissolve(
    ctx,
    scene,
    (scene.areas ?? []).filter((a) => a.air === 'cloud'),
  );
}
