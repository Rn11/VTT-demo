import { useEffect, useState } from 'react';
import { AUDIO_CHANNELS, channelPosition, type Asset, type AudioChannelName } from '@vtt/shared';
import { api } from '../lib/api';
import { useSound } from '../lib/audio';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { LibraryPicker } from './LibraryPicker';
import { Section, UploadButton, useAssets } from './ui';
import { Icon } from './Icon';

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function useNow(ms = 500) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(i);
  }, [ms]);
  return now;
}

export function MyVolume() {
  const { volume, setVolume, enabled, enable } = useSound();
  return (
    <div className="row">
      {!enabled && (
        <button type="button" onClick={enable}>
          <Icon name="speaker" /> {t('soundOn')}
        </button>
      )}
      <label className="inline grow">
        {t('myVolume')}
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
        />
      </label>
    </div>
  );
}

export const CHANNEL_LABEL: Record<AudioChannelName, TextKey> = {
  music: 'channelMusic',
  ambience: 'channelAmbience',
};

function ChannelControls({ name, tracks }: { name: AudioChannelName; tracks: Asset[] }) {
  const ch = useGame((s) => s.audio?.[name]);
  const offset = useGame((s) => s.serverOffset);
  const now = useNow();
  const current = ch?.assetId ? tracks.find((a) => a.id === ch.assetId) : undefined;
  const position = ch ? channelPosition(ch, now + offset) : 0;
  const channel = name;

  return (
    <Section title={t(CHANNEL_LABEL[name])}>
      <div className="now-playing" data-testid={`channel-${name}`}>
        {current && ch ? (
          <>
            <div>
              {ch.playing ? '▶' : '⏸'} {t('nowPlaying', { name: current.name })}{' '}
              <span className="muted">{fmt(position)}</span>
              {ch.playlist.length > 0 && (
                <span className="muted">
                  {' '}
                  · {t('trackOf', { n: ch.index + 1, total: ch.playlist.length })}
                </span>
              )}
            </div>
            <div className="row">
              {ch.playing ? (
                <button type="button" onClick={() => send({ type: 'audio.pause', channel })}>
                  {t('pause')}
                </button>
              ) : (
                <button type="button" onClick={() => send({ type: 'audio.resume', channel })}>
                  {t('resume')}
                </button>
              )}
              {ch.playlist.length > 1 && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => send({ type: 'audio.next', channel })}
                >
                  ⏭ {t('nextTrack')}
                </button>
              )}
              <button
                type="button"
                className="secondary"
                onClick={() => send({ type: 'audio.stop', channel })}
              >
                {t('stop')}
              </button>
              <label className="check">
                <input
                  type="checkbox"
                  checked={ch.loop}
                  onChange={(e) => send({ type: 'audio.loop', channel, loop: e.target.checked })}
                />
                {t('loop')}
              </label>
            </div>
          </>
        ) : (
          <p className="muted">{t('nothingPlaying')}</p>
        )}
        <label className="inline">
          {t('masterVolume')}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={ch?.volume ?? 0.6}
            onChange={(e) =>
              send({ type: 'audio.volume', channel, volume: Number(e.target.value) })
            }
          />
        </label>
      </div>
    </Section>
  );
}

function PlayerAudioView() {
  const audio = useGame((s) => s.audio);
  const music = audio?.music.assetId && audio.music.playing;
  const ambience = audio?.ambience.assetId && audio.ambience.playing;
  return (
    <div className="panel">
      <Section title={t('tabAudio')}>
        {music && (
          <p>
            <Icon name="music" /> {t('musicPlaying')}
          </p>
        )}
        {ambience && (
          <p>
            <Icon name="tree" /> {t('ambiencePlaying')}
          </p>
        )}
        {!music && !ambience && <p>{t('nothingPlaying')}</p>}
        <MyVolume />
      </Section>
    </div>
  );
}

export function AudioPanel() {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const musicId = useGame((s) => s.audio?.music.assetId);
  const ambienceId = useGame((s) => s.audio?.ambience.assetId);
  const adventureId = useGame((s) => s.adventure?.id);
  const tracks = useAssets('audio');
  const [loop, setLoop] = useState(true);
  const [sfxVolume, setSfxVolume] = useState(0.8);
  /** Für die Playlist angekreuzte Titel, in Klickreihenfolge. */
  const [picked, setPicked] = useState<string[]>([]);

  if (!isGm) return <PlayerAudioView />;

  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const pickedValid = picked.filter((id) => tracks.some((a) => a.id === id));
  const playPicked = (channel: AudioChannelName) => {
    send({ type: 'audio.playlist', channel, assetIds: pickedValid, loop });
    setPicked([]);
  };

  return (
    <div className="panel">
      {AUDIO_CHANNELS.map((name) => (
        <ChannelControls key={name} name={name} tracks={tracks} />
      ))}
      <MyVolume />
      <Section
        title={t('uploadAudio')}
        actions={<UploadButton accept="audio/*" label={t('upload')} />}
      >
        <LibraryPicker kind="audio" />
        {tracks.length === 0 && <p className="empty">{t('noTracks')}</p>}
        {tracks.length > 0 && (
          <>
            <p className="muted">{t('playlistHint')}</p>
            <p className="muted audio-legend">{t('audioLegend')}</p>
          </>
        )}
        <label className="check">
          <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />{' '}
          {t('loop')}
        </label>
        <ul className="tracks">
          {tracks.map((a) => {
            const order = picked.indexOf(a.id);
            return (
              <li
                key={a.id}
                className={a.id === musicId || a.id === ambienceId ? 'current' : ''}
                data-testid="track"
              >
                <label className="check grow">
                  <input
                    type="checkbox"
                    checked={order >= 0}
                    onChange={() => toggle(a.id)}
                    aria-label={`${t('addToPlaylist')}: ${a.name}`}
                  />
                  {order >= 0 && <span className="badge">{order + 1}</span>}
                  {a.name}
                </label>
                {AUDIO_CHANNELS.map((channel) => (
                  <button
                    key={channel}
                    type="button"
                    className={channel === 'music' ? '' : 'secondary'}
                    title={t('playOn', { channel: t(CHANNEL_LABEL[channel]) })}
                    aria-label={`${t('playOn', { channel: t(CHANNEL_LABEL[channel]) })}: ${a.name}`}
                    onClick={() => send({ type: 'audio.play', channel, assetId: a.id, loop })}
                  >
                    {channel === 'music' ? '▶' : <Icon name="tree" />}
                  </button>
                ))}
                <button
                  type="button"
                  className="secondary"
                  title={t('sfx')}
                  aria-label={`${t('sfx')}: ${a.name}`}
                  onClick={() => send({ type: 'sfx.play', assetId: a.id, volume: sfxVolume })}
                >
                  <Icon name="bell" />
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label={t('delete')}
                  onClick={() =>
                    adventureId &&
                    window.confirm(t('confirmDelete', { name: a.name })) &&
                    void api.del(`/api/adventures/${adventureId}/assets/${a.id}`)
                  }
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
        {pickedValid.length > 0 && (
          <div className="row">
            <span className="muted">{t('playlistFromSelection', { n: pickedValid.length })}</span>
            {AUDIO_CHANNELS.map((channel) => (
              <button
                key={channel}
                type="button"
                className="small"
                onClick={() => playPicked(channel)}
                data-testid={`playlist-${channel}`}
              >
                {t(CHANNEL_LABEL[channel])}
              </button>
            ))}
          </div>
        )}
        {tracks.length > 0 && (
          <label className="inline">
            <Icon name="bell" /> {t('sfxVolume')}
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={sfxVolume}
              onChange={(e) => setSfxVolume(Number(e.target.value))}
            />
          </label>
        )}
      </Section>
    </div>
  );
}
