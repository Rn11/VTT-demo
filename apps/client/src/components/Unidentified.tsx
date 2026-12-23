import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { LOOT_NOTE_MAX, type IdentifyWay, type ItemPlace } from '@vtt/shared';
import { actorId, useSpectator } from '../lib/rights';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { identifyOptions, suggestCover, type Cover, type Goods } from '../lib/unidentified';
import { t, type TextKey } from '../i18n';

const WAY_LABEL: Record<IdentifyWay, TextKey> = {
  spell: 'identifySpell',
  ritual: 'identifyRitual',
  rest: 'identifyRest',
};
const WAY_HINT: Record<IdentifyWay, TextKey> = {
  spell: 'identifySpellHint',
  ritual: 'identifyRitualHint',
  rest: 'identifyRestHint',
};

/** Decknamen vergeben; ohne Eingabe gilt der Vorschlag. */
function CoverForm({
  start,
  noteMax,
  onSave,
  onCancel,
}: {
  start: Cover;
  noteMax: number;
  onSave: (cover: Cover) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(start.name);
  const [note, setNote] = useState(start.note);
  const save = () => name.trim() && onSave({ name: name.trim(), note: note.trim() });
  // Kein <form>: Der Baustein steht auch in Formularen (Belohnung).
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    // Escape schließt nur dieses Formular, nicht den Dialog darum.
    e.stopPropagation();
    if (e.key === 'Enter') save();
    else onCancel();
  };
  return (
    <div className="cover-form" role="group" aria-label={t('itemMask')}>
      <input
        aria-label={t('coverName')}
        placeholder={t('coverName')}
        maxLength={80}
        value={name}
        autoFocus
        onFocus={(e) => e.target.select()}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <input
        aria-label={t('coverNote')}
        placeholder={t('coverNote')}
        maxLength={noteMax}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="row">
        <button type="button" className="small" disabled={!name.trim()} onClick={save}>
          {t('itemMask')}
        </button>
        <button type="button" className="secondary small" onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
      <p className="muted small">{t('itemMaskHint')}</p>
    </div>
  );
}

/** SL: verdecken, die Wahrheit lesen, erkennen lassen. */
export function GmUnidentified({
  goods,
  noteMax = LOOT_NOTE_MAX,
  onMask,
  onReveal,
}: {
  goods: Goods;
  noteMax?: number;
  onMask: (cover: Cover) => void;
  onReveal: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const secret = goods.stats?.secret;
  // Nach dem Formular zurück auf den Knopf, der es geöffnet hat.
  const opener = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) opener.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  if (editing)
    return (
      <CoverForm
        start={
          secret
            ? { name: goods.name, note: secret.real?.shown ?? goods.note }
            : suggestCover(goods)
        }
        noteMax={noteMax}
        onCancel={() => setEditing(false)}
        onSave={(cover) => {
          onMask(cover);
          setEditing(false);
        }}
      />
    );
  if (!secret)
    return (
      <button
        ref={opener}
        type="button"
        className="link small mask-item"
        aria-label={`${t('itemMask')}: ${goods.name}`}
        title={t('itemMaskHint')}
        disabled={!goods.name.trim()}
        onClick={() => setEditing(true)}
      >
        ❔ {t('itemMask')}
      </button>
    );
  return (
    <div className="unidentified small" data-testid="unidentified">
      <span title={secret.real?.note}>
        ❔ {t('itemReally')} <strong>{secret.real?.name ?? goods.name}</strong>
      </span>
      <button
        type="button"
        className="small"
        aria-label={`${t('itemReveal')}: ${goods.name}`}
        onClick={onReveal}
      >
        {t('itemReveal')}
      </button>
      <button
        ref={opener}
        type="button"
        className="secondary small"
        aria-label={`${t('coverChange')}: ${goods.name}`}
        onClick={() => setEditing(true)}
      >
        {t('coverChange')}
      </button>
    </div>
  );
}

/** Spieler: unerkannt, dazu die Wege, die eigene Charaktere gerade haben. */
function PlayerUnidentified({ at, name }: { at: ItemPlace; name: string }) {
  const characters = useGame((s) => s.characters);
  const me = useGame((s) => actorId(s.me));
  const spectator = useSpectator();
  const options = useMemo(
    () =>
      spectator || !me
        ? []
        : identifyOptions(Object.values(characters).filter((c) => c.ownerPlayerId === me)),
    [characters, me, spectator],
  );
  const many = new Set(options.map((o) => o.c.id)).size > 1;
  return (
    <div className="unidentified small" data-testid="unidentified">
      <span className="muted" title={t('itemUnknownHint')}>
        ❔ {t('itemUnknown')}
      </span>
      {options.map(({ c, way, blocked }) => (
        <button
          key={`${c.id}-${way}`}
          type="button"
          className="secondary small"
          title={t(WAY_HINT[way])}
          aria-label={`${t(WAY_LABEL[way])}: ${name}${many ? ` (${c.name})` : ''}`}
          disabled={blocked}
          onClick={() => send({ type: 'item.identify', at, by: { characterId: c.id, way } })}
        >
          {many && `${c.name}: `}
          {t(WAY_LABEL[way])}
        </button>
      ))}
    </div>
  );
}

/** Unerkanntes an seinem Platz (Bogen, Gruppe, Laden): SL verwaltet, Spieler erkennen. */
export function Unidentified({ goods, at }: { goods: Goods; at: ItemPlace }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  if (isGm)
    return (
      <GmUnidentified
        goods={goods}
        onMask={(cover) => send({ type: 'item.mask', at, ...cover })}
        onReveal={() => send({ type: 'item.identify', at })}
      />
    );
  return goods.stats?.secret ? <PlayerUnidentified at={at} name={goods.name} /> : null;
}
