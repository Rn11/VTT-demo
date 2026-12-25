import { useEffect, useState } from 'react';
import {
  getTemplate,
  type RefreshChange,
  type RefreshPreview,
  type RefreshSheet,
} from '@vtt/shared';
import { api } from '../lib/api';
import { shownSceneId, useGame } from '../lib/store';
import { sheetText, t, type TextKey } from '../i18n';
import { Modal } from './ui';

type Scope = { kind: 'scene' | 'adventure' } | { kind: 'character'; id: string };

/** So viele Namen ohne Eintrag stehen da, danach nur die Anzahl. */
const UNKNOWN_SHOWN = 8;

/** Werte ohne eigenes Feld im Bogen. */
const HIDDEN_VALUES: Readonly<Record<string, TextKey>> = {
  casterLevel: 'refreshCasterLevel',
  spellAttack: 'refreshSpellAttack',
};
/** Angaben einer Zeile, die am Tisch einen Namen haben; der Rest heißt „weitere Angaben“. */
const FIELD_KEY: Readonly<Record<string, TextKey>> = {
  ...{ expression: 'refreshRoll', roll: 'refreshRoll', note: 'refreshText' },
  ...{ save: 'refreshSave', onHit: 'refreshOnHit', hitEffect: 'refreshOnHit' },
  ...{ range: 'refreshRange', damageType: 'refreshDamageType', cost: 'refreshCost' },
  ...{ uses: 'refreshUses', usesMax: 'refreshUses', atWill: 'refreshUses', level: 'spellLevel' },
};
const HOW_KEY = {
  new: 'refreshNew',
  changed: 'refreshChanged',
  gone: 'refreshGone',
} as const satisfies Record<RefreshChange['how'], TextKey>;

/** Bezeichnung eines Bogenwerts in der Sprache der Oberfläche. */
function valueName(templateId: string, key: string): string {
  const field = getTemplate(templateId)
    .sections.flatMap((s) => s.fields)
    .find((f) => f.key === key);
  if (field) return sheetText(field.label);
  const slot = /^slot(Max)?(\d)$/.exec(key);
  if (slot) return `${t('spellSlots')} ${slot[2]}${slot[1] ? ' (max.)' : ''}`;
  return HIDDEN_VALUES[key] ? t(HIDDEN_VALUES[key]) : key;
}

const fieldNames = (fields: readonly string[]): string =>
  [...new Set(fields.map((f) => t(FIELD_KEY[f] ?? 'refreshOther')))].join(', ');

function changeText(templateId: string, c: RefreshChange): string {
  if (c.part === 'value') {
    const name = valueName(templateId, c.name);
    if (c.from !== undefined && c.to !== undefined) return `${name}: ${c.from} → ${c.to}`;
    if (c.to !== undefined) return `${name}: ${c.to}`;
    return `${name}: ${t(HOW_KEY[c.how])}`;
  }
  const what = c.fields?.length ? fieldNames(c.fields) : t(HOW_KEY[c.how]);
  return `${c.name}: ${what}`;
}

function Changes({ list, templateId }: { list: readonly RefreshChange[]; templateId: string }) {
  return (
    <ul className="small">
      {list.map((c, i) => (
        <li key={i}>{changeText(templateId, c)}</li>
      ))}
    </ul>
  );
}

function SheetRow({
  sheet,
  picked,
  open,
  onPick,
}: {
  sheet: RefreshSheet;
  picked: boolean;
  open: boolean;
  onPick: (on: boolean) => void;
}) {
  const templateId = useGame((s) => s.characters[sheet.id]?.templateId ?? 'dnd5e');
  return (
    <li className="refresh-sheet" data-testid="refresh-sheet">
      <input
        type="checkbox"
        checked={picked}
        aria-label={sheet.name}
        onChange={(e) => onPick(e.target.checked)}
      />
      <details open={open}>
        <summary>
          <strong>{sheet.name}</strong>{' '}
          <span className="muted small">
            {sheet.entry} · {t('refreshCount', { n: sheet.changes.length })}
          </span>
        </summary>
        {sheet.guessed && <p className="muted small">{t('refreshGuessed')}</p>}
        <Changes list={sheet.changes} templateId={templateId} />
        {sheet.kept.length > 0 && (
          <div className="muted" data-testid="refresh-kept">
            <span className="small">{t('refreshKept')}</span>
            <Changes
              // Behalten: „Wert am Bogen (Kompendium: …)“ liest sich wie eine Änderung, darum nur Namen.
              list={sheet.kept.map(({ from: _f, to: _t, ...c }) => c)}
              templateId={templateId}
            />
          </div>
        )}
      </details>
    </li>
  );
}

/** Gesetzte Monster mit dem Kompendium abgleichen: Vorschau je Bogen, dann übernehmen (nur SL). */
export function MonsterRefresh({
  characterId,
  onClose,
}: {
  characterId?: string;
  onClose: () => void;
}) {
  const adventureId = useGame((s) => s.adventure?.id);
  const sceneId = useGame(shownSceneId);
  const [scope, setScope] = useState<Scope>(
    characterId ? { kind: 'character', id: characterId } : { kind: 'scene' },
  );
  const [sheets, setSheets] = useState<RefreshSheet[] | null>(null);
  const [unknown, setUnknown] = useState<readonly string[]>([]);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `/api/adventures/${adventureId}/refresh`;
  const query =
    scope.kind === 'character'
      ? `?character=${encodeURIComponent(scope.id)}`
      : scope.kind === 'scene' && sceneId
        ? `?scene=${encodeURIComponent(sceneId)}`
        : '';

  useEffect(() => {
    let alive = true;
    setSheets(null);
    setUnknown([]);
    setError(null);
    api
      .get<RefreshPreview>(url + query)
      .then((r) => {
        if (!alive) return;
        setSheets(r.sheets);
        setUnknown(r.unknown);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [url, query, done]);

  const ids = (sheets ?? []).map((s) => s.id).filter((id) => !skipped.has(id));
  const pick = (id: string, on: boolean) =>
    setSkipped((old) => new Set(on ? [...old].filter((x) => x !== id) : [...old, id]));
  const apply = () => {
    setBusy(true);
    setError(null);
    api
      .post<{ count: number }>(url, { ids })
      .then((r) => setDone((n) => (n ?? 0) + r.count))
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };

  return (
    <Modal title={t('refreshTitle')} onClose={onClose}>
      <div className="stack" data-testid="monster-refresh">
        <p className="muted small">{t('refreshHint')}</p>
        {scope.kind !== 'character' && (
          <div className="row" role="group" aria-label={t('refreshScope')}>
            {(['scene', 'adventure'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className={scope.kind === kind ? 'small' : 'small secondary'}
                aria-pressed={scope.kind === kind}
                onClick={() => setScope({ kind })}
              >
                {t(kind === 'scene' ? 'refreshScene' : 'refreshAdventure')}
              </button>
            ))}
          </div>
        )}
        {done !== null && <p role="status">{t('refreshDone', { n: done })}</p>}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {!sheets && !error && <p className="muted">…</p>}
        {sheets?.length === 0 && done === null && !unknown.length && <p>{t('refreshNothing')}</p>}
        {sheets && sheets.length > 0 && (
          <ul className="refresh-list">
            {sheets.map((s) => (
              <SheetRow
                key={s.id}
                sheet={s}
                picked={!skipped.has(s.id)}
                open={sheets.length === 1}
                onPick={(on) => pick(s.id, on)}
              />
            ))}
          </ul>
        )}
        {unknown.length > 0 && (
          <p className="muted" data-testid="refresh-unknown">
            {t('refreshUnknown', {
              names:
                unknown.slice(0, UNKNOWN_SHOWN).join(', ') +
                (unknown.length > UNKNOWN_SHOWN ? ` … (${unknown.length})` : ''),
            })}
          </p>
        )}
        <div className="row end">
          <button type="button" className="secondary" onClick={onClose}>
            {t('close')}
          </button>
          {ids.length > 0 && (
            <button type="button" disabled={busy} onClick={apply}>
              {t('refreshApply', { n: ids.length })}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
