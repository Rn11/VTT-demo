import {
  SAVE_ABILITIES,
  germanExpression,
  parseDice,
  type AttackRider,
  type SaveAbility,
} from '@vtt/shared';
import { saveEffectText, SAVE_ABILITY_KEY } from '../lib/save';
import { t } from '../i18n';
import { CONDITION_ICONS } from './map/conditions';
import { SpellCondition } from './SheetSpell';

/** SG einer neuen Zusatzwirkung (übliche Monster-SG liegen bei 10–15). */
const DEFAULT_DC = 12;
const DC_MIN = 1;
const DC_MAX = 40;

/** Gültiger Würfelausdruck mit mindestens einem Würfel? */
function validDice(expression: string): boolean {
  try {
    return parseDice(expression).some((x) => x.type === 'dice');
  } catch {
    return false;
  }
}

interface Props {
  rider: AttackRider | undefined;
  editable: boolean;
  /** Name des Angriffs (für Beschriftungen). */
  name: string;
  onChange: (rider: AttackRider | undefined) => void;
}

/** Kurztext einer Zusatzwirkung, z. B. „✦ KO-Rettungswurf SG 10 · 2W8 · bei Misserfolg: gelähmt“. */
export function riderText(r: AttackRider): string {
  const parts = [t('riderSummary', { save: t(SAVE_ABILITY_KEY[r.ability]), dc: r.dc })];
  if (r.damage) parts.push(germanExpression(r.damage));
  if (r.condition) parts.push(saveEffectText(r, `${CONDITION_ICONS[r.condition]} `));
  return parts.join(' · ');
}

/** Hinweistext eines Schnellwurfs um die Zusatzwirkung ergänzen. */
export function withRider(title: string, q: { onHit?: AttackRider }): string {
  return q.onHit ? `${title}\n${riderText(q.onHit)}` : title;
}

/** Zusatzwirkung bei Treffer: Rettungswurf mit SG, Zusatzschaden und Zustand je Angriff. */
export function SheetRider({ rider, editable, name, onChange }: Props) {
  if (!editable && !rider) return null;
  const set = (p: Partial<AttackRider>) =>
    onChange({
      ...rider,
      ability: rider?.ability ?? 'con',
      dc: rider?.dc ?? DEFAULT_DC,
      half: rider?.half ?? false,
      ...p,
    });
  const setDc = (v: string) => {
    const n = Math.trunc(Number(v));
    if (n >= DC_MIN && n <= DC_MAX) set({ dc: n });
  };
  const setDamage = (v: string) => {
    const damage = v.trim();
    if (damage === (rider?.damage ? germanExpression(rider.damage) : '')) return;
    if (damage && !validDice(damage)) return;
    set({ damage: damage || undefined });
  };
  if (!editable)
    return (
      <div className="row sheet-weapon sheet-rider">
        <span className="small weapon-stats" data-testid="rider-stats">
          {rider && riderText(rider)}
        </span>
      </div>
    );
  return (
    <div className="row sheet-weapon sheet-rider" data-testid={`rider-${name}`}>
      <span className="small" title={t('riderLabel')}>
        ✦
      </span>
      <select
        aria-label={`${t('riderLabel')}: ${name}`}
        title={t('riderLabel')}
        value={rider?.ability ?? ''}
        onChange={(e) =>
          e.target.value ? set({ ability: e.target.value as SaveAbility }) : onChange(undefined)
        }
      >
        <option value="">{t('riderNone')}</option>
        {SAVE_ABILITIES.map((a) => (
          <option key={a} value={a}>
            {t(SAVE_ABILITY_KEY[a])}
          </option>
        ))}
      </select>
      {rider && (
        <>
          <input
            type="number"
            className="narrow"
            min={DC_MIN}
            max={DC_MAX}
            aria-label={`${t('riderDc')}: ${name}`}
            title={t('riderDc')}
            value={rider.dc}
            onChange={(e) => setDc(e.target.value)}
          />
          <input
            key={rider.damage ?? ''}
            className="narrow"
            maxLength={200}
            aria-label={`${t('riderDamage')}: ${name}`}
            title={t('riderDamage')}
            placeholder="2W8"
            defaultValue={rider.damage ? germanExpression(rider.damage) : ''}
            onBlur={(e) => setDamage(e.target.value)}
          />
          {rider.damage && (
            <label className="inline small">
              <input
                type="checkbox"
                checked={rider.half}
                onChange={(e) => set({ half: e.target.checked })}
              />
              {t('saveHalf')}
            </label>
          )}
          <SpellCondition save={rider} set={set} name={name} />
        </>
      )}
    </div>
  );
}
