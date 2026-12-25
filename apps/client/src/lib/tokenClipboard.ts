import { TOKEN_GROUP_MAX, type PropBox } from '@vtt/shared';
import type { MenuTargets } from './mapMenu';
import { liveThings } from './mapThings';
import { send } from './socket';
import { useGame, shownSceneId } from './store';
import { dragGroup, type GroupMember, type Point } from './tokenGroup';

/** Woran die Kopien einrasten: Figur (Größe in Feldern), Objekt (Lage) oder Licht (frei). */
export type PasteLead = { size: number } | { box: PropBox } | null;

/** Kopiertes (nur dieses Fenster): Verweise und Abstände, die Werte kopiert der Server. */
let copied: {
  from: string;
  lead: PasteLead;
  tokens: GroupMember[];
  props: GroupMember[];
  lights: GroupMember[];
} | null = null;

/** Gibt es etwas einzufügen? */
export const hasCopied = (): boolean => copied !== null;

/** Auswahl der Karte: Figuren (Hauptauswahl zuletzt), Objekte und Lichter der gezeigten Szene. */
export function mapSelection(): MenuTargets {
  const s = useGame.getState();
  const lead = s.selectedTokenId;
  const rest = s.selectedTokenIds.filter((id) => id !== lead);
  return {
    tokens: lead ? [...rest, lead] : rest,
    ...liveThings(s.picks, s.scenes[shownSceneId(s) ?? '']),
  };
}

/** Merken; führt eine Figur (die letzte), stehen Objekte und Lichter relativ zu ihr. */
export function copyToClipboard(targets: MenuTargets): boolean {
  const s = useGame.getState();
  const scene = s.scenes[shownSceneId(s) ?? ''];
  if (!scene) return false;
  const tok = s.tokens[targets.tokens.at(-1) ?? ''];
  const props = scene.props.filter((p) => targets.props.includes(p.id));
  const lights = scene.lights.filter((l) => targets.lights.includes(l.id));
  const [prop, light] = [props.at(-1), lights[0]];
  const lead = tok ?? prop ?? light;
  if (!lead) return false;
  const member = ({ id, x, y }: Point & { id: string }): GroupMember => ({
    id,
    ox: x - lead.x,
    oy: y - lead.y,
  });
  const group = tok ? dragGroup(tok.id, targets.tokens, s.tokens, () => true) : [];
  copied = {
    from: scene.id,
    lead: tok ? { size: tok.size } : prop ? { box: prop } : null,
    tokens: group.slice(0, TOKEN_GROUP_MAX),
    props: props.map(member),
    lights: lights.map(member),
  };
  return true;
}

/** Kopierte Figuren in eine Gruppe ohne Karte setzen: alle an dieselbe Stelle, ohne Objekte und Lichter. */
export function pasteInZone(sceneId: string, at: Point): boolean {
  if (!copied?.tokens.length) return false;
  const tokens = copied.tokens.map(({ id }) => ({ id, ...at }));
  return send({
    type: 'mapGroup.paste',
    sceneId,
    from: copied.from,
    tokens,
    props: [],
    lights: [],
  });
}

/** Kopien einfügen; `place` liefert die (eingerastete) Stelle des Führenden. */
export function pasteCopied(sceneId: string, place: (lead: PasteLead) => Point): boolean {
  if (!copied) return false;
  const at = place(copied.lead);
  const spots = (list: readonly GroupMember[]) =>
    list.map((m) => ({ id: m.id, x: at.x + m.ox, y: at.y + m.oy }));
  const { from, tokens, props, lights } = copied;
  return send({
    type: 'mapGroup.paste',
    sceneId,
    from,
    tokens: spots(tokens),
    props: spots(props),
    lights: spots(lights),
  });
}
