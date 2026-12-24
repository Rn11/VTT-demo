import {
  HIT_DICE_TEMPLATES,
  SLOT_TEMPLATES,
  EXHAUSTION_DEAD,
  rulesOf,
  effectiveHpMax,
  exhaustionEffects,
  exhaustionLevel,
  fieldNumber,
  hitDicePools,
  hungerDays,
  SPELL_LEVEL_MAX,
  slotKey,
  slotMaxKey,
  spellSlots,
  type Character,
  type RestKind,
} from '@vtt/shared';
import { editionOf, editionText } from '../lib/edition';
import { meters } from '../lib/movement';
import { useGame } from '../lib/store';
import { send } from '../lib/socket';
import { t, type TextKey } from '../i18n';
import { HungerNote } from './HungerNote';

const EFFECT_TEXT: Record<ReturnType<typeof exhaustionEffects>[number], TextKey> = {
  checks: 'exhaustionChecks',
  speedHalf: 'exhaustionSpeedHalf',
  attacksSaves: 'exhaustionAttacksSaves',
  hpHalf: 'exhaustionHpHalf',
  speedZero: 'exhaustionSpeedZero',
  dead: 'exhaustionDead',
};

/** Erschöpfung: Stufe und was sie gerade bewirkt (der Server wendet es automatisch an). */
function ExhaustionNote({ level }: { level: number }) {
  const edition = useGame(editionOf);
  if (level <= 0) return null;
  const perLevel = rulesOf(edition).exhaustion;
  const effects = perLevel
    ? [
        t('exhaustionRolls2024', { n: level * perLevel.roll }),
        t('exhaustionSpeed2024', { n: meters(level * perLevel.speed) }),
        ...(level >= EXHAUSTION_DEAD ? [t('exhaustionDead')] : []),
      ]
    : exhaustionEffects(level).map((e) => t(EFFECT_TEXT[e]));
  return (
    <p
      className="small exhaustion-note"
      data-testid="exhaustion-note"
      title={t(editionText('exhaustionHint', edition))}
    >
      <strong>{t('exhaustion', { level })}</strong>: {effects.join(' · ')}
    </p>
  );
}

const LEVELS = Array.from({ length: SPELL_LEVEL_MAX }, (_, i) => i + 1);

/** Ganze Zahl 0–99 oder leer. */
function slotValue(raw: string): number | '' {
  if (raw.trim() === '') return '';
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 99) : '';
}

/**
 * Zauberplätze (D&D 5e: übrig/maximal je Grad), Trefferwürfel und Rast-Knöpfe. Wirken zieht Plätze
 * automatisch ab, die lange Rast füllt sie wieder auf.
 */
export function SheetResources({ c, editable }: { c: Character; editable: boolean }) {
  const edition = useGame(editionOf);
  const hasSlots = SLOT_TEMPLATES.has(c.templateId);
  const slots = spellSlots(c.values);
  const exhaustion = exhaustionLevel(c.values);
  if (!editable && slots.length === 0 && exhaustion === 0 && hungerDays(c.values) === 0)
    return null;
  const set = (values: Character['values']) => send({ type: 'character.update', id: c.id, values });
  const rest = (kind: RestKind) => send({ type: 'character.rest', id: c.id, kind });
  const shown = editable ? LEVELS : slots.map((s) => s.level);
  const pools = HIT_DICE_TEMPLATES.has(c.templateId) ? hitDicePools(c) : [];
  const hpMax = effectiveHpMax(edition, c.values);
  const hpFull = hpMax !== null && hpMax > 0 && (fieldNumber(c.values['hp']) ?? 0) >= hpMax;

  return (
    <fieldset className="sheet-resources" data-testid="sheet-resources">
      <legend>{hasSlots ? t('spellSlots') : t('rest')}</legend>
      <ExhaustionNote level={exhaustion} />
      <HungerNote c={c} editable={editable} />
      {hasSlots && (
        <div className="slot-grid" role="group" aria-label={t('spellSlots')}>
          {shown.map((level) => {
            const s = slots.find((x) => x.level === level);
            return (
              <label key={level} className={`slot${s ? '' : ' unused'}`}>
                <span className="small muted">{t('slotLevel', { level })}</span>
                <span className="slot-values">
                  <input
                    key={`l${s?.left ?? ''}`}
                    className="num"
                    inputMode="numeric"
                    aria-label={t('slotLeft', { level })}
                    title={t('slotLeft', { level })}
                    defaultValue={s ? String(s.left) : ''}
                    disabled={!editable || !s}
                    onBlur={(e) => {
                      const v = slotValue(e.target.value);
                      if (s && v !== s.left) set({ [slotKey(level)]: v === '' ? s.max : v });
                    }}
                  />
                  /
                  <input
                    key={`m${s?.max ?? ''}`}
                    className="num"
                    inputMode="numeric"
                    aria-label={t('slotMax', { level })}
                    title={t('slotMax', { level })}
                    defaultValue={s ? String(s.max) : ''}
                    disabled={!editable}
                    onBlur={(e) => {
                      const v = slotValue(e.target.value);
                      if (v === (s?.max ?? '')) return;
                      // Neues Maximum: Stand gleich voll.
                      set({ [slotMaxKey(level)]: v, [slotKey(level)]: v });
                    }}
                  />
                </span>
              </label>
            );
          })}
        </div>
      )}
      {editable && pools.length > 0 && (
        <div className="row hit-dice" role="group" aria-label={t('hitDice')}>
          <span className="small muted">{t('hitDice')}</span>
          {pools.map((p) => (
            <button
              key={p.die}
              type="button"
              className="secondary small"
              data-testid={`hit-die-${p.die}`}
              title={t('hitDieSpendHint', { die: p.die })}
              disabled={p.left <= 0 || hpFull}
              onClick={() => send({ type: 'character.hitDie', id: c.id, die: p.die })}
            >
              🎲 {t('hitDieSpend', { die: p.die })}{' '}
              <span className="muted">{t('hitDiceLeft', { left: p.left, max: p.max })}</span>
            </button>
          ))}
        </div>
      )}
      {editable && (
        <div className="row rest-buttons">
          <button
            type="button"
            className="secondary small"
            title={t('restShortHint')}
            onClick={() => rest('short')}
          >
            ☕ {t('restShort')}
          </button>
          <button
            type="button"
            className="secondary small"
            title={t(editionText('restLongHint', edition))}
            onClick={() => rest('long')}
          >
            🌙 {t('restLong')}
          </button>
        </div>
      )}
    </fieldset>
  );
}
