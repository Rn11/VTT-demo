import { useState } from 'react';
import { LOOKS_MAX, LOOK_LABEL_MAX, type LookPatch, type Token, type TokenLook } from '@vtt/shared';
import { t } from '../i18n';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { tokenRing } from '../lib/tokenRing';
import { TokenImagePicker } from './TokenImagePicker';

const SIZE_MIN = 0.25;
const SIZE_MAX = 20;

interface FieldProps {
  label: string;
  value: string;
  placeholder?: string;
  maxLength?: number;
  narrow?: boolean;
  /** Übernimmt beim Verlassen des Felds; Ungültiges fällt weg, der alte Wert kommt zurück. */
  onCommit: (value: string) => void;
}

/** Eingabefeld, das erst beim Verlassen oder mit Enter speichert. */
function CommitField({ label, value, narrow, onCommit, ...rest }: FieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== value) onCommit(draft.trim());
    setDraft(null);
  };
  return (
    <label className="inline">
      <span className="nowrap">{label}</span>
      <input
        {...rest}
        className={narrow ? 'narrow' : undefined}
        inputMode={narrow ? 'decimal' : undefined}
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  );
}

interface RowProps {
  token: Token;
  look: TokenLook;
}

function LookRow({ token, look }: RowProps) {
  const ownerColor = useGame((s) => s.players[token.ownerPlayerId ?? '']?.color ?? null);
  const base = token.looks?.base;
  // Nur das geänderte Feld: Die Antwort auf die vorige Eingabe kann noch unterwegs sein.
  const edit = (patch: LookPatch) =>
    send({ type: 'token.look.edit', id: token.id, look: look.id, patch });
  const setSize = (raw: string) => {
    const size = Number(raw.replace(',', '.'));
    if (!raw) edit({ size: null });
    else if (size >= SIZE_MIN && size <= SIZE_MAX) edit({ size });
  };
  return (
    <li className="stack token-look">
      <div className="row">
        <CommitField
          label={t('lookLabel')}
          value={look.label}
          maxLength={LOOK_LABEL_MAX}
          onCommit={(label) => label && edit({ label })}
        />
        <LookSwitch token={token} id={look.id} />
        <button
          type="button"
          className="icon"
          aria-label={t('lookRemove', { name: look.label })}
          title={t('lookRemove', { name: look.label })}
          onClick={() => send({ type: 'token.look.remove', id: token.id, look: look.id })}
        >
          ✕
        </button>
      </div>
      <TokenImagePicker
        value={look.assetId}
        onChange={(assetId) => edit({ assetId })}
        ring={tokenRing(token, ownerColor)}
      />
      <div className="row">
        <CommitField
          label={t('name')}
          value={look.name ?? ''}
          placeholder={base?.name ?? token.name}
          maxLength={120}
          onCommit={(name) => edit({ name: name || null })}
        />
        <CommitField
          label={t('size')}
          value={look.size?.toString() ?? ''}
          placeholder={String(base?.size ?? token.size)}
          narrow
          onCommit={setSize}
        />
      </div>
    </li>
  );
}

function LookSwitch({ token, id }: { token: Token; id: string | null }) {
  const active = (token.looks?.shown ?? null) === id;
  return (
    <button
      type="button"
      className={active ? 'small' : 'secondary small'}
      aria-pressed={active}
      onClick={() => send({ type: 'token.look', id: token.id, look: id })}
    >
      {active ? t('lookShown') : t('lookShow')}
    </button>
  );
}

/** Weitere Bilder einer Figur anlegen und umschalten (nur SL; Änderungen gelten sofort). */
export function TokenLooks({ token }: { token: Token }) {
  const list = token.looks?.list ?? [];
  return (
    <fieldset className="stack" data-testid="token-looks">
      <legend>{t('looksTitle')}</legend>
      <p className="muted small">{t('looksHint')}</p>
      {list.length > 0 && (
        <div className="row">
          <span className="grow">{t('lookBase')}</span>
          <LookSwitch token={token} id={null} />
        </div>
      )}
      <ul className="token-looks">
        {list.map((look) => (
          <LookRow key={look.id} token={token} look={look} />
        ))}
      </ul>
      {list.length < LOOKS_MAX - 1 && (
        <button
          type="button"
          className="secondary small"
          onClick={() =>
            send({
              ...{ type: 'token.look.add', id: token.id },
              label: t('lookNew', { n: String(list.length + 2) }),
            })
          }
        >
          {t('lookAdd')}
        </button>
      )}
    </fieldset>
  );
}
