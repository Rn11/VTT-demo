import { useMemo } from 'react';
import { t } from '../i18n';
import { assetUrl } from '../lib/api';
import { sceneNpcs, setSpeaker } from '../lib/speaker';
import { shownSceneId, useGame } from '../lib/store';

import { IntroduceButton } from './Lore';

interface Props {
  speaker: string | null;
  /** Nächstes Gesprochenes groß mit Porträt zeigen. */
  big: boolean;
  onBig: (big: boolean) => void;
}

/** Spielleitung: Schnellwechsel zwischen den NSC der Szene und Schalter für das große Porträt. */
export function NpcSwitch({ speaker, big, onBig }: Props) {
  const adventureId = useGame((s) => s.adventure?.id);
  const tokens = useGame((s) => s.tokens);
  const characters = useGame((s) => s.characters);
  const sceneId = useGame(shownSceneId);
  const npcs = useMemo(() => sceneNpcs(characters, tokens, sceneId), [characters, tokens, sceneId]);
  // Wer gerade spricht: Figur auf der Szene, sonst der Bogen eines NSC.
  const sheet = speaker ? characters[speaker] : undefined;
  const talking =
    npcs.find((n) => n.id === speaker)?.token ??
    (sheet && !sheet.ownerPlayerId ? { name: sheet.name, assetId: sheet.portrait ?? null } : null);
  if (!adventureId || (!npcs.length && !speaker)) return null;
  return (
    <div className="npc-switch">
      <div className="npc-chips" role="group" aria-label={t('npcSwitch')}>
        {npcs.map(({ id, token }) => (
          <button
            key={token.id}
            type="button"
            className={`npc-chip${token.hidden ? ' npc-hidden' : ''}`}
            aria-pressed={speaker === id}
            aria-label={token.hidden ? t('npcHidden', { name: token.name }) : undefined}
            title={token.hidden ? t('npcHidden', { name: token.name }) : token.name}
            onClick={() => setSpeaker(adventureId, speaker === id ? null : id)}
          >
            {token.assetId ? (
              <img src={assetUrl(token.assetId, true)} alt="" loading="lazy" />
            ) : (
              <span className="npc-dot" style={{ background: token.color }} />
            )}
            <span>{token.name}</span>
          </button>
        ))}
      </div>
      {talking?.name.trim() && (
        <IntroduceButton source={{ name: talking.name, assetId: talking.assetId }} />
      )}
      <button
        type="button"
        className="small secondary"
        aria-pressed={big}
        disabled={!speaker}
        title={t('talkBigHint')}
        onClick={() => onBig(!big)}
      >
        {t('talkBig')}
      </button>
    </div>
  );
}
