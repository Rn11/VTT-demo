import {
  LEVER_MAX,
  distanceToSegment,
  doorWall,
  inRegion,
  lightNear,
  liveTargets,
  sameTarget,
  type LeverTarget,
  type Region,
  type RegionEffect,
  type Scene,
  type SceneProp,
} from '@vtt/shared';
import { t, type TextKey } from '../i18n';
import { send } from './socket';

/** Anzeigename je Wirkung. */
export const REGION_KEY: Record<RegionEffect, TextKey> = {
  difficult: 'regionDifficult',
  trap: 'regionTrap',
  teleport: 'regionTeleport',
  opening: 'regionOpening',
  sound: 'regionSound',
};

type Point = { x: number; y: number };

/** Was unter dem Zeiger ein Hebel schalten könnte: erst Licht, dann Tür, sonst die oberste Region. */
export function leverTargetAt(scene: Scene, p: Point, reach: number): LeverTarget | null {
  const light = lightNear(scene.lights, p, reach);
  if (light) return { kind: 'light', id: light.id };
  const door = scene.doors.find((d) => distanceToSegment(p.x, p.y, doorWall(d)) <= reach);
  if (door) return { kind: 'door', id: door.id };
  const region = scene.regions.findLast((r) => inRegion(r, p.x, p.y));
  return region ? { kind: 'region', id: region.id } : null;
}

/** Ziel an den Hebel hängen oder wieder lösen. */
export function toggleTarget(scene: Scene, prop: SceneProp, target: LeverTarget): void {
  const now = liveTargets(scene, prop.lever ?? []);
  const rest = now.filter((x) => !sameTarget(x, target));
  const lever = rest.length < now.length ? rest : [...now, target];
  if (lever.length > LEVER_MAX) return;
  send({ type: 'prop.update', sceneId: scene.id, id: prop.id, patch: { lever } });
}

const nameOfRegion = (r: Region): string => r.name || t(REGION_KEY[r.effect]);

/** Anzeigename eines Ziels, z. B. „Tür 2“. */
export function targetLabel(scene: Scene, { kind, id }: LeverTarget): string {
  if (kind === 'region') {
    const region = scene.regions.find((r) => r.id === id);
    return region ? nameOfRegion(region) : '';
  }
  if (kind === 'door') return t('leverDoor', { n: scene.doors.findIndex((d) => d.id === id) + 1 });
  const n = scene.lights.findIndex((l) => l.id === id);
  return `${t(`lightKind_${scene.lights[n]?.kind ?? 'torch'}`)} ${n + 1}`;
}

/** Stelle des Ziels auf der Karte (für die Verbindungslinie); null = fort. */
export function targetSpot(scene: Scene, { kind, id }: LeverTarget): Point | null {
  if (kind === 'light') return scene.lights.find((l) => l.id === id) ?? null;
  if (kind === 'door') {
    const d = scene.doors.find((x) => x.id === id);
    return d ? { x: (d.x1 + d.x2) / 2, y: (d.y1 + d.y2) / 2 } : null;
  }
  const r = scene.regions.find((x) => x.id === id);
  if (!r) return null;
  const at = (odd: number) => {
    const list = r.points.filter((_, i) => i % 2 === odd);
    return (Math.min(...list) + Math.max(...list)) / 2;
  };
  return { x: at(0), y: at(1) };
}
