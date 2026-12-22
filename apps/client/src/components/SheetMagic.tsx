import {
  MAGIC_ABILITIES,
  MAGIC_BONUS_MAX,
  MAGIC_SCORE_MAX,
  magicActive,
  magicOf,
  type MagicAbility,
  type MagicProps,
  type SheetItem,
} from '@vtt/shared';
import { SAVE_ABILITY_KEY } from '../lib/save';
import { t } from '../i18n';

interface Props {
  it: SheetItem;
  editable: boolean;
  onChange: (magic: MagicProps | undefined) => void;
}

type BonusKey = 'bonus' | 'ac' | 'saves';
const BONUS_FIELDS: { key: BonusKey; label: 'magicBonus' | 'magicAc' | 'magicSaves' }[] = [
  { key: 'bonus', label: 'magicBonus' },
  { key: 'ac', label: 'magicAc' },
  { key: 'saves', label: 'magicSaves' },
];
const LEVELS = Array.from({ length: MAGIC_BONUS_MAX + 1 }, (_, i) => i);
const DEFAULT_SET = 19;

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
    m.set ? `${t(SAVE_ABILITY_KEY[m.set.ability])} ${m.set.value}` : '',
    m.attune ? t('magicAttune') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Magische Eigenschaften eines Gegenstands (D&D 5e): Kurzfassung, aufklappbar zum Bearbeiten. */
export function SheetMagic({ it, editable, onChange }: Props) {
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
          <label>
            {t('magicSet')}
            <select
              value={cur.set?.ability ?? ''}
              onChange={(e) =>
                set({
                  set: e.target.value
                    ? {
                        ability: e.target.value as MagicAbility,
                        value: cur.set?.value ?? DEFAULT_SET,
                      }
                    : undefined,
                })
              }
            >
              <option value="">–</option>
              {MAGIC_ABILITIES.map((a) => (
                <option key={a} value={a}>
                  {t(SAVE_ABILITY_KEY[a])}
                </option>
              ))}
            </select>
            {cur.set && (
              <input
                className="num"
                type="number"
                min={1}
                max={MAGIC_SCORE_MAX}
                aria-label={t('magicSet')}
                key={cur.set.value}
                defaultValue={cur.set.value}
                onBlur={(e) => {
                  const v = Math.trunc(Number(e.target.value));
                  if (cur.set && v >= 1 && v <= MAGIC_SCORE_MAX && v !== cur.set.value)
                    set({ set: { ...cur.set, value: v } });
                }}
              />
            )}
          </label>
        </div>
      )}
    </details>
  );
}
