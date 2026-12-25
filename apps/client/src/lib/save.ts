import {
  NO_DAMAGE,
  SAVE_MAX_TARGETS,
  hasD20,
  type QuickRoll,
  type DamageType,
  saveEffectOf,
  type SaveAbility,
  type SaveEffect,
  type SaveTarget,
  type ItemUse,
  type ActionCost,
  type BuffKey,
  type CastLight,
  type CurePick,
  type Token,
} from '@vtt/shared';
import { withMeta } from './metamagic';
import { send } from './socket';
import { actorId } from './rights';
import type { GameState } from './store';
import { t, type TextKey } from '../i18n';

/** Kurzname des Attributs für Anzeige (Textschlüssel). */
export const SAVE_ABILITY_KEY: Record<SaveAbility, TextKey> = {
  str: 'saveStr',
  dex: 'saveDex',
  con: 'saveCon',
  int: 'saveInt',
  wis: 'saveWis',
  cha: 'saveCha',
};

/** Ziele eines Zaubers: ausgewählte Figuren außer dem Wirkenden (Verbündete zählen mit). */
export function saveTargets(s: GameState, caster: string | null): string[] {
  return s.selectedTokenIds
    .filter((id) => {
      const tok = s.tokens[id];
      return !!tok && (caster === null || (tok.id !== caster && tok.characterId !== caster));
    })
    .slice(0, SAVE_MAX_TARGETS);
}

export interface CastOptions extends SaveEffect {
  label: string;
  as: string | null;
  ability: SaveAbility;
  dc: number;
  half: boolean;
  damage?: string;
  damageType?: DamageType;
  targetIds: string[];
  hidden?: boolean;
  /** Verbrauch (Zauberplatz, Ladung) im Bogen des Wirkenden. */
  use?: ItemUse;
  /** Konzentrationszauber: Wirkender konzentriert sich (alter Zauber endet). */
  concentration?: boolean;
  /** Aktionsökonomie (Wirkzeit); fehlt = Aktion. */
  cost?: ActionCost;
  /** Bereitgehaltenen Zauber auslösen (Reaktion, Platz schon verbraucht). */
  readied?: boolean;
  /** Dauerwirkung bei misslungener Rettung (Verderben, Verlangsamen). */
  buff?: BuffKey;
}

/** Zauber wirken: Server würfelt Schaden, Ziele würfeln danach ihre Rettung. */
export function castSpell(o: CastOptions): boolean {
  const damage = o.damage === NO_DAMAGE ? undefined : o.damage || undefined;
  const msg = withMeta({
    type: 'spell.cast' as const,
    label: o.label,
    as: o.as,
    ability: o.ability,
    dc: o.dc,
    half: o.half,
    damage,
    ...(damage && o.damageType ? { damageType: o.damageType } : {}),
    targetIds: o.targetIds,
    hidden: o.hidden,
    use: o.use,
    concentration: o.concentration || undefined,
    cost: o.cost,
    ...(o.readied ? { readied: true } : {}),
    ...(o.buff ? { buff: o.buff } : {}),
    ...saveEffectOf(o),
  });
  return send(msg);
}

export interface BuffOptions {
  label: string;
  as: string;
  buff: BuffKey;
  targetIds: string[];
  hidden?: boolean;
  use?: ItemUse;
  cost?: ActionCost;
}

/** Zauber mit Dauerwirkung ohne Rettungswurf (Segnen, Hast …): Server hängt ihn an die Ziele. */
export function castBuff(o: BuffOptions): boolean {
  return send(withMeta({ type: 'spell.buff' as const, ...o }));
}

/** Genesung: einen Zustand oder eine Stufe Erschöpfung des Ziels beenden. */
export function castCure(
  o: Omit<BuffOptions, 'buff' | 'targetIds'> & { targetId: string; pick: CurePick },
): boolean {
  return send({ type: 'spell.cure', ...o });
}

/** Licht-Zauber: Die Figur leuchtet, bis die Dauer abläuft. */
export function castLight(
  o: Omit<BuffOptions, 'buff' | 'targetIds'> & {
    light: CastLight;
    targetId: string;
  },
): boolean {
  return send({ type: 'spell.light', ...o });
}

/** Schnellwurf mit Rettungswurf (Odem, Feuerball eines Monsters), sonst null. */
export function quickSave(q: QuickRoll | undefined): Required<QuickRoll>['save'] | null {
  return q?.save?.dc && !hasD20(q.expression) ? q.save : null;
}

/** Darf ich für dieses Ziel würfeln? SL immer, Spieler für eigene Figuren. */
export function canRollSave(s: GameState, target: SaveTarget): boolean {
  if (target.outcome !== 'pending') return false;
  if (s.me?.role === 'gm') return true;
  const tok: Token | undefined = s.tokens[target.tokenId];
  const me = actorId(s.me);
  if (!tok || !me) return false;
  if (tok.ownerPlayerId === me) return true;
  const c = tok.characterId ? s.characters[tok.characterId] : undefined;
  return !!c && c.ownerPlayerId === me;
}

/** Offene Ziele ohne Spieler (Monster, NSC): würfelt die SL gesammelt. */
export function npcPending(s: GameState, targets: readonly SaveTarget[]): string[] {
  return targets
    .filter((x) => {
      if (x.outcome !== 'pending') return false;
      const tok = s.tokens[x.tokenId];
      if (!tok || tok.ownerPlayerId) return false;
      const c = tok.characterId ? s.characters[tok.characterId] : undefined;
      return !c?.ownerPlayerId;
    })
    .map((x) => x.tokenId);
}

/** Kurztext zum Zustand bei Misserfolg, z. B. „bei Misserfolg: ‖ gelähmt · 10 Rd. · …“; leer = keiner. */
export function saveEffectText(e: SaveEffect & { daze?: true }, icon = ''): string {
  if (!e.condition) return e.daze ? t('saveOnFail', { cond: t('dazed') }) : '';
  const parts = [t('saveOnFail', { cond: `${icon}${t(`cond_${e.condition}` as TextKey)}` })];
  if (e.rounds) parts.push(t('saveForRounds', { n: e.rounds }));
  if (e.daze) parts.push(t('dazed'));
  if (e.deepen) parts.push(t('saveDeepenShort'));
  if (e.repeat) parts.push(t('saveRepeatShort'));
  if (e.fragile) parts.push(t('saveFragileShort'));
  if (e.shake) parts.push(t('saveShakeShort'));
  return parts.join(' · ');
}

export function rollSaves(messageId: string, tokenIds: string[]): void {
  if (tokenIds.length) send({ type: 'save.roll', messageId, tokenIds });
}
