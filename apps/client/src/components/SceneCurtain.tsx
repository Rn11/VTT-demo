import { useState } from 'react';
import { shownSceneId, useGame } from '../lib/store';
import { useMotion } from '../lib/motion';

/**
 * Szenenwechsel: kurzer dunkler Vorhang mit dem Szenennamen, der sich auflöst.
 * Verdeckt das harte Umspringen der Karte. Nicht beim ersten Laden, nicht bei reduzierter Bewegung.
 */
export function SceneCurtain() {
  const sceneId = useGame(shownSceneId);
  const name = useGame((s) => {
    const id = shownSceneId(s);
    return id ? (s.scenes[id]?.name ?? '') : '';
  });
  const reduced = useMotion((s) => s.reduced);
  const [prevId, setPrevId] = useState(sceneId);
  const [curtain, setCurtain] = useState<{ n: number; name: string } | null>(null);

  // Wechsel während des Renderns erkennen (React-Muster „vorherigen Wert merken“), ohne Effekt.
  if (sceneId !== prevId) {
    setPrevId(sceneId);
    if (prevId && sceneId && !reduced) setCurtain({ n: (curtain?.n ?? 0) + 1, name });
  }

  // Während des Vorhangs auf „weniger Bewegung“ umgestellt: Vorhang verwerfen, nicht später nachholen.
  if (reduced && curtain) setCurtain(null);
  if (!curtain || reduced) return null;
  return (
    <div
      key={curtain.n}
      className="scene-curtain"
      aria-hidden="true"
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) setCurtain(null);
      }}
    >
      <div className="scene-curtain-title">{curtain.name}</div>
    </div>
  );
}
