import {
  actionArea,
  characterQuickRolls,
  hasD20,
  isOnTurn,
  legendaryInfo,
  legendaryLeft,
  legendaryResistance,
  nameMatches,
  resistLeft,
  saveEffectOf,
  type Character,
  type Combatant,
  type LegendaryOption,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame, type GameState } from '../lib/store';
import { attackTargets, quickAttack } from '../lib/attack';
import { castSpell, quickSave, saveTargets } from '../lib/save';
import { t } from '../i18n';

/** Bogen eines Kampfteilnehmers (direkt oder über die Figur). */
function sheetOf(s: Pick<GameState, 'characters' | 'tokens'>, c: Combatant): Character | undefined {
  const id = c.characterId ?? (c.tokenId ? s.tokens[c.tokenId]?.characterId : null);
  return id ? s.characters[id] : undefined;
}

/**
 * Legendäre Aktion nutzen und passende Wirkung würfeln (Schwanzangriff → Angriff „Schwanz“,
 * Flügelangriff → Rettungswurf). Flächenangriff ohne Ziele: erst Schablone aufziehen.
 */
function triggerLegendary(c: Combatant, sheet: Character, option: LegendaryOption): void {
  const s = useGame.getState();
  const rolls = characterQuickRolls(sheet);
  const i = rolls.findIndex(
    (q) =>
      nameMatches(q.label, option.name) &&
      ((hasD20(q.expression) && !q.label.endsWith('⚔')) || quickSave(q)),
  );
  const q = rolls[i];
  const save = quickSave(q);
  const targetIds = saveTargets(s, sheet.id).filter((id) => id !== c.tokenId);
  const area = q && save?.dc && !targetIds.length ? actionArea(sheet.values, q.label) : null;
  if (area) {
    s.setMapTool(area === 'cone' ? 'draw-cone' : 'draw-burst');
    return;
  }
  send({ type: 'combat.legendary', id: c.id, option: option.name });
  if (!q) return;
  if (save?.dc) {
    castSpell({
      label: q.label,
      as: sheet.id,
      ability: save.ability,
      dc: save.dc,
      half: save.half,
      ...saveEffectOf(save),
      damage: q.expression,
      damageType: q.damageType,
      targetIds,
      hidden: c.hidden,
    });
    return;
  }
  const targets = attackTargets(s, sheet.id).filter((id) => id !== c.tokenId);
  send({
    type: 'dice.roll',
    expression: q.expression,
    label: q.label,
    hidden: c.hidden,
    as: sheet.id,
    attack: quickAttack(rolls, i, targets, s.attackCover),
  });
}

/** Vorrat als Rauten: ◆ übrig, ◇ verbraucht. */
const pips = (left: number, total: number): string =>
  '◆'.repeat(left) + '◇'.repeat(Math.max(0, total - left));

/**
 * Spielleitung: legendäre Aktionen und Resistenzen der Monster im Kampf. Nur außerhalb des
 * eigenen Zugs nutzbar; der Vorrat frischt zu Beginn des eigenen Zugs auf (Server).
 */
export function LegendaryBar() {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const combat = useGame((s) => s.combat);
  // Bögen und Figuren nur lesen, damit Änderungen (Bogentext) sofort wirken.
  const characters = useGame((s) => s.characters);
  const tokens = useGame((s) => s.tokens);
  if (!isGm || !combat.active) return null;
  const rows = combat.combatants.flatMap((c) => {
    const sheet = sheetOf({ characters, tokens }, c);
    const info = legendaryInfo(sheet?.values);
    return sheet && info ? [{ c, sheet, info }] : [];
  });
  if (!rows.length) return null;

  return (
    <section className="legendary-bar" aria-label={t('legendaryTitle')} data-testid="legendary">
      {rows.map(({ c, sheet, info }) => {
        const left = legendaryLeft(c, info);
        const own = isOnTurn(combat, c);
        const blocked = own ? t('legendaryOwnTurnHint') : c.surprised ? t('surprisedHint') : null;
        const resist = legendaryResistance(sheet.values);
        return (
          <div key={c.id} className="legendary-row">
            <div className="row">
              <strong>{c.name}</strong>
              <span
                className="legendary-pips"
                title={t('legendaryLeft', { n: left, max: info.actions })}
              >
                {pips(left, info.actions)}
              </span>
              {resist > 0 && (
                <span className="muted" title={t('legendaryResistHint')}>
                  🛡 {resistLeft(c, sheet.values)}/{resist}
                </span>
              )}
            </div>
            <div className="row wrap">
              {info.options.map((o) => (
                <button
                  key={o.name}
                  type="button"
                  className="small secondary"
                  disabled={blocked !== null || o.cost > left}
                  title={blocked ?? t('legendaryHint')}
                  onClick={() => triggerLegendary(c, sheet, o)}
                >
                  ★ {o.name}
                  {o.cost > 1 && ` (${o.cost})`}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
