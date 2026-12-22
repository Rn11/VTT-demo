import { Container, Sprite, type Texture } from 'pixi.js';
import { gridTransfer, type Scene } from '@vtt/shared';
import { assetUrl, withQuery } from '../../lib/api';
import { loadTexture, mapTextureLimit } from './textures';

const GHOST_ALPHA = 0.35;

/** Karte des Stockwerks darunter, durchscheinend über der eigenen (nur SL, zum Ausrichten). */
export class FloorGhost {
  root = new Container();
  private url: string | null = null;
  /** Zähler gegen verspätet geladene Bilder früherer Umschaltungen. */
  private generation = 0;

  constructor() {
    this.root.eventMode = 'none';
    this.root.alpha = GHOST_ALPHA;
  }

  sync(below: Scene | null, scene: Scene | null): void {
    const url = below?.mapAssetId && scene ? this.urlOf(below) : null;
    if (below && scene) {
      // Gleiches Feld über gleichem Feld, auch bei anderem Raster oder Versatz.
      const k = gridTransfer(below, scene);
      this.root.scale.set(k.scale);
      this.root.position.set(k.x, k.y);
    }
    if (url === this.url) return;
    this.url = url;
    const generation = ++this.generation;
    this.root.removeChildren().forEach((c) => c.destroy());
    if (!url || !below) return;
    const { mapWidth, mapHeight } = below;
    const onLoad = (tex: Texture) => {
      if (generation !== this.generation || this.root.destroyed) return;
      const sprite = new Sprite(tex);
      sprite.width = mapWidth;
      sprite.height = mapHeight;
      this.root.addChild(sprite);
    };
    loadTexture(url).then(onLoad, () => {
      // Beim nächsten Zeichnen erneut versuchen.
      if (generation === this.generation) this.url = null;
    });
  }

  private urlOf(s: Scene): string {
    const limit = mapTextureLimit();
    const base = assetUrl(s.mapAssetId!);
    return Math.max(s.mapWidth, s.mapHeight) > limit
      ? withQuery(base, new URLSearchParams({ max: String(limit) }))
      : base;
  }

  destroy(): void {
    this.url = null;
    this.generation++;
    if (!this.root.destroyed) this.root.destroy({ children: true });
  }
}
