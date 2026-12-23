import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { DAMAGE_TYPE_TEMPLATE, dawnRecharge, type Character, type SheetItem } from '@vtt/shared';
import {
  ARMOR_TEMPLATES,
  ATTUNE_MAX,
  MAGIC_TEMPLATES,
  armorOf,
  attuneItem,
  attunedCount,
  equipItem,
  magicActive,
  magicOf,
  SHADOWDARK_TEMPLATE,
  SLOT_TEMPLATES,
  SCALE_MAX_LENGTH,
  SPELL_LEVEL_MAX,
  canUse,
  isSdSpell,
  markSpell,
  germanExpression,
  itemStats,
  percentSystem,
  percentWeaponAttack,
  sameStats,
  spellRoll,
  weaponAttack,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useAllowed } from '../lib/rights';
import { sheetUse, slotLabel } from '../lib/uses';
import { t } from '../i18n';
import { Icon } from './Icon';
import { GiveItem, ItemOffers } from './ItemOffers';
import { SheetWeapon } from './SheetWeapon';
import { PercentWeapon } from './PercentWeapon';
import { SheetSpell } from './SheetSpell';
import { SheetCast } from './SheetCast';
import { SheetBuff } from './SheetBuff';
import { SheetLight } from './SheetLight';
import { SheetArea } from './SheetArea';
import { SheetSummon } from './SheetSummon';
import { DamageTypeSelect } from './DamageType';
import { SheetRider } from './SheetRider';
import { SheetArmor } from './SheetArmor';
import { SheetGearSlots } from './SheetGearSlots';
import { SheetMagic } from './SheetMagic';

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
/** Hinweis „lädt bei Morgendämmerung auf“ samt Würfel (z. B. 1W6+1). */
function dawnTitle(it: SheetItem): string {
  const roll = dawnRecharge(it)?.roll;
  return roll ? `${t('itemDawnRecharge')} (+${germanExpression(roll)})` : t('itemDawnRecharge');
}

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
  const mayRoll = useAllowed('dice');
  // Letzter gesendeter Stand: schnelle Folgeänderungen bauen darauf auf, nicht auf dem alten.
  const latest = useRef(c.items);
  useEffect(() => {
    latest.current = c.items;
  }, [c.items]);
  /** Geöffnetes „Weitergeben“; der Eintrag merkt, wenn die Liste sich darunter verschiebt. */
  const [giving, setGiving] = useState<{ index: number; it: SheetItem } | null>(null);
  const isGiving = (it: SheetItem, index: number) =>
    giving?.index === index &&
    giving.it.name === it.name &&
    giving.it.note === it.note &&
    sameStats(itemStats(giving.it), itemStats(it));
  const giveId = (index: number) => `give-${c.id}-${index}`;
  const closeGiving = (index: number) => {
    setGiving(null);
    document.getElementById(giveId(index))?.focus();
  };
  const entries = c.items.map((it, index) => ({ it, index })).filter((e) => e.it.kind === kind);

  const save = (items: SheetItem[]) => {
    latest.current = items;
    send({ type: 'character.update', id: c.id, items });
  };
  const patch = (index: number, p: Partial<SheetItem>) =>
    save(latest.current.map((x, j) => (j === index ? { ...x, ...p } : x)));
  /** Magie setzen bzw. entfernen (ohne Magie auch keine Einstimmung). */
  const patchMagic = (index: number, magic: SheetItem['magic']) =>
    save(
      latest.current.map((x, j) => {
        if (j !== index) return x;
        const { magic: _m, attuned: _a, ...rest } = x;
        if (!magic) return rest;
        return { ...rest, magic, ...(magic.attune && x.attuned ? { attuned: true } : {}) };
      }),
    );
  /** Würfelknopf: bei Waffen Schaden mit Attributsmodifikator, sonst mit Verbrauch. */
  const roll = (it: SheetItem) => {
    const w = weaponAttack(c, it) ?? percentWeaponAttack(c, it);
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
  // Shadowdark: Stufe und Konzentration gehören auch zum Zauber, Plätze gibt es nicht.
  const withTier = kind === 'ability' && c.templateId === SHADOWDARK_TEMPLATE;
  const withArmor = kind === 'item' && ARMOR_TEMPLATES.has(c.templateId);
  const withMagic = kind === 'item' && MAGIC_TEMPLATES.has(c.templateId);
  const percent = percentSystem(c.templateId);
  const attuned = attunedCount(c.items);
  const attuneFull = attuned >= ATTUNE_MAX;

  return (
    <fieldset className="sheet-items" data-testid={`items-${kind}`}>
      <legend>{kind === 'item' ? t('inventory') : t('abilities')}</legend>
      {withArmor && <SheetArmor c={c} editable={editable} />}
      {kind === 'item' && <SheetGearSlots c={c} />}
      {withMagic && c.items.some((it) => magicOf(it)?.attune) && (
        <p className="attune-count small muted" data-testid="attune-count">
          ✨ {t('attuneCount', { n: attuned, max: ATTUNE_MAX })}
        </p>
      )}
      {kind === 'item' && <ItemOffers characterId={c.id} />}
      {entries.length === 0 && <p className="muted small">{t('itemsEmpty')}</p>}
      {entries.map(({ it, index }) => (
        <div
          key={index}
          className={`sheet-item${withMagic && magicActive(it) ? ' magic-active' : ''}`}
        >
          <div className="row">
            <CommitInput
              className="grow"
              aria-label={t('itemName')}
              value={it.name}
              disabled={!editable}
              maxLength={80}
              onCommit={(v) => v.trim() && patch(index, { name: v.trim() })}
            />
            {(withSlots || withTier) && (
              <CommitInput
                className="num"
                aria-label={`${t('spellLevel')}: ${it.name}`}
                title={t(withTier ? 'sdTierHint' : 'spellLevelHint')}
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
            {(withSlots || withTier) && (
              <button
                type="button"
                className="icon conc-toggle"
                aria-pressed={!!it.concentration}
                aria-label={`${t('spellConcentration')}: ${it.name}`}
                title={t(withTier ? 'sdFocusHint' : 'spellConcentrationHint')}
                disabled={!editable}
                onClick={() => patch(index, { concentration: !it.concentration || undefined })}
              >
                ◎
              </button>
            )}
            {withArmor && armorOf(it, c.templateId) && (
              <button
                type="button"
                className="icon equip-toggle"
                aria-pressed={!!it.equipped}
                aria-label={`${it.equipped ? t('itemUnequip') : t('itemEquip')}: ${it.name}`}
                title={it.equipped ? t('itemUnequip') : t('itemEquip')}
                disabled={!editable}
                onClick={() => save(equipItem(latest.current, index, !it.equipped, c.templateId))}
              >
                🛡
              </button>
            )}
            {withMagic && magicOf(it)?.attune && (
              <button
                type="button"
                className="icon attune-toggle"
                aria-pressed={!!it.attuned}
                aria-label={`${it.attuned ? t('itemUnattune') : t('itemAttune')}: ${it.name}`}
                title={
                  it.attuned
                    ? t('itemUnattune')
                    : attuneFull
                      ? t('attuneFull', { max: ATTUNE_MAX })
                      : t('itemAttune')
                }
                disabled={!editable || (!it.attuned && attuneFull)}
                onClick={() => save(attuneItem(latest.current, index, !it.attuned))}
              >
                ✨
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
                {dawnRecharge(it) && (
                  <span
                    className="dawn"
                    role="img"
                    title={dawnTitle(it)}
                    aria-label={dawnTitle(it)}
                  >
                    🌅
                  </span>
                )}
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
            {it.roll && editable && mayRoll && (
              <button
                type="button"
                className="die-btn small"
                title={`${t('rollField')}: ${it.name} (${germanExpression(it.roll)})`}
                aria-label={`${t('rollField')}: ${it.name}`}
                disabled={!weaponAttack(c, it) && !percentWeaponAttack(c, it) && !canUse(c, it)}
                onClick={() => roll(it)}
              >
                <Icon name="dice" />
              </button>
            )}
            {editable && kind === 'item' && it.qty > 0 && (
              <button
                type="button"
                id={giveId(index)}
                className="icon"
                aria-label={`${t('itemGive')}: ${it.name}`}
                title={t('itemGiveHint')}
                aria-expanded={isGiving(it, index)}
                onClick={() => setGiving(isGiving(it, index) ? null : { index, it })}
              >
                🎁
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
          {editable && it.qty > 0 && isGiving(it, index) && (
            <GiveItem c={c} it={it} index={index} onDone={() => closeGiving(index)} />
          )}
          <SheetWeapon
            c={c}
            it={it}
            editable={editable}
            onChange={(weapon) => patch(index, { weapon })}
          />
          {percent && kind === 'item' && (
            <PercentWeapon
              c={c}
              it={it}
              system={percent}
              editable={editable}
              onChange={(value) => patch(index, { percent: value })}
            />
          )}
          {weaponAttack(c, it) && (
            <SheetRider
              rider={it.onHit}
              editable={editable}
              name={it.name}
              onChange={(onHit) => patch(index, { onHit })}
            />
          )}
          {withMagic && (
            <SheetMagic
              it={it}
              editable={editable}
              onChange={(magic) => patchMagic(index, magic)}
            />
          )}
          {isSdSpell(c, it) ? (
            <SheetCast
              c={c}
              it={it}
              editable={editable}
              onRestore={() =>
                save(latest.current.map((x, j) => (j === index ? markSpell(x, undefined) : x)))
              }
            />
          ) : (
            <>
              <SheetSpell
                c={c}
                it={it}
                editable={editable}
                onChange={(save) => patch(index, { save })}
                use={sheetUse(c, it)}
                usable={canUse(c, it)}
              />
              <SheetBuff
                c={c}
                it={it}
                editable={editable}
                use={sheetUse(c, it)}
                usable={canUse(c, it)}
              />
              <SheetLight
                c={c}
                it={it}
                editable={editable}
                use={sheetUse(c, it)}
                usable={canUse(c, it)}
              />
              <SheetArea
                c={c}
                it={it}
                editable={editable}
                use={sheetUse(c, it)}
                usable={canUse(c, it)}
              />
              <SheetSummon
                c={c}
                it={it}
                editable={editable}
                use={sheetUse(c, it)}
                usable={canUse(c, it)}
              />
            </>
          )}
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
