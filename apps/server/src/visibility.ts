import type { Adventure, Combat, EntityKind, EntityMap, Fog, Message, Snapshot } from '@vtt/shared';
import { audioForPlayer, isRevealed } from '@vtt/shared';
import type { AdventureData } from './repo';
import { toAdventure } from './repo';

/**
 * Wer schaut zu? Der Spielleiter sieht alles, Spieler nur das Freigegebene.
 * Alles, was hier `null` liefert, verlässt den Server nicht in Richtung dieses Betrachters.
 */
export type Viewer =
  { role: 'gm'; gmId: string; name: string } | { role: 'player'; playerId: string; name: string };

export interface VisibilityContext {
  activeSceneId: string | null;
  /** Nebel der aktiven Szene (null = keine aktive Szene). */
  activeFog: Fog | null;
}

export function visibleEntity<K extends EntityKind>(
  viewer: Viewer,
  kind: K,
  item: EntityMap[K],
  ctx: VisibilityContext,
): EntityMap[K] | null {
  if (viewer.role === 'gm') return item;
  switch (kind) {
    case 'adventure': {
      const { inviteToken: _hidden, ...rest } = item as Adventure;
      return rest as EntityMap[K];
    }
    case 'player':
      return item;
    case 'scene':
      return (item as EntityMap['scene']).id === ctx.activeSceneId ? item : null;
    case 'token': {
      const t = item as EntityMap['token'];
      if (t.hidden || t.sceneId !== ctx.activeSceneId) return null;
      // Eigene Figuren bleiben sichtbar, fremde nur außerhalb des Nebels.
      const own = t.ownerPlayerId === viewer.playerId;
      if (!own && ctx.activeFog && !isRevealed(ctx.activeFog, t.x, t.y)) return null;
      // Lebenspunkte nur für eigene oder freigegebene Figuren.
      // Bogen-Verknüpfung ist SL-Sache (verrät sonst NSC-IDs).
      const shown = { ...t, characterId: null };
      return (
        own || t.hpVisible ? shown : { ...shown, hp: null, hpMax: null, hpTemp: null }
      ) as EntityMap[K];
    }
    case 'handout': {
      const h = item as EntityMap['handout'];
      const visible =
        h.visibility === 'all' ||
        (h.visibility === 'some' && h.playerIds.includes(viewer.playerId));
      return visible ? ({ ...h, playerIds: [] } as unknown as EntityMap[K]) : null;
    }
    case 'note':
      return null;
    case 'character':
      return (item as EntityMap['character']).ownerPlayerId ? item : null;
    case 'asset':
      return null;
    case 'rollTable':
      return null;
    case 'clock':
      return (item as EntityMap['clock']).visible ? item : null;
    case 'deck':
      return (item as EntityMap['deck']).visible ? item : null;
    case 'journal':
      // Gemeinsames Tagebuch: alle am Tisch lesen mit (enthält keine SL-Geheimnisse).
      return item;
    case 'compendium': {
      // Monster bleiben SL-Sache; Gegenstände/Zauber sehen alle (für ihre Bögen).
      const e = item as EntityMap['compendium'];
      return e.kind === 'monster'
        ? null
        : ({ ...e, monster: null, creature: null, assetId: null } as EntityMap[K]);
    }
    case 'drawing': {
      // SL-Zeichnungen bleiben geheim; sonst nur auf der aktiven Szene.
      const d = item as EntityMap['drawing'];
      return !d.gmOnly && d.sceneId === ctx.activeSceneId ? item : null;
    }
    default:
      return null;
  }
}

export function visibleMessage(viewer: Viewer, m: Message): Message | null {
  if (viewer.role === 'gm') return m;
  if (m.authorId !== viewer.playerId) {
    if (m.hidden) return null;
    // Geflüstertes nur für Empfänger (und Spielleitung).
    if (m.whisperTo && !m.whisperTo.includes(viewer.playerId)) return null;
  }
  // Angriffe: RK bleibt SL-Wissen, unsichtbare Ziele fallen weg.
  if (m.attack) {
    const targets = m.attack.targets.filter((x) => !x.secret).map((x) => ({ ...x, ac: null }));
    // Schaden nur zeigen, wenn ein sichtbares Ziel getroffen wurde (verrät sonst verdeckte Treffer).
    const damage = targets.some((x) => x.outcome !== 'miss') ? m.attack.damage : null;
    return { ...m, attack: { ...m.attack, targets, damage } };
  }
  // Rettungswürfe: verdeckte Ziele fallen weg, Würfe der SL zeigen nur das Ergebnis.
  if (m.save) {
    const targets = m.save.targets
      .filter((x) => !x.secret)
      .map((x) => (x.byGm ? { ...x, roll: null } : x));
    return { ...m, save: { ...m.save, targets } };
  }
  return m;
}

/** Verdeckte Kampfteilnehmer (und wer von ihnen am Zug ist) bleiben beim Spielleiter. */
export function visibleCombat(viewer: Viewer, combat: Combat): Combat {
  if (viewer.role === 'gm') return combat;
  const combatants = combat.combatants.filter((c) => !c.hidden);
  const currentId = combatants.some((c) => c.id === combat.currentId) ? combat.currentId : null;
  return { ...combat, currentId, combatants };
}

function filterList<K extends EntityKind>(
  viewer: Viewer,
  kind: K,
  items: EntityMap[K][],
  ctx: VisibilityContext,
): EntityMap[K][] {
  const out: EntityMap[K][] = [];
  for (const item of items) {
    const v = visibleEntity(viewer, kind, item, ctx);
    if (v) out.push(v);
  }
  return out;
}

export function buildSnapshot(
  data: AdventureData,
  viewer: Viewer,
  online: string[],
  now: number,
): Snapshot {
  const activeSceneId = data.adventure.activeSceneId;
  const ctx: VisibilityContext = {
    activeSceneId,
    activeFog: data.scenes.find((s) => s.id === activeSceneId)?.fog ?? null,
  };
  const adventure = visibleEntity(viewer, 'adventure', toAdventure(data.adventure), ctx)!;
  return {
    adventure,
    me:
      viewer.role === 'gm'
        ? { role: 'gm', playerId: null, name: viewer.name }
        : { role: 'player', playerId: viewer.playerId, name: viewer.name },
    players: filterList(viewer, 'player', data.players, ctx),
    scenes: filterList(viewer, 'scene', data.scenes, ctx),
    tokens: filterList(viewer, 'token', data.tokens, ctx),
    handouts: filterList(viewer, 'handout', data.handouts, ctx),
    notes: filterList(viewer, 'note', data.notes, ctx),
    characters: filterList(viewer, 'character', data.characters, ctx),
    assets: filterList(viewer, 'asset', data.assets, ctx),
    rollTables: filterList(viewer, 'rollTable', data.rollTables, ctx),
    drawings: filterList(viewer, 'drawing', data.drawings, ctx),
    clocks: filterList(viewer, 'clock', data.clocks, ctx),
    decks: filterList(viewer, 'deck', data.decks, ctx),
    journal: filterList(viewer, 'journal', data.journal, ctx),
    compendium: filterList(viewer, 'compendium', data.compendium, ctx),
    messages: data.messages
      .map((m) => visibleMessage(viewer, m))
      .filter((m): m is Message => m !== null),
    audio: viewer.role === 'gm' ? data.adventure.audio : audioForPlayer(data.adventure.audio),
    combat: visibleCombat(viewer, data.adventure.combat),
    online,
    serverTime: now,
  };
}
