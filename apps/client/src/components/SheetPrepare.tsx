import { useState } from 'react';
import {
  canPrepare,
  isAlwaysPrepared,
  isPreparable,
  isReady,
  preparedLimit,
  preparationActive,
  type Character,
} from '@vtt/shared';
import { useBook } from '../lib/book';
import { editionOf } from '../lib/edition';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';

type Props = { c: Character; editable: boolean; isGm: boolean };

/**
 * Zauber vorbereiten (D&D 5e: Kleriker, Druide, Paladin, Magier, 2024 auch Waldläufer): Auswahl
 * bis zur Grenze des Regelstands.
 * Spieler wählen beim ersten Mal und nach jeder langen Rast neu, die SL jederzeit.
 */
export function SheetPrepare({ c, editable, isGm }: Props) {
  // null = Stand aus dem Bogen (nach dem Speichern oder bei Änderungen von außen).
  const [draft, setDraft] = useState<readonly string[] | null>(null);
  const edition = useGame(editionOf);
  const limit = preparedLimit(edition, c, useBook());
  if (limit === null) return null;
  const spells = [...c.items.filter(isPreparable)].sort(
    (a, b) => (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name),
  );
  const always = new Set(spells.filter(isAlwaysPrepared).map((it) => it.name));
  const names = [...new Set(spells.map((it) => it.name))].filter((n) => !always.has(n));
  const fromSheet = preparationActive(c)
    ? names.filter((n) => spells.some((it) => it.name === n && isReady(c, it)))
    : [];
  const picked = draft ?? fromSheet;
  const open = canPrepare(c);
  const changeable = editable && (open || isGm);
  const toggle = (n: string) =>
    setDraft(picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n]);
  const save = () => {
    send({ type: 'character.prepare', id: c.id, spells: [...picked] });
    setDraft(null);
  };
  const status = isGm ? 'prepareGm' : open ? 'prepareOpen' : 'prepareLocked';

  return (
    <fieldset className="sheet-prepare" data-testid="sheet-prepare">
      <legend>{t('prepareTitle', { picked: picked.length, n: limit })}</legend>
      <p className="muted small">
        {t('prepareHint')} {editable && t(status)}
      </p>
      {always.size > 0 && (
        <p className="muted small" data-testid="prepare-always">
          {t('prepareAlwaysList', { list: [...always].join(', ') })}
        </p>
      )}
      {names.length === 0 && always.size === 0 && <p className="muted small">{t('prepareNone')}</p>}
      <div className="chargen-checks">
        {names.map((n) => {
          const on = picked.includes(n);
          const level = spells.find((it) => it.name === n)?.level ?? 1;
          return (
            <label key={n} className="check">
              <input
                type="checkbox"
                checked={on}
                disabled={!changeable || (!on && picked.length >= limit)}
                onChange={() => toggle(n)}
              />
              {n} <span className="muted">· {t('slotLevel', { level })}</span>
            </label>
          );
        })}
      </div>
      {changeable && names.length > 0 && (
        <button
          type="button"
          className="secondary small"
          disabled={draft === null && preparationActive(c)}
          onClick={save}
        >
          📖 {t('prepareSave')}
        </button>
      )}
    </fieldset>
  );
}
