import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { Token } from '@vtt/shared';
import { assetUrl } from '../../lib/api';
import { CONDITION_ICONS } from './conditions';
import { loadTexture } from './textures';

const FONT = 'Inter Variable, system-ui, sans-serif';
const GOLD = '#ebcf86';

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

/** Spielfigur auf der Karte: Schatten, Rahmen, Bild oder Initialen, Namensschild, LP und Zustände. */
export class TokenView {
  root = new Container();
  private shadow = new Graphics();
  private body = new Graphics();
  private frame = new Graphics();
  private mask = new Graphics();
  private sprite: Sprite | null = null;
  private letters = new Text({
    text: '',
    style: {
      fontFamily: FONT,
      fontWeight: '700',
      fill: '#ffffff',
      stroke: { color: '#000000', width: 3, alpha: 0.35 },
    },
  });
  private plate = new Graphics();
  private label = new Text({
    text: '',
    style: { fontFamily: FONT, fontWeight: '600', fill: '#f5ecd9' },
  });
  private assetId: string | null = null;
  private hpBar = new Graphics();
  private badges = new Text({
    text: '',
    style: {
      fontFamily: 'system-ui, sans-serif',
      fontSize: 14,
      fill: '#ffffff',
      stroke: { color: '#000000', width: 3 },
    },
  });

  constructor() {
    this.letters.anchor.set(0.5);
    this.label.anchor.set(0.5, 0);
    this.badges.anchor.set(0.5, 1);
    this.root.addChild(
      this.shadow,
      this.body,
      this.letters,
      this.mask,
      this.frame,
      this.plate,
      this.label,
      this.hpBar,
      this.badges,
    );
    this.root.eventMode = 'static';
  }

  update(
    tok: Token,
    grid: number,
    selected: boolean,
    draggable: boolean,
    ownerColor: string | null,
  ): void {
    const r = (tok.size * grid) / 2;
    const rim = Math.max(2.5, r * 0.09);
    const inner = r - rim;
    const accent = ownerColor ?? tok.color;

    // Weicher Schatten nach rechts unten.
    this.shadow.clear();
    for (const [grow, alpha] of [
      [1.08, 0.08],
      [1.02, 0.12],
      [0.96, 0.16],
    ] as const)
      this.shadow.circle(r * 0.06, r * 0.1, r * grow).fill({ color: 0x000000, alpha });

    // Grundfläche: Farbverlauf-Imitat aus zwei Kreisen, darüber Glanzlicht.
    this.body
      .clear()
      .circle(0, 0, inner)
      .fill(tint(tok.color, -0.35))
      .circle(-inner * 0.08, -inner * 0.1, inner * 0.86)
      .fill(tint(tok.color, -0.05))
      .ellipse(-inner * 0.22, -inner * 0.42, inner * 0.5, inner * 0.28)
      .fill({ color: 0xffffff, alpha: 0.12 });
    this.mask.clear().circle(0, 0, inner).fill('#ffffff');

    // Rahmen: dunkle Kante, Farbring, feine helle Innenlinie; Auswahl leuchtet golden.
    this.frame.clear();
    if (selected)
      this.frame.circle(0, 0, r + rim * 0.9).stroke({ width: rim * 1.4, color: GOLD, alpha: 0.45 });
    this.frame
      .circle(0, 0, r)
      .stroke({ width: 1.5, color: 0x000000, alpha: 0.7 })
      .circle(0, 0, r - rim / 2)
      .stroke({ width: rim, color: selected ? GOLD : accent })
      .circle(0, 0, inner)
      .stroke({ width: 1, color: 0xffffff, alpha: 0.35 })
      .arc(0, 0, r - rim / 2, Math.PI * 1.1, Math.PI * 1.6)
      .stroke({ width: rim * 0.45, color: 0xffffff, alpha: 0.35 });

    this.letters.text = initials(tok.name);
    this.letters.style.fontSize = Math.max(
      10,
      inner * (this.letters.text.length > 1 ? 0.72 : 0.95),
    );

    this.drawLabel(tok.name, r, grid);
    this.drawExtras(tok, r, grid);
    this.root.alpha = tok.hidden ? 0.5 : 1;
    this.root.cursor = draggable ? 'grab' : 'default';
    this.root.hitArea = { contains: (x: number, y: number) => x * x + y * y <= r * r };
    this.syncImage(tok.assetId, inner);
  }

  private drawLabel(name: string, r: number, grid: number): void {
    this.label.text = name;
    this.label.style.fontSize = Math.max(10, Math.min(15, grid * 0.19));
    this.label.position.set(0, r + 4);
    const w = this.label.width + 12;
    const h = this.label.height + 3;
    this.plate.clear();
    if (!name) return;
    this.plate
      .roundRect(-w / 2, r + 2.5, w, h, h / 2)
      .fill({ color: 0x14100c, alpha: 0.78 })
      .stroke({ width: 1, color: GOLD, alpha: 0.35 });
  }

  private syncImage(assetId: string | null, inner: number): void {
    if (assetId !== this.assetId) {
      this.assetId = assetId;
      this.sprite?.destroy();
      this.sprite = null;
      if (assetId) {
        const id = assetId;
        void loadTexture(assetUrl(id)).then((tex) => {
          if (this.assetId !== id || this.root.destroyed) return;
          this.sprite = new Sprite(tex);
          this.sprite.anchor.set(0.5);
          this.mask.visible = true;
          this.sprite.mask = this.mask;
          this.root.addChildAt(this.sprite, this.root.getChildIndex(this.mask));
          this.fitSprite(inner);
        });
      }
    }
    this.letters.visible = !assetId;
    // Die Maske ist nur als Maske unsichtbar; ohne Bild würde sie als weiße Scheibe erscheinen.
    this.mask.visible = Boolean(this.sprite);
    this.fitSprite(inner);
  }

  private drawExtras(tok: Token, r: number, grid: number): void {
    const h = Math.max(4, grid * 0.07);
    const top = -r - h - 4;
    const w = r * 1.5;
    this.hpBar.clear();
    if (tok.hp !== null && tok.hpMax) {
      const share = Math.max(0, Math.min(1, tok.hp / tok.hpMax));
      const color = share > 0.5 ? '#5cbf60' : share > 0.25 ? '#e0a030' : '#d0463a';
      this.hpBar
        .roundRect(-w / 2 - 1, top - 1, w + 2, h + 2, (h + 2) / 2)
        .fill({ color: 0x000000, alpha: 0.75 });
      if (share > 0) this.hpBar.roundRect(-w / 2, top, w * share, h, h / 2).fill(color);
    }
    const icons = tok.conditions.map((c) => CONDITION_ICONS[c]);
    if (tok.locked) icons.push('🔒');
    this.badges.text = icons.join(' ');
    this.badges.style.fontSize = Math.max(11, Math.min(20, grid * 0.24));
    this.badges.position.set(0, tok.hp !== null && tok.hpMax ? top - 2 : -r - 2);
  }

  private fitSprite(inner: number): void {
    if (!this.sprite) return;
    // Bild füllt den Innenkreis (abgeschnitten wie ein Medaillon).
    const s = (inner * 2) / Math.min(this.sprite.texture.width, this.sprite.texture.height);
    this.sprite.scale.set(s);
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
