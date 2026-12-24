import {
  combatTurnKey,
  type Combat,
  type Door,
  type Drawing,
  type Fog,
  type Message,
  type Token,
} from '@vtt/shared';
import { followsInMob } from './mob';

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
  | 'click'
  | 'door'
  | 'spell'
  | 'alert';

/** Ausschnitt des Spielzustands, aus dem Geräusche abgeleitet werden. */
export interface SfxView {
  me: unknown;
  messages: readonly Message[];
  combat: Combat;
  tokens: Readonly<Record<string, Token>>;
  /** Figuren nach zurückgenommenem Schaden (siehe Store). */
  quietTokens?: Readonly<Record<string, Token>> | null;
  scenes: Readonly<Record<string, { fog: Fog; doors?: readonly Door[] }>>;
  ping: { n: number } | null;
  drawings?: Readonly<Record<string, Pick<Drawing, 'kind'>>>;
}

/** Neu angehängte Nachricht, sonst null. */
export function newMessage(prev: SfxView, next: SfxView): Message | null {
  if (next.messages === prev.messages) return null;
  const m = next.messages[next.messages.length - 1];
  const appended =
    prev.messages[prev.messages.length - 1] === next.messages[next.messages.length - 2];
  return m && appended ? m : null;
}

/** Neu angehängter Würfelwurf, sonst null. */
export function newRoll(prev: SfxView, next: SfxView): Message | null {
  const m = newMessage(prev, next);
  return m?.kind === 'roll' && !followsInMob(next.messages, m) ? m : null;
}

function hpSounds(prev: SfxView, next: SfxView): SfxKind[] {
  if (next.tokens === prev.tokens || next.quietTokens === next.tokens) return [];
  let hurt = false;
  let healed = false;
  for (const [id, tok] of Object.entries(next.tokens)) {
    const before = prev.tokens[id];
    if (!before || before === tok || tok.hp === null || before.hp === null) continue;
    // Neues Maximum (Gestalt gewechselt) ist weder Schaden noch Heilung.
    if (tok.hpMax !== before.hpMax) continue;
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

/** Neue Zauber-Schablone (Kegel oder Explosion) gewirkt. */
function spellSounds(prev: SfxView, next: SfxView): SfxKind[] {
  const before = prev.drawings;
  const now = next.drawings;
  if (!before || !now || before === now) return [];
  const cast = Object.entries(now).some(
    ([id, d]) => !before[id] && (d.kind === 'cone' || d.kind === 'burst'),
  );
  return cast ? ['spell'] : [];
}

/** Eine Tür ging auf oder zu (gleiche ID, anderer Zustand). */
function doorSounds(prev: SfxView, next: SfxView): SfxKind[] {
  if (next.scenes === prev.scenes) return [];
  for (const [id, scene] of Object.entries(next.scenes)) {
    const before = prev.scenes[id]?.doors;
    if (!before || !scene.doors || before === scene.doors) continue;
    const was = new Map(before.map((d) => [d.id, d.open]));
    if (scene.doors.some((d) => was.has(d.id) && was.get(d.id) !== d.open)) return ['door'];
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
    // Wechsel innerhalb einer Gruppe ist kein neuer Zug; ein aufgedeckter Zug schon.
    (!prev.combat.currentId || combatTurnKey(c) !== combatTurnKey(prev.combat))
  )
    out.push('turn');
  if (next.ping && next.ping !== prev.ping) out.push('ping');
  return [
    ...out,
    ...hpSounds(prev, next),
    ...fogSounds(prev, next),
    ...doorSounds(prev, next),
    ...spellSounds(prev, next),
  ];
}
