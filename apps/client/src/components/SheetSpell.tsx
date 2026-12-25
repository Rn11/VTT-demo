import {
  SAVE_ABILITIES,
  SAVE_CONDITIONS,
  SAVE_MAX_ROUNDS,
  SAVE_TEMPLATES,
  areaInText,
  germanExpression,
  itemSaveDc,
  magicOf,
  spellRoll,
  BUFFS,
  buffForSpell,
  type Character,
  type SaveAbility,
  type SaveCondition,
  type SaveEffect,
  type SheetItem,
  type SpellSave,
  type ItemUse,
  withEndings,
} from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { useAllowed } from '../lib/rights';
import { useGame } from '../lib/store';
import { emptyHint, slotLabel } from '../lib/uses';
import { useCastHidden } from '../lib/castHidden';
import { targetNames } from '../lib/attack';
import { castSpell, saveEffectText, saveTargets, SAVE_ABILITY_KEY } from '../lib/save';
import { t, type TextKey } from '../i18n';
import { CommitInput, parseCount } from './CommitInput';
import { CONDITION_ICONS } from './map/conditions';

/** Höchster eigener SG eines Gegenstands. */
const SAVE_DC_MAX = 40;

interface Props {
  c: Character;
  it: SheetItem;
  editable: boolean;
  /** Fehlt = Werte stehen fest (Zauber eines Gegenstands). */
  onChange?: (save: SheetItem['save']) => void;
  /** Verbrauch beim Wirken (Zauberplatz, Ladung); `usable` false = nichts frei. */
  use?: ItemUse;
  usable?: boolean;
  /** Verdeckt wirken; fehlt = nur, wenn die Figur selbst verborgen ist. */
  hidden?: boolean;
}

/** Hat der Würfelausdruck echte Würfel (sonst kein Schaden)? */
const hasDice = (roll: string) => /\d*[dw]\d+/i.test(roll);

/**
 * Zauberzeile einer Fähigkeit oder eines Gegenstands mit Rettungswurf (Zauberstab): Attribut, halb bei
 * Erfolg, SG (eigener oder vom Bogen), Wirken.
 */
export function SheetSpell({ c, it, editable, onChange, use, usable = true, hidden }: Props) {
  const secret = useCastHidden(c, hidden);
  const targets = useGame(useShallow((s) => (editable ? saveTargets(s, c.id) : [])));
  const names = useGame((s) => targetNames(s, targets));
  const mayRoll = useAllowed('dice');
  // Gegenstände nur mit Rettungswurf oder als magischer Gegenstand mit Ladungen (dann wählbar).
  const fits =
    it.kind === 'ability' || !!it.save || (it.usesMax !== null && !!magicOf(it) && !it.spells);
  if (!SAVE_TEMPLATES.has(c.templateId) || !fits) return null;
  const save = it.save && withEndings(it.save, it.note);
  const area = areaInText(it.note);
  if (!editable && !save) return null;
  const config = editable && !!onChange;
  const dc = itemSaveDc(c, it);
  // Verderben/Verlangsamen: Wirkung an Ziele mit misslungener Rettung.
  const buffKey = buffForSpell(it.name);
  const saveBuff = buffKey && BUFFS[buffKey].save ? buffKey : null;
  const set = (p: Partial<SpellSave>) =>
    onChange?.({ ...save, ability: save?.ability ?? 'dex', half: save?.half ?? true, ...p });
  const cast = () =>
    save &&
    castSpell({
      label: slotLabel(it.name, use?.slot),
      as: c.id,
      hidden: secret || undefined,
      use,
      ability: save.ability,
      dc,
      half: save.half,
      condition: save.condition,
      rounds: save.rounds,
      repeat: save.repeat,
      fragile: save.fragile,
      shake: save.shake,
      deepen: save.deepen,
      damage: hasDice(it.roll) ? spellRoll(c, it, use?.slot) : undefined,
      damageType: it.damageType,
      targetIds: targets,
      concentration: it.concentration,
      buff: saveBuff ?? undefined,
    });

  return (
    <div className="row sheet-weapon sheet-spell" data-testid={`spell-${it.name}`}>
      {config && (
        <select
          aria-label={`${t('saveRoll')}: ${it.name}`}
          value={save?.ability ?? ''}
          onChange={(e) =>
            e.target.value ? set({ ability: e.target.value as SaveAbility }) : onChange?.(undefined)
          }
        >
          <option value="">{t('saveNone')}</option>
          {SAVE_ABILITIES.map((a) => (
            <option key={a} value={a}>
              {t(SAVE_ABILITY_KEY[a])}
            </option>
          ))}
        </select>
      )}
      {save && config && (
        <label className="inline small">
          <input
            type="checkbox"
            checked={save.half}
            onChange={(e) => set({ half: e.target.checked })}
          />
          {t('saveHalf')}
        </label>
      )}
      {save && config && it.kind === 'item' && (
        <CommitInput
          className="num"
          aria-label={`${t('itemSaveDc')}: ${it.name}`}
          title={t('itemSaveDc')}
          placeholder={String(dc)}
          inputMode="numeric"
          value={save.dc ? String(save.dc) : ''}
          onCommit={(v) => set({ dc: parseCount(v, SAVE_DC_MAX) || undefined })}
        />
      )}
      {save && config && <SpellCondition save={save} set={set} name={it.name} />}
      {save && (
        <>
          <span className="small weapon-stats" data-testid="spell-stats">
            🛡 {t('saveDc', { dc })}
            {/* Feste Werte: Würfel des gewirkten Grads (Stab der Macht: Feuerball auf 5). */}
            {hasDice(it.roll) &&
              ` · ${germanExpression(config ? it.roll : spellRoll(c, it, use?.slot))}`}
            {save.condition && ` · ${saveEffectText(save, `${CONDITION_ICONS[save.condition]} `)}`}
          </span>
          {editable && mayRoll && (
            <button
              type="button"
              className={`small ${targets.length ? '' : 'secondary'}`}
              disabled={!usable}
              title={
                usable
                  ? t(targets.length ? 'spellCastHint' : 'spellCastNoTargets', { names, dc })
                  : emptyHint(use)
              }
              onClick={cast}
            >
              {t('spellCast')}
              {targets.length > 0 && ' 🎯'}
            </button>
          )}
          {editable && mayRoll && area && targets.length === 0 && (
            <button
              type="button"
              className="small secondary"
              title={t('areaPick')}
              onClick={() =>
                useGame.getState().setMapTool(area === 'cone' ? 'draw-cone' : 'draw-burst')
              }
            >
              {t('spellTemplate')}
            </button>
          )}
        </>
      )}
    </div>
  );
}

interface ConditionProps {
  save: SaveEffect;
  set: (p: Partial<SaveEffect>) => void;
  name: string;
}

/** Was den Zustand vor der Zeit beendet. */
const ENDINGS = [
  { key: 'fragile', label: 'saveFragile' },
  { key: 'shake', label: 'saveShake' },
] as const satisfies readonly { key: keyof SaveEffect; label: TextKey }[];

/** Zustand bei Misserfolg: Art, Dauer in Runden, Wiederholung am Zugende. */
export function SpellCondition({ save, set, name }: ConditionProps) {
  const setRounds = (v: string) => {
    const n = Math.trunc(Number(v));
    set({ rounds: v && n > 0 ? Math.min(n, SAVE_MAX_ROUNDS) : undefined });
  };
  return (
    <>
      <select
        aria-label={`${t('saveCondition')}: ${name}`}
        title={t('saveCondition')}
        value={save.condition ?? ''}
        onChange={(e) =>
          e.target.value
            ? set({ condition: e.target.value as SaveCondition, deepen: false })
            : set({
                condition: undefined,
                rounds: undefined,
                repeat: undefined,
                fragile: undefined,
                shake: undefined,
                // `false`: Sonst brächte die Kurzinfo den Zustand gleich wieder mit.
                deepen: false,
              })
        }
      >
        <option value="">{t('saveConditionNone')}</option>
        {SAVE_CONDITIONS.map((c) => (
          <option key={c} value={c}>
            {CONDITION_ICONS[c]} {t(`cond_${c}` as TextKey)}
          </option>
        ))}
      </select>
      {save.condition && (
        <>
          <input
            type="number"
            className="narrow"
            min={1}
            max={SAVE_MAX_ROUNDS}
            aria-label={`${t('saveRounds')}: ${name}`}
            title={t('saveRounds')}
            value={save.rounds ?? ''}
            onChange={(e) => setRounds(e.target.value)}
          />
          <label className="inline small">
            <input
              type="checkbox"
              checked={!!save.repeat}
              onChange={(e) => set({ repeat: e.target.checked || undefined })}
            />
            {t('saveRepeat')}
          </label>
          {ENDINGS.map(({ key, label }) => (
            <label key={key} className="inline small">
              <input
                type="checkbox"
                checked={!!save[key]}
                // Abgewählt bleibt `false`: Sonst käme die Vorgabe aus der Kurzinfo zurück.
                onChange={(e) => set({ [key]: e.target.checked })}
              />
              {t(label)}
            </label>
          ))}
        </>
      )}
    </>
  );
}
