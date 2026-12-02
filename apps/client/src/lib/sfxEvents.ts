import type { Combat, Fog, Message, Token } from '@vtt/shared';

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

/** Natürliche 20 oder 1 auf einem W20 (wie die Funken der 3D-Würfel). */
export function critOf(m: Message): 'crit' | 'fumble' | null {
  let result: 'crit' | 'fumble' | null = null;
  for (const term of m.roll?.terms ?? []) {
    if (term.type !== 'dice' || term.sides !== 20) continue;
    for (const r of term.rolls) {
      if (!r.kept) continue;
      if (r.value === 20) return 'crit';
      if (r.value === 1) result = 'fumble';
    }
  }
  return result;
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
