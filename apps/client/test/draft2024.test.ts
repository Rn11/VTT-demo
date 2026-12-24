import { describe, expect, it } from 'vitest';
import { blankBuild, buildCharacter2024, rulebook, spellKeyOf } from '@vtt/shared';
import type { CompendiumEntry } from '@vtt/shared';
import {
  featSpells,
  initialDraft2024,
  normalize2024,
  stepDone2024,
  stepsFor2024,
  toChoice2024,
  type Draft2024,
} from '../src/components/chargen/draft2024';

const draft = (patch: Partial<Draft2024>) => normalize2024({ ...initialDraft2024(), ...patch });

describe('Entwurf der Erstellung 2024', () => {
  it('zeigt den Schritt Zauber nur Zauberwirkern', () => {
    expect(stepsFor2024(draft({ cls: 'fighter' }))).not.toContain('spells');
    expect(stepsFor2024(draft({ cls: 'paladin' }))).toContain('spells');
  });

  it('setzt das Herkunftstalent des Hintergrunds samt Zauberliste', () => {
    const d = draft({ background: 'sage' });
    expect(d.backgroundFeat).toMatchObject({ pick: 'magicInitiate', list: 'wizard' });
    expect(draft({ ...d, background: 'criminal' }).backgroundFeat).toEqual({ pick: 'alert' });
  });

  it('verwirft Attributspunkte, die der neue Hintergrund nicht kennt', () => {
    const d = draft({ background: 'soldier', boost: ['str', 'str', 'con'] });
    expect(stepDone2024('background', d)).toBe(true);
    const sage = draft({ ...d, background: 'sage' });
    expect(sage.boost).toEqual(['con']);
    expect(stepDone2024('background', sage)).toBe(false);
  });

  it('wählt keine Fertigkeit doppelt', () => {
    const d = draft({ background: 'soldier', skills: ['athletics', 'perception'] });
    expect(d.skills).toEqual(['perception']);
  });

  it('gibt freie Fertigkeiten des Hintergrunds her, die ein eigenes Volk schon mitbringt', () => {
    const own = (id: string, build: object) =>
      ({ id, kind: 'species', name: id, nameEn: '', build }) as CompendiumEntry;
    const book = rulebook([
      own('volk', { ...blankBuild('species'), skills: ['athletics'] }),
      own('herkunft', { ...blankBuild('background'), skills: [], freeSkills: 2 }),
    ]);
    const base = { ...initialDraft2024(), background: 'own:herkunft' };
    const d = normalize2024({ ...base, backgroundSkills: ['athletics', 'history'] }, book);
    expect(d.backgroundSkills).toEqual(['athletics', 'history']);
    expect(normalize2024({ ...d, species: 'own:volk' }, book).backgroundSkills).toEqual([
      'history',
    ]);
  });

  it('bietet bei „Eingeweihter“ keine schon gewählten Zauber an', () => {
    const base = draft({ cls: 'wizard', background: 'sage' });
    const first = spellKeyOf(featSpells(base, base.backgroundFeat, 0)[0]!);
    const d = draft({ ...base, cantrips: [first] });
    expect(featSpells(d, d.backgroundFeat, 0).map(spellKeyOf)).not.toContain(first);
  });

  it('verlangt die Abstammung, wo die Spezies eine hat', () => {
    expect(stepDone2024('species', draft({ species: 'elf' }))).toBe(false);
    expect(stepDone2024('species', draft({ species: 'dwarf' }))).toBe(true);
  });

  it('ersetzt ein Talent der Spezies, das der Hintergrund schon gibt', () => {
    const d = draft({ background: 'criminal', species: 'human', speciesFeat: { pick: 'alert' } });
    expect(d.speciesFeat.pick).not.toBe('alert');
  });

  it('verlangt für „Eingeweihter“ beim zweiten Mal eine andere Liste', () => {
    const pick = { pick: 'magicInitiate', list: 'wizard' } as const;
    const d = draft({ background: 'sage', species: 'human', speciesFeat: pick });
    expect(d.speciesFeat).toEqual({ pick: 'magicInitiate' });
  });

  it('ergibt fertig ausgefüllt eine Wahl, die der Bau annimmt', () => {
    const d = draft({
      cls: 'fighter',
      background: 'soldier',
      boost: ['str', 'str', 'con'],
      species: 'dwarf',
      skills: ['perception', 'survival'],
      languages: ['dwarvish', 'giant'],
      masteries: ['longsword', 'greataxe', 'longbow'],
    });
    expect(stepsFor2024(d).filter((s) => !stepDone2024(s, d))).toEqual([]);
    const built = buildCharacter2024(toChoice2024(d), 'de');
    expect(built.values).toMatchObject({ class: 'Kämpfer 1', rulesEdition: '2024' });
  });
});
