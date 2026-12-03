import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { LAYOUT_CELL, renderLayoutSvg, type MapLayout } from '@vtt/shared/mapgen';

/** Wartezeit nach der letzten Änderung, bis das Kartenbild neu gezeichnet wird (ms). */
const RENDER_DELAY = 120;

export type CellEvent = 'down' | 'move' | 'up';

type Props = {
  layout: MapLayout;
  zoom: number;
  /** Markiertes Rechteck in Feldern (Raum-/Rechteck-Werkzeug). */
  selection: readonly [number, number, number, number] | null;
  onCell: (ev: CellEvent, x: number, y: number, button: number) => void;
};

/** Kartenbild als Blob-URL; wird verzögert neu erzeugt, damit Malen flüssig bleibt. */
function usePreviewUrl(layout: MapLayout): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const last = useRef<string | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const blob = new Blob([renderLayoutSvg(layout)], { type: 'image/svg+xml' });
      const next = URL.createObjectURL(blob);
      if (last.current) URL.revokeObjectURL(last.current);
      last.current = next;
      setUrl(next);
    }, RENDER_DELAY);
    return () => window.clearTimeout(timer);
  }, [layout]);
  useEffect(
    () => () => {
      if (last.current) URL.revokeObjectURL(last.current);
    },
    [],
  );
  return url;
}

/** Zeichenfläche des Map-Builders: Kartenbild, Raster, Türen, Auswahl, Zeiger. */
export function BuilderCanvas({ layout, zoom, selection, onCell }: Props) {
  const url = usePreviewUrl(layout);
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const S = LAYOUT_CELL;
  const W = layout.w * S;
  const H = layout.h * S;

  const cellOf = (e: PointerEvent<SVGSVGElement>): [number, number] => {
    const r = ref.current!.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * layout.w,
      ((e.clientY - r.top) / r.height) * layout.h,
    ];
  };
  const handle = (ev: CellEvent) => (e: PointerEvent<SVGSVGElement>) => {
    const [x, y] = cellOf(e);
    if (ev === 'down') e.currentTarget.setPointerCapture(e.pointerId);
    if (ev === 'move') setHover([Math.floor(x), Math.floor(y)]);
    if (ev === 'move' && e.buttons === 0) return;
    onCell(ev, x, y, e.button);
  };

  const sel = selection && {
    x: Math.min(selection[0], selection[2]) * S,
    y: Math.min(selection[1], selection[3]) * S,
    w: (Math.abs(selection[2] - selection[0]) + 1) * S,
    h: (Math.abs(selection[3] - selection[1]) + 1) * S,
  };

  return (
    <div className="builder-canvas" style={{ width: W * zoom, height: H * zoom }}>
      {url && <img src={url} alt="" width={W * zoom} height={H * zoom} draggable={false} />}
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        width={W * zoom}
        height={H * zoom}
        data-testid="builder-surface"
        onPointerDown={handle('down')}
        onPointerMove={handle('move')}
        onPointerUp={handle('up')}
        onPointerLeave={() => setHover(null)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern id="bld-grid" width={S} height={S} patternUnits="userSpaceOnUse">
            <path
              d={`M${S} 0V${S}H0`}
              fill="none"
              stroke="#fff"
              strokeOpacity="0.18"
              strokeWidth="1.5"
            />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#bld-grid)" />
        {layout.doors.map((d) => (
          <rect
            key={`${d.x},${d.y}`}
            x={d.d === 'h' ? d.x * S + 6 : (d.x + 0.5) * S - 5}
            y={d.d === 'h' ? (d.y + 0.5) * S - 5 : d.y * S + 6}
            width={d.d === 'h' ? S - 12 : 10}
            height={d.d === 'h' ? 10 : S - 12}
            rx="2"
            fill="#a8692c"
            stroke="#2a1608"
            strokeWidth="2"
          />
        ))}
        {sel && (
          <rect
            {...{ x: sel.x, y: sel.y, width: sel.w, height: sel.h }}
            fill="#c9a24a"
            fillOpacity="0.18"
            stroke="#ebcf86"
            strokeWidth="3"
            strokeDasharray="10 6"
          />
        )}
        {hover && (
          <rect
            x={hover[0] * S}
            y={hover[1] * S}
            width={S}
            height={S}
            fill="none"
            stroke="#ebcf86"
            strokeWidth="2.5"
          />
        )}
      </svg>
    </div>
  );
}
