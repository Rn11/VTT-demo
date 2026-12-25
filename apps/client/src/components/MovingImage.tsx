import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ANIMATION_MIMES, animationFormat } from '@vtt/shared';
import { animationUrl, assetUrl } from '../lib/api';
import { useSound } from '../lib/audio';
import { useMotion } from '../lib/motion';
import { QUALITY, useQuality } from '../lib/quality';
import { hasSoundTrack } from '../lib/videoSound';
import { t } from '../i18n';
import { Icon } from './Icon';

/** „Weniger Bewegung“ oder Grafik „Niedrig“: nicht von selbst loslaufen (Abspielen bleibt möglich). */
function useCalm(): boolean {
  const reduced = useMotion((s) => s.reduced);
  const low = useQuality((s) => QUALITY[s.level].animationEdge === 0);
  return reduced || low;
}

interface Props {
  assetId: string;
  alt: string;
  /** Klick öffnet die Datei groß in einem neuen Tab. */
  link?: boolean;
  /** Auch das Standbild lädt nicht (gelöscht oder nicht mehr freigegeben). */
  onError?: () => void;
}

/**
 * Bild in Handout oder Bühne. Bewegte Dateien laufen in Schleife und stumm, mit Knöpfen für Pause
 * und (bei Videos mit Tonspur) Ton. Lädt die bewegte Fassung nicht, bleibt das Standbild.
 */
export function AssetImage(props: Props) {
  const { assetId, alt, link, onError } = props;
  const [failedId, setFailedId] = useState<string | null>(null);
  const format = animationFormat(assetId);
  if (format && failedId !== assetId) {
    const Moving = ANIMATION_MIMES[format].startsWith('video/') ? MovingVideo : MovingPicture;
    return (
      <Moving
        key={assetId}
        assetId={assetId}
        alt={alt}
        link={link}
        onFail={() => setFailedId(assetId)}
      />
    );
  }
  return (
    <MaybeLink href={link ? assetUrl(assetId) : null}>
      <img src={assetUrl(assetId)} alt={alt} onError={onError} />
    </MaybeLink>
  );
}

function MaybeLink({ href, children }: { href: string | null; children: ReactNode }) {
  if (!href) return children;
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

function PlayButton({ playing, onClick }: { playing: boolean; onClick: () => void }) {
  return (
    <button type="button" className="secondary small" onClick={onClick} data-testid="moving-play">
      <Icon name={playing ? 'pause' : 'play'} size={14} /> {playing ? t('pause') : t('play')}
    </button>
  );
}

type MovingProps = Omit<Props, 'onError'> & { onFail: () => void };

/** Animiertes WebP/GIF: Pause zeigt das Standbild. */
function MovingPicture({ assetId, alt, link, onFail }: MovingProps) {
  const calm = useCalm();
  // Zuerst das Standbild: Der Browser zeigt es, bis die bewegte Datei geladen ist.
  const [playing, setPlaying] = useState(false);
  useEffect(() => setPlaying(!calm), [calm]);
  return (
    <div className="moving-image" data-testid="moving-image">
      <MaybeLink href={link ? animationUrl(assetId) : null}>
        <img src={playing ? animationUrl(assetId) : assetUrl(assetId)} alt={alt} onError={onFail} />
      </MaybeLink>
      <div className="row moving-controls" onClick={(e) => e.stopPropagation()}>
        <PlayButton playing={playing} onClick={() => setPlaying(!playing)} />
      </div>
    </div>
  );
}

function MovingVideo({ assetId, alt, link, onFail }: MovingProps) {
  const calm = useCalm();
  const volume = useSound((s) => s.volume);
  const ref = useRef<HTMLVideoElement>(null);
  // Folgt dem Video selbst: Der Browser kann das Abspielen verweigern (Energiesparmodus).
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [sound, setSound] = useState(false);

  // Verweigert der Browser, bleibt das Standbild mit „Abspielen“; Ladefehler meldet `onError`.
  const play = () => void ref.current?.play().catch(() => undefined);
  useEffect(() => {
    if (calm) ref.current?.pause();
    else play();
  }, [calm]);
  useEffect(() => {
    if (ref.current) ref.current.volume = volume;
  }, [volume]);

  return (
    <div className="moving-image" data-testid="moving-image">
      <MaybeLink href={link ? animationUrl(assetId) : null}>
        <video
          ref={ref}
          src={animationUrl(assetId)}
          poster={assetUrl(assetId)}
          preload={calm ? 'none' : 'auto'}
          aria-label={alt}
          muted={muted}
          loop
          playsInline
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => !sound && setSound(hasSoundTrack(e.currentTarget))}
          onError={onFail}
        />
      </MaybeLink>
      <div className="row moving-controls" onClick={(e) => e.stopPropagation()}>
        <PlayButton playing={playing} onClick={() => (playing ? ref.current?.pause() : play())} />
        {sound && (
          <button
            type="button"
            className="secondary small"
            onClick={() => setMuted(!muted)}
            data-testid="moving-sound"
          >
            <Icon name="speaker" size={14} /> {muted ? t('videoSoundOn') : t('videoSoundOff')}
          </button>
        )}
      </div>
    </div>
  );
}
