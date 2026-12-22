import { CanvasSource, Texture } from 'pixi.js';
import { ANIMATION_MIMES, animationFormat, type AnimationFormat } from '@vtt/shared';
import { assetUrl, withQuery } from '../../lib/api';
import { ambientInterval } from './renderLoop';

/*
 * Bewegte Karten und Figuren: Jede Datei läuft nur einmal, gemeinsam für alle Figuren mit
 * demselben Bild. Bis das erste Bild da ist (oder wenn der Browser es nicht kann), bleibt das
 * Standbild stehen.
 */

/** Dauer eines Einzelbilds ohne eigene Angabe (wie Browser bei GIFs). */
const DEFAULT_FRAME_MS = 100;
const RENDER_EMA = 0.2;
/** Größerer Rückstand (Tab verborgen, erstes Bild) wird nicht aufgeholt, sondern verworfen. */
const MAX_LAG_MS = 1000;
/** So viele Einzelbilder dürfen am Stück übersprungen werden. */
const MAX_SKIP = 10;

const frameMs = (f: VideoFrame) => (f.duration ? f.duration / 1000 : DEFAULT_FRAME_MS);

/** Liefert Bild für Bild; `draw` malt das aktuelle und meldet, ob es neu war. */
interface Player {
  width: number;
  height: number;
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, now: number): boolean;
  setPaused(paused: boolean): void;
  destroy(): void;
}

async function videoPlayer(url: string, signal: AbortSignal): Promise<Player> {
  const v = document.createElement('video');
  v.muted = true;
  v.loop = true;
  v.playsInline = true;
  v.preload = 'auto';
  const stop = () => {
    v.pause();
    v.removeAttribute('src');
    v.load();
  };
  await new Promise<void>((resolve, reject) => {
    v.addEventListener('loadeddata', () => resolve(), { once: true });
    v.addEventListener('error', () => reject(new Error('video')), { once: true });
    signal.addEventListener('abort', () => (stop(), reject(new Error('abort'))), { once: true });
    v.src = url;
  });
  // Autoplay verweigert (Energiesparmodus): das erste Bild bleibt stehen.
  const play = () => void v.play().catch(() => undefined);
  play();
  let shown = -1;
  return {
    width: v.videoWidth,
    height: v.videoHeight,
    draw(ctx, w, h) {
      if (v.readyState < v.HAVE_CURRENT_DATA || v.currentTime === shown) return false;
      shown = v.currentTime;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(v, 0, 0, w, h);
      return true;
    },
    setPaused: (paused) => (paused ? v.pause() : play()),
    destroy: stop,
  };
}

/** Animiertes WebP/GIF über WebCodecs: immer nur ein Bild im Speicher. */
async function imagePlayer(url: string, type: string, signal: AbortSignal): Promise<Player | null> {
  // Fehlt in älteren Browsern und auf Seiten ohne HTTPS (außer localhost).
  if (typeof ImageDecoder === 'undefined' || !(await ImageDecoder.isTypeSupported(type)))
    return null;
  const res = await fetch(url, { credentials: 'same-origin', signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const decoder = new ImageDecoder({ data: await res.arrayBuffer(), type, preferAnimation: true });
  let next: VideoFrame | null = null;
  let closed = false;
  const destroy = () => {
    closed = true;
    next?.close();
    next = null;
    decoder.close();
  };
  try {
    // Beides abwarten: `completed` allein kann vor der Spurliste fertig sein.
    await Promise.all([decoder.tracks.ready, decoder.completed]);
    const frames = decoder.tracks.selectedTrack?.frameCount ?? 1;
    next = (await decoder.decode({ frameIndex: 0 })).image;
    if (signal.aborted) throw new Error('abort');
    let index = 0;
    let due = 0;
    const load = (skipped = 0) => {
      index = (index + 1) % frames;
      decoder.decode({ frameIndex: index }).then(
        ({ image }) => {
          const end = due + frameMs(image);
          if (closed) image.close();
          else if (skipped < MAX_SKIP && end <= performance.now()) {
            // Schon vorbei (wir zeichnen seltener als die Datei Bilder hat): Tempo halten.
            image.close();
            due = end;
            load(skipped + 1);
          } else next = image;
        },
        // Beschädigtes Einzelbild: Bewegung endet, das letzte gute Bild bleibt.
        (err: unknown) => {
          if (!closed) console.warn('Animation angehalten', err);
        },
      );
    };
    return {
      width: next.displayWidth,
      height: next.displayHeight,
      draw(ctx, w, h, now) {
        if (!next || now < due) return false;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(next, 0, 0, w, h);
        due = (now - due > MAX_LAG_MS ? now : due) + frameMs(next);
        next.close();
        next = null;
        if (frames > 1) load();
        return true;
      },
      setPaused: () => undefined, // ohne `draw` steht die Animation ohnehin
      destroy,
    };
  } catch (err) {
    destroy();
    throw err;
  }
}

const openPlayer = (id: string, format: AnimationFormat, signal: AbortSignal) => {
  const url = withQuery(assetUrl(id), new URLSearchParams({ anim: '1' }));
  const type = ANIMATION_MIMES[format];
  return type.startsWith('video/') ? videoPlayer(url, signal) : imagePlayer(url, type, signal);
};

/** Zielgröße der Zeichenfläche: höchstens `maxEdge`, nie vergrößert. */
export function animationSize(w: number, h: number, maxEdge: number): [number, number] {
  const k = Math.min(1, maxEdge / Math.max(w, h, 1));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

class Animation {
  texture: Texture | null = null;
  private player: Player | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private abort = new AbortController();
  private last = 0;
  /** Geglättete Kosten eines Bilds (ms): schwache Geräte bekommen weniger Bilder. */
  private cost = 0;

  constructor(
    id: string,
    format: AnimationFormat,
    readonly maxEdge: number,
  ) {
    openPlayer(id, format, this.abort.signal)
      .then((p) => {
        if (!p) return;
        if (this.abort.signal.aborted) p.destroy();
        else this.start(p);
      })
      .catch((err: unknown) => {
        // Standbild bleibt stehen (z. B. unbekannter Codec).
        if (!this.abort.signal.aborted) console.warn('Animation nicht abspielbar', err);
      });
  }

  private start(p: Player): void {
    this.player = p;
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = animationSize(p.width, p.height, this.maxEdge);
    this.ctx = canvas.getContext('2d');
    if (document.hidden) p.setPaused(true);
  }

  get running(): boolean {
    return this.player !== null;
  }

  tick(now: number, minMs: number): void {
    const { player, ctx } = this;
    if (!player || !ctx || now - this.last < ambientInterval(this.cost, minMs)) return;
    const { canvas } = ctx;
    const begin = performance.now();
    if (!player.draw(ctx, canvas.width, canvas.height, now)) return;
    this.last = now;
    if (this.texture) this.texture.source.update();
    else this.texture = new Texture({ source: new CanvasSource({ resource: canvas }) });
    this.cost += (performance.now() - begin - this.cost) * RENDER_EMA;
  }

  setPaused(paused: boolean): void {
    this.player?.setPaused(paused);
  }

  destroy(): void {
    this.abort.abort();
    this.player?.destroy();
    this.player = null;
    this.texture?.destroy(true);
    this.texture = null;
  }
}

export class AnimationPool {
  private items = new Map<string, Animation>();

  constructor() {
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Verborgener Tab: Videos anhalten, statt unsichtbar weiterzurechnen. */
  private onVisibility = (): void => {
    for (const a of this.items.values()) a.setPaused(document.hidden);
  };

  /** Läuft gerade eine Bewegung (Karte muss regelmäßig neu gezeichnet werden)? */
  get animated(): boolean {
    for (const a of this.items.values()) if (a.running) return true;
    return false;
  }

  /**
   * Ein Bild weiter. `wanted`: Datei-ID → größte Kantenlänge. `show` bekommt die gültigen
   * Texturen, bevor nicht mehr gewünschte freigegeben werden.
   */
  tick(
    wanted: ReadonlyMap<string, number>,
    now: number,
    minMs: number,
    show: (textureOf: (id: string | null) => Texture | null) => void,
  ): void {
    if (wanted.size === 0 && this.items.size === 0) return;
    const stale: Animation[] = [];
    for (const [id, a] of this.items) {
      if (wanted.get(id) === a.maxEdge) continue;
      this.items.delete(id);
      stale.push(a);
    }
    for (const [id, maxEdge] of wanted) {
      const format = animationFormat(id);
      if (!format) continue;
      const a = this.items.get(id) ?? new Animation(id, format, maxEdge);
      this.items.set(id, a);
      a.tick(now, minMs);
    }
    show((id) => (id && this.items.get(id)?.texture) || null);
    for (const a of stale) a.destroy();
  }

  destroy(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const a of this.items.values()) a.destroy();
    this.items.clear();
  }
}
