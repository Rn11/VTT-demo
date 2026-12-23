import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { useSpeechShown } from '../lib/speech';
import { useGame } from '../lib/store';
import { AssetImage } from './MovingImage';

/** So lange bleibt es mindestens noch stehen, nachdem der Zeiger es verlassen hat. */
const AFTER_READING_MS = 1500;

/** NSC im Gespräch: groß mit Porträt und Namen unten im Bild, verschwindet nach der Lesezeit. */
export function TalkPanel() {
  const talk = useGame((s) => s.speech.talk);
  const end = useGame((s) => s.endTalk);
  const shown = useSpeechShown((s) => s.on);

  /** Zeiger darauf oder Fokus darin: Wer noch liest, dem verschwindet nichts. */
  const [held, setHeld] = useState<string | null>(null);

  useEffect(() => {
    if (!talk || held === talk.messageId) return;
    const left = Math.max(AFTER_READING_MS, talk.until - Date.now());
    const timer = setTimeout(() => end(talk.messageId), left);
    return () => clearTimeout(timer);
  }, [talk, held, end]);

  return (
    // Der Bereich bleibt stehen, damit Vorleseprogramme den neuen Inhalt melden.
    <div className="talk-area" role="status">
      {talk && shown && (
        <section
          key={talk.messageId}
          className="talk"
          data-testid="talk"
          aria-label={talk.name}
          onPointerEnter={() => setHeld(talk.messageId)}
          onPointerLeave={() => setHeld(null)}
          onFocus={() => setHeld(talk.messageId)}
          onBlur={() => setHeld(null)}
        >
          <div className="talk-portrait">
            {talk.image ? (
              <AssetImage assetId={talk.image} alt="" />
            ) : (
              <span aria-hidden="true">{Array.from(talk.name)[0]?.toUpperCase()}</span>
            )}
          </div>
          <div className="talk-body">
            <strong className="talk-name">{talk.name}</strong>
            <p tabIndex={0}>{talk.text}</p>
          </div>
          <button
            type="button"
            className="icon"
            aria-label={t('close')}
            title={t('close')}
            onClick={() => end(talk.messageId)}
          >
            ✕
          </button>
        </section>
      )}
    </div>
  );
}
