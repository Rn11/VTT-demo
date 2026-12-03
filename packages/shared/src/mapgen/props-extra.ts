import { type Drawn, C, blobPoly, n } from './props-nature';

/*
 * Weitere Objekte (Brücke, Boot, Zelt, Baumstamm, Stumpf, Pilze, Schilf, Geröll, Sarg, Thron,
 * Kessel, Spinnennetz, Kristalle). Alle lokal um (0,0); props.ts verschiebt und dreht.
 */

const circle = (x: number, y: number, r: number, attrs = ''): string =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}"${attrs ? ' ' + attrs : ''}/>`;

/** Brückenstück: ein Feld lang (senkrecht), quer liegende Bohlen, Geländer links/rechts. */
export function bridge(rnd: () => number): Drawn {
  let planks = '';
  for (let y = -35; y < 35; y += 10) {
    const l = n(-29 + (rnd() - 0.5) * 3);
    const r = n(29 + (rnd() - 0.5) * 3);
    planks += `<rect x="${l}" y="${y + 0.6}" width="${n(r - l)}" height="8.8" rx="1" fill="hsl(${26 + rnd() * 6} ${38 + rnd() * 10}% ${30 + rnd() * 9}%)" stroke="#24150a" stroke-width="0.8"/>`;
  }
  const rail = (x: number) =>
    `<rect x="${x - 3}" y="-35" width="6" height="70" fill="#4a2a12" stroke="#1d1109" stroke-width="1"/>` +
    circle(x, -30, 4, 'fill="#5e3818" stroke="#1d1109" stroke-width="1"') +
    circle(x, 30, 4, 'fill="#5e3818" stroke="#1d1109" stroke-width="1"');
  return {
    sh: `<rect x="-33" y="-35" width="66" height="70"/>`,
    body: planks + rail(-31) + rail(31),
  };
}

/** Ruderboot, Bug oben. */
export function boat(): Drawn {
  const hull = 'M0 -56 C22 -40 26 -8 24 30 Q22 52 0 54 Q-22 52 -24 30 C-26 -8 -22 -40 0 -56 Z';
  const inner = 'M0 -47 C17 -34 20 -6 18 28 Q16 45 0 46 Q-16 45 -18 28 C-20 -6 -17 -34 0 -47 Z';
  return {
    sh: `<path d="${hull}"/>`,
    body:
      `<path d="${hull}" fill="#5e3818" stroke="#1d1109" stroke-width="2.5"/>` +
      `<path d="${inner}" fill="url(#p-wood)" stroke="#3b2412" stroke-width="1.2"/>` +
      `<path d="M-14 -20 Q0 -18 14 -20 M-18 4 H18 M-17 28 Q0 30 17 28" stroke="#2a1608" stroke-width="1" opacity="0.5" fill="none"/>` +
      `<rect x="-19" y="-12" width="38" height="8" rx="1.5" fill="#7a4f2a" stroke="#24150a" stroke-width="1"/>` +
      `<rect x="-19" y="16" width="38" height="8" rx="1.5" fill="#7a4f2a" stroke="#24150a" stroke-width="1"/>` +
      `<path d="M-14 -8 L-44 6 M14 -8 L44 6" stroke="#8a5a2a" stroke-width="3" stroke-linecap="round"/>` +
      `<g fill="#7a4f2a" stroke="#24150a" stroke-width="1"><ellipse cx="-46" cy="7" rx="5" ry="9" transform="rotate(-25 -46 7)"/><ellipse cx="46" cy="7" rx="5" ry="9" transform="rotate(25 46 7)"/></g>`,
  };
}

/** Zelt mit Firstlinie (senkrecht) und Eingang unten. */
export function tent(rnd: () => number): Drawn {
  const hue = [28, 40, 95, 12][Math.floor(rnd() * 4)]!;
  const a = `hsl(${hue} 30% 52%)`;
  const b = `hsl(${hue} 32% 40%)`;
  return {
    sh: `<rect x="-46" y="-50" width="92" height="100" rx="4"/>`,
    body:
      `<path d="M-46 -48 L0 -54 L0 54 L-46 48 Z" fill="${a}" stroke="#2a2218" stroke-width="2"/>` +
      `<path d="M46 -48 L0 -54 L0 54 L46 48 Z" fill="${b}" stroke="#2a2218" stroke-width="2"/>` +
      `<path d="M-30 -50 L-30 50 M-15 -52 L-15 52 M15 -52 L15 52 M30 -50 L30 50" stroke="#000" stroke-opacity="0.12" stroke-width="1.2"/>` +
      `<path d="M0 -54 V54" stroke="#3b2c1c" stroke-width="3"/>` +
      `<path d="M0 54 L-14 40 L0 30 Z" fill="#2a2218" opacity="0.6"/>` +
      `<g stroke="#c9b48a" stroke-width="1" opacity="0.8"><path d="M-46 -48 L-58 -60 M46 -48 L58 -60 M-46 48 L-58 60 M46 48 L58 60"/></g>` +
      `<g fill="#6b5a40">${circle(-58, -60, 2)}${circle(58, -60, 2)}${circle(-58, 60, 2)}${circle(58, 60, 2)}</g>`,
  };
}

/** Umgestürzter Baumstamm (waagerecht). */
export function log(rnd: () => number): Drawn {
  let bark = '';
  for (let i = 0; i < 7; i++) {
    const x = -36 + i * 11 + rnd() * 4;
    bark += `M${n(x)} -11 q${n(3 + rnd() * 3)} 11 0 22`;
  }
  return {
    sh: `<rect x="-46" y="-13" width="92" height="26" rx="12"/>`,
    body:
      `<rect x="-46" y="-13" width="92" height="26" rx="12" fill="#5b3f26" stroke="#24150a" stroke-width="2"/>` +
      `<path d="${bark}" stroke="#2e1d0f" stroke-width="1.4" fill="none" opacity="0.7"/>` +
      `<rect x="-44" y="-11" width="88" height="8" rx="4" fill="#fff" opacity="0.07"/>` +
      `<ellipse cx="42" cy="0" rx="7" ry="12" fill="#b98a55" stroke="#24150a" stroke-width="1.5"/>` +
      `<ellipse cx="42" cy="0" rx="4" ry="7.5" fill="none" stroke="#7a5428" stroke-width="1"/>` +
      `<path d="M-20 -13 q4 -8 10 -10 M10 13 q2 7 8 9" stroke="#4a3020" stroke-width="3" stroke-linecap="round" fill="none"/>` +
      circle(-6, -2, 4, 'fill="#4f7a2e" opacity="0.8"') +
      circle(-1, 3, 3, 'fill="#6b9a3a" opacity="0.7"'),
  };
}

/** Baumstumpf mit Jahresringen und Wurzeln. */
export function stump(rnd: () => number): Drawn {
  let roots = '';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd() * 0.6;
    roots += `M${n(Math.cos(a) * 14)} ${n(Math.sin(a) * 14)} L${n(Math.cos(a) * 25)} ${n(Math.sin(a) * 25)}`;
  }
  return {
    sh: circle(0, 0, 19),
    body:
      `<path d="${roots}" stroke="#4a3020" stroke-width="6" stroke-linecap="round"/>` +
      circle(0, 0, 17, 'fill="#5b3f26" stroke="#24150a" stroke-width="2"') +
      circle(0, 0, 13, 'fill="#c49a62" stroke="#7a5428" stroke-width="1"') +
      `<g fill="none" stroke="#8a6436" stroke-width="1">${circle(0, 0, 9)}${circle(0.5, 0.5, 5)}</g>` +
      `<path d="M0 0 L8 -9" stroke="#5b3f26" stroke-width="1.2"/>`,
  };
}

/** Pilzgruppe. */
export function mushrooms(rnd: () => number): Drawn {
  const red = rnd() < 0.5;
  let caps = '';
  for (let i = 0; i < 5; i++) {
    const x = (rnd() - 0.5) * 36;
    const y = (rnd() - 0.5) * 36;
    const r = 5 + rnd() * 6;
    caps +=
      circle(x + 1.5, y + 2, r, 'fill="#000" opacity="0.3"') +
      circle(x, y, r, `fill="${red ? '#b8323a' : '#a8875a'}" stroke="#3a1a10" stroke-width="1"`) +
      (red
        ? circle(x - r * 0.3, y - r * 0.3, r * 0.22, 'fill="#f6efe0"') +
          circle(x + r * 0.35, y + r * 0.1, r * 0.18, 'fill="#f6efe0"')
        : circle(x - r * 0.3, y - r * 0.3, r * 0.35, 'fill="#fff" opacity="0.2"'));
  }
  return { sh: '', body: caps };
}

/** Schilf mit Rohrkolben (Ufer). */
export function reeds(rnd: () => number): Drawn {
  let stalks = '';
  let heads = '';
  for (let i = 0; i < 24; i++) {
    const x = (rnd() - 0.5) * 46;
    const y = (rnd() - 0.5) * 40 + 8;
    const dx = (rnd() - 0.5) * 14;
    const dy = -14 - rnd() * 12;
    stalks += `<path d="M${n(x)} ${n(y)} q${n(dx / 2)} ${n(dy / 2)} ${n(dx)} ${n(dy)}" stroke="hsl(${80 + rnd() * 25} 40% ${32 + rnd() * 14}%)" stroke-width="2.6" stroke-linecap="round" fill="none"/>`;
    if (i % 3 === 0)
      heads += `<ellipse cx="${n(x + dx)}" cy="${n(y + dy)}" rx="2.8" ry="6" fill="#5b3a1e" transform="rotate(${n(dx * 3)} ${n(x + dx)} ${n(y + dy)})"/>`;
  }
  return { sh: '', body: stalks + heads };
}

/** Geröll: mehrere kleine Steine. */
export function rubble(rnd: () => number): Drawn {
  let out = '';
  let sh = '';
  for (let i = 0; i < 8; i++) {
    const x = (rnd() - 0.5) * 46;
    const y = (rnd() - 0.5) * 46;
    const poly = blobPoly(rnd, 6 + rnd() * 7, 7, 0.35);
    sh += `<polygon points="${poly}" transform="translate(${n(x)} ${n(y)})"/>`;
    out += `<polygon points="${poly}" transform="translate(${n(x)} ${n(y)})" fill="url(#p-rock)" stroke="#2b2824" stroke-width="1.2" stroke-linejoin="round"/>`;
  }
  for (let i = 0; i < 10; i++)
    out += circle((rnd() - 0.5) * 50, (rnd() - 0.5) * 50, 1 + rnd() * 1.5, 'fill="#8a8274"');
  return { sh, body: out };
}

/** Sarg (senkrecht), Kopfende oben. */
export function coffin(): Drawn {
  const shape = 'M-14 -52 H14 L24 -30 L16 52 H-16 L-24 -30 Z';
  return {
    sh: `<path d="${shape}"/>`,
    body:
      `<path d="${shape}" fill="url(#p-wood)" stroke="#1d1109" stroke-width="2.5" stroke-linejoin="round"/>` +
      `<path d="M-10 -46 H10 L18 -30 L11 46 H-11 L-18 -30 Z" fill="#4a2a12" stroke="#2a1608" stroke-width="1"/>` +
      `<path d="M0 -36 V8 M-11 -22 H11" stroke="#c9a243" stroke-width="3.5" stroke-linecap="round"/>` +
      `<g fill="#c9a243">${circle(-19, -30, 2)}${circle(19, -30, 2)}${circle(-12, 48, 2)}${circle(12, 48, 2)}</g>`,
  };
}

/** Thron, Lehne oben. */
export function throne(): Drawn {
  return {
    sh: `<rect x="-26" y="-30" width="52" height="56" rx="4"/>`,
    body:
      `<rect x="-26" y="-12" width="52" height="38" rx="4" fill="#6b4a1e" stroke="#24150a" stroke-width="2"/>` +
      `<rect x="-17" y="-8" width="34" height="28" rx="4" fill="#7d1f22" stroke="#3d0f0f" stroke-width="1.5"/>` +
      `<path d="M-14 -6 H14" stroke="#c9a243" stroke-width="1" opacity="0.6"/>` +
      `<path d="M-28 -12 L-22 -34 L-11 -26 L0 -40 L11 -26 L22 -34 L28 -12 Z" fill="#c9a243" stroke="#6b5214" stroke-width="2" stroke-linejoin="round"/>` +
      circle(0, -24, 4, 'fill="#3a6bb0" stroke="#1d3460" stroke-width="1"') +
      `<rect x="-26" y="-12" width="8" height="38" rx="2" fill="#8a6428" stroke="#24150a" stroke-width="1.2"/>` +
      `<rect x="18" y="-12" width="8" height="38" rx="2" fill="#8a6428" stroke="#24150a" stroke-width="1.2"/>`,
  };
}

/** Kessel mit brodelndem Sud über Glut. */
export function cauldron(rnd: () => number): Drawn {
  let bubbles = '';
  for (let i = 0; i < 6; i++)
    bubbles += circle((rnd() - 0.5) * 20, (rnd() - 0.5) * 20, 1.5 + rnd() * 2.5);
  return {
    sh: circle(0, 0, 24),
    body:
      circle(0, 0, C * 0.9, 'fill="url(#p-glow)" opacity="0.6"') +
      circle(0, 0, 25, 'fill="#1c1c1e" stroke="#000" stroke-width="2"') +
      circle(0, 0, 21, 'fill="none" stroke="#4a4a50" stroke-width="2"') +
      circle(0, 0, 17, 'fill="#3f8a3a"') +
      circle(-3, -3, 10, 'fill="#6fc25a" opacity="0.5"') +
      `<g fill="#b6f09a" opacity="0.75">${bubbles}</g>` +
      `<path d="M-27 -4 h-6 M27 -4 h6" stroke="#2b2b2b" stroke-width="4" stroke-linecap="round"/>`,
  };
}

/** Spinnennetz (füllt eine Ecke, bei Drehung 0 oben links). */
export function web(): Drawn {
  const spokes = [0, 18, 36, 54, 72, 90]
    .map((deg) => {
      const a = (deg * Math.PI) / 180;
      return `M-40 -40 L${n(-40 + Math.cos(a) * 80)} ${n(-40 + Math.sin(a) * 80)}`;
    })
    .join('');
  let rings = '';
  for (const r of [16, 30, 45, 60, 74]) {
    let d = '';
    for (let i = 0; i <= 5; i++) {
      const a = (i * 18 * Math.PI) / 180;
      const x = n(-40 + Math.cos(a) * r);
      const y = n(-40 + Math.sin(a) * r);
      d +=
        i === 0
          ? `M${x} ${y}`
          : ` Q${n(-40 + Math.cos(a - 0.157) * r * 0.9)} ${n(-40 + Math.sin(a - 0.157) * r * 0.9)} ${x} ${y}`;
    }
    rings += d;
  }
  return {
    sh: '',
    body: `<g fill="none" stroke="#e8ece8" stroke-opacity="0.55" stroke-width="1"><path d="${spokes}"/><path d="${rings}"/></g>`,
  };
}

/** Kristallgruppe mit schwachem Leuchten. */
export function crystals(rnd: () => number): Drawn {
  const hue = [270, 200, 160][Math.floor(rnd() * 3)]!;
  let out = '';
  for (let i = 0; i < 5; i++) {
    const deg = -60 + i * 30 + (rnd() - 0.5) * 20;
    const len = 22 + rnd() * 16;
    const w = 6 + rnd() * 4;
    out +=
      `<g transform="rotate(${n(deg)})"><path d="M${n(-w)} 0 L0 ${n(-len)} L${n(w)} 0 L0 ${n(w * 0.8)} Z" fill="hsl(${hue} 60% ${45 + rnd() * 15}%)" stroke="hsl(${hue} 50% 20%)" stroke-width="1"/>` +
      `<path d="M0 ${n(-len)} L${n(w)} 0 L0 ${n(w * 0.8)} Z" fill="#fff" opacity="0.2"/></g>`;
  }
  return {
    sh: '',
    body:
      `<circle r="${n(C * 0.7)}" fill="hsl(${hue} 80% 60%)" opacity="0.12"/>` +
      `<circle r="${n(C * 0.35)}" fill="hsl(${hue} 80% 70%)" opacity="0.12"/>` +
      circle(0, 6, 14, 'fill="url(#p-rock)" stroke="#2b2824" stroke-width="1"') +
      out,
  };
}
