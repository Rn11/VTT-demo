import { describe, expect, it } from 'vitest';
import {
  moveStep,
  normalizePlan,
  normalizeQuests,
  playerQuests,
  remapPlan,
  type PlanStep,
  type Quest,
} from '../src';

const step = (id: string, p: Partial<PlanStep> = {}): PlanStep => ({
  id,
  target: null,
  text: id,
  done: false,
  ...p,
});
const quest = (id: string, p: Partial<Quest> = {}): Quest => ({
  id,
  title: id,
  text: '',
  status: 'open',
  shown: true,
  ...p,
});

describe('Ablaufplan', () => {
  it('verschiebt um einen Platz und bleibt am Rand stehen', () => {
    const plan = [step('a'), step('b'), step('c')];
    const ids = (p: PlanStep[]) => p.map((s) => s.id).join('');
    expect(ids(moveStep(plan, 'c', -1))).toBe('acb');
    expect(ids(moveStep(plan, 'a', 1))).toBe('bac');
    expect(ids(moveStep(plan, 'a', -1))).toBe('abc');
    expect(ids(moveStep(plan, 'c', 1))).toBe('abc');
    expect(ids(moveStep(plan, 'x', 1))).toBe('abc');
    expect(ids(plan)).toBe('abc');
  });

  it('liest Gespeichertes und lässt Unbrauchbares weg', () => {
    expect(normalizePlan(null)).toEqual([]);
    expect(normalizePlan([step('a'), { id: 'b' }, 7])).toEqual([step('a')]);
    expect(normalizeQuests([quest('a'), { ...quest('b'), status: 'x' }])).toEqual([quest('a')]);
  });

  it('übernimmt Ziele mit neuer Kennung und verwirft verwaiste', () => {
    const plan = [
      step('a', { target: { kind: 'scene', id: 's1' } }),
      step('b', { target: { kind: 'note', id: 'weg' } }),
      step('c'),
    ];
    const next = remapPlan(plan, (old) => (old === 's1' ? 'neu' : null));
    expect(next.map((s) => s.id)).toEqual(['a', 'c']);
    expect(next[0]!.target).toEqual({ kind: 'scene', id: 'neu' });
  });
});

it('Spieler kennen nur freigegebene Aufgaben', () => {
  expect(playerQuests([quest('a'), quest('b', { shown: false })])).toEqual([quest('a')]);
});
