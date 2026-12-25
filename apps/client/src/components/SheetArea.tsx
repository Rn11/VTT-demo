import {
  isMovable,
  AREA_AFFECTS,
  AREA_AIRS,
  AREA_CELLS_MAX,
  AREA_CELLS_MIN,
  AREA_MAX_ROUNDS,
  AREA_MOTIONS,
  AREA_SHAPES,
  AREA_TRIGGERS,
  AREA_WIDTH_DEFAULT,
  AREA_WIDTH_MAX,
  AREA_WIDTH_MIN,
  SAVE_TEMPLATES,
  HEAT_SIDES,
  areaForSpell,
  areaPresetCells,
  areaPresetDamage,
  saveEffectOf,
  spellBaseName,
  itemSaveDc,
  isDirected,
  isWallShape,
  spellRoll,
  type AreaAffects,
  type AreaAir,
  type AreaEffect,
  type AreaMotionKind,
  type AreaPreset,
  type AreaShape,
  type AreaTrigger,
  type Character,
  type HeatSide,
  type ItemUse,
  type SheetItem,
  type SpellArea,
  withEndings,
} from '@vtt/shared';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { withMeta } from '../lib/metamagic';
import { shownSceneId, useGame, type AreaDraft, type GameState } from '../lib/store';
import { editionOf } from '../lib/edition';
import { useAllowed } from '../lib/rights';
import { useMapless } from '../lib/zones';
import { send } from '../lib/socket';
import { emptyHint, slotLabel } from '../lib/uses';
import { useCastHidden } from '../lib/castHidden';
import { t, type TextKey } from '../i18n';

interface Props {
  c: Character;
  it: SheetItem;
  editable: boolean;
  use?: ItemUse;
  usable?: boolean;
  /** Verdeckt wirken; fehlt = nur, wenn die Figur selbst verborgen ist. */
  hidden?: boolean;
  /** Zugeklappt beginnen (Kampfleiste). */
  folded?: boolean;
}

interface Options {
  aura: boolean;
  shape: AreaShape;
  /** Breite der Linie bzw. Dicke des Rings. */
  width: number;
  cells: number;
  affects: AreaAffects;
  /** 0 = unbegrenzt. */
  rounds: number;
  hidden: boolean;
  trigger: AreaTrigger;
  /** 'none' = Fläche bleibt liegen. */
  motion: AreaMotionKind | 'none';
  motionCells: number;
  /** Sichtsperre (Nebelwolke, Feuerwand). */
  obscures: boolean;
  /** Wolke (zieht um Ecken) oder Wind (löst Wolken auf). */
  air: AreaAir | 'none';
  /** Hitzeseite einer Wand. */
  heat: HeatSide | 'none';
}

/** Tiefe der Hitzeseite, wenn kein Zauber sie vorgibt (3 m). */
const DEFAULT_HEAT_CELLS = 2;

/** Weite beim Versetzen und Wandern, wenn kein Zauber sie vorgibt. */
const DEFAULT_MOTION_CELLS = { action: 12, step: 6, drift: 2 } as const;

const DEFAULTS: Options = {
  aura: false,
  shape: 'circle',
  width: AREA_WIDTH_DEFAULT,
  cells: 4,
  affects: 'all',
  rounds: 10,
  hidden: false,
  trigger: 'start',
  motion: 'none',
  motionCells: 1,
  obscures: false,
  air: 'none',
  heat: 'none',
};

const optionsOf = (p: AreaPreset | null, slot?: number): Options =>
  p
    ? {
        ...DEFAULTS,
        aura: p.aura,
        shape: p.shape ?? 'circle',
        cells: areaPresetCells(p, slot),
        affects: p.affects,
        rounds: p.rounds ?? 0,
        trigger: p.trigger ?? 'start',
        motion: p.motion?.kind ?? 'none',
        motionCells: p.motion?.cells ?? DEFAULTS.motionCells,
        obscures: p.obscures ?? false,
        air: p.air ?? 'none',
        width: p.width ?? AREA_WIDTH_DEFAULT,
        heat: p.heat ? 'left' : 'none',
      }
    : DEFAULTS;

/** Beschriftung der Größe je Form (Auren sind Kreise). */
const SIZE_LABEL = {
  circle: 'areaRadius',
  cone: 'areaLength',
  line: 'areaLength',
  ring: 'areaRadius',
  cube: 'areaEdge',
} as const satisfies Record<AreaShape, TextKey>;

const hasDice = (roll: string) => /\d*[dw]\d+/i.test(roll);

/** Wirkung aus dem Bogen (Rettungswurf, Schaden), sonst aus der Voreinstellung des Zaubers. */
function effectOf(
  c: Character,
  it: SheetItem,
  preset: AreaPreset | null,
  trigger: AreaTrigger,
  slot?: number,
): AreaEffect | null {
  if (preset?.onceOnly) return null;
  const save = it.save ? withEndings(it.save, it.note) : preset?.save;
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
    dc: itemSaveDc(c, it),
    ...(damage ? { damage, ...(damageType ? { damageType } : {}) } : {}),
    ...saveEffectOf(save),
    ...(trigger === 'end' ? { trigger } : {}),
  };
}

/** Laufende Flächen und Auren dieses Zaubers vom selben Bogen. */
const activeAreas = (s: GameState, c: Character, name: string): SpellArea[] =>
  [...Object.values(s.scenes), ...Object.values(s.tokens)]
    .flatMap((x) => x.areas ?? [])
    .filter((a) => a.caster === c.id && spellBaseName(a.name) === spellBaseName(name));

/** Bleibende Zauberfläche oder Aura aus dem Bogen wirken und beenden. */
export function SheetArea({ c, it, editable, use, usable = true, hidden, folded = false }: Props) {
  const edition = useGame(editionOf);
  const secret = useCastHidden(c, hidden);
  const preset = it.kind === 'ability' ? areaForSpell(edition, it.name) : null;
  const [own, setOwn] = useState<Partial<Options>>({});
  const active = useGame(useShallow((s) => (editable ? activeAreas(s, c, it.name) : [])));
  const isGm = useGame((s) => s.me?.role === 'gm');
  const mayDraw = useAllowed('draw');
  const mapless = useMapless();
  const zones = useGame((s) => s.scenes[shownSceneId(s) ?? '']?.areas);
  if (!editable || it.kind !== 'ability' || !SAVE_TEMPLATES.has(c.templateId)) return null;
  if (!preset && !it.save) return null;
  // Ohne Recht „Zauberflächen“ nur noch laufende beenden.
  if (!mayDraw && active.length === 0) return null;
  // Ohne Karte gibt es nur Auren; Ziele einer Fläche wählt man in der Gruppe aus.
  const castable = !mapless || !preset || preset.aura;
  if (!castable && active.length === 0) return null;
  const o = {
    ...optionsOf(preset, use?.slot),
    hidden: secret,
    ...own,
    ...(mapless ? { aura: true } : {}),
  };
  const set = (p: Partial<Options>) => setOwn({ ...own, ...p });
  const wall = !o.aura && isWallShape(o.shape);
  /** Wind wirken Spieler nur mit einem Windzauber (der Server prüft Form und Größe). */
  const airs = (['none', ...AREA_AIRS] as const).filter(
    (k) => k !== 'wind' || isGm || preset?.air === 'wind',
  );
  const triggers = !preset?.onceOnly && !!(it.save ?? preset?.save);
  /** Form wechseln: Zauberwände haben als Ring ein eigenes Maß. */
  const setShape = (shape: AreaShape) => {
    const { cells: _size, ...rest } = own;
    const ring = shape === 'ring' ? preset?.ring : undefined;
    const switched = (shape === 'ring') !== (o.shape === 'ring') && preset?.ring;
    setOwn({ ...(switched ? rest : own), aura: false, shape, ...(ring ? { cells: ring } : {}) });
  };
  const label = slotLabel(it.name, use?.slot);
  const cast = () => {
    const draft: AreaDraft = withMeta({
      type: 'area.cast' as const,
      label,
      as: c.id,
      cells: o.cells,
      ...(o.aura || o.shape === 'circle' ? {} : { shape: o.shape }),
      ...(wall ? { width: o.width } : {}),
      ...(wall && triggers && o.heat !== 'none'
        ? { heat: { side: o.heat, cells: preset?.heat ?? DEFAULT_HEAT_CELLS } }
        : {}),
      ...(!o.aura && o.obscures ? { obscures: true } : {}),
      ...(!o.aura && o.air !== 'none' ? { air: o.air } : {}),
      affects: o.affects,
      effect: effectOf(c, it, preset, o.trigger, use?.slot),
      ...(!o.aura && o.motion !== 'none'
        ? { motion: { kind: o.motion, cells: o.motionCells } }
        : {}),
      rounds: o.rounds || null,
      difficult: preset?.difficult,
      protect: preset?.protect,
      color: preset?.color,
      concentration: it.concentration || preset?.concentration || undefined,
      hidden: (isGm && o.hidden) || undefined,
      use,
    });
    if (o.aura) send(draft);
    else useGame.getState().placeArea(draft);
  };
  /** Versetzen: der Wirker nur dafür gedachte Flächen, die SL jede auf der gezeigten Karte. */
  const movable = (a: SpellArea) =>
    mayDraw && (isGm || isMovable(a)) && !!zones?.some((z) => z.id === a.id);
  const setMotion = (motion: Options['motion']) =>
    set({
      motion,
      motionCells:
        motion === 'none'
          ? o.motionCells
          : preset?.motion?.kind === motion
            ? preset.motion.cells
            : DEFAULT_MOTION_CELLS[motion],
    });
  const numberIn = (v: string, min: number, max: number) =>
    Math.min(max, Math.max(min, Number(v) || min));

  return (
    <details className="sheet-spell" open={!!preset && !folded} data-testid={`area-${it.name}`}>
      <summary className="small">⭕ {t('areaTitle')}</summary>
      <div className="row sheet-weapon">
        <select
          aria-label={`${t('areaKind')}: ${it.name}`}
          value={o.aura ? 'aura' : o.shape}
          onChange={(e) =>
            e.target.value === 'aura' ? set({ aura: true }) : setShape(e.target.value as AreaShape)
          }
        >
          {(mapless ? [] : AREA_SHAPES).map((s) => (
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
        {wall && (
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
        {triggers && (
          <select
            aria-label={`${t('areaTrigger')}: ${it.name}`}
            title={t('areaTriggerHint')}
            value={o.trigger}
            onChange={(e) => set({ trigger: e.target.value as AreaTrigger })}
          >
            {AREA_TRIGGERS.map((k) => (
              <option key={k} value={k}>
                {t(`areaTrigger_${k}` as TextKey)}
              </option>
            ))}
          </select>
        )}
        {wall && triggers && (
          <select
            aria-label={`${t('areaHeat')}: ${it.name}`}
            title={t('areaHeatHint')}
            value={o.heat}
            onChange={(e) => set({ heat: e.target.value as Options['heat'] })}
          >
            {(['none', ...HEAT_SIDES] as const).map((k) => (
              <option key={k} value={k}>
                {t(k === 'none' ? 'areaHeat_none' : `areaHeat_${o.shape as 'line' | 'ring'}_${k}`)}
              </option>
            ))}
          </select>
        )}
        {!o.aura && (
          <label className="inline small" title={t('areaObscuresHint')}>
            <input
              type="checkbox"
              checked={o.obscures}
              onChange={(e) => set({ obscures: e.target.checked })}
            />
            {t('areaObscures')}
          </label>
        )}
        {!o.aura && (
          <select
            aria-label={`${t('areaAir')}: ${it.name}`}
            title={t('areaAirHint')}
            value={o.air}
            onChange={(e) => set({ air: e.target.value as Options['air'] })}
          >
            {airs.map((k) => (
              <option key={k} value={k}>
                {t(`areaAir_${k}` as TextKey)}
              </option>
            ))}
          </select>
        )}
        {!o.aura && (
          <select
            aria-label={`${t('areaMotion')}: ${it.name}`}
            title={t('areaMotionHint')}
            value={o.motion}
            onChange={(e) => setMotion(e.target.value as Options['motion'])}
          >
            {(['none', ...AREA_MOTIONS] as const).map((k) => (
              <option key={k} value={k}>
                {t(`areaMotion_${k}` as TextKey)}
              </option>
            ))}
          </select>
        )}
        {!o.aura && o.motion !== 'none' && (
          <label className="inline small">
            {t('areaMotionCells')}
            <input
              type="number"
              className="narrow"
              min={1}
              max={AREA_CELLS_MAX}
              value={o.motionCells}
              onChange={(e) =>
                set({ motionCells: Math.trunc(numberIn(e.target.value, 1, AREA_CELLS_MAX)) })
              }
            />
          </label>
        )}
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
          disabled={!usable || !mayDraw || !castable}
          title={
            usable
              ? t(o.aura ? 'areaAuraHint' : isDirected(o.shape) ? 'areaAimHint' : 'areaZoneHint')
              : emptyHint(use)
          }
          onClick={cast}
        >
          {t(o.aura ? 'areaCastAura' : 'areaCastZone')}
        </button>
        {active.filter(movable).map((a) => (
          <button
            key={`move-${a.id}`}
            type="button"
            className="small secondary"
            title={t(
              isGm
                ? 'areaMoveHintGm'
                : a.motion?.kind === 'step'
                  ? 'areaMoveHintStep'
                  : 'areaMoveHint',
            )}
            onClick={() => useGame.getState().startAreaMove(a.id)}
          >
            {t('areaMove')}
          </button>
        ))}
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
