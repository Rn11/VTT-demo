import { useEffect, useState } from 'react';
import type { Advantage, Macro } from '@vtt/shared';
import { MACRO_SLOT_ATTR, macroDragProps, useMacroDrag } from '../lib/macroDrag';
import { canPlace, macroHint, macroProblem, runMacro } from '../lib/macros';
import { isTypingTarget, macroSlotFor } from '../lib/shortcuts';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { Icon, type IconName } from './Icon';
import { MacroDialog } from './MacroDialog';

const ICONS: Record<Macro['kind'], IconName> = {
  quick: 'swords',
  command: 'speak',
  check: 'dice',
  table: 'scroll',
  request: 'people',
};

/** Auf-/zugeklappt merkt sich der Browser; ohne Wahl ist die Leiste offen, sobald etwas darauf liegt. */
const OPEN_KEY = 'vtt.macroBar';

function readOpen(): boolean | null {
  try {
    const v = localStorage.getItem(OPEN_KEY);
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}

function saveOpen(open: boolean): void {
  try {
    localStorage.setItem(OPEN_KEY, open ? '1' : '0');
  } catch {
    /* privates Fenster o. Ä. */
  }
}

/** Taste zum Platz: 1 … 9, 0. */
const keyOf = (slot: number) => String((slot + 1) % 10);

function Slot({
  slot,
  macro,
  editing,
  onEdit,
}: {
  slot: number;
  macro: Macro | null;
  editing: boolean;
  onEdit: () => void;
}) {
  const over = useMacroDrag((s) => s.over === slot);
  const hint = useGame((s) => (macro ? macroHint(s, macro) : t('macroEmpty')));
  const broken = useGame((s) => macro !== null && macroProblem(s, macro) !== null);
  const name = macro ? `${macro.label} – ${hint}` : hint;
  return (
    <button
      type="button"
      className={`macro-slot${macro ? '' : ' empty'}${over ? ' over' : ''}${broken ? ' broken' : ''}`}
      data-testid="macro-slot"
      title={`${name} (${t('macroKey', { key: keyOf(slot) })})`}
      aria-label={`${keyOf(slot)}: ${name}`}
      onClick={() => (macro && !editing ? runMacro(macro) : onEdit())}
      onContextMenu={(e) => {
        e.preventDefault();
        onEdit();
      }}
      {...{ [MACRO_SLOT_ATTR]: slot }}
      {...macroDragProps(() => macro, slot)}
    >
      <kbd aria-hidden="true">{keyOf(slot)}</kbd>
      {macro && (
        <>
          <Icon name={ICONS[macro.kind]} size={16} />
          <span className="macro-label">{macro.label}</span>
        </>
      )}
    </button>
  );
}

const MODES: { mode: Advantage; key: TextKey; label: string }[] = [
  { mode: 'advantage', key: 'advAdvantage', label: '▲' },
  { mode: 'disadvantage', key: 'advDisadvantage', label: '▼' },
];

/** Vorteil/Nachteil fürs nächste Makro; dieselbe Wahl wie im Würfelfeld, nochmal klicken = normal. */
function RollModeToggle() {
  const mode = useGame((s) => s.rollMode);
  const setMode = useGame((s) => s.setRollMode);
  return (
    <div className="macro-mode" role="group" aria-label={t('macroMode')} title={t('advHint')}>
      {MODES.map((m) => (
        <button
          key={m.mode}
          type="button"
          className="macro-toggle"
          aria-pressed={mode === m.mode}
          aria-label={t(m.key)}
          onClick={() => setMode(mode === m.mode ? 'normal' : m.mode)}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

/** Vorschau am Zeiger während des Ziehens. */
function MacroGhost() {
  const { macro, x, y, over } = useMacroDrag();
  if (!macro) return null;
  return (
    <div
      className={`comp-ghost${over !== null ? ' ok' : ''}`}
      style={{ transform: `translate(${x + 14}px, ${y + 14}px)` }}
      aria-hidden="true"
    >
      {macro.label}
    </div>
  );
}

/** Makroleiste unten über der Karte: zehn Plätze, Umschalt+1–0 löst aus. */
export function MacroBar() {
  const macros = useGame((s) => s.macros);
  const dragged = useMacroDrag((s) => s.macro);
  const placeable = useGame((s) => dragged !== null && canPlace(s, dragged));
  const [chosen, setChosen] = useState(readOpen);
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<number | null>(null);
  // Eingeklappt lösen die Tasten weiter aus: eine offene Wahl bleibt sichtbar.
  const modeSet = useGame((s) => s.rollMode !== 'normal');
  const open = placeable || (chosen ?? macros.some(Boolean));

  useEffect(() => {
    // Vor den übrigen Kürzeln (Capture): Umschalt+7 ist auf deutschen Tastaturen „/“.
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented) return;
      const slot = macroSlotFor({
        code: e.code,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        typing: isTypingTarget(e.target),
      });
      const macro = slot === null ? null : useGame.getState().macros[slot];
      if (!macro || document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      // Gehaltene Taste: schlucken, aber nicht mehrfach auslösen.
      if (!e.repeat) runMacro(macro);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const toggle = () => {
    saveOpen(!open);
    setChosen(!open);
    setEditing(false);
  };

  return (
    <>
      <section className="macro-bar" aria-label={t('macroBar')} data-testid="macro-bar">
        <button
          type="button"
          className="macro-toggle"
          aria-expanded={open}
          title={t('macroBarHint')}
          aria-label={t('macroBar')}
          onClick={toggle}
        >
          <Icon name="keyboard" size={18} />
        </button>
        {(open || modeSet) && <RollModeToggle />}
        {open && (
          <>
            <div className="macro-slots">
              {macros.map((m, i) => (
                <Slot key={i} slot={i} macro={m} editing={editing} onEdit={() => setDialog(i)} />
              ))}
            </div>
            <button
              type="button"
              className="macro-toggle"
              aria-pressed={editing}
              title={t('macroEditHint')}
              aria-label={t('macroEdit')}
              onClick={() => setEditing(!editing)}
            >
              <Icon name="pencil" size={16} />
            </button>
          </>
        )}
      </section>
      <MacroGhost />
      {dialog !== null && (
        <MacroDialog slot={dialog} macro={macros[dialog] ?? null} onClose={() => setDialog(null)} />
      )}
    </>
  );
}
