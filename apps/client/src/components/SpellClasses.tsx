import { DND_CLASSES, DND_CLASS_KEYS, OWN_CLASS_PREFIX } from '@vtt/shared';
import { useBook } from '../lib/book';
import { parentName } from '../lib/buildFacts';
import { t } from '../i18n';

const CASTERS = DND_CLASS_KEYS.filter((k) => DND_CLASSES[k].caster !== 'none');
const same = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** Klassen, auf deren Liste ein eigener Zauber steht (D&D 5e). */
export function SpellClasses({
  value,
  onChange,
}: {
  value: readonly string[];
  onChange: (classes: string[]) => void;
}) {
  const own = Object.values(useBook().classes)
    .filter((c) => !c.srd && c.cast)
    .map((c) => OWN_CLASS_PREFIX + c.name[0]);
  const known: string[] = [...CASTERS, ...own];
  // Inzwischen gelöschte Klassen bleiben abwählbar.
  const options = [...known, ...value.filter((v) => !known.some((k) => same(k, v)))];
  const isOn = (k: string) => value.some((v) => same(v, k));
  const toggle = (k: string) =>
    onChange(isOn(k) ? value.filter((v) => !same(v, k)) : [...value, k]);
  return (
    <fieldset className="chargen-checks" data-testid="spell-classes">
      <legend>{t('spellClasses')}</legend>
      <p className="muted small" style={{ gridColumn: '1 / -1' }}>
        {t('spellClassesHint')}
      </p>
      {options.map((k) => (
        <label key={k} className="check">
          <input type="checkbox" checked={isOn(k)} onChange={() => toggle(k)} />
          {parentName(k)}
        </label>
      ))}
    </fieldset>
  );
}
