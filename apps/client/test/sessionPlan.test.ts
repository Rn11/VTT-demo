import { describe, expect, it } from 'vitest';
import type { PlanStep, Quest } from '@vtt/shared';
import { planOptions, planTargetName, sortQuests } from '../src/lib/sessionPlan';

type Sources = Parameters<typeof planOptions>[0];
const sources = {
  scenes: { s1: { id: 's1', name: 'Krypta' }, s2: { id: 's2', name: 'Abtei' } },
  encounters: { e1: { id: 'e1', name: 'Begegnung 1', sceneId: 's1' } },
  handouts: { h1: { id: 'h1', title: 'Brief' } },
  rollTables: {},
  notes: {},
  lore: { l1: { id: 'l1', name: 'Graf Orlok' } },
} as unknown as Sources;
const step = (target: PlanStep['target']): PlanStep => ({ id: 'x', target, text: '', done: false });

describe('Ablaufplan', () => {
  it('bietet Ziele nach Name an, Begegnungen mit Szene', () => {
    expect(planOptions(sources, 'scene').map((o) => o.name)).toEqual(['Abtei', 'Krypta']);
    expect(planOptions(sources, 'encounter')[0]!.name).toBe('Begegnung 1 (Krypta)');
    expect(planOptions(sources, 'table')).toEqual([]);
  });

  it('nennt das Ziel, null wenn gelöscht oder ohne Ziel', () => {
    expect(planTargetName(sources, step({ kind: 'handout', id: 'h1' }))).toBe('Brief');
    expect(planTargetName(sources, step({ kind: 'lore', id: 'l1' }))).toBe('Graf Orlok');
    expect(planTargetName(sources, step({ kind: 'handout', id: 'weg' }))).toBeNull();
    expect(planTargetName(sources, step(null))).toBeNull();
  });
});

it('offene Aufgaben stehen vor abgeschlossenen', () => {
  const q = (id: string, status: Quest['status']) => ({ id, status }) as Quest;
  const sorted = sortQuests([q('a', 'done'), q('b', 'open'), q('c', 'failed'), q('d', 'open')]);
  expect(sorted.map((x) => x.id).join('')).toBe('bdac');
});
