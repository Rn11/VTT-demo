import { useEffect, useRef, useState } from 'react';
import { DAMAGE_TYPE_TEMPLATE, type Character, type ItemSpell, type SheetItem } from '@vtt/shared';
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
  isPlainSpell,
  catalogItem,
  isSdScroll,
  isSdSpell,
  markSpell,
  germanExpression,
  isHealing,
  isReady,
  isHealPool,
  isSleepPool,
  itemStats,
  percentSystem,
  percentWeaponAttack,
  sameStats,
  spellRoll,
  weaponAttack,
  withFixedHeal,
} from '@vtt/shared';
import { sleepField, sleepHint } from '../lib/endings';
import { healField, healHint } from '../lib/heal';
import { withMeta } from '../lib/metamagic';
import { editionOf } from '../lib/edition';
import { send } from '../lib/socket';
import { useAllowed } from '../lib/rights';
import { useGame } from '../lib/store';
import { sheetUse, slotLabel } from '../lib/uses';
import { lang, t } from '../i18n';
import { Icon } from './Icon';
import { GiveItem, ItemOffers } from './ItemOffers';
import { MbItem } from './MbSheet';
import { SheetWeapon } from './SheetWeapon';
import { PercentWeapon } from './PercentWeapon';
import { SheetSpell } from './SheetSpell';
import { ItemSpells } from './ItemSpells';
import { ItemSpellEditor } from './ItemSpellEditor';
import { SheetCast } from './SheetCast';
import { SheetBuff } from './SheetBuff';
import { SheetCure } from './SheetCure';
import { SheetLight } from './SheetLight';
import { SheetArea } from './SheetArea';
import { SheetSummon } from './SheetSummon';
import { DamageTypeSelect } from './DamageType';
import { SheetRider } from './SheetRider';
import { SheetArmor } from './SheetArmor';
import { SheetGearSlots } from './SheetGearSlots';
import { SheetMagic } from './SheetMagic';
import { SheetUses } from './SheetUses';
import { Unidentified } from './Unidentified';
import { castsHidden } from '../lib/castHidden';
import { SheetSpellsFromText } from './MonsterSpells';
import { PlainCast } from './SpellActions';
import { CommitInput, parseCount } from './CommitInput';

type Kind = SheetItem['kind'];

const MAX_ITEMS = 200;
const QTY_MAX = 99_999;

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

/** Inventar oder Zauber/Fähigkeiten: Liste mit Anzahl bzw. Nutzungen, Wurf und Notiz. */
export function SheetItems({ c, kind, editable }: Props) {
  const mayRoll = useAllowed('dice');
  const isGm = useGame((s) => s.me?.role === 'gm');
  const edition = useGame(editionOf);
  /** Name und Werte von Unerkanntem vergibt nur die SL. */
  const mayEdit = (it: SheetItem) => editable && (isGm || !it.secret);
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
  /** Zauber eines Gegenstands: Der erste löst den alten gemeinsamen Zauberknopf ab. */
  const patchSpells = (index: number, spells: ItemSpell[]) =>
    save(
      latest.current.map((x, j) => {
        if (j !== index) return x;
        const { spells: old, usesCost, save: itemSave, ...rest } = x;
        if (!spells.length) return rest;
        if (old) return { ...x, spells };
        const single = !!itemSave || usesCost !== undefined;
        return { ...rest, ...(single && !x.weapon ? { roll: '' } : {}), spells };
      }),
    );
  const healText = useGame((s) => (c.items.some(isHealing) ? healHint(s) : ''));
  const sleepText = useGame((s) => (c.items.some(isSleepPool) ? sleepHint(s, c.id) : ''));
  /** Würfelknopf: bei Waffen Schaden mit Attributsmodifikator, sonst mit Verbrauch. */
  const roll = (it: SheetItem) => {
    const w =
      weaponAttack(c, it, false, editionOf(useGame.getState())) ?? percentWeaponAttack(c, it);
    const use = w ? undefined : sheetUse(c, it);
    send(
      withMeta({
        type: 'dice.roll' as const,
        expression: w ? w.damage : spellRoll(c, withFixedHeal(it), use?.slot),
        label: w ? `${it.name} ⚔` : slotLabel(it.name, use?.slot),
        as: c.id,
        hidden: castsHidden(useGame.getState(), c) || undefined,
        use,
        concentration: !w && it.concentration ? true : undefined,
        ...(w
          ? {}
          : {
              ...healField(useGame.getState(), it),
              ...sleepField(useGame.getState(), it, c.id),
            }),
      }),
    );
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
      {kind === 'ability' && <SheetSpellsFromText c={c} />}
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
              disabled={!mayEdit(it)}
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
            {kind === 'item' && (
              <CommitInput
                className="num"
                aria-label={t('itemQty')}
                title={t('itemQty')}
                inputMode="numeric"
                value={String(it.qty)}
                disabled={!editable}
                onCommit={(v) => patch(index, { qty: parseCount(v, QTY_MAX) ?? 0 })}
              />
            )}
            {(kind === 'ability' || it.uses !== null || it.usesMax !== null) && (
              <SheetUses it={it} editable={mayEdit(it)} onChange={(p) => patch(index, p)} />
            )}
            {withSlots && isGm && !c.ownerPlayerId && (it.level ?? 0) >= 1 && (
              <button
                type="button"
                className="icon conc-toggle"
                aria-pressed={!!it.atWill}
                aria-label={`${t('spellAtWill')}: ${it.name}`}
                title={t('spellAtWillHint')}
                onClick={() => patch(index, { atWill: !it.atWill || undefined })}
              >
                ∞
              </button>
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
              disabled={!mayEdit(it)}
              maxLength={200}
              onCommit={(v) => patch(index, { roll: v.trim() })}
            />
            {(it.roll || isHealing(it)) && editable && mayRoll && (
              <button
                type="button"
                className="die-btn small"
                title={`${t('rollField')}: ${it.name} (${germanExpression(spellRoll(c, withFixedHeal(it)))})${isHealing(it) ? `. ${isHealPool(it.note) ? t('healPoolHint') : healText}` : isSleepPool(it) ? `. ${sleepText}` : ''}`}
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
            {it.roll && c.templateId === DAMAGE_TYPE_TEMPLATE && (mayEdit(it) || it.damageType) && (
              <DamageTypeSelect
                value={it.damageType}
                label={it.name}
                disabled={!mayEdit(it)}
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
          {kind === 'item' && (editable || it.secret) && (
            <Unidentified
              // Verschiebt sich die Liste, gehört ein offenes Formular nicht mehr hierher.
              key={`${it.secret?.id ?? ''} ${it.name}`}
              goods={{ name: it.name, note: it.note, stats: itemStats(it) }}
              at={{ in: 'sheet', characterId: c.id, index, name: it.name, secret: it.secret?.id }}
            />
          )}
          <MbItem c={c} it={it} editable={mayEdit(it)} onChange={(p) => patch(index, p)} />
          <SheetWeapon
            c={c}
            it={it}
            editable={mayEdit(it)}
            onChange={(weapon) => patch(index, { weapon })}
          />
          {percent && kind === 'item' && (
            <PercentWeapon
              c={c}
              it={it}
              system={percent}
              editable={mayEdit(it)}
              onChange={(value) => patch(index, { percent: value })}
              onReload={(uses) => patch(index, { uses })}
            />
          )}
          {weaponAttack(c, it) && (
            <SheetRider
              rider={it.onHit}
              editable={mayEdit(it)}
              name={it.name}
              onChange={(onHit) => patch(index, { onHit })}
            />
          )}
          {withMagic && !it.secret && (
            <SheetMagic
              it={it}
              editable={editable}
              onChange={(magic) => patchMagic(index, magic)}
              onCharges={(max) => patch(index, { uses: max, usesMax: max })}
            />
          )}
          <ItemSpells c={c} it={it} editable={editable} />
          {withMagic && mayEdit(it) && !it.secret && (it.usesMax !== null || it.spells) && (
            <ItemSpellEditor
              spells={it.spells ?? []}
              suggested={it.spells ? undefined : catalogItem(it.name, { lang, edition })?.spells}
              onChange={(spells) => patchSpells(index, spells)}
            />
          )}
          {isSdSpell(c, it) || isSdScroll(c, it) ? (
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
              {editable && mayRoll && isPlainSpell(edition, c, it) && (
                <div className="row sheet-weapon sheet-spell">
                  <PlainCast
                    c={c}
                    it={it}
                    use={sheetUse(c, it) ?? { item: it.name }}
                    usable={canUse(c, it) && isReady(c, it)}
                    hint={t('spellPlainHint')}
                  />
                </div>
              )}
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
              <SheetCure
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
