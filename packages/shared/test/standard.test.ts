import { describe, expect, it } from 'vitest';
import {
  combineAdvantage,
  conditionAdvantage,
  consumeHelp,
  dodging,
  endTurn,
  freshTurn,
  hasCunningAction,
  helpersFor,
  canRelease,
  clearReady,
  hideOutcome,
  passivePerception,
  type Combat,
  type Combatant,
} from '../src';

const base = (id: string, extra: Partial<Combatant> = {}): Combatant => ({
  id,
  name: id,
  tokenId: `t-${id}`,
  characterId: null,
  initiative: 10,
  hidden: false,
  effects: [],
  ...extra,
});
const combat = (...combatants: Combatant[]): Combat => ({
  active: true,
  round: 1,
  currentId: combatants[0]?.id ?? null,
  combatants,
});

describe('Standardaktionen', () => {
  it('Ausweichen wirkt nur, wenn die Figur sich bewegen kann', () => {
    const c = combat(base('a', { dodge: true }));
    const tok = { id: 't-a', characterId: null, conditions: [] };
    expect(dodging(c, tok)).toBe(true);
    expect(dodging(c, { ...tok, conditions: ['stunned'] })).toBe(false);
    expect(dodging({ ...c, active: false }, tok)).toBe(false);
  });

  it('Helfen: Helfer selbst ausgenommen; Verbrauch entfernt die Hilfe', () => {
    const c = combat(base('a', { help: 't-x' }), base('b'));
    expect(helpersFor(c, 't-x', (x) => x.id === 'a')).toHaveLength(0);
    const helpers = helpersFor(c, 't-x', (x) => x.id === 'b');
    expect(helpers.map((x) => x.id)).toEqual(['a']);
    expect(consumeHelp(c, ['a']).combatants[0]!.help).toBeUndefined();
  });

  it('Rückzug endet am Zugende; neuer Zug beendet Ausweichen, Helfen, Bereithalten', () => {
    const c = base('a', { disengage: true, dodge: true, help: 't-x', ready: true });
    expect(endTurn(c)).not.toHaveProperty('disengage');
    expect(endTurn(c).dodge).toBe(true);
    const fresh = freshTurn(c);
    for (const k of ['disengage', 'dodge', 'help', 'ready']) expect(fresh).not.toHaveProperty(k);
  });

  it('Raffinierte Aktion aus den Merkmalen (de/en)', () => {
    expect(hasCunningAction({ features: 'Raffinierte Aktion: Bonusaktion' })).toBe(true);
    expect(hasCunningAction({ features: 'Cunning Action' })).toBe(true);
    expect(hasCunningAction({ features: 'Hinterhältiger Angriff' })).toBe(false);
  });

  it('versteckt: Angreifer mit Vorteil, Angriffe gegen Versteckte mit Nachteil', () => {
    expect(combineAdvantage('normal', conditionAdvantage(['hidden'], null))).toBe('advantage');
    const vs = conditionAdvantage([], { conditions: ['hidden'], close: true });
    expect(combineAdvantage('normal', vs)).toBe('disadvantage');
  });
});

describe('Bereithalten und Verstecken', () => {
  it('Auslösen nur mit gemerktem Schnellwurf und freier Reaktion', () => {
    expect(canRelease(base('a', { ready: true, readied: {} }))).toBe(false);
    expect(canRelease(base('a', { ready: true, readied: { label: 'Bogen' } }))).toBe(true);
    expect(canRelease(base('a', { readied: { label: 'Bogen' }, reaction: true }))).toBe(false);
  });

  it('clearReady entfernt Bereithalten samt Inhalt, sonst gleiches Objekt', () => {
    const c = base('a', { ready: true, readied: { label: 'Bogen' }, dodge: true });
    expect(clearReady(c)).toEqual(base('a', { dodge: true }));
    const plain = base('b');
    expect(clearReady(plain)).toBe(plain);
  });

  it('freshTurn beendet Bereithalten', () => {
    const c = freshTurn(base('a', { ready: true, readied: { label: 'Bogen' } }));
    expect(c.readied).toBeUndefined();
    expect(c.ready).toBeUndefined();
  });

  it('passive Wahrnehmung: 10 + Bonus des Feldes, ohne Bogen 10', () => {
    expect(passivePerception(null)).toBe(10);
    expect(passivePerception({ templateId: 'dnd5e', values: { perception: 4 } })).toBe(14);
    // Ohne eigenen Wert: Weisheitsmodifikator.
    expect(passivePerception({ templateId: 'dnd5e', values: { wis: 14 } })).toBe(12);
  });

  it('versteckt, wenn die Heimlichkeit jede passive Wahrnehmung erreicht', () => {
    expect(hideOutcome('2014', 12, [])).toBe(true);
    expect(hideOutcome('2014', 12, [10, 12])).toBe(true);
    expect(hideOutcome('2014', 12, [10, 13])).toBe(false);
  });
});
