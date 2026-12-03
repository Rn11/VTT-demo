import { DRAWING_MAX_POINTS, type Drawing } from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame, type DrawTool, type GameState, type MapTool } from '../../lib/store';
import { t } from '../../i18n';
import { DrawingLayer, distanceTo, drawShape } from './DrawingLayer';
import { isTemplateKind, pointInsideTemplate, type TemplateKind } from './templates';

/** Mindestabstand zwischen zwei Freihandpunkten (Kartenpixel). */
const FREE_STEP = 3;
/** Fangradius des Radierers in Bildschirmpixeln. */
const ERASE_RADIUS = 10;

export const isDrawTool = (tool: MapTool): tool is DrawTool | 'draw-erase' =>
  tool.startsWith('draw-');

const KIND = {
  'draw-free': 'free',
  'draw-line': 'line',
  'draw-rect': 'rect',
  'draw-circle': 'circle',
  'draw-cone': 'cone',
  'draw-burst': 'burst',
  'draw-text': 'text',
} as const;

/** Zeichnen, Text setzen und Radieren auf der Karte. */
export class DrawController {
  readonly layer = new DrawingLayer();
  private stroke: { tool: Exclude<DrawTool, 'draw-text'>; points: number[] } | null = null;
  private sceneId: string | null = null;

  sync(s: GameState, sceneId: string): void {
    this.sceneId = sceneId;
    const list = Object.values(s.drawings).filter((d) => d.sceneId === sceneId);
    this.layer.sync(list, s.me?.role === 'gm');
    if (!isDrawTool(s.mapTool)) this.cancel();
  }

  clear(): void {
    this.sceneId = null;
    this.cancel();
    this.layer.clear();
  }

  /** Startet eine Zeichnung; liefert true, wenn das Ereignis verbraucht wurde. */
  down(tool: MapTool, x: number, y: number, zoom: number): boolean {
    if (!isDrawTool(tool) || !this.sceneId) return false;
    if (tool === 'draw-erase') this.erase(x, y, zoom);
    else if (tool === 'draw-text') this.placeText(x, y);
    else this.stroke = { tool, points: [Math.round(x), Math.round(y)] };
    return true;
  }

  move(x: number, y: number): void {
    const s = this.stroke;
    if (!s) return;
    const p = s.points;
    if (s.tool === 'draw-free') {
      const n = p.length;
      const far = Math.hypot(p[n - 2]! - x, p[n - 1]! - y) >= FREE_STEP;
      if (far && n < DRAWING_MAX_POINTS * 2) p.push(Math.round(x), Math.round(y));
    } else {
      s.points = [p[0]!, p[1]!, Math.round(x), Math.round(y)];
    }
    const { color, width } = useGame.getState().drawStyle;
    this.layer.preview.clear();
    drawShape(this.layer.preview, KIND[s.tool], s.points, color, width);
  }

  /** Laufende Schablone (Kegel/Explosion) als Start + Ende, für die Größenanzeige. */
  templateLine(): [number, number, number, number] | null {
    const s = this.stroke;
    if (!s || (s.tool !== 'draw-cone' && s.tool !== 'draw-burst') || s.points.length < 4)
      return null;
    const [a, b, c, d] = s.points as [number, number, number, number];
    return [a, b, c, d];
  }

  up(): void {
    const s = this.stroke;
    this.cancel();
    if (!s || !this.sceneId || s.points.length < 4) return;
    const kind = KIND[s.tool];
    this.create(kind, s.points, '');
    if (isTemplateKind(kind)) this.selectInside(kind, s.points);
  }

  /** Figuren in einer neuen Zauberfläche auswählen: Ziele für Zauber mit Rettungswurf. */
  private selectInside(kind: TemplateKind, points: readonly number[]): void {
    const st = useGame.getState();
    const ids = Object.values(st.tokens)
      .filter(
        (tok) => tok.sceneId === this.sceneId && pointInsideTemplate(kind, points, tok.x, tok.y),
      )
      .map((tok) => tok.id);
    if (ids.length) st.selectTokens(ids);
  }

  cancel(): void {
    this.stroke = null;
    this.layer.preview.clear();
  }

  private create(kind: Drawing['kind'], points: number[], text: string): void {
    const st = useGame.getState();
    const isGm = st.me?.role === 'gm';
    const { color, width, gmOnly } = st.drawStyle;
    send({
      type: 'drawing.create',
      sceneId: this.sceneId!,
      kind,
      points,
      color,
      width,
      text,
      gmOnly: isGm && gmOnly,
    });
  }

  private placeText(x: number, y: number): void {
    const text = window.prompt(t('drawTextPrompt'))?.trim().slice(0, 200);
    if (text) this.create('text', [Math.round(x), Math.round(y)], text);
  }

  /** Löscht die nächstgelegene eigene Zeichnung (SL: jede). */
  private erase(x: number, y: number, zoom: number): void {
    const st = useGame.getState();
    const me = st.me?.role === 'gm' ? 'gm' : st.me?.playerId;
    let best: Drawing | null = null;
    let bestDist = ERASE_RADIUS / zoom;
    for (const d of Object.values(st.drawings)) {
      if (d.sceneId !== this.sceneId || (me !== 'gm' && d.authorId !== me)) continue;
      const dist = distanceTo(d, x, y) - d.width / 2;
      if (dist <= bestDist) {
        best = d;
        bestDist = dist;
      }
    }
    if (best) send({ type: 'drawing.delete', id: best.id });
  }

  destroy(): void {
    this.layer.destroy();
  }
}
