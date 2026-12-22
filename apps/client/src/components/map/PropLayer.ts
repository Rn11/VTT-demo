import { Container, Sprite, Texture } from 'pixi.js';
import { propImage, type PropBox, type SceneProp } from '@vtt/shared';
import { assetUrl, withQuery } from '../../lib/api';
import { loadTexture } from './textures';

/** Verborgene Objekte sieht nur die SL, deshalb blass. */
const HIDDEN_ALPHA = 0.45;
/** Größte geladene Kantenlänge (Stufe des Servers). */
const MAX_EDGE = '2048';

interface View {
  sprite: Sprite;
  image: string;
  /** Standbild; null = lädt noch oder fehlt. */
  still: Texture | null;
  box: PropBox;
}

/** Zeichnet die Objekte unter den Figuren (Reihenfolge der Liste = Stapel). */
export class PropLayer {
  readonly root = new Container();
  private views = new Map<string, View>();
  private last: readonly SceneProp[] | null = null;

  constructor() {
    this.root.eventMode = 'none';
  }

  /** Gezeigte Dateien (für bewegte Bilder). */
  get images(): Set<string> {
    return new Set([...this.views.values()].map((v) => v.image));
  }

  sync(props: readonly SceneProp[]): void {
    if (props === this.last) return;
    this.last = props;
    const ids = new Set(props.map((p) => p.id));
    for (const [id, v] of this.views) {
      if (ids.has(id)) continue;
      v.sprite.destroy();
      this.views.delete(id);
    }
    props.forEach((p, i) => {
      const view = this.views.get(p.id) ?? this.create(p);
      if (view.image !== propImage(p)) this.load(view, propImage(p));
      view.sprite.alpha = p.visible ? 1 : HIDDEN_ALPHA;
      this.root.addChildAt(view.sprite, Math.min(i, this.root.children.length));
      this.place(view, p);
    });
  }

  private create(p: SceneProp): View {
    const sprite = new Sprite({ anchor: 0.5, visible: false });
    const view: View = { sprite, image: '', still: null, box: p };
    this.views.set(p.id, view);
    this.root.addChild(sprite);
    return view;
  }

  private load(view: View, image: string): void {
    view.image = image;
    const url = withQuery(assetUrl(image), new URLSearchParams({ max: MAX_EDGE }));
    loadTexture(url)
      .then((tex) => {
        if (view.image !== image || view.sprite.destroyed) return;
        view.still = tex;
        this.show(view, tex);
      })
      .catch((err: unknown) => {
        if (view.image === image && !view.sprite.destroyed) {
          view.still = null;
          view.sprite.texture = Texture.EMPTY;
          view.sprite.visible = false;
        }
        console.warn('Objektbild nicht ladbar', err);
      });
  }

  private show(view: View, tex: Texture): void {
    view.sprite.texture = tex;
    view.sprite.visible = true;
    view.sprite.setSize(view.box.w, view.box.h);
  }

  private place(view: View, box: PropBox): void {
    view.box = box;
    view.sprite.position.set(box.x, box.y);
    view.sprite.angle = box.angle;
    view.sprite.setSize(box.w, box.h);
  }

  /** Lage während des Ziehens, noch ohne Server. */
  preview(id: string, box: PropBox): void {
    const view = this.views.get(id);
    if (view) this.place(view, box);
  }

  setAnimated(textureOf: (id: string | null) => Texture | null): void {
    for (const v of this.views.values()) {
      const tex = v.still && (textureOf(v.image) ?? v.still);
      if (tex && v.sprite.texture !== tex) this.show(v, tex);
    }
  }

  clear(): void {
    this.last = null;
    for (const v of this.views.values()) v.sprite.destroy();
    this.views.clear();
  }

  destroy(): void {
    this.clear();
    this.root.destroy();
  }
}
