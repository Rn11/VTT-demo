import { useState, type FormEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { characterQuickRolls, type QuickRoll } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame, type GameState } from '../lib/store';
import { t } from '../i18n';
import { isOwn } from './CombatPanel';
import { Icon } from './Icon';
import { attackTargets, quickAttack, targetNames } from '../lib/attack';
import { castSpell, quickSave } from '../lib/save';
import { withRider } from './SheetRider';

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
  const [expr, setExpr] = useState('');
  const [label, setLabel] = useState('');
  const [hiddenOverride, setHidden] = useState<boolean | null>(null);
  // Auf schmalen Bildschirmen eingeklappt starten, sonst verdeckt die Box fast die ganze Karte.
  const [collapsed, setCollapsed] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(max-width: 700px)').matches,
  );
  if (!turn) return null;
  const { c, speaker, sheet } = turn;
  // Schnellwürfe samt Waffenangriffen aus dem Inventar.
  const quickRolls = sheet ? characterQuickRolls(sheet) : NO_QUICK_ROLLS;
  // Verborgene Monster würfeln standardmäßig verdeckt.
  const hidden = hiddenOverride ?? c.hidden;

  const roll = (
    expression: string,
    fixedLabel?: string,
    attack?: ReturnType<typeof quickAttack>,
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
    });
  };
  const hasAttacks = quickRolls.some(
    (q, i) => quickAttack(quickRolls, i, ['x']) !== undefined || quickSave(q) !== null,
  );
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
    <section className="monster-turn" aria-label={t('monsterTurn', { name: c.name })}>
      <header>
        <strong>{t('monsterTurn', { name: c.name })}</strong>
        <button
          type="button"
          className="icon"
          aria-expanded={!collapsed}
          title={collapsed ? t('expand') : t('collapse')}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? '▾' : '▴'}
        </button>
      </header>
      {!collapsed && (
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
            {quickRolls.map((q, i) => {
              const save = quickSave(q);
              if (save?.dc)
                return (
                  <button
                    key={`${i}-${q.label}`}
                    type="button"
                    className="small"
                    data-testid="monster-spell"
                    title={t(targets.length ? 'spellCastHint' : 'spellCastNoTargets', {
                      names,
                      dc: save.dc,
                    })}
                    onClick={() =>
                      castSpell({
                        label: q.label,
                        as: speaker,
                        ability: save.ability,
                        dc: save.dc!,
                        half: save.half,
                        condition: save.condition,
                        rounds: save.rounds,
                        repeat: save.repeat,
                        damage: q.expression,
                        targetIds: targets,
                        hidden,
                      })
                    }
                  >
                    <Icon name="dice" /> {q.label} 🛡
                  </button>
                );
              return (
                <button
                  key={`${i}-${q.label}`}
                  type="button"
                  className="small"
                  title={withRider(
                    quickAttack(quickRolls, i, targets) ? t('attackHint', { names }) : q.expression,
                    q,
                  )}
                  onClick={() => roll(q.expression, q.label, quickAttack(quickRolls, i, targets))}
                >
                  <Icon name="dice" /> {q.label}
                  {q.onHit && ' ✦'}
                </button>
              );
            })}
          </div>
          {hasAttacks && (
            <div className="attack-target muted" data-testid="attack-target">
              {targets.length ? <>🎯 {t('attackTarget', { names })}</> : t('attackPick')}
            </div>
          )}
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
          <footer>
            <label className="check" title={t('hiddenRollHint')}>
              <input
                type="checkbox"
                checked={hidden}
                onChange={(e) => setHidden(e.target.checked)}
              />{' '}
              {t('hiddenRoll')}
            </label>
            <button type="button" onClick={next}>
              {t('combatNext')} ▶
            </button>
          </footer>
        </>
      )}
    </section>
  );
}
