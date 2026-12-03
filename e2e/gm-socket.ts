import WebSocket from 'ws';
import type { BrowserContext } from '@playwright/test';

export type Msg = { type: string; [k: string]: unknown };

/** WebSocket der Spielleitung für den Aufbau (Bögen, Figuren, Kampf) ohne Klickstrecke. */
export async function gmSocket(ctx: BrowserContext, base: string, advId: string) {
  const cookie = (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?adventure=${advId}`, {
    headers: { cookie },
  });
  const seen: Msg[] = [];
  let waiters: { pred: (m: Msg) => boolean; resolve: (m: Msg) => void }[] = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(String(raw)) as Msg;
    seen.push(m);
    waiters = waiters.filter((w) => (w.pred(m) ? (w.resolve(m), false) : true));
  });
  const next = (pred: (m: Msg) => boolean) =>
    new Promise<Msg>((resolve) => {
      const hit = seen.find(pred);
      if (hit) resolve(hit);
      else waiters.push({ pred, resolve });
    });
  const snapshot = (await next((m) => m.type === 'snapshot')) as Msg & {
    state: {
      adventure: { activeSceneId: string };
      scenes: { id: string; gridSize: number }[];
      players: { id: string; name: string }[];
    };
  };
  const act = (msg: Msg, pred: (m: Msg) => boolean) => {
    seen.length = 0;
    const p = next(pred);
    ws.send(JSON.stringify(msg));
    return p;
  };
  return { ws, snapshot: snapshot.state, act };
}
