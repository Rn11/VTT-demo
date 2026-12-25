import { useState, type ReactNode } from 'react';
import {
  addDice,
  macroLabel,
  actionArea,
  freeSlots,
  percentSystem,
  saveEffectOf,
  type ActionCost,
  type Character,
  type ItemUse,
  type QuickRoll,
} from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { useGame } from '../lib/store';
import { attackTargets, quickAttack, targetNames } from '../lib/attack';
import { rollPercentAttack } from '../lib/percentAttack';
import { mbAttackHint, rollMbAttack } from '../lib/mbAttack';
import { sleepHint, sleepTargets } from '../lib/endings';
import { healHint, rollHeal } from '../lib/heal';
import { withMeta } from '../lib/metamagic';
import { send } from '../lib/socket';
import { castSpellCheck, readScroll } from '../lib/spellCheck';
import { castSpell, quickSave, saveTargets } from '../lib/save';
import { chargeText, slotLabel } from '../lib/uses';
import { damageOf, followsAttack } from '../lib/quickPairs';
import { macroDragProps } from '../lib/macroDrag';
import { t } from '../i18n';
import { Icon } from './Icon';
import { withRider } from './SheetRider';
import { CoverSelect } from './CoverSelect';
import { PercentSituation } from './PercentSituation';

export type QuickAttack = ReturnType<typeof quickAttack>;

interface Props {
  rolls: readonly QuickRoll[];
  /** Sprecher (Charakter- oder Figuren-ID); null = Spielleitung. */
  speaker: string | null;
  hidden: boolean;
  /** Werte des Bogens (Zauberplätze); fehlt = keine Plätze. */
  values?: Character['values'];
  /** Verbrauchte Fähigkeit mit Aufladung (Odem): Knopf gesperrt bis zum Aufladen. */
  spent?: (label: string) => boolean;
  onRoll: (
    expression: string,
    label: string,
    attack: QuickAttack,
    use?: ItemUse,
    concentration?: boolean,
    cost?: ActionCost,
  ) => void;
}

/** Knopf und Gradwahl umbrechen gemeinsam: Allein in der nächsten Zeile gehörte die Wahl scheinbar zum nächsten Zauber. */
function SlotRow({ select, children }: { select: ReactNode; children: ReactNode }) {
  if (!select) return children;
  return (
    <span className="quick-pair">
      {children}
      {select}
    </span>
  );
}

/** Zeigt die Ziel-Zeile (🎯 …) nur, wenn es Angriffe oder Zauber gibt. */
export function hasTargetedRolls(rolls: readonly QuickRoll[]): boolean {
  return rolls.some(
    (q, i) =>
      q.percent || q.mb || quickAttack(rolls, i, ['x']) !== undefined || quickSave(q) !== null,
  );
}

/**
 * Schnellwurf-Knöpfe eines Bogens: Angriffe (W20, mit Ziel 🎯), Zauber mit Rettungswurf (🛡)
 * und sonstige Würfe. Ziele = ausgewählte Figuren.
 */
export function QuickRollButtons({ rolls, speaker, hidden, values, spent, onRoll }: Props) {
  // Gewählter Zauberplatz-Grad je Zauber (Standard: niedrigster freie).
  const [picked, setPicked] = useState<Record<string, number>>({});
  const targets = useGame(useShallow((s) => attackTargets(s, speaker)));
  const cover = useGame((s) => s.attackCover);
  const names = useGame((s) => targetNames(s, targets));
  // Zauber treffen auch Verbündete, daher eigene Zielliste.
  const spellIds = useGame(
    useShallow((s) => (rolls.some((q) => quickSave(q)) ? saveTargets(s, speaker) : NONE)),
  );
  const mbHint = useGame((s) => (speaker ? mbAttackHint(s, speaker) : 'mbAttackPlain'));
  const sleepText = useGame((s) =>
    speaker && rolls.some((q) => q.sleep) ? sleepHint(s, speaker) : '',
  );
  const healText = useGame((s) => (speaker && rolls.some((q) => q.heal) ? healHint(s) : ''));
  const isSheet = useGame((s) => speaker !== null && speaker in s.characters);
  const spellNames = useGame((s) => targetNames(s, spellIds));
  const percent = useGame((s) => {
    const sheet = speaker ? s.characters[speaker] : undefined;
    return sheet ? percentSystem(sheet.templateId) : null;
  });

  const button = (q: QuickRoll, i: number) => {
    const key = `${i}-${q.label}`;
    // Schnellwurf eines Bogens lässt sich auf die Makroleiste ziehen.
    const drag = macroDragProps(() =>
      isSheet
        ? {
            kind: 'quick',
            label: macroLabel(q.label),
            characterId: speaker!,
            roll: q.label,
            ...(hidden ? { hidden: true } : {}),
          }
        : null,
    );
    const slot = slotChoice(q, values, picked[q.label]);
    const recharging = !!spent?.(q.label);
    const empty = recharging || q.usable === false || (slot !== null && slot.free.length === 0);
    const emptyHint = t(recharging ? 'rechargeWait' : slot && !q.casts ? 'noSlotLeft' : 'useEmpty');
    const use = q.use && { ...q.use, ...(slot?.level ? { slot: slot.level } : {}) };
    const label = slotLabel(q.label, slot?.level || undefined);
    // Höherer Zauberplatz: Zusatzwürfel je Grad über dem Zaubergrad.
    const expression =
      slot?.level && q.use?.slot
        ? addDice(q.expression, q.scale, slot.level - q.use.slot)
        : q.expression;
    const select = slot && slot.free.length > 1 && (
      <select
        className="slot-pick small"
        data-testid="slot-pick"
        aria-label={`${t(q.casts ? 'spellLevel' : 'spellSlots')}: ${q.label}`}
        title={t(q.casts ? 'spellLevel' : 'spellSlots')}
        value={slot.level}
        onChange={(e) => setPicked({ ...picked, [q.label]: Number(e.target.value) })}
      >
        {slot.free.map((f) => (
          <option key={f.level} value={f.level}>
            {f.cost === undefined
              ? t('slotOption', { level: f.level, left: f.left })
              : t('chargeOption', { level: f.level, charges: chargeText(f.cost) })}
          </option>
        ))}
      </select>
    );
    const save = quickSave(q);
    // Flächenangriff ohne Ziele: erst Schablone aufziehen (wählt die Figuren darin).
    const area = save?.dc && !spellIds.length ? actionArea(values, q.label) : null;
    if (save?.dc)
      return (
        <SlotRow key={key} select={select}>
          <button
            type="button"
            className={`small ${spellIds.length && !empty ? '' : 'secondary'}`}
            data-testid="quick-spell"
            {...drag}
            disabled={empty}
            title={
              empty
                ? emptyHint
                : area
                  ? t('areaPick')
                  : t(spellIds.length ? 'spellCastHint' : 'spellCastNoTargets', {
                      names: spellNames,
                      dc: save.dc,
                    })
            }
            onClick={() => {
              if (area) {
                useGame.getState().setMapTool(area === 'cone' ? 'draw-cone' : 'draw-burst');
                return;
              }
              castSpell({
                label,
                as: speaker,
                ability: save.ability,
                dc: save.dc!,
                half: save.half,
                ...saveEffectOf(save),
                damage: expression,
                damageType: q.damageType,
                targetIds: spellIds,
                hidden,
                use,
                concentration: q.concentration,
                cost: q.cost,
              });
            }}
          >
            <Icon name="dice" /> {q.label} 🛡{q.concentration && ' ◎'}
            {recharging && ' ⏳'}
            {spellIds.length > 0 && ` 🎯 ${t('quickOnTarget')}`}
          </button>
        </SlotRow>
      );
    if (q.spellDc && speaker)
      return (
        <button
          key={key}
          type="button"
          className="small secondary"
          data-testid="quick-cast"
          {...drag}
          disabled={empty}
          title={
            q.usable === false
              ? t(q.power ? 'mbPowerBlocked' : 'sdLostHint')
              : t(q.power ? 'mbPowerCast' : q.scroll ? 'scrollReadHint' : 'sdCastHint', {
                  dc: q.spellDc,
                })
          }
          onClick={() =>
            q.scroll
              ? readScroll(speaker, q.scroll, { hidden })
              : castSpellCheck(speaker, q.label, { hidden })
          }
        >
          <Icon name="dice" /> {q.label} {q.scroll ? '📜' : '🔮'}
          {q.concentration && ' ◎'}
        </button>
      );
    if (q.mb && speaker)
      return (
        <button
          key={key}
          type="button"
          className={`small ${targets.length && !empty ? '' : 'secondary'}`}
          data-testid="quick-roll"
          {...drag}
          disabled={empty}
          title={empty ? emptyHint : t(mbHint)}
          onClick={() => rollMbAttack(q, speaker, hidden)}
        >
          <Icon name="dice" /> {q.label}
          {targets.length > 0 && ` 🎯 ${t('quickAttack')}`}
        </button>
      );
    if (q.percent && speaker)
      return (
        <button
          key={key}
          type="button"
          className={`small ${targets.length && !empty ? '' : 'secondary'}`}
          data-testid="quick-roll"
          {...drag}
          disabled={empty}
          title={
            empty
              ? emptyHint
              : t(targets.length ? 'percentAttackHint' : 'percentAttackPlain', { names })
          }
          onClick={() => rollPercentAttack(q, speaker, hidden)}
        >
          <Icon name="dice" /> {q.label}
          {targets.length > 0 && ` 🎯 ${t('quickAttack')}`}
        </button>
      );
    if (q.heal && speaker)
      return (
        <SlotRow key={key} select={select}>
          <button
            type="button"
            className="small secondary"
            data-testid="quick-heal"
            {...drag}
            disabled={empty}
            title={empty ? emptyHint : q.healPool ? t('healPoolHint') : healText}
            onClick={() =>
              rollHeal(useGame.getState(), {
                expression,
                label,
                as: speaker,
                hidden,
                use,
                concentration: q.concentration,
                cost: q.cost,
              })
            }
          >
            <Icon name="dice" /> {q.label} 💚{q.concentration && ' ◎'}
            {recharging && ' ⏳'}
          </button>
        </SlotRow>
      );
    if (q.sleep && speaker)
      return (
        <SlotRow key={key} select={select}>
          <button
            type="button"
            className="small secondary"
            data-testid="quick-sleep"
            {...drag}
            disabled={empty}
            title={empty ? emptyHint : sleepText}
            onClick={() =>
              send(
                withMeta({
                  type: 'dice.roll' as const,
                  expression,
                  label,
                  as: speaker,
                  hidden,
                  use,
                  cost: q.cost,
                  ...sleepTargets(useGame.getState(), speaker),
                }),
              )
            }
          >
            <Icon name="dice" /> {q.label} 💤{recharging && ' ⏳'}
          </button>
        </SlotRow>
      );
    const damage = damageOf(q.label);
    const attack = upcastAttack(quickAttack(rolls, i, targets, cover), rolls[i + 1], slot, q);
    return (
      <SlotRow key={key} select={select}>
        <button
          type="button"
          className={`small ${attack && !empty ? '' : 'secondary'}`}
          data-testid="quick-roll"
          {...drag}
          disabled={empty}
          title={empty ? emptyHint : withRider(attack ? t('attackHint', { names }) : expression, q)}
          onClick={() =>
            onRoll(expression, label, attack, use, q.concentration, rollCost(q, attack))
          }
        >
          {damage === null ? (
            <>
              <Icon name="dice" /> {q.label}
            </>
          ) : (
            <>
              {/* Neben dem Angriff steht der Name schon; für Screenreader bleibt er hier. */}
              <span className={followsAttack(rolls, i) ? 'sr-only' : undefined}>
                {damage}
              </span> ⚔ {t('quickDamageOnly')}
            </>
          )}
          {(q.onHit || q.hitEffect) && ' ✦'}
          {q.concentration && ' ◎'}
          {attack && ` 🎯 ${t('quickAttack')}`}
          {recharging && ' ⏳'}
        </button>
      </SlotRow>
    );
  };

  return (
    <>
      {rolls.map((q, i) => {
        if (followsAttack(rolls, i)) return null;
        if (!followsAttack(rolls, i + 1)) return button(q, i);
        return (
          <span key={`${i}-${q.label}`} className="quick-pair">
            {button(q, i)}
            {button(rolls[i + 1]!, i + 1)}
          </span>
        );
      })}
      {targets.length > 0 && rolls.some((_, i) => quickAttack(rolls, i, targets)) && (
        <CoverSelect />
      )}
      {percent && targets.length > 0 && rolls.some((q) => q.percent) && (
        <PercentSituation system={percent} fire={rolls.flatMap((q) => q.percent?.fire ?? [])} />
      )}
    </>
  );
}

/** Zauberangriff mit höherem Platz: Schaden des „⚔“-Paars skaliert mit. */
export function upcastAttack(
  attack: QuickAttack,
  dmg: QuickRoll | undefined,
  slot: { level: number } | null,
  q: QuickRoll,
): QuickAttack {
  if (!attack?.damage || !slot?.level || !q.use?.slot || !dmg?.scale) return attack;
  return { ...attack, damage: addDice(attack.damage, dmg.scale, slot.level - q.use.slot) };
}

const NONE: string[] = [];

/** Kosten des Wurfs: aus dem Schnellwurf, sonst Angriff (ältere Bögen ohne Angabe). */
const rollCost = (q: QuickRoll, attack: QuickAttack): ActionCost | undefined =>
  q.cost ?? (attack ? 'attack' : undefined);

/** Wählbarer Grad: freie Zauberplätze oder (Gegenstand) Kosten in Ladungen. */
interface SlotOption {
  level: number;
  left: number;
  cost?: number;
}

/** Zauberplatz eines Zaubers: freie Grade ab Mindestgrad und gewählter (sonst niedrigster). */
export function slotChoice(q: QuickRoll, values: Character['values'] | undefined, wanted?: number) {
  const min = q.use?.slot;
  if (!min) return null;
  const free: SlotOption[] = q.casts
    ? q.casts.map((x) => ({ ...x, left: 1 }))
    : values
      ? freeSlots(values, min)
      : [];
  const level = free.find((f) => f.level === wanted)?.level ?? free[0]?.level ?? 0;
  return { free, level };
}
