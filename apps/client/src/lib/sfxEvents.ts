import type { Combat, Fog, Message, Token } from '@vtt/shared';
import type { DiceHit } from './dice3d';

/** Alle Geräusche des Spieltischs. Erzeugt in `sfx.ts`, keine Audiodateien nötig. */
export type SfxKind =
  | 'diceHit'
  | 'diceRattle'
  | 'crit'
  | 'fumble'
  | 'turn'
  | 'ping'
  | 'damage'
  | 'heal'
  | 'reveal'
  | 'conceal'
  | 'click';

/** Ausschnitt des Spielzustands, aus dem Geräusche abgeleitet werden. */
export interface SfxView {
  me: unknown;
  messages: readonly Message[];
  combat: Combat;
  tokens: Readonly<Record<string, Token>>;
  scenes: Readonly<Record<string, { fog: Fog }>>;
  ping: { n: number } | null;
}

/** Neu angehängter Würfelwurf, sonst null. */
export function newRoll(prev: SfxView, next: SfxView): Message | null {
  if (next.messages === prev.messages) return null;
  const m = next.messages[next.messages.length - 1];
  const appended =
    prev.messages[prev.messages.length - 1] === next.messages[next.messages.length - 2];
  return m && appended && m.kind === 'roll' ? m : null;
}

function hpSounds(prev: SfxView, next: SfxView): SfxKind[] {
  if (next.tokens === prev.tokens) return [];
  let hurt = false;
  let healed = false;
  for (const [id, tok] of Object.entries(next.tokens)) {
    const before = prev.tokens[id];
    if (!before || before === tok || tok.hp === null || before.hp === null) continue;
    if (tok.hp < before.hp) hurt = true;
    else if (tok.hp > before.hp) healed = true;
  }
  return [...(hurt ? (['damage'] as const) : []), ...(healed ? (['heal'] as const) : [])];
}

function fogSounds(prev: SfxView, next: SfxView): SfxKind[] {
  if (next.scenes === prev.scenes) return [];
  for (const [id, scene] of Object.entries(next.scenes)) {
    const before = prev.scenes[id];
    if (!before || before.fog === scene.fog || !scene.fog.enabled) continue;
    const added = scene.fog.shapes.length - before.fog.shapes.length;
    const last = scene.fog.shapes[scene.fog.shapes.length - 1];
    if (added > 0 && last) return [last.op === 'reveal' ? 'reveal' : 'conceal'];
  }
  return [];
}

/**
 * Geräusche für eine Zustandsänderung (außer Würfeln, die laufen über `newRoll`).
 * Nach einem Neuladen/Wiederverbinden (neues `me`) bleibt es still.
 */
export function sfxFor(prev: SfxView, next: SfxView): SfxKind[] {
  if (next.me !== prev.me || !prev.me) return [];
  const out: SfxKind[] = [];
  const c = next.combat;
  if (
    c.active &&
    c.currentId &&
    (c.currentId !== prev.combat.currentId || c.round !== prev.combat.round)
  )
    out.push('turn');
  if (next.ping && next.ping !== prev.ping) out.push('ping');
  return [...out, ...hpSounds(prev, next), ...fogSounds(prev, next)];
}

/** Höchstens so viele Würfelklacks je Zeitfenster (viele Würfel = sonst Krach). */
const MAX_HITS_PER_WINDOW = 3;
const HIT_WINDOW_S = 0.02;
const MAX_HITS_PER_ROLL = 120;

/** Wählt hörbare Kontakte aus: je Zeitfenster nur die lautesten, insgesamt begrenzt. */
export function thinHits(hits: readonly DiceHit[]): DiceHit[] {
  const kept: DiceHit[] = [];
  let i = 0;
  while (i < hits.length && kept.length < MAX_HITS_PER_ROLL) {
    const start = hits[i]!.at;
    const group: DiceHit[] = [];
    while (i < hits.length && hits[i]!.at - start < HIT_WINDOW_S) group.push(hits[i++]!);
    kept.push(...group.sort((a, b) => b.strength - a.strength).slice(0, MAX_HITS_PER_WINDOW));
  }
  return kept.slice(0, MAX_HITS_PER_ROLL);
}
