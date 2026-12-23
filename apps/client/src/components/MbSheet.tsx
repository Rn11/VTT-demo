import {
  MB_DR,
  MB_FIELDS,
  canUse,
  fieldNumber,
  germanExpression,
  isMb,
  isMbPower,
  itemUse,
  mbAgilityPenalty,
  mbArmorDie,
  mbArmorTier,
  mbDefensePenalty,
  mbGiftReady,
  mbGiftRule,
  mbNumber,
  mbPowerBlock,
  mbTest,
  mbTwoHanded,
  mbWeaponOf,
  type Character,
  type SheetItem,
} from '@vtt/shared';
import { attackTargets } from '../lib/attack';
import { inCombat } from '../lib/inCombat';
import { isSecretSheet } from '../lib/macros';
import { mbAttackHint, rollMbAttack } from '../lib/mbAttack';
import { useAllowed } from '../lib/rights';
import { send } from '../lib/socket';
import { castSpellCheck } from '../lib/spellCheck';
import { useGame } from '../lib/store';
import { lang, t, type TextKey } from '../i18n';
import { RollButtons } from './RollButtons';

/** Zerbrochene Figur: Runden am Boden bzw. Verbluten; außerhalb des Kampfs per Knopf weiter. */
export function BrokenClock({ sheet }: { sheet: Character }) {
  const auto = useGame((s) => inCombat(s, sheet));
  const rounds = mbNumber(sheet, MB_FIELDS.brokenRounds);
  return (
    <div className="death-save" data-testid="mb-broken">
      <strong>☠ {rounds > 0 ? t('mbDownRounds', { n: rounds }) : t('mbBleeding')}</strong>{' '}
      {rounds > 0 && auto && <span className="muted small">{t('sdTimerAuto')}</span>}
      {rounds > 0 && !auto && (
        <button
          type="button"
          className="small danger"
          onClick={() => send({ type: 'death.save', as: sheet.id })}
        >
          {t('sdTimerPass')}
        </button>
      )}
    </div>
  );
}

/** Stehender Gegner mit Moralwert. */
const mayFlee = (c: Character): boolean =>
  isMb(c) &&
  !c.ownerPlayerId &&
  mbNumber(c, MB_FIELDS.morale) > 0 &&
  !c.conditions.includes('dead') &&
  (fieldNumber(c.values['hp']) ?? 1) > 0;

/** Rüstung im Klartext und (SL) Moralwurf eines Gegners. */
export function MbStatus({ c }: { c: Character }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  if (!isMb(c)) return null;
  const tier = mbArmorTier(c);
  const agility = mbAgilityPenalty(tier);
  const morale = isGm && mayFlee(c);
  const improve = isGm && !!c.ownerPlayerId && !c.conditions.includes('dead');
  if (!tier && !morale && !improve) return null;
  return (
    <div className="row wrap" data-testid="mb-status">
      {tier > 0 && (
        <span className="small muted">
          🛡 {t('mbArmor', { die: mbArmorDie(tier) })}
          {agility > 0 && ` · ${t('mbStiff', { agility, defense: mbDefensePenalty(tier) })}`}
        </span>
      )}
      {morale && (
        <button
          type="button"
          className="small secondary"
          title={t('mbMoraleHint')}
          data-testid="mb-morale"
          onClick={() => send({ type: 'mb.morale', characterId: c.id })}
        >
          🏳 {t('mbMorale')}
        </button>
      )}
      {improve && <MbImprove c={c} />}
    </div>
  );
}

/** SL: Verbessern nach dem Abenteuer, ein Bogen oder (ohne `c`) die ganze Gruppe. */
export function MbImprove({ c }: { c?: Character }) {
  const improve = () => {
    const question = c ? t('mbImproveOne', { name: c.name }) : t('mbImproveAll');
    if (window.confirm(question))
      send({ type: 'mb.improve', lang, ...(c ? { characterId: c.id } : {}) });
  };
  return (
    <button
      type="button"
      className="small secondary"
      title={t('mbImproveHint')}
      data-testid={c ? 'mb-improve' : 'mb-improve-all'}
      onClick={improve}
    >
      📈 {t('mbImprove')}
    </button>
  );
}

/** Moral aller Gegner im Kampf (SL). */
export function MbMoraleAll() {
  const show = useGame(
    (s) =>
      s.me?.role === 'gm' &&
      s.combat.active &&
      Object.values(s.characters).some((c) => mayFlee(c) && inCombat(s, c)),
  );
  if (!show) return null;
  return (
    <div className="row">
      <button
        type="button"
        className="secondary small"
        title={t('mbMoraleHint')}
        data-testid="mb-morale-all"
        onClick={() => send({ type: 'mb.morale' })}
      >
        🏳 {t('mbMoraleAll')}
      </button>
    </div>
  );
}

interface ItemProps {
  c: Character;
  it: SheetItem;
  editable: boolean;
  onChange: (patch: Partial<SheetItem>) => void;
}

/** Waffenzeile: Nah- oder Fernkampf, Angriffsknopf. */
function MbWeapon({ c, it, editable, onChange }: ItemProps) {
  const mayRoll = useAllowed('dice');
  const targets = useGame((s) => (editable ? attackTargets(s, c.id).length : 0));
  const hint = useGame((s) => mbAttackHint(s, c.id));
  const weapon = mbWeaponOf(c, it);
  if (!it.roll || (!editable && !weapon)) return null;
  const usable = it.qty > 0 && canUse(c, it);
  const expression = weapon && mbTest(c, weapon.melee ? 'strength' : 'presence');
  return (
    <div className="row wrap sheet-weapon" data-testid={`weapon-${it.name}`}>
      {editable && (
        <select
          aria-label={`${t('itemWeapon')}: ${it.name}`}
          value={weapon ? (weapon.melee ? 'str' : 'dex') : ''}
          onChange={(e) =>
            onChange({
              weapon:
                e.target.value === 'str' || e.target.value === 'dex' ? e.target.value : undefined,
            })
          }
        >
          <option value="">{t('weaponNone')}</option>
          <option value="str">{t('mbMelee')}</option>
          <option value="dex">{t('mbRanged')}</option>
        </select>
      )}
      {expression && (
        <span className="small weapon-stats">
          ⚔ {germanExpression(expression)} · {germanExpression(it.roll)}
        </span>
      )}
      {weapon && mbTwoHanded(c, it) && (
        <label className="check small" title={t('mbInHandHint')}>
          <input
            type="checkbox"
            aria-label={`${t('mbInHand')}: ${it.name}`}
            checked={it.equipped !== false}
            disabled={!editable}
            onChange={(e) => onChange({ equipped: e.target.checked })}
          />{' '}
          {t('mbInHand')}
        </label>
      )}
      {expression && weapon && editable && mayRoll && (
        <button
          type="button"
          className={`small ${targets ? '' : 'secondary'}`}
          disabled={!usable}
          title={t(usable ? hint : 'useEmpty')}
          onClick={() =>
            rollMbAttack(
              { label: it.name, expression, mb: weapon, use: itemUse(c, it) ?? undefined },
              c.id,
              isSecretSheet(useGame.getState(), c),
            )
          }
        >
          {t('weaponAttack')}
          {targets > 0 && ' 🎯'}
        </button>
      )}
    </div>
  );
}

const BLOCKED = {
  armor: 'mbPowerArmor',
  hands: 'mbPowerHands',
  spent: 'mbPowerSpent',
} as const satisfies Record<string, TextKey>;

/** Heilmittel und Predigt: anwenden, Heilmittel auch auf den ausgewählten Gefährten. */
function MbGiftUse({ c, it, editable }: ItemProps) {
  const mayRoll = useAllowed('dice');
  const { heal, sermon } = mbGiftRule(c, it);
  const patient = useGame((s) => {
    const [only, more] = heal ? attackTargets(s, c.id) : [];
    const sheet = only && !more ? s.tokens[only]?.characterId : null;
    return sheet && s.characters[sheet]?.ownerPlayerId ? only : undefined;
  });
  const name = useGame((s) => (patient ? s.tokens[patient]?.name : undefined));
  if ((!heal && !sermon) || !editable || !mayRoll) return null;
  return (
    <div className="row wrap sheet-weapon">
      <button
        type="button"
        className="small"
        disabled={!mbGiftReady(c, it)}
        title={t(mbGiftReady(c, it) ? (heal ? 'mbUseHint' : 'mbGiftHint') : 'useEmpty')}
        data-testid={`mb-use-${it.name}`}
        onClick={() =>
          send({
            type: 'mb.use',
            as: c.id,
            item: it.name,
            ...(patient ? { targetId: patient } : {}),
          })
        }
      >
        {heal ? '🩹' : '📖'} {name ? t('mbUseOn', { name }) : t(heal ? 'mbUseSelf' : 'mbUse')}
      </button>
    </div>
  );
}

/** Kraft aus einer Schriftrolle: Haken und Probe gegen DR 12. */
function MbPower({ c, it, editable, onChange }: ItemProps) {
  const mayRoll = useAllowed('dice');
  const power = isMbPower(c, it);
  if (!editable && !power) return null;
  const block = mbPowerBlock(c);
  return (
    <div className="row wrap sheet-weapon sheet-spell" data-testid={`cast-${it.name}`}>
      {editable && (
        <label className="check small" title={t('mbPowerHint')}>
          <input
            type="checkbox"
            aria-label={`${t('mbPower')}: ${it.name}`}
            checked={power}
            // Steht es schon in Name oder Notiz, gibt es nichts abzuwählen.
            disabled={power && it.level === undefined}
            onChange={(e) => onChange({ level: e.target.checked ? 1 : undefined })}
          />{' '}
          {t('mbPower')}
        </label>
      )}
      {power && (
        <span className="small weapon-stats">
          🔮 {germanExpression(mbTest(c, 'presence'))} · {t('mbDr', { dr: MB_DR })}
        </span>
      )}
      {power && block && (
        <span className="small muted" data-testid="mb-power-block">
          {t(BLOCKED[block])}
        </span>
      )}
      {power && !block && editable && mayRoll && (
        <RollButtons
          label={t('mbPowerUse')}
          testId="spell-check"
          onRoll={(advantage) => castSpellCheck(c.id, it.name, { advantage })}
        />
      )}
    </div>
  );
}

/** Mörk-Borg-Zeile unter einem Eintrag des Bogens. */
export function MbItem(p: ItemProps) {
  if (!isMb(p.c)) return null;
  return (
    <>
      {p.it.kind === 'item' ? <MbWeapon {...p} /> : <MbPower {...p} />}
      <MbGiftUse {...p} />
    </>
  );
}
