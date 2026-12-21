import { useMemo, useState, type FormEvent } from 'react';
import { MACRO_COMMAND_MAX, MACRO_LABEL_MAX, macroLabel, type Macro } from '@vtt/shared';
import { commandMacro, macroSources } from '../lib/macros';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Modal } from './ui';

/** Auswahlwerte: Chat-Befehl, unverändertes Makro oder `Gruppe.Eintrag`. */
const COMMAND = 'command';
const KEEP = 'keep';

/** Platz der Makroleiste belegen, umbenennen oder leeren (auch ohne Ziehen bedienbar). */
export function MacroDialog({
  slot,
  macro,
  onClose,
}: {
  slot: number;
  macro: Macro | null;
  onClose: () => void;
}) {
  // Beim Öffnen einmal sammeln: die Auswahl soll sich unter der Hand nicht verschieben.
  const groups = useMemo(() => macroSources(useGame.getState()), []);
  const [source, setSource] = useState(macro && macro.kind !== 'command' ? KEEP : COMMAND);
  const [text, setText] = useState(macro?.kind === 'command' ? macro.text : '');
  const [label, setLabel] = useState(macro?.label ?? '');

  const picked = (value: string): Macro | null => {
    if (value === KEEP) return macro;
    if (value === COMMAND)
      return commandMacro(text, macro?.kind === 'command' ? macro.to : undefined);
    const [g, i] = value.split('.').map(Number);
    return groups[g!]?.macros[i!] ?? null;
  };
  const chosen = picked(source);

  const pick = (value: string) => {
    setSource(value);
    setLabel(value === COMMAND ? '' : (picked(value)?.label ?? ''));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!chosen) return;
    const named = label.trim() ? macroLabel(label) : chosen.label;
    if (send({ type: 'macro.set', slot, macro: { ...chosen, label: named } })) onClose();
  };
  const clear = () => {
    if (send({ type: 'macro.set', slot, macro: null })) onClose();
  };

  return (
    <Modal title={t('macroSlotTitle', { n: slot + 1 })} onClose={onClose}>
      <form className="stack" onSubmit={submit} data-testid="macro-dialog">
        <label>
          {t('macroSource')}
          <select
            aria-label={t('macroSource')}
            value={source}
            onChange={(e) => pick(e.target.value)}
          >
            {macro && macro.kind !== 'command' && (
              <option value={KEEP}>{t('macroKeep', { name: macro.label })}</option>
            )}
            <option value={COMMAND}>{t('macroCommand')}</option>
            {groups.map((g, gi) => (
              <optgroup key={gi} label={g.title}>
                {g.macros.map((m, i) => (
                  <option key={i} value={`${gi}.${i}`}>
                    {m.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {source === COMMAND && (
          <label>
            {t('macroCommandText')}
            <input
              value={text}
              maxLength={MACRO_COMMAND_MAX}
              placeholder={t('macroCommandPlaceholder')}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
        )}
        <label>
          {t('macroLabel')}
          <input
            value={label}
            maxLength={MACRO_LABEL_MAX}
            placeholder={chosen?.label ?? ''}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
        <div className="row">
          <button type="submit" disabled={!chosen}>
            {t('save')}
          </button>
          {macro && (
            <button type="button" className="secondary" onClick={clear}>
              {t('macroClear')}
            </button>
          )}
          <button type="button" className="link" onClick={onClose}>
            {t('cancel')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
