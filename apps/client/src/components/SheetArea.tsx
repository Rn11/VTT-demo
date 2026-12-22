import {
  AREA_AFFECTS,
  AREA_CELLS_MAX,
  AREA_CELLS_MIN,
  AREA_MAX_ROUNDS,
  AREA_SHAPES,
  AREA_WIDTH_DEFAULT,
  AREA_WIDTH_MAX,
  AREA_WIDTH_MIN,
  SAVE_TEMPLATES,
  areaForSpell,
  areaPresetDamage,
  saveEffectOf,
  spellBaseName,
  spellDc,
  isDirected,
  spellRoll,
  type AreaAffects,
  type AreaEffect,
  type AreaPreset,
  type AreaShape,
  type Character,
  type ItemUse,
  type SheetItem,
  type SpellArea,
} from '@vtt/shared';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGame, type AreaDraft, type GameState } from '../lib/store';
import { useAllowed } from '../lib/rights';
import { send } from '../lib/socket';
import { slotLabel } from '../lib/uses';
import { t, type TextKey } from '../i18n';

interface Props {
  c: Character;
  it: SheetItem;
  editable: boolean;
  use?: ItemUse;
  usable?: boolean;
}

interface Options {
  aura: boolean;
  shape: AreaShape;
  /** Breite der Linie. */
  width: number;
  cells: number;
  affects: AreaAffects;
  /** 0 = unbegrenzt. */
  rounds: number;
  hidden: boolean;
}

const DEFAULTS: Options = {
  aura: false,
  shape: 'circle',
  width: AREA_WIDTH_DEFAULT,
  cells: 4,
  affects: 'all',
  rounds: 10,
  hidden: false,
};

const optionsOf = (p: AreaPreset | null): Options =>
  p
    ? {
        ...DEFAULTS,
        aura: p.aura,
        shape: p.shape ?? 'circle',
        cells: p.cells,
        affects: p.affects,
        rounds: p.rounds ?? 0,
      }
    : DEFAULTS;

/** Beschriftung der Größe je Form (Auren sind Kreise). */
const SIZE_LABEL = {
  circle: 'areaRadius',
  cone: 'areaLength',
  line: 'areaLength',
  cube: 'areaEdge',
} as const satisfies Record<AreaShape, TextKey>;

const hasDice = (roll: string) => /\d*[dw]\d+/i.test(roll);

/** Wirkung aus dem Bogen (Rettungswurf, Schaden), sonst aus der Voreinstellung des Zaubers. */
function effectOf(
  c: Character,
  it: SheetItem,
  preset: AreaPreset | null,
  slot?: number,
): AreaEffect | null {
  if (preset?.onceOnly) return null;
  const save = it.save ?? preset?.save;
  if (!save) return null;
  const damage = hasDice(it.roll)
    ? spellRoll(c, it, slot)
    : preset
      ? areaPresetDamage(preset, slot)
      : undefined;
  const damageType = it.damageType ?? preset?.damage?.type;
  return {
    ability: save.ability,
    half: save.half,
    dc: spellDc(c),
    ...(damage ? { damage, ...(damageType ? { damageType } : {}) } : {}),
    ...saveEffectOf(save),
  };
}

/** Laufende Flächen und Auren dieses Zaubers vom selben Bogen. */
const activeAreas = (s: GameState, c: Character, name: string): SpellArea[] =>
  [...Object.values(s.scenes), ...Object.values(s.tokens)]
    .flatMap((x) => x.areas ?? [])
    .filter((a) => a.caster === c.id && spellBaseName(a.name) === spellBaseName(name));

/** Bleibende Zauberfläche oder Aura aus dem Bogen wirken und beenden. */
export function SheetArea({ c, it, editable, use, usable = true }: Props) {
  const preset = it.kind === 'ability' ? areaForSpell(it.name) : null;
  const [own, setOwn] = useState<Partial<Options>>({});
  const active = useGame(useShallow((s) => (editable ? activeAreas(s, c, it.name) : [])));
  const isGm = useGame((s) => s.me?.role === 'gm');
  const mayDraw = useAllowed('draw');
  if (!editable || it.kind !== 'ability' || !SAVE_TEMPLATES.has(c.templateId)) return null;
  if (!preset && !it.save) return null;
  // Ohne Recht „Zauberflächen“ nur noch laufende beenden.
  if (!mayDraw && active.length === 0) return null;
  const o = { ...optionsOf(preset), ...own };
  const set = (p: Partial<Options>) => setOwn({ ...own, ...p });
  const label = slotLabel(it.name, use?.slot);
  const cast = () => {
    const draft: AreaDraft = {
      type: 'area.cast',
      label,
      as: c.id,
      cells: o.cells,
      ...(o.aura || o.shape === 'circle' ? {} : { shape: o.shape }),
      ...(!o.aura && o.shape === 'line' ? { width: o.width } : {}),
      affects: o.affects,
      effect: effectOf(c, it, preset, use?.slot),
      rounds: o.rounds || null,
      difficult: preset?.difficult,
      protect: preset?.protect,
      color: preset?.color,
      concentration: it.concentration || preset?.concentration || undefined,
      hidden: (isGm && o.hidden) || undefined,
      use,
    };
    if (o.aura) send(draft);
    else useGame.getState().placeArea(draft);
  };
  const numberIn = (v: string, min: number, max: number) =>
    Math.min(max, Math.max(min, Number(v) || min));

  return (
    <details className="sheet-spell" open={!!preset} data-testid={`area-${it.name}`}>
      <summary className="small">⭕ {t('areaTitle')}</summary>
      <div className="row sheet-weapon">
        <select
          aria-label={`${t('areaKind')}: ${it.name}`}
          value={o.aura ? 'aura' : o.shape}
          onChange={(e) =>
            set(
              e.target.value === 'aura'
                ? { aura: true }
                : { aura: false, shape: e.target.value as AreaShape },
            )
          }
        >
          {AREA_SHAPES.map((s) => (
            <option key={s} value={s}>
              {t(`areaShape_${s}` as TextKey)}
            </option>
          ))}
          <option value="aura">{t('areaAura')}</option>
        </select>
        <label className="inline small">
          {t(o.aura ? 'areaRadius' : SIZE_LABEL[o.shape])}
          <input
            type="number"
            className="narrow"
            min={AREA_CELLS_MIN}
            max={AREA_CELLS_MAX}
            step={0.5}
            value={o.cells}
            onChange={(e) =>
              set({ cells: numberIn(e.target.value, AREA_CELLS_MIN, AREA_CELLS_MAX) })
            }
          />
        </label>
        {!o.aura && o.shape === 'line' && (
          <label className="inline small">
            {t('areaWidth')}
            <input
              type="number"
              className="narrow"
              min={AREA_WIDTH_MIN}
              max={AREA_WIDTH_MAX}
              step={0.5}
              value={o.width}
              onChange={(e) =>
                set({ width: numberIn(e.target.value, AREA_WIDTH_MIN, AREA_WIDTH_MAX) })
              }
            />
          </label>
        )}
        <select
          aria-label={`${t('areaAffects')}: ${it.name}`}
          value={o.affects}
          onChange={(e) => set({ affects: e.target.value as AreaAffects })}
        >
          {AREA_AFFECTS.map((a) => (
            <option key={a} value={a}>
              {t(`areaAffects_${a}` as TextKey)}
            </option>
          ))}
        </select>
        <label className="inline small" title={t('areaRoundsHint')}>
          {t('saveRounds')}
          <input
            type="number"
            className="narrow"
            min={0}
            max={AREA_MAX_ROUNDS}
            value={o.rounds}
            onChange={(e) =>
              set({ rounds: Math.trunc(numberIn(e.target.value, 0, AREA_MAX_ROUNDS)) })
            }
          />
        </label>
        {isGm && (
          <label className="inline small">
            <input
              type="checkbox"
              checked={o.hidden}
              onChange={(e) => set({ hidden: e.target.checked })}
            />
            {t('areaHidden')}
          </label>
        )}
        <button
          type="button"
          className="small"
          disabled={!usable || !mayDraw}
          title={
            usable
              ? t(o.aura ? 'areaAuraHint' : isDirected(o.shape) ? 'areaAimHint' : 'areaZoneHint')
              : t(use?.slot ? 'noSlotLeft' : 'useEmpty')
          }
          onClick={cast}
        >
          {t(o.aura ? 'areaCastAura' : 'areaCastZone')}
        </button>
        {active.map((a) => (
          <button
            key={a.id}
            type="button"
            className="small secondary"
            onClick={() => send({ type: 'area.remove', id: a.id })}
          >
            {t('areaEnd')}
            {a.rounds !== null && ` (${t('buffRounds', { n: a.rounds })})`}
          </button>
        ))}
      </div>
    </details>
  );
}
