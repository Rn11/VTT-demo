import { useEffect, useState } from 'react';
import {
  AUDIO_CHANNELS,
  DEFAULT_AUDIO,
  EMPTY_MOOD,
  moodFromChannel,
  type Asset,
  type AudioChannelName,
  type MoodTrack,
  type Scene,
} from '@vtt/shared';
import { audioScene, heardAudio } from '../lib/sceneAudio';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { CHANNEL_LABEL } from './AudioPanel';
import { Section, useAssets } from './ui';

/** Auswahlwerte neben den Titel-IDs. */
const KEEP = '';
const SILENCE = '@silence';
const PLAYLIST = '@playlist';

function choiceOf(track: MoodTrack | null): string {
  if (!track) return KEEP;
  if (track.assetIds.length === 0) return SILENCE;
  return track.assetIds.length === 1 ? track.assetIds[0]! : PLAYLIST;
}

/** Regler, der erst beim Loslassen speichert (sonst ein Rückgängig-Schritt je Raste). */
function VolumeSlider({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => draft !== value && onCommit(draft);
  return (
    <input
      type="range"
      min={0}
      max={1}
      step={0.05}
      value={draft}
      onChange={(e) => setDraft(Number(e.target.value))}
      onPointerUp={commit}
      onKeyUp={commit}
      onBlur={commit}
    />
  );
}

function MoodChannel({
  scene,
  name,
  tracks,
}: {
  scene: Scene;
  name: AudioChannelName;
  tracks: Asset[];
}) {
  const mood = scene.mood ?? EMPTY_MOOD;
  const track = mood[name];
  const save = (next: MoodTrack | null) =>
    send({ type: 'scene.update', id: scene.id, mood: { ...mood, [name]: next } });
  const base = track ?? { assetIds: [], loop: true, volume: DEFAULT_AUDIO[name].volume };
  const choose = (value: string) => {
    if (value === PLAYLIST) return;
    if (value === KEEP) save(null);
    else save({ ...base, assetIds: value === SILENCE ? [] : [value] });
  };
  const count = track?.assetIds.length ?? 0;
  const label = t(CHANNEL_LABEL[name]);
  return (
    <>
      <label className="inline">
        {label}
        <select
          value={choiceOf(track)}
          onChange={(e) => choose(e.target.value)}
          data-testid={`mood-${name}`}
        >
          <option value={KEEP}>{t('moodKeep')}</option>
          <option value={SILENCE}>{t('moodSilence')}</option>
          {count > 1 && <option value={PLAYLIST}>{t('moodPlaylist', { n: count })}</option>}
          {tracks.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      {track && count > 0 && (
        <label className="inline">
          {t('moodVolume', { channel: label })}
          <VolumeSlider value={track.volume} onCommit={(volume) => save({ ...track, volume })} />
        </label>
      )}
    </>
  );
}

/** Szenen-Stimmung: Ton, den die Szene beim Aktivieren mitbringt (nur SL). */
export function SceneMoodSettings() {
  const scene = useGame((s) => (s.viewSceneId ? s.scenes[s.viewSceneId] : undefined));
  const split = useGame((s) => audioScene(s) !== null);
  const tracks = useAssets('audio');
  if (!scene) return null;
  const mood = scene.mood ?? EMPTY_MOOD;
  const capture = () => {
    const audio = heardAudio(useGame.getState());
    if (!audio) return;
    send({
      type: 'scene.update',
      id: scene.id,
      mood: { music: moodFromChannel(audio.music), ambience: moodFromChannel(audio.ambience) },
    });
  };
  return (
    <Section title={`${t('mood')}: ${scene.name}`}>
      <div className="stack">
        <p className="muted small">{t('moodHint')}</p>
        {AUDIO_CHANNELS.map((name) => (
          <MoodChannel key={name} scene={scene} name={name} tracks={tracks} />
        ))}
        <div className="row">
          <button type="button" className="secondary" onClick={capture}>
            {t('moodCapture')}
          </button>
          {(mood.music || mood.ambience) && (
            <button
              type="button"
              className="secondary"
              onClick={() => send({ type: 'scene.mood', id: scene.id })}
            >
              {t(split ? 'moodPlayScene' : 'moodPlay')}
            </button>
          )}
        </div>
      </div>
    </Section>
  );
}
