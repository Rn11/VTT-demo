import { useRef, useState } from 'react';
import {
  putSoundTile,
  SOUND_LABEL_MAX,
  SOUNDBOARD_MAX,
  type Asset,
  type SoundTile,
} from '@vtt/shared';
import { PLAYER_COLORS } from '@vtt/shared/constants';
import { audioScene } from '../lib/sceneAudio';
import { playTile } from '../lib/soundboard';
import { useRunningSounds } from '../lib/soundPlayer';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';
import { Modal, Section } from './ui';

const KEYS = [...'abcdefghijklmnopqrstuvwxyz'];
const DEFAULT_VOLUME = 0.8;

/** Neue ID; `crypto.randomUUID` fehlt ohne HTTPS (Spieltisch im Heimnetz). */
const newTileId = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const newTile = (track: Asset, count: number): SoundTile => ({
  id: newTileId(),
  assetId: track.id,
  label: track.name.trim().slice(0, SOUND_LABEL_MAX).trim() || '?',
  color: PLAYER_COLORS[count % PLAYER_COLORS.length]!,
  volume: DEFAULT_VOLUME,
  key: null,
  loop: false,
});

const save = (tiles: SoundTile[]) => send({ type: 'soundboard.set', tiles });

function TileDialog({
  tile,
  tracks,
  onClose,
}: {
  tile: SoundTile;
  tracks: Asset[];
  onClose: () => void;
}) {
  const tiles = useGame((s) => s.soundboard);
  const [draft, setDraft] = useState(tile);
  const change = (part: Partial<SoundTile>) => setDraft((d) => ({ ...d, ...part }));
  const known = tiles.some((x) => x.id === tile.id);
  const label = draft.label.trim();
  /** Wer die Taste schon hat (gibt sie beim Speichern ab). */
  const owner = (key: string) => tiles.find((x) => x.key === key && x.id !== tile.id)?.label;

  /** Anderes Geräusch: Name mitziehen, solange er noch der alte Titel ist. */
  const chooseTrack = (assetId: string) => {
    const old = tracks
      .find((a) => a.id === draft.assetId)
      ?.name.slice(0, SOUND_LABEL_MAX)
      .trim();
    const next = tracks
      .find((a) => a.id === assetId)
      ?.name.slice(0, SOUND_LABEL_MAX)
      .trim();
    change({ assetId, ...(label === old && next ? { label: next } : {}) });
  };

  return (
    <Modal title={known ? t('tileEdit') : t('tileNew')} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!label) return;
          if (save(putSoundTile(tiles, { ...draft, label }))) onClose();
        }}
      >
        <label>
          {t('tileSound')}
          <select value={draft.assetId} onChange={(e) => chooseTrack(e.target.value)}>
            {tracks.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('tileLabel')}
          <input
            value={draft.label}
            maxLength={SOUND_LABEL_MAX}
            required
            onChange={(e) => change({ label: e.target.value })}
          />
        </label>
        <label>
          {t('tileKey')}
          <select value={draft.key ?? ''} onChange={(e) => change({ key: e.target.value || null })}>
            <option value="">{t('tileNoKey')}</option>
            {KEYS.map((key) => {
              const other = owner(key);
              return (
                <option key={key} value={key}>
                  {t('macroKey', { key: key.toUpperCase() })}
                  {other ? ` (${other})` : ''}
                </option>
              );
            })}
          </select>
        </label>
        <label className="inline">
          {t('tileVolume')}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={draft.volume}
            onChange={(e) => change({ volume: Number(e.target.value) })}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={draft.loop}
            onChange={(e) => change({ loop: e.target.checked })}
          />
          {t('tileLoop')}
        </label>
        <div className="tile-colors" role="group" aria-label={t('tileColor')}>
          {PLAYER_COLORS.map((color, i) => (
            <button
              key={color}
              type="button"
              className="tile-color"
              style={{ background: color }}
              aria-label={`${t('tileColor')} ${i + 1}`}
              aria-pressed={draft.color === color}
              onClick={() => change({ color })}
            />
          ))}
        </div>
        <div className="row">
          <button type="submit" disabled={!label}>
            {t('save')}
          </button>
          {known && (
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (save(tiles.filter((x) => x.id !== tile.id))) onClose();
              }}
            >
              {t('delete')}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

/** Alles, was gerade läuft, einzeln oder zusammen abbrechen. */
function RunningSounds({ tracks, onStop }: { tracks: Asset[]; onStop: () => void }) {
  const loops = useGame((s) => s.loops);
  const tiles = useGame((s) => s.soundboard);
  const scenes = useGame((s) => s.scenes);
  const plays = useRunningSounds((s) => s.plays);
  if (loops.length === 0 && plays.length === 0) return null;
  const nameOf = (assetId: string) =>
    tiles.find((x) => x.assetId === assetId && !x.loop)?.label ??
    tracks.find((a) => a.id === assetId)?.name ??
    '?';
  const running = [
    ...loops.map(({ id, tileId, sceneId }) => {
      const label = tiles.find((x) => x.id === tileId)?.label ?? '?';
      const scene = sceneId ? scenes[sceneId]?.name : undefined;
      const stop = () =>
        tileId && send({ type: 'sfx.loop', tileId, on: false, ...(sceneId ? { sceneId } : {}) });
      return { id, loop: true, name: scene ? `${label} (${scene})` : label, stop };
    }),
    ...plays.map(({ id, assetId }) => ({
      id,
      loop: false,
      name: nameOf(assetId),
      stop: () => send({ type: 'sfx.stop', id }),
    })),
  ];
  return (
    <div
      className="running-sounds"
      role="group"
      aria-label={t('soundsRunning')}
      data-testid="running-sounds"
    >
      {running.map((x) => (
        <button
          key={x.id}
          type="button"
          className="secondary small"
          aria-label={t('soundStop', { name: x.name })}
          title={t('soundStop', { name: x.name })}
          onClick={() => {
            x.stop();
            onStop();
          }}
        >
          {x.loop && <Icon name="redo" />}
          <span className="sound-tile-label">{x.name}</span> ✕
        </button>
      ))}
      {running.length > 1 && (
        <button
          type="button"
          className="small"
          onClick={() => {
            send({ type: 'sfx.stop', id: null });
            onStop();
          }}
        >
          {t('soundStopAll')}
        </button>
      )}
    </div>
  );
}

/**
 * Klangbrett der SL: ein Klick (oder Umschalt+Buchstabe) spielt das Geräusch einmal ab; Kacheln mit
 * Schleife laufen bis zum nächsten Klick.
 */
export function Soundboard({ tracks }: { tracks: Asset[] }) {
  const tiles = useGame((s) => s.soundboard);
  const loops = useGame((s) => s.loops);
  const scene = useGame(audioScene);
  const looping = (id: string) =>
    loops.some((l) => l.tileId === id && (l.sceneId ?? null) === scene);
  const board = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<SoundTile | null>(null);
  const first = tracks[0];
  if (!first && tiles.length === 0) return null;
  return (
    <Section
      title={t('soundboard')}
      actions={
        <div className="row">
          {tiles.length > 0 && (
            <button
              type="button"
              className="secondary small"
              aria-pressed={editing}
              onClick={() => setEditing((e) => !e)}
            >
              {editing ? t('tileEditDone') : t('edit')}
            </button>
          )}
          {first && tiles.length < SOUNDBOARD_MAX && (
            <button
              type="button"
              className="small"
              onClick={() => setOpen(newTile(first, tiles.length))}
            >
              {t('tileAdd')}
            </button>
          )}
        </div>
      }
    >
      {tiles.length === 0 && <p className="muted">{t('soundboardHint')}</p>}
      {/* Der Stopp-Knopf verschwindet: Fokus bleibt so in der Nähe (Tastatur, Vorleser). */}
      <RunningSounds tracks={tracks} onStop={() => board.current?.focus({ preventScroll: true })} />
      <div
        ref={board}
        tabIndex={-1}
        role="group"
        aria-label={t('soundboard')}
        className="soundboard"
        data-testid="soundboard"
      >
        {tiles.map((x) => (
          <button
            key={x.id}
            type="button"
            className="sound-tile"
            style={{ borderColor: x.color }}
            title={x.key ? t('macroKey', { key: x.key.toUpperCase() }) : x.label}
            aria-pressed={x.loop && !editing ? looping(x.id) : undefined}
            aria-keyshortcuts={x.key ? `Shift+${x.key.toUpperCase()}` : undefined}
            onClick={() => (editing ? setOpen(x) : playTile(x))}
          >
            <Icon name={editing ? 'pencil' : x.loop ? 'redo' : 'bell'} />
            <span className="sound-tile-label">{x.label}</span>
            {x.key && <kbd aria-hidden="true">{x.key.toUpperCase()}</kbd>}
          </button>
        ))}
      </div>
      {open && <TileDialog tile={open} tracks={tracks} onClose={() => setOpen(null)} />}
    </Section>
  );
}
