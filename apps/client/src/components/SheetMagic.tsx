import {
  MAGIC_ABILITIES,
  MAGIC_ADD_MAX,
  MAGIC_BONUS_MAX,
  MAGIC_SCORE_MAX,
  magicActive,
  magicOf,
  type MagicAbility,
  type MagicProps,
  type SheetItem,
} from '@vtt/shared';
import { SAVE_ABILITY_KEY } from '../lib/save';
import { CommitInput, parseCount } from './CommitInput';
import { USES_MAX } from './SheetUses';
import { t, type TextKey } from '../i18n';

interface Props {
  it: SheetItem;
  editable: boolean;
  onChange: (magic: MagicProps | undefined) => void;
  /** Höchstzahl der Ladungen setzen (null = keine). */
  onCharges: (max: number | null) => void;
}

type BonusKey = 'bonus' | 'ac' | 'saves' | 'spell' | 'spellDc';
const BONUS_FIELDS: { key: BonusKey; label: TextKey }[] = [
  { key: 'bonus', label: 'magicBonus' },
  { key: 'ac', label: 'magicAc' },
  { key: 'saves', label: 'magicSaves' },
  { key: 'spell', label: 'magicSpell' },
  { key: 'spellDc', label: 'magicSpellDc' },
];
const LEVELS = Array.from({ length: MAGIC_BONUS_MAX + 1 }, (_, i) => i);
const DEFAULT_SET = 19;
const DEFAULT_ADD = 2;

/** Leere Angaben entfernen; ohne Angaben keine Magie. */
function clean(m: MagicProps): MagicProps | undefined {
  const out = Object.fromEntries(
    Object.entries(m).filter(([, v]) => v !== undefined && v !== false && v !== 0),
  ) as MagicProps;
  if (!out.ac) delete out.noArmor;
  return Object.keys(out).length ? out : undefined;
}

/** Kurzfassung: „+1 RK · +1 Rettungswürfe · ST 21“. */
function summary(m: MagicProps): string {
  return [
    m.bonus ? `${t('magicBonus')}${m.bonus}` : '',
    m.ac ? `${t('magicAc')}${m.ac}${m.noArmor ? ` (${t('magicNoArmor')})` : ''}` : '',
    m.saves ? `${t('magicSaves')}${m.saves}` : '',
    m.spell ? `${t('magicSpell')}${m.spell}` : '',
    m.spellDc ? `${t('magicSpellDc')}${m.spellDc}` : '',
    m.set ? `${t(SAVE_ABILITY_KEY[m.set.ability])} ${m.set.value}` : '',
    m.add ? `${t(SAVE_ABILITY_KEY[m.add.ability])} +${m.add.value}` : '',
    m.attune ? t('magicAttune') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Magische Eigenschaften eines Gegenstands (D&D 5e): Kurzfassung, aufklappbar zum Bearbeiten. */
export function SheetMagic({ it, editable, onChange, onCharges }: Props) {
  const m = magicOf(it);
  if (!m && !editable) return null;
  const cur = m ?? {};
  const set = (p: Partial<MagicProps>) => onChange(clean({ ...cur, ...p }));
  const idle = m && !magicActive(it) && it.qty > 0;
  return (
    <details className="sheet-magic small" data-testid="sheet-magic">
      <summary className={m ? '' : 'muted'}>
        ✨ {m ? summary(m) : t('magicTitle')}
        {idle && <span className="muted"> – {t('magicInactive')}</span>}
      </summary>
      {editable && (
        <div className="row wrap">
          <label className="inline">
            <input
              type="checkbox"
              checked={!!cur.attune}
              onChange={(e) => set({ attune: e.target.checked })}
            />{' '}
            {t('magicAttune')}
          </label>
          {BONUS_FIELDS.map((f) => (
            <label key={f.key}>
              {t(f.label)}
              <select
                value={cur[f.key] ?? 0}
                onChange={(e) => set({ [f.key]: Number(e.target.value) || undefined })}
              >
                {LEVELS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {!!cur.ac && (
            <label className="inline">
              <input
                type="checkbox"
                checked={!!cur.noArmor}
                onChange={(e) => set({ noArmor: e.target.checked })}
              />{' '}
              {t('magicNoArmor')}
            </label>
          )}
          <ScoreField
            label={t('magicSet')}
            value={cur.set}
            fallback={DEFAULT_SET}
            max={MAGIC_SCORE_MAX}
            onChange={(v) => set({ set: v })}
          />
          <ScoreField
            label={t('magicAdd')}
            value={cur.add}
            fallback={DEFAULT_ADD}
            max={MAGIC_ADD_MAX}
            onChange={(v) => set({ add: v })}
          />
          {it.usesMax === null && (
            <label>
              {t('magicCharges')}
              <CommitInput
                className="num"
                inputMode="numeric"
                value=""
                onCommit={(v) => onCharges(parseCount(v, USES_MAX) || null)}
              />
            </label>
          )}
        </div>
      )}
    </details>
  );
}

type Score = { ability: MagicAbility; value: number };

/** Attribut samt Zahl („wird 21“ bzw. „steigt um 2“); „–“ = keine Angabe. */
function ScoreField({
  label,
  value,
  fallback,
  max,
  onChange,
}: {
  label: string;
  value: Score | undefined;
  /** Zahl nach der ersten Wahl des Attributs. */
  fallback: number;
  max: number;
  onChange: (v: Score | undefined) => void;
}) {
  return (
    <label>
      {label}
      <select
        value={value?.ability ?? ''}
        onChange={(e) =>
          onChange(
            e.target.value
              ? { ability: e.target.value as MagicAbility, value: value?.value ?? fallback }
              : undefined,
          )
        }
      >
        <option value="">–</option>
        {MAGIC_ABILITIES.map((a) => (
          <option key={a} value={a}>
            {t(SAVE_ABILITY_KEY[a])}
          </option>
        ))}
      </select>
      {value && (
        <input
          className="num"
          type="number"
          min={1}
          max={max}
          aria-label={label}
          key={value.value}
          defaultValue={value.value}
          onBlur={(e) => {
            const v = Math.trunc(Number(e.target.value));
            if (v >= 1 && v <= max && v !== value.value) onChange({ ...value, value: v });
          }}
        />
      )}
    </label>
  );
}
