import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { DAMAGE_TYPE_TEMPLATE, type Character, type SheetItem } from '@vtt/shared';
import {
  ARMOR_TEMPLATES,
  armorOf,
  equipItem,
  SLOT_TEMPLATES,
  SCALE_MAX_LENGTH,
  SPELL_LEVEL_MAX,
  canUse,
  germanExpression,
  spellRoll,
  weaponAttack,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { sheetUse, slotLabel } from '../lib/uses';
import { t } from '../i18n';
import { Icon } from './Icon';
import { SheetWeapon } from './SheetWeapon';
import { SheetSpell } from './SheetSpell';
import { DamageTypeSelect } from './DamageType';
import { SheetRider } from './SheetRider';
import { SheetArmor } from './SheetArmor';

type Kind = SheetItem['kind'];

const MAX_ITEMS = 200;
const QTY_MAX = 99_999;
const USES_MAX = 999;

interface Props {
  c: Character;
  kind: Kind;
  editable: boolean;
}

function newItem(kind: Kind): SheetItem {
  return {
    kind,
    name: kind === 'item' ? t('itemNewItem') : t('itemNewAbility'),
    qty: 1,
    note: '',
    roll: '',
    uses: null,
    usesMax: null,
  };
}

/** Leeres Feld → null, sonst ganze Zahl im Bereich. */
function parseCount(raw: string, max: number): number | null {
  if (raw.trim() === '') return null;
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : null;
}

type CommitInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onCommit: (v: string) => void;
};

/** Eingabefeld mit lokalem Zustand: speichert beim Verlassen/Enter, übernimmt fremde Änderungen. */
function CommitInput({ value, onCommit, ...rest }: CommitInputProps) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  return (
    <input
      {...rest}
      value={local}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={() => local !== value && onCommit(local)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** Inventar oder Zauber/Fähigkeiten: Liste mit Anzahl bzw. Nutzungen, Wurf und Notiz. */
export function SheetItems({ c, kind, editable }: Props) {
  // Letzter gesendeter Stand: schnelle Folgeänderungen bauen darauf auf, nicht auf dem alten.
  const latest = useRef(c.items);
  useEffect(() => {
    latest.current = c.items;
  }, [c.items]);
  const entries = c.items.map((it, index) => ({ it, index })).filter((e) => e.it.kind === kind);

  const save = (items: SheetItem[]) => {
    latest.current = items;
    send({ type: 'character.update', id: c.id, items });
  };
  const patch = (index: number, p: Partial<SheetItem>) =>
    save(latest.current.map((x, j) => (j === index ? { ...x, ...p } : x)));
  /** Würfelknopf: bei Waffen Schaden mit Attributsmodifikator, sonst mit Verbrauch. */
  const roll = (it: SheetItem) => {
    const w = weaponAttack(c, it);
    const use = w ? undefined : sheetUse(c, it);
    send({
      type: 'dice.roll',
      expression: w ? w.damage : spellRoll(c, it, use?.slot),
      label: w ? `${it.name} ⚔` : slotLabel(it.name, use?.slot),
      as: c.id,
      use,
      concentration: !w && it.concentration ? true : undefined,
    });
  };
  const withSlots = kind === 'ability' && SLOT_TEMPLATES.has(c.templateId);
  const withArmor = kind === 'item' && ARMOR_TEMPLATES.has(c.templateId);

  return (
    <fieldset className="sheet-items" data-testid={`items-${kind}`}>
      <legend>{kind === 'item' ? t('inventory') : t('abilities')}</legend>
      {withArmor && <SheetArmor c={c} />}
      {entries.length === 0 && <p className="muted small">{t('itemsEmpty')}</p>}
      {entries.map(({ it, index }) => (
        <div key={index} className="sheet-item">
          <div className="row">
            <CommitInput
              className="grow"
              aria-label={t('itemName')}
              value={it.name}
              disabled={!editable}
              maxLength={80}
              onCommit={(v) => v.trim() && patch(index, { name: v.trim() })}
            />
            {withSlots && (
              <CommitInput
                className="num"
                aria-label={`${t('spellLevel')}: ${it.name}`}
                title={t('spellLevelHint')}
                placeholder={t('spellLevel')}
                inputMode="numeric"
                value={it.level === undefined ? '' : String(it.level)}
                disabled={!editable}
                onCommit={(v) => {
                  const level = parseCount(v, SPELL_LEVEL_MAX);
                  patch(index, { level: level ?? undefined });
                }}
              />
            )}
            {withSlots && (
              <CommitInput
                className="num"
                aria-label={`${t('spellScale')}: ${it.name}`}
                title={t('spellScaleHint')}
                placeholder={t('spellScale')}
                value={it.scale ?? ''}
                disabled={!editable}
                maxLength={SCALE_MAX_LENGTH}
                onCommit={(v) => patch(index, { scale: v.trim() || undefined })}
              />
            )}
            {withSlots && (
              <button
                type="button"
                className="icon conc-toggle"
                aria-pressed={!!it.concentration}
                aria-label={`${t('spellConcentration')}: ${it.name}`}
                title={t('spellConcentrationHint')}
                disabled={!editable}
                onClick={() => patch(index, { concentration: !it.concentration || undefined })}
              >
                ◎
              </button>
            )}
            {withArmor && armorOf(it) && (
              <button
                type="button"
                className="icon equip-toggle"
                aria-pressed={!!it.equipped}
                aria-label={`${it.equipped ? t('itemUnequip') : t('itemEquip')}: ${it.name}`}
                title={it.equipped ? t('itemUnequip') : t('itemEquip')}
                disabled={!editable}
                onClick={() => save(equipItem(latest.current, index, !it.equipped))}
              >
                🛡
              </button>
            )}
            {kind === 'item' ? (
              <CommitInput
                className="num"
                aria-label={t('itemQty')}
                title={t('itemQty')}
                inputMode="numeric"
                value={String(it.qty)}
                disabled={!editable}
                onCommit={(v) => patch(index, { qty: parseCount(v, QTY_MAX) ?? 0 })}
              />
            ) : (
              <span className="uses">
                <CommitInput
                  className="num"
                  aria-label={t('itemUses')}
                  title={t('itemUses')}
                  inputMode="numeric"
                  value={it.uses === null ? '' : String(it.uses)}
                  disabled={!editable}
                  onCommit={(v) => patch(index, { uses: parseCount(v, USES_MAX) })}
                />
                /
                <CommitInput
                  className="num"
                  aria-label={t('itemUsesMax')}
                  title={t('itemUsesMax')}
                  inputMode="numeric"
                  value={it.usesMax === null ? '' : String(it.usesMax)}
                  disabled={!editable}
                  onCommit={(v) => {
                    const max = parseCount(v, USES_MAX);
                    // Neues Maximum ohne Stand: gleich voll.
                    const cur = latest.current[index]?.uses ?? null;
                    patch(index, { usesMax: max, ...(cur === null ? { uses: max } : {}) });
                  }}
                />
                {editable && it.uses !== null && (
                  <>
                    <button
                      type="button"
                      className="icon"
                      title={t('itemUse')}
                      aria-label={`${t('itemUse')}: ${it.name}`}
                      disabled={it.uses <= 0}
                      onClick={() => patch(index, { uses: Math.max(0, (it.uses ?? 0) - 1) })}
                    >
                      −
                    </button>
                    {it.usesMax !== null && (
                      <button
                        type="button"
                        className="icon"
                        title={t('itemRestore')}
                        aria-label={`${t('itemRestore')}: ${it.name}`}
                        disabled={it.uses >= it.usesMax}
                        onClick={() => patch(index, { uses: it.usesMax })}
                      >
                        ↺
                      </button>
                    )}
                  </>
                )}
              </span>
            )}
            {editable && (
              <button
                type="button"
                className="icon"
                aria-label={`${t('delete')}: ${it.name}`}
                onClick={() => save(latest.current.filter((_, j) => j !== index))}
              >
                ✕
              </button>
            )}
          </div>
          <div className="row">
            <CommitInput
              className="roll-expr"
              aria-label={t('itemRoll')}
              title={t('itemRollHint')}
              placeholder={t('itemRoll')}
              value={it.roll}
              disabled={!editable}
              maxLength={200}
              onCommit={(v) => patch(index, { roll: v.trim() })}
            />
            {it.roll && editable && (
              <button
                type="button"
                className="die-btn small"
                title={`${t('rollField')}: ${it.name} (${germanExpression(it.roll)})`}
                aria-label={`${t('rollField')}: ${it.name}`}
                disabled={!weaponAttack(c, it) && !canUse(c, it)}
                onClick={() => roll(it)}
              >
                <Icon name="dice" />
              </button>
            )}
            {it.roll && c.templateId === DAMAGE_TYPE_TEMPLATE && (editable || it.damageType) && (
              <DamageTypeSelect
                value={it.damageType}
                label={it.name}
                disabled={!editable}
                onChange={(damageType) => patch(index, { damageType })}
              />
            )}
            <CommitInput
              className="grow"
              aria-label={t('itemNote')}
              placeholder={t('itemNote')}
              value={it.note}
              disabled={!editable}
              maxLength={1000}
              onCommit={(v) => patch(index, { note: v })}
            />
          </div>
          <SheetWeapon
            c={c}
            it={it}
            editable={editable}
            onChange={(weapon) => patch(index, { weapon })}
          />
          {weaponAttack(c, it) && (
            <SheetRider
              rider={it.onHit}
              editable={editable}
              name={it.name}
              onChange={(onHit) => patch(index, { onHit })}
            />
          )}
          <SheetSpell
            c={c}
            it={it}
            editable={editable}
            onChange={(save) => patch(index, { save })}
            use={sheetUse(c, it)}
            usable={canUse(c, it)}
          />
        </div>
      ))}
      {editable && c.items.length < MAX_ITEMS && (
        <button
          type="button"
          className="link"
          onClick={() => save([...latest.current, newItem(kind)])}
        >
          + {t('itemAdd')}
        </button>
      )}
    </fieldset>
  );
}
