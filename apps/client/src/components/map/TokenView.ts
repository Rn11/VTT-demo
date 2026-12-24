import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { BUFFS, type Health, type Token } from '@vtt/shared';
import { assetUrl } from '../../lib/api';
import { CONDITION_ICONS } from './conditions';
import { ConditionAura } from './ConditionAura';
import { FALLEN_TINT, FallenMark, isFallen } from './FallenMark';
import { loadTexture } from './textures';
import { approach, easeOut, easeOutBack } from '../../lib/easing';
import { easeInOut, pointAlong, routeDuration, routeLength, type Point } from '../../lib/route';
import { LABEL_MAX_CELLS, MIN_NAME_LETTERS, fitName, labelBoost } from './nameTag';
import { textScale, useContrast, usePatterns } from '../../lib/readability';
import type { Ring } from '../../lib/tokenRing';
import { badgeSpots, visibleBadges } from './tokenArt';
import { drawFrame, drawHpArc, drawShade, drawShadow, rimWidth } from './tokenFrame';

const FONT = 'Inter Variable, system-ui, sans-serif';
const TITLE_FONT = "'Barlow Semi Condensed', 'Arial Narrow', system-ui, sans-serif";
const GOLD = '#ebcf86';
/** Höchste Textauflösung beim Hineinzoomen (Schärfe vs. Speicher). */
const MAX_TEXT_RESOLUTION = 4;
/** Plakettenschrift schärfer rendern, damit sie beim Hineinzoomen nicht verschwimmt. */
const BADGE_RESOLUTION = 3;

/** Dauer der Effekte (ms). */
const FX = { flash: 450, float: 1200, pop: 320, badge: 420 } as const;
/** Ein Atemzug des Zug-Rings (ms): langsam und fortlaufend, solange die Figur am Zug ist. */
const TURN_PERIOD = 3200;
/** Zeitkonstante beim Gleiten zu einer neuen Position (ms). */
const GLIDE_TAU = 70;

/** Wie sich eine Figur bei diesem Update verhalten soll. */
export interface TokenFx {
  /** Figur ist gerade am Zug (Initiative). */
  onTurn: boolean;
  /** Änderungen animieren (aus bei „Bewegung reduzieren“ und beim ersten Laden). */
  animate: boolean;
  /** Schaden/Heilung zurückgenommen: TP ohne Aufblitzen ändern. */
  quiet?: boolean;
  /** Dauerhafte Bewegung erlaubt (aus bei „Weniger Bewegung“). */
  motion: boolean;
  /** Text über der Figur: Höhe („▲ 9 m“) und Restzeit des Lichts („🔥 45 min“); leer/fehlt = keiner. */
  height?: string;
  /** Erschöpfungsstufe aus dem verknüpften Bogen (0/fehlt = keine). */
  exhaustion?: number;
}

/** Plakette der Erschöpfung: Stufe als Ziffer (Präfix unterscheidet sie von Zustands-Symbolen). */
const EXHAUSTION_BADGE = '#';
const EXHAUSTION_FILL = '#f0a35e';

/** Anfangsbuchstaben für Figuren ohne Bild („Lauerndes Ungeheuer“ → „LU“). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const letters =
    words.length === 1 ? [...words[0]!].slice(0, 2) : words.slice(0, 2).map((w) => [...w][0]!);
  return letters.join('').toUpperCase();
}

/** Hellt eine #rrggbb-Farbe auf (amount > 0) oder dunkelt sie ab (< 0). */
function tint(hex: string, amount: number): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => {
    const v = (n >> shift) & 255;
    return Math.round(amount > 0 ? v + (255 - v) * amount : v * (1 + amount));
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Füllstand des LP-Bogens, wenn Spieler nur den Zustand kennen. */
const HEALTH_SHARE: Record<Health, number> = { unhurt: 1, hurt: 0.7, bad: 0.25, down: 0 };

/** Spielfigur auf der Karte: Schatten, Rahmen, Bild oder Initialen, Namensschild, LP und Zustände. */
export class TokenView {
  root = new Container();
  private shadow = new Graphics();
  private body = new Graphics();
  private frame = new Graphics();
  private mask = new Graphics();
  /** Innenschatten und Glanz über dem Bild. */
  private shade = new Graphics();
  private sprite: Sprite | null = null;
  /** Geladenes Standbild; `setAnimated` tauscht es gegen das laufende Bild. */
  private still: Texture | null = null;
  private inner = 0;
  private letters = new Text({
    text: '',
    style: {
      fontFamily: TITLE_FONT,
      fontWeight: '700',
      fill: '#f6e7c1',
      letterSpacing: 1,
      dropShadow: { color: '#000000', alpha: 0.6, blur: 2, distance: 1.5, angle: Math.PI / 2 },
    },
  });
  private plate = new Graphics();
  /** Schild + Name; wird gegen den Zoom skaliert. */
  private nameTag = new Container();
  private zoom = 1;
  /** Voller Name und zuletzt angewandte Vergrößerung (Kürzung hängt von beiden ab). */
  private fullName = '';
  private tagFit = { boost: 0, name: '', r: 0, grid: 0, full: false, contrast: false };
  /** Voller Name statt gekürzt: Figur ausgewählt, am Zug oder unter dem Mauszeiger. */
  private highlighted = false;
  private hovered = false;
  private label = new Text({
    text: '',
    style: { fontFamily: TITLE_FONT, fontWeight: '600', fill: '#f5e6c4', letterSpacing: 0.4 },
  });
  /** Höhenangabe über der Figur; Schatten rückt ab, wenn sie in der Luft ist. */
  private heightText = new Text({
    text: '',
    style: {
      fontFamily: FONT,
      fontWeight: '700',
      fill: '#d9ecff',
      stroke: { color: '#0b0f14', width: 4 },
    },
    resolution: BADGE_RESOLUTION,
  });
  private assetId: string | null = null;
  private hpBar = new Graphics();
  /** Zustands-Plaketten rund um den Rand. */
  private badges = new Container();
  private badgeKey = '';

  /** Effekte: Treffer-Blitz, Zug-Ring, schwebende Zahlen. */
  private flash = new Graphics();
  private halo = new Graphics();
  /** Zustands-Auren (Schein unten, Teilchen oben). */
  private aura = new ConditionAura();
  /** Gefallen: Schnitte und dunkles Bild. */
  private fallen = new FallenMark();
  private dimmed = false;
  private floaters: { text: Text; start: number; y: number }[] = [];
  private lastHp: number | null | undefined = undefined;
  private lastHpMax: number | null | undefined = undefined;
  private onTurn = false;
  private conditions: readonly string[] = [];
  private target: { x: number; y: number } | null = null;
  /** Abgleiten entlang eines Bewegungspfads (Wegpunkte). */
  private route: { points: Point[]; start: number; ms: number } | null = null;
  private started = { flash: -Infinity, pop: -Infinity, badge: -Infinity };
  private motion = false;
  private radius = 0;
  private grid = 0;

  constructor() {
    this.letters.anchor.set(0.5);
    this.label.anchor.set(0.5, 0);
    this.heightText.anchor.set(0.5, 1);
    this.nameTag.addChild(this.plate, this.label);
    this.flash.visible = false;
    this.halo.visible = false;
    this.root.addChild(
      this.aura.back,
      this.halo,
      this.shadow,
      this.body,
      this.letters,
      this.mask,
      this.shade,
      this.frame,
      this.fallen.g,
      this.aura.front,
      this.nameTag,
      this.hpBar,
      this.badges,
      this.heightText,
      this.flash,
    );
    this.root.eventMode = 'static';
    this.root.on('pointerover', () => this.setHovered(true));
    this.root.on('pointerout', () => this.setHovered(false));
  }

  private setHovered(on: boolean): void {
    if (this.hovered === on) return;
    this.hovered = on;
    this.applyZoom();
  }

  update(
    tok: Token,
    grid: number,
    selected: boolean,
    draggable: boolean,
    ring: Ring,
    fx: TokenFx = { onTurn: false, animate: false, motion: false },
  ): void {
    const r = (tok.size * grid) / 2;
    this.radius = r;
    this.grid = grid;
    const rim = rimWidth(r);
    const inner = r - rim;

    drawShadow(this.shadow, r);
    this.drawBody(tok.color, inner);
    this.mask.clear().circle(0, 0, inner).fill('#ffffff');
    drawShade(this.shade, inner);
    drawFrame(this.frame, r, rim, ring, selected, usePatterns.getState().on);
    this.highlighted = selected;

    this.letters.text = initials(tok.name);
    this.letters.style.fontSize = Math.max(
      10,
      inner * (this.letters.text.length > 1 ? 0.82 : 1.05),
    );
    this.letters.y = inner * 0.03;

    this.drawLabel(tok.name, r, grid);
    this.drawExtras(tok, r, rim, grid, fx.exhaustion ?? 0);
    this.drawHeight(fx.height ?? '', r, grid);
    this.updateFx(tok, r, rim, ring, fx);
    // Unsichtbar: nur schemenhaft (wer sie sieht, soll es merken).
    this.root.alpha = tok.hidden ? 0.5 : tok.conditions.includes('invisible') ? 0.6 : 1;
    this.root.cursor = draggable ? 'grab' : 'default';
    this.root.hitArea = { contains: (x: number, y: number) => x * x + y * y <= r * r };
    this.syncImage(tok.assetId, inner);
  }

  private drawHeight(text: string, r: number, grid: number): void {
    this.heightText.visible = text !== '';
    this.heightText.text = text;
    this.heightText.style.fontSize = Math.max(11, Math.min(18, grid * 0.22));
    this.heightText.position.set(0, -r * 0.92);
    const lift = text.startsWith('▲') ? r * 0.22 : 0;
    this.shadow.position.set(lift, lift);
  }

  /** Grundfläche ohne Bild: Farbverlauf aus versetzten Kreisen, feiner Zierring. */
  private drawBody(color: string, inner: number): void {
    const g = this.body.clear().circle(0, 0, inner).fill(tint(color, -0.55));
    for (const [k, amount] of [
      [0.94, -0.42],
      [0.84, -0.28],
      [0.7, -0.14],
      [0.52, -0.02],
      [0.32, 0.08],
    ] as const)
      g.circle(-inner * (1 - k) * 0.35, -inner * (1 - k) * 0.5, inner * k).fill(
        tint(color, amount),
      );
    g.circle(0, 0, inner * 0.8).stroke({
      width: Math.max(0.75, inner * 0.025),
      color: GOLD,
      alpha: 0.35,
    });
  }

  private updateFx(tok: Token, r: number, rim: number, ring: Ring, fx: TokenFx): void {
    const now = performance.now();
    const prevHp = this.lastHp;
    // Neues Maximum (Gestalt gewechselt, Stufenaufstieg) ist weder Schaden noch Heilung.
    const sameMax = this.lastHpMax === tok.hpMax;
    this.lastHp = tok.hp;
    this.lastHpMax = tok.hpMax;
    const flash = fx.animate && !fx.quiet && sameMax;
    if (flash && typeof prevHp === 'number' && tok.hp !== null && tok.hp !== prevHp)
      this.hpChanged(tok.hp - prevHp, r, now);
    // Neuer Zustand: Symbole kurz aufploppen lassen.
    const added = tok.conditions.some((c) => !this.conditions.includes(c));
    if (fx.animate && added) this.started.badge = now;
    this.conditions = tok.conditions;
    this.aura.set(tok.conditions, r, fx.motion);
    const fallen = isFallen(tok);
    this.fallen.set(fallen, r, fx.animate, now);
    this.dimmed = fallen;
    this.applyDim();
    this.onTurn = fx.onTurn;
    this.motion = fx.motion;
    this.halo.visible = fx.onTurn;
    if (!fx.motion) {
      this.halo.alpha = 0.7;
      this.halo.scale.set(1);
    }
    this.halo
      .clear()
      .circle(0, 0, r + rim * 1.4)
      .stroke({ width: Math.max(1.5, rim * 0.7), color: GOLD });
    // Innen eine schmale Linie in Besitzer-/Haltungsfarbe: pulst mit.
    if (ring.strong)
      this.halo
        .circle(0, 0, r + rim * 0.85)
        .stroke({ width: Math.max(1, rim * 0.35), color: ring.color });
    this.flash.clear().circle(0, 0, r).fill('#ffffff');
  }

  /** Treffer (rot) oder Heilung (grün): Blitz und aufsteigende Zahl. */
  private hpChanged(delta: number, r: number, now: number): void {
    const hurt = delta < 0;
    this.flash.tint = hurt ? 0xff3b2f : 0x6dff8a;
    this.started.flash = now;
    const text = new Text({
      text: hurt ? `−${-delta}` : `+${delta}`,
      style: {
        fontFamily: FONT,
        fontWeight: '800',
        fontSize: Math.max(16, Math.min(32, this.grid * 0.4)),
        fill: hurt ? '#ff6a5c' : '#7dff9a',
        stroke: { color: '#000000', width: 4 },
      },
    });
    text.anchor.set(0.5, 1);
    // Mehrere Zahlen kurz hintereinander nicht übereinander legen.
    const y = -r * 0.85 - this.floaters.length * text.height * 0.8;
    text.position.set(0, y);
    this.root.addChild(text);
    this.floaters.push({ text, start: now, y });
  }

  /** Neu auf der Karte: kurz aufploppen. */
  appear(): void {
    this.started.pop = performance.now();
    this.root.scale.set(0.01);
  }

  /** Zur Position gleiten (animiert) oder springen. */
  moveTo(x: number, y: number, animate: boolean): void {
    const end = this.route?.points.at(-1);
    if (end && end.x === x && end.y === y) return; // gleitet schon dorthin
    this.route = null;
    if (!animate || (this.root.x === x && this.root.y === y)) {
      this.target = null;
      this.root.position.set(x, y);
      return;
    }
    this.target = { x, y };
  }

  /** Pfad abgleiten (Start bis Ziel); ohne Animation direkt ans Ziel. */
  moveAlong(points: readonly Point[], animate: boolean, gridSize: number): void {
    const end = points.at(-1);
    if (!end) return;
    this.target = null;
    if (!animate || points.length < 2) {
      this.route = null;
      this.root.position.set(end.x, end.y);
      return;
    }
    const ms = routeDuration(routeLength(points), gridSize);
    this.route = { points: [...points], start: performance.now(), ms };
    this.root.position.set(points[0]!.x, points[0]!.y);
  }

  /** Gleitet die Figur gerade zu einem neuen Ort? */
  get gliding(): boolean {
    return this.target !== null || this.route !== null;
  }

  /** Laufendes Gleiten abbrechen (z. B. beim Ziehen). */
  stopGlide(): void {
    this.target = null;
    this.route = null;
  }

  /** Ein Animationsschritt. Liefert true, solange noch etwas läuft. */
  tick(now: number, dt: number): boolean {
    let busy = false;
    if (this.route) {
      const t = Math.min(1, (now - this.route.start) / this.route.ms);
      const p = pointAlong(this.route.points, easeInOut(t));
      this.root.position.set(p.x, p.y);
      if (t >= 1) this.route = null;
      else busy = true;
    } else if (this.target) {
      const { x, y } = this.target;
      const nx = approach(this.root.x, x, dt, GLIDE_TAU);
      const ny = approach(this.root.y, y, dt, GLIDE_TAU);
      if (Math.hypot(x - nx, y - ny) < 0.5) {
        this.root.position.set(x, y);
        this.target = null;
      } else {
        this.root.position.set(nx, ny);
        busy = true;
      }
    }
    busy = this.tickFlash(now) || busy;
    busy = this.tickFloaters(now) || busy;
    busy = this.tickScale(now) || busy;
    busy = this.tickHalo(now) || busy;
    busy = this.fallen.tick(now) || busy;
    this.aura.tick(now);
    return busy;
  }

  private tickFlash(now: number): boolean {
    const t = (now - this.started.flash) / FX.flash;
    this.flash.visible = t < 1;
    if (t >= 1) return false;
    this.flash.alpha = 0.7 * (1 - t) * (1 - t);
    this.flash.scale.set(1 + 0.15 * easeOut(t));
    return true;
  }

  private tickFloaters(now: number): boolean {
    if (this.floaters.length === 0) return false;
    const rise = Math.max(32, this.radius * 1.3);
    this.floaters = this.floaters.filter((f) => {
      const t = (now - f.start) / FX.float;
      if (t >= 1) {
        f.text.destroy();
        return false;
      }
      f.text.y = f.y - rise * easeOut(t);
      f.text.alpha = t < 0.6 ? 1 : (1 - t) / 0.4;
      f.text.scale.set(
        t < 0.15 ? 0.6 + (0.4 * t) / 0.15 + 0.25 * Math.sin((t / 0.15) * Math.PI) : 1,
      );
      return true;
    });
    return true;
  }

  private tickScale(now: number): boolean {
    const tp = (now - this.started.pop) / FX.pop;
    const tb = (now - this.started.badge) / FX.badge;
    this.root.scale.set(tp < 1 ? Math.max(0.01, easeOutBack(tp)) : 1);
    const badgeScale = tb < 1 ? 1 + 0.6 * Math.sin(tb * Math.PI) * (1 - tb) : 1;
    for (const b of this.badges.children) b.scale.set(badgeScale);
    return tp < 1 || tb < 1;
  }

  private tickHalo(now: number): boolean {
    if (!(this.onTurn && this.motion)) return false;
    // Sanftes Ein- und Ausatmen; nie ganz unsichtbar, damit klar bleibt, wer dran ist.
    const wave = 0.5 - 0.5 * Math.cos((now / TURN_PERIOD) * Math.PI * 2);
    this.halo.alpha = 0.25 + 0.6 * wave;
    this.halo.scale.set(1 + 0.07 * wave);
    // Niedrige Bildrate genügt: zählt als Daueranimation, nicht als „beschäftigt“.
    return false;
  }

  /** Läuft eine Daueranimation (Zug-Ring, Zustands-Aura)? Niedrige Bildrate genügt. */
  get pulsing(): boolean {
    return (this.onTurn && this.motion) || this.aura.animated;
  }

  /** Namensschild: dunkle Plakette mit Goldkanten, als Band über dem unteren Rand der Figur. */
  private drawLabel(name: string, r: number, grid: number): void {
    this.fullName = name;
    this.label.style.fontSize = Math.max(11, Math.min(16, grid * 0.2));
    this.label.position.set(0, 1);
    this.applyZoom();
  }

  /** Plakette zeichnen; lange Namen so kürzen, dass das Schild etwa ein Feld breit bleibt. */
  private drawPlate(boost: number): void {
    const name = this.fullName;
    const r = this.radius;
    const grid = this.grid;
    const fit = this.tagFit;
    const full = this.highlighted || this.hovered;
    const contrast = useContrast.getState().on;
    this.root.zIndex = full ? 1 : 0;
    if (
      fit.boost === boost &&
      fit.name === name &&
      fit.r === r &&
      fit.grid === grid &&
      fit.full === full &&
      fit.contrast === contrast
    )
      return;
    this.tagFit = { boost, name, r, grid, full, contrast };
    this.plate.clear();
    this.label.style.fill = contrast ? '#ffffff' : '#f5e6c4';
    this.label.text = name;
    const h = this.label.height + 2;
    // Band sitzt zur Hälfte auf dem unteren Rand: bleibt fast im eigenen Feld, ragt nicht zum Nachbarn.
    // Größere Schrift wächst nach unten, damit das Schild nicht mehr vom Bild verdeckt.
    this.nameTag.position.set(0, r - (h * boost * 0.5) / textScale());
    this.nameTag.visible = name !== '';
    if (!name) return;
    const tip = h * 0.32;
    const pad = 18 + 2 * tip;
    const maxText = full ? Infinity : Math.max(grid * LABEL_MAX_CELLS, 2 * r) / boost - pad;
    this.label.text = fitName(name, maxText, (s) => {
      this.label.text = s;
      return this.label.width;
    });
    // „H…“ sagt nichts und verdeckt weit herausgezoomt die Figur: dann lieber das Bild.
    this.nameTag.visible = this.label.text === name || this.label.text.length > MIN_NAME_LETTERS;
    if (!this.nameTag.visible) return;
    const w = this.label.width + 18;
    const d = h * 0.16;
    this.plate
      .moveTo(-w / 2, 0)
      .lineTo(w / 2, 0)
      .lineTo(w / 2 + tip, h / 2)
      .lineTo(w / 2, h)
      .lineTo(-w / 2, h)
      .lineTo(-w / 2 - tip, h / 2)
      .closePath()
      .fill(contrast ? { color: 0x000000 } : { color: 0x120d08, alpha: 0.86 })
      .stroke({ width: 1, color: GOLD, alpha: 0.6 })
      .moveTo(-w / 2 + 3, 2)
      .lineTo(w / 2 - 3, 2)
      .stroke({ width: 1, color: 0xfff1c8, alpha: 0.12 });
    for (const sx of [-1, 1]) {
      const x = sx * (w / 2 - 5);
      this.plate
        .poly([x, h / 2 - d, x + d, h / 2, x, h / 2 + d, x - d, h / 2])
        .fill({ color: GOLD, alpha: 0.7 });
    }
  }

  /** Aktueller Kartenzoom; hält das Namensschild lesbar. */
  setZoom(zoom: number): void {
    if (zoom === this.zoom) return;
    this.zoom = zoom;
    this.applyZoom();
  }

  private applyZoom(): void {
    const boost = labelBoost(Number(this.label.style.fontSize), this.zoom, textScale());
    this.nameTag.scale.set(boost);
    this.heightText.scale.set(boost);
    this.drawPlate(boost);
    // Beim Hineinzoomen schärfer rendern; Stufen, damit nicht jeder Zoomschritt neu rastert.
    const dpr = globalThis.devicePixelRatio || 1;
    const res = Math.min(MAX_TEXT_RESOLUTION, Math.max(1, Math.ceil(this.zoom * boost * dpr)));
    if (this.label.resolution !== res) this.label.resolution = res;
    if (this.letters.resolution !== res) this.letters.resolution = res;
  }

  /** Laufendes Bild einer animierten Figur; null = Standbild. */
  setAnimated(textureOf: (id: string | null) => Texture | null): void {
    if (!this.sprite || !this.still) return;
    const tex = textureOf(this.assetId) ?? this.still;
    if (this.sprite.texture === tex) return;
    this.sprite.texture = tex;
    this.fitSprite(this.inner);
  }

  private syncImage(assetId: string | null, inner: number): void {
    this.inner = inner;
    if (assetId !== this.assetId) {
      this.assetId = assetId;
      this.sprite?.destroy();
      this.sprite = null;
      if (assetId) {
        const id = assetId;
        void loadTexture(assetUrl(id)).then((tex) => {
          if (this.assetId !== id || this.root.destroyed) return;
          this.still = tex;
          this.sprite = new Sprite(tex);
          this.sprite.anchor.set(0.5);
          this.mask.visible = true;
          this.sprite.mask = this.mask;
          this.root.addChildAt(this.sprite, this.root.getChildIndex(this.mask));
          this.applyDim();
          this.fitSprite(this.inner);
        });
      }
    }
    this.letters.visible = !assetId;
    // Die Maske ist nur als Maske unsichtbar; ohne Bild würde sie als weiße Scheibe erscheinen.
    this.mask.visible = Boolean(this.sprite);
    this.fitSprite(inner);
  }

  private drawExtras(tok: Token, r: number, rim: number, grid: number, exhaustion: number): void {
    // Nur der Zustand bekannt: fester Füllstand je Stufe, keine genauen LP.
    const known = tok.health ? HEALTH_SHARE[tok.health] : null;
    const share = tok.hp !== null && tok.hpMax ? tok.hp / tok.hpMax : known;
    const temp = share !== null && tok.hpTemp && tok.hpMax ? tok.hpTemp / tok.hpMax : 0;
    drawHpArc(this.hpBar, r, rim, share, temp, usePatterns.getState().on);
    // Erschöpfung zuerst, damit sie bei vielen Zuständen nicht im „+N“ verschwindet.
    const icons = [
      ...(exhaustion > 0 ? [`${EXHAUSTION_BADGE}${exhaustion}`] : []),
      ...tok.conditions.map((c) => CONDITION_ICONS[c]),
      // Dauerwirkungen (Segnen, Hast …): je Art ein Symbol.
      ...new Set((tok.buffs ?? []).map((b) => BUFFS[b.key].icon)),
      ...new Set((tok.effects ?? []).map((e) => e.icon)),
    ];
    if (tok.locked) icons.push('🔒');
    this.drawBadges(visibleBadges(icons), r, rim, grid);
  }

  /** Zustände als kleine Plaketten auf dem Rand (rechts beginnend, gleichmäßig verteilt). */
  private drawBadges(icons: string[], r: number, rim: number, grid: number): void {
    const size = Math.max(11, Math.min(18, grid * 0.2));
    const key = `${icons.join('|')}:${r}:${size}`;
    if (key === this.badgeKey) return;
    this.badgeKey = key;
    this.badges.removeChildren().forEach((c) => c.destroy({ children: true }));
    const spots = badgeSpots(icons.length, r - rim / 2, size);
    icons.forEach((icon, i) => {
      const spot = spots[i]!;
      const disc = new Graphics()
        .circle(0, 0, size / 2)
        .fill({ color: 0x15100b, alpha: 0.92 })
        .stroke({ width: 1.25, color: GOLD, alpha: 0.85 });
      const more = icon.startsWith('+');
      const tired = icon.startsWith(EXHAUSTION_BADGE);
      const digits = more || tired;
      const glyph = new Text({
        text: tired ? icon.slice(EXHAUSTION_BADGE.length) : icon,
        style: {
          fontFamily: digits ? FONT : 'system-ui, sans-serif',
          fontWeight: digits ? '700' : '400',
          fontSize: size * (more ? 0.5 : tired ? 0.58 : 0.62),
          fill: tired ? EXHAUSTION_FILL : '#f5ecd9',
        },
        resolution: BADGE_RESOLUTION,
      });
      glyph.anchor.set(0.5);
      const badge = new Container();
      badge.addChild(disc, glyph);
      badge.position.set(spot.x, spot.y);
      this.badges.addChild(badge);
    });
  }

  /** Gefallene Figuren abgedunkelt zeigen. */
  private applyDim(): void {
    const tintColor = this.dimmed ? FALLEN_TINT : 0xffffff;
    this.body.tint = tintColor;
    this.shade.alpha = this.dimmed ? 0.6 : 1;
    this.letters.tint = tintColor;
    if (this.sprite) this.sprite.tint = tintColor;
  }

  private fitSprite(inner: number): void {
    if (!this.sprite) return;
    // Bild füllt den Innenkreis (abgeschnitten wie ein Medaillon).
    const s = (inner * 2) / Math.min(this.sprite.texture.width, this.sprite.texture.height);
    this.sprite.scale.set(s);
  }

  destroy(): void {
    // Aura-Grafiken hängen an root und werden mit entsorgt.
    this.root.destroy({ children: true });
  }
}
