import {
  ARMOR_STR_SPEED_PENALTY_M,
  ARMOR_TEMPLATES,
  MAGE_ARMOR_KEY,
  armorOf,
  armorSpeedPenalty,
  computeAc,
  isSdSpell,
  mageArmorCast,
  mageArmorSpell,
  type Character,
  type UnarmoredKind,
} from '@vtt/shared';
import { t, type TextKey } from '../i18n';
import { send } from '../lib/socket';

const UNARMORED: Record<UnarmoredKind, TextKey> = {
  base: 'acBaseUnarmored',
  barbarian: 'acBaseBarbarian',
  monk: 'acBaseMonk',
  draconic: 'acBaseDraconic',
  mageArmor: 'acBaseMageArmor',
  arcaneSkin: 'acBaseArcaneSkin',
};

/** Texte für Magierrüstung (D&D 5e) bzw. Arkane Haut (Shadowdark). */
const MAGE_TEXT = {
  dnd5e: {
    cast: 'acMageArmorCast',
    hint: 'acMageArmorHint',
    active: 'acMageArmorActive',
  },
  shadowdark: {
    cast: 'acArcaneSkinCast',
    hint: 'acArcaneSkinHint',
    active: 'acArcaneSkinActive',
  },
} as const satisfies Record<string, Record<string, TextKey>>;

const signed = (n: number) => (n < 0 ? `${n}` : `+${n}`);

/**
 * RK-Aufschlüsselung über dem Inventar (D&D 5e, Shadowdark), mit Hinweisen zu Stärke,
 * Heimlichkeit und Schwimmen
 * (beides rechnet der Server ein) und dem Schalter für Magierrüstung bzw. Arkane Haut.
 */
export function SheetArmor({ c, editable }: { c: Character; editable: boolean }) {
  if (!ARMOR_TEMPLATES.has(c.templateId)) return null;
  const auto = c.values['acAuto'] === true;
  const mage = c.values[MAGE_ARMOR_KEY] === true;
  const spell = mageArmorSpell(c);
  if (!auto && !mage && !spell && !c.items.some((it) => armorOf(it, c.templateId))) return null;
  const ac = computeAc(c);
  const penalty = armorSpeedPenalty(c);
  // Mit Stufe wirkt der Zauber per Zauberprobe (SheetCast), sonst gleich per Knopf.
  const checked = !!spell && isSdSpell(c, spell);
  const cast = spell && !mage && !ac.armor ? mageArmorCast(c) : null;
  const txt = c.templateId === 'shadowdark' ? MAGE_TEXT.shadowdark : MAGE_TEXT.dnd5e;
  const update = (values: Character['values']) =>
    send({ type: 'character.update', id: c.id, values });
  const parts = [
    ac.armor
      ? `${ac.armor.name} ${ac.armor.base}${ac.armor.dex ? ` ${t('acDex', { dex: signed(ac.armor.dex) })}` : ''}`
      : t(UNARMORED[ac.unarmored ?? 'base']),
    ...(ac.shield ? [`${ac.shield.name} +${ac.shield.bonus}`] : []),
    ...ac.magic.map((m) => `✨ ${m.name} +${m.bonus}`),
    ...(ac.defenseStyle ? [`${t('style_defense')} +${ac.defenseStyle}`] : []),
    ...(ac.bonus ? [t('acTalentBonus', { n: signed(ac.bonus) })] : []),
  ];
  return (
    <div className="sheet-armor small" data-testid="sheet-armor">
      <strong>{t('acTitle', { ac: ac.ac })}</strong> = {parts.join(' + ')}{' '}
      <span className="muted">({auto ? t('acAuto') : t('acManual')})</span>
      {ac.strNeed !== null && penalty > 0 && (
        <div className="warn">
          ⚠ {t('acStrNeed', { need: ac.strNeed, m: ARMOR_STR_SPEED_PENALTY_M })}
        </div>
      )}
      {ac.stealthDis && <div className="warn">⚠ {t('acStealth')}</div>}
      {ac.swim && (
        <div className="warn" data-testid="armor-swim">
          ⚠ {t(ac.swim === 'no' ? 'acNoSwim' : 'acSwim')}
        </div>
      )}
      {editable && spell && !checked && !mage && !ac.armor && (
        <div>
          <button
            type="button"
            className="small"
            data-testid="mage-armor-cast"
            disabled={!cast}
            title={cast ? t(txt.hint) : t('acMageArmorNoSlot')}
            onClick={() => cast && update({ ...cast, acAuto: true })}
          >
            🔮 {t(txt.cast)}
          </button>
        </div>
      )}
      {mage && (
        <div>
          🔮 {t(txt.active)}{' '}
          {editable && (
            <button
              type="button"
              className="small"
              data-testid="mage-armor-end"
              onClick={() => update({ [MAGE_ARMOR_KEY]: false })}
            >
              {t('acMageArmorEnd')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
