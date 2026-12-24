import { useState, type FormEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  characterQuickRolls,
  hasD20,
  isSpellItem,
  multiattackPlan,
  rechargeSpent,
  type ActionCost,
  type ItemUse,
  type QuickRoll,
} from '@vtt/shared';
import { editionOf } from '../lib/edition';
import { send } from '../lib/socket';
import { useGame, type GameState } from '../lib/store';
import { hasRoomForRollForm, useTurnBoxFolded } from '../lib/combatView';
import { t } from '../i18n';
import { isOwn } from '../lib/ownTurn';
import { GroupFocus } from './CombatGroup';
import { attackTargets, quickAttack, targetNames } from '../lib/attack';
import { MobAttack } from './MobAttack';
import { MonsterSpells } from './MonsterSpells';
import { Icon } from './Icon';
import { QuickRollButtons, hasTargetedRolls, type QuickAttack } from './QuickRollButtons';

const QUICK_DICE = [20, 12, 10, 8, 6, 4] as const;
const NO_QUICK_ROLLS: QuickRoll[] = [];

/** Aktueller Kampfteilnehmer, wenn er von der Spielleitung geführt wird (Monster, NSC). */
function gmTurn(s: GameState) {
  if (s.me?.role !== 'gm' || !s.combat.active) return null;
  const c = s.combat.combatants.find((x) => x.id === s.combat.currentId);
  if (!c || isOwn(s, c)) return null;
  const ch = c.characterId ? s.characters[c.characterId] : undefined;
  if (ch?.ownerPlayerId) return null;
  const tok = c.tokenId ? s.tokens[c.tokenId] : undefined;
  if (tok?.ownerPlayerId) return null;
  // Würfe laufen unter dem Charakter bzw. der Figur; ohne beides unter „Spielleitung“.
  const speaker = ch?.id ?? tok?.id ?? null;
  return { c, speaker, sheet: ch ?? null };
}

/**
 * Spielleitung: Ist ein Monster/NSC am Zug, erscheint diese Box auf der Karte.
 * Würfeln als dieses Monster und Zug weitergeben, ohne Reiter zu wechseln.
 */
export function MonsterTurn() {
  // useShallow: Selektor liefert ein neues Objekt, Inhalt ist aber stabil.
  const turn = useGame(useShallow(gmTurn));
  // Ziele: ausgewählte Figuren außer dem Monster selbst.
  const targets = useGame(
    useShallow((s) => {
      const tk = gmTurn(s);
      return tk ? attackTargets(s, tk.speaker).filter((id) => id !== tk.c.tokenId) : [];
    }),
  );
  const names = useGame((s) => targetNames(s, targets));
  const cover = useGame((s) => s.attackCover);
  const [expr, setExpr] = useState('');
  const [label, setLabel] = useState('');
  const [hiddenOverride, setHidden] = useState<boolean | null>(null);
  const { on: collapsed, set: setCollapsed } = useTurnBoxFolded();
  const edition = useGame(editionOf);
  const [more, setMore] = useState(hasRoomForRollForm);
  // Angefangene Eingabe bleibt sichtbar.
  const mustShowMore = expr !== '' || label !== '';
  const showMore = more || mustShowMore;
  if (!turn) return null;
  const { c, speaker, sheet } = turn;
  // Schnellwürfe samt Waffenangriffen aus dem Inventar.
  const quickRolls = sheet ? characterQuickRolls(sheet, edition) : NO_QUICK_ROLLS;
  // Zauber stehen eigens darunter, sonst verschwänden die Angriffe des Lichs zwischen ihnen.
  const shownRolls =
    sheet?.templateId === 'dnd5e'
      ? characterQuickRolls(
          { ...sheet, items: sheet.items.filter((it) => !isSpellItem(it)) },
          edition,
        )
      : quickRolls;
  // Verborgene Monster würfeln standardmäßig verdeckt.
  const hidden = hiddenOverride ?? c.hidden;

  const roll = (
    expression: string,
    fixedLabel?: string,
    attack?: QuickAttack,
    use?: ItemUse,
    concentration?: boolean,
    cost?: ActionCost,
  ) => {
    if (!expression.trim()) return;
    const text = (fixedLabel ?? label).trim();
    send({
      type: 'dice.roll',
      expression: expression.trim(),
      label: text || undefined,
      hidden,
      as: speaker,
      attack,
      use,
      concentration,
      cost,
    });
  };
  const hasAttacks = hasTargetedRolls(quickRolls);
  // Mehrfachangriff: alle Angriffe der Folge mit einem Klick (jeder gegen die gewählten Ziele).
  const plan = multiattackPlan(
    sheet?.values,
    quickRolls.filter((q) => hasD20(q.expression) && !q.label.endsWith('⚔')).map((q) => q.label),
  );
  const multiattack = () => {
    for (const label of plan) {
      const i = quickRolls.findIndex((q) => q.label === label);
      const attack = quickAttack(quickRolls, i, targets, cover);
      roll(quickRolls[i]!.expression, label, attack, undefined, undefined, 'attack');
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    roll(expr);
  };
  const next = () => {
    setExpr('');
    setLabel('');
    setHidden(null);
    send({ type: 'combat.next' });
  };

  return (
    <section
      className={`monster-turn${collapsed ? ' collapsed' : ''}`}
      aria-label={t('monsterTurn', { name: c.name })}
    >
      <header>
        <strong>{t('monsterTurn', { name: c.name })}</strong>
        <button
          type="button"
          className="icon"
          aria-expanded={!collapsed}
          title={collapsed ? t('expand') : t('collapse')}
          aria-label={collapsed ? t('expand') : t('collapse')}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? '▾' : '▴'}
        </button>
      </header>
      {!collapsed && (
        <>
          <GroupFocus />
          <MobAttack rolls={shownRolls} plan={plan} hidden={hiddenOverride} />
          <div className="monster-dice">
            {plan.length > 1 && (
              <button
                type="button"
                className={`small ${targets.length ? '' : 'secondary'}`}
                data-testid="multiattack"
                title={t('multiattackHint', { list: plan.join(', ') })}
                onClick={multiattack}
              >
                <Icon name="dice" /> {t('multiattack')} ×{plan.length}
                {targets.length > 0 && ' 🎯'}
              </button>
            )}
            <QuickRollButtons
              rolls={shownRolls}
              speaker={speaker}
              hidden={hidden}
              values={sheet?.values}
              spent={(label) => rechargeSpent(c, label)}
              onRoll={roll}
            />
          </div>
          {sheet && <MonsterSpells key={sheet.id} c={sheet} hidden={hidden} />}
          {hasAttacks && (
            <div className="attack-target muted" data-testid="attack-target">
              {targets.length ? <>🎯 {t('attackTarget', { names })}</> : t('attackPick')}
            </div>
          )}
          {showMore && (
            <>
              <div className="monster-dice">
                {QUICK_DICE.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="small secondary"
                    onClick={() => roll(`d${n}`)}
                  >
                    W{n}
                  </button>
                ))}
              </div>
              <form className="monster-form" onSubmit={submit}>
                <input
                  value={expr}
                  maxLength={200}
                  placeholder={t('monsterExpr')}
                  aria-label={t('rollField')}
                  onChange={(e) => setExpr(e.target.value)}
                />
                <input
                  value={label}
                  maxLength={120}
                  placeholder={t('monsterLabel')}
                  aria-label={t('rollLabel')}
                  onChange={(e) => setLabel(e.target.value)}
                />
                <button type="submit" disabled={!expr.trim()}>
                  {t('roll')}
                </button>
              </form>
            </>
          )}
          <footer>
            <label className="check" title={t('hiddenRollHint')}>
              <input
                type="checkbox"
                checked={hidden}
                onChange={(e) => setHidden(e.target.checked)}
              />{' '}
              {t('hiddenRoll')}
            </label>
            <button
              type="button"
              className="small secondary"
              aria-expanded={showMore}
              disabled={mustShowMore}
              title={t('monsterFormula')}
              onClick={() => setMore(!showMore)}
            >
              {t('rollMore')} {showMore ? '▴' : '▾'}
            </button>
            <button type="button" onClick={next}>
              {t('combatNext')} ▶
            </button>
          </footer>
        </>
      )}
    </section>
  );
}
