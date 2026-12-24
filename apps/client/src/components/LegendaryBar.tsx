import {
  actionArea,
  characterQuickRolls,
  hasD20,
  isOnTurn,
  lairOptions,
  legendaryInfo,
  legendaryLeft,
  legendaryResistance,
  nameMatches,
  resistLeft,
  sameOption,
  saveEffectOf,
  type Character,
  type Combatant,
} from '@vtt/shared';
import { editionOf } from '../lib/edition';
import { send } from '../lib/socket';
import { useGame, type GameState } from '../lib/store';
import { attackTargets, quickAttack } from '../lib/attack';
import { healTargets } from '../lib/heal';
import { castSpell, quickSave, saveTargets } from '../lib/save';
import { t } from '../i18n';

/** Bogen eines Kampfteilnehmers (direkt oder über die Figur). */
function sheetOf(s: Pick<GameState, 'characters' | 'tokens'>, c: Combatant): Character | undefined {
  const id = c.characterId ?? (c.tokenId ? s.tokens[c.tokenId]?.characterId : null);
  return id ? s.characters[id] : undefined;
}

/**
 * Legendäre Aktion bzw. Hortaktion ansagen (`announce`) und passende Wirkung würfeln (Schwanzangriff → Angriff „Schwanz“,
 * Flügelangriff → Rettungswurf). Flächenangriff ohne Ziele: erst Schablone aufziehen.
 */
function triggerOption(c: Combatant, sheet: Character, option: string, announce: () => void): void {
  const s = useGame.getState();
  const rolls = characterQuickRolls(sheet, editionOf(s));
  const i = rolls.findIndex(
    (q) =>
      nameMatches(q.label, option) &&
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
  announce();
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
    ...(q.heal ? { heal: { targetIds: healTargets(s) } } : {}),
  });
}

/** Vorrat als Rauten: ◆ übrig, ◇ verbraucht. */
const pips = (left: number, total: number): string =>
  '◆'.repeat(left) + '◇'.repeat(Math.max(0, total - left));

type SheetRow = { c: Combatant; sheet: Character };

/** Hort an der Reihe: Hortaktionen aller Monster im Kampf, sonst ein freier Knopf. */
function LairRow({ lair, monsters }: { lair: Combatant; monsters: readonly SheetRow[] }) {
  const { used, last } = lair.lair ?? {};
  const options = monsters
    .flatMap((m) => lairOptions(m.sheet.values).map((name) => ({ ...m, name })))
    // Gleiche Monster nennen dieselben Aktionen.
    .filter((o, i, all) => all.findIndex((x) => sameOption(x.name, o.name)) === i);
  const say = (option: string) => () => send({ type: 'combat.lairAction', option });
  return (
    <div className="legendary-row" data-testid="lair">
      <strong>🏰 {lair.name}</strong> <span className="muted">{used ?? t('lairPick')}</span>
      <div className="row wrap">
        {options.map((o) => (
          <button
            key={o.name}
            type="button"
            className="small secondary"
            disabled={!!used || sameOption(last, o.name)}
            title={sameOption(last, o.name) ? t('lairRepeatHint') : t('lairActionHint')}
            onClick={() => triggerOption(o.c, o.sheet, o.name, say(o.name))}
          >
            🏰 {o.name}
          </button>
        ))}
      </div>
      {options.length === 0 && <p className="hint">{t('lairNoOptions')}</p>}
    </div>
  );
}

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
  const sheets = combat.combatants.flatMap((c): SheetRow[] => {
    const sheet = sheetOf({ characters, tokens }, c);
    return sheet ? [{ c, sheet }] : [];
  });
  const rows = sheets.flatMap(({ c, sheet }) => {
    const info = legendaryInfo(sheet.values);
    return info ? [{ c, sheet, info }] : [];
  });
  const lair = combat.combatants.find((c) => c.lair && isOnTurn(combat, c));
  if (!rows.length && !lair) return null;

  return (
    <section className="legendary-bar" aria-label={t('legendaryTitle')} data-testid="legendary">
      {lair && <LairRow lair={lair} monsters={sheets} />}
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
                  onClick={() =>
                    triggerOption(c, sheet, o.name, () =>
                      send({ type: 'combat.legendary', id: c.id, option: o.name }),
                    )
                  }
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
