import { Container, Graphics, Sprite } from 'pixi.js';
import type { Below, BelowToken, Region, Token } from '@vtt/shared';
import { belowUrl } from '../../lib/api';
import { tokenRing } from '../../lib/tokenRing';
import { dropTexture, loadTexture } from './textures';
import { TokenView } from './TokenView';

/** Leicht abgedunkelt: Das Stockwerk liegt tiefer. */
const DEPTH_TINT = 0xb8b8c0;
const TOKEN_ALPHA = 0.85;
/** Schatten der Bodenkante: Breite in Feldern und Deckkraft, von außen nach innen. */
const EDGE_SHADOW = [
  [0.5, 0.18],
  [0.3, 0.22],
  [0.12, 0.35],
] as const;
/** Bild höchstens so oft neu laden (wandernde Lichter unten ändern es laufend). */
const REFRESH_MS = 700;

/** Nur Angezeigtes ist bekannt; der Rest sind Leerwerte für die Zeichnung. */
const asToken = (t: BelowToken, sceneId: string): Token => ({
  ...t,
  sceneId,
  hp: null,
  hpMax: null,
  hpTemp: null,
  hpVisible: false,
  conditions: [],
  locked: true,
  characterId: null,
  light: 0,
  darkvision: 0,
  blindsight: 0,
  tremorsense: 0,
  truesight: 0,
});

/** Stockwerk darunter in den Öffnungen des Bodens: Kartenausschnitt und Figuren (nur Anzeige). */
export class BelowLayer {
  readonly root = new Container();
  private picture = new Container();
  private figures = new Container();
  /** Alles in der Öffnung, an ihrem Rand abgeschnitten. */
  private inside = new Container();
  private edge = new Graphics();
  private hole = new Graphics();
  private views = new Map<string, TokenView>();
  /** Zuletzt angefordertes Bild (vielleicht noch unterwegs) und das gerade gezeigte. */
  private url: string | null = null;
  private shownUrl: string | null = null;
  private wanted: { url: string; below: Below } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private loadedAt = 0;
  private generation = 0;
  private sceneId = '';
  private holeKey = '';

  constructor() {
    this.root.eventMode = 'none';
    this.figures.alpha = TOKEN_ALPHA;
    this.inside.mask = this.hole;
    this.inside.addChild(this.picture, this.figures, this.edge);
    this.root.addChild(this.inside, this.hole);
  }

  sync(
    below: Below | null,
    openings: readonly Region[],
    gridSize: number,
    ownerColor: (playerId: string) => string | null,
    animate: boolean,
  ): void {
    if (!below) return this.clear();
    const first = below.sceneId !== this.sceneId;
    if (first) this.clear();
    this.sceneId = below.sceneId;
    this.syncHole(openings, gridSize);
    this.syncPicture(below);
    this.syncFigures(below, gridSize, ownerColor, animate && !first);
  }

  /** Figuren gleiten lassen; `true`, solange sich etwas bewegt. */
  tick(now: number, dt: number, zoom: number): boolean {
    let busy = false;
    for (const v of this.views.values()) {
      v.setZoom(zoom);
      busy = v.tick(now, dt) || busy;
    }
    return busy;
  }

  private syncHole(openings: readonly Region[], gridSize: number): void {
    const key = `${gridSize}|` + openings.map((r) => r.points.join(',')).join(';');
    if (key === this.holeKey) return;
    this.holeKey = key;
    this.hole.clear();
    this.edge.clear();
    for (const { points } of openings) {
      this.hole.poly(points, true).fill(0xffffff);
      // Strich liegt halb außerhalb und wird dort abgeschnitten: doppelte Breite.
      for (const [cells, alpha] of EDGE_SHADOW)
        this.edge
          .poly(points, true)
          .stroke({ width: 2 * cells * gridSize, color: 0x000000, alpha });
    }
  }

  private syncPicture(below: Below): void {
    if (!below.map) {
      this.dropPicture();
      return;
    }
    const url = belowUrl(below.sceneId, below.map.key);
    this.wanted = { url, below };
    if (url === this.url) return;
    const wait = this.url === null ? 0 : this.loadedAt + REFRESH_MS - performance.now();
    if (wait <= 0) this.load();
    else this.timer ??= setTimeout(() => this.load(), wait);
  }

  private load(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    const { wanted } = this;
    if (!wanted?.below.map || this.root.destroyed || wanted.url === this.url) return;
    const { rect } = wanted.below.map;
    this.url = wanted.url;
    this.loadedAt = performance.now();
    const generation = ++this.generation;
    loadTexture(wanted.url).then(
      (tex) => {
        if (generation !== this.generation || this.root.destroyed) {
          // Überholt: freigeben, außer dasselbe Bild wurde inzwischen neu angefordert.
          if (wanted.url !== this.url && wanted.url !== this.shownUrl) dropTexture(wanted.url);
          return;
        }
        const sprite = new Sprite(tex);
        sprite.tint = DEPTH_TINT;
        sprite.position.set(rect.x, rect.y);
        sprite.setSize(rect.w, rect.h);
        this.picture.removeChildren().forEach((c) => c.destroy());
        this.picture.addChild(sprite);
        if (this.shownUrl && this.shownUrl !== wanted.url) dropTexture(this.shownUrl);
        this.shownUrl = wanted.url;
      },
      () => {
        // Beim nächsten Zeichnen erneut versuchen.
        if (generation === this.generation) this.url = this.shownUrl;
      },
    );
  }

  private syncFigures(
    below: Below,
    gridSize: number,
    ownerColor: (playerId: string) => string | null,
    animate: boolean,
  ): void {
    const seen = new Set<string>();
    for (const t of below.tokens) {
      seen.add(t.id);
      const known = this.views.get(t.id);
      const view = known ?? new TokenView();
      if (!known) {
        this.views.set(t.id, view);
        this.figures.addChild(view.root);
      }
      const owner = t.ownerPlayerId ? ownerColor(t.ownerPlayerId) : null;
      view.update(asToken(t, below.sceneId), gridSize, false, false, tokenRing(t, owner));
      view.moveTo(t.x, t.y, animate && !!known);
    }
    for (const [id, view] of this.views)
      if (!seen.has(id)) {
        view.destroy();
        this.views.delete(id);
      }
  }

  private dropPicture(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.wanted = null;
    this.generation++;
    this.picture.removeChildren().forEach((c) => c.destroy());
    if (this.shownUrl) dropTexture(this.shownUrl);
    this.shownUrl = null;
    this.url = null;
  }

  clear(): void {
    this.sceneId = '';
    this.dropPicture();
    for (const v of this.views.values()) v.destroy();
    this.views.clear();
  }

  destroy(): void {
    this.clear();
    if (!this.root.destroyed) this.root.destroy({ children: true });
  }
}
