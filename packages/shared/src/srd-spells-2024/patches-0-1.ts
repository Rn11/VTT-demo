import type { SrdSpellPatch } from './types';

/** Geänderte Zauber Grad 0 und 1 (SRD 5.2.1, CC BY 4.0; Nennung siehe srd.ts), nach Grad und Schlüssel. */
export const SPELL_PATCHES_0_1: readonly SrdSpellPatch[] = [
  {
    key: 'acid-splash',
    school: 'evo',
    info: ['18 m, Radius 1,5 m', '60 ft, 5-ft radius'],
    text: [
      'GE-Rettungswurf oder 1W6 Säure, für jede Kreatur in der Kugel.',
      'Dex save or 1d6 acid for each creature in the sphere.',
    ],
  },
  {
    key: 'chill-touch',
    info: ['Berührung', 'touch'],
    roll: '1d10',
    scale: '1d10',
    text: [
      'Nahkampf-Zauberangriff, 1W10 nekrotisch; Ziel erhält bis zum Ende deines nächsten Zuges keine TP zurück.',
      "Melee spell attack, 1d10 necrotic; the target can't regain HP until the end of your next turn.",
    ],
  },
  { key: 'dancing-lights', school: 'ill' },
  {
    key: 'guidance',
    info: ['Berührung, Konzentration, 1 Minute', 'touch, concentration, 1 minute'],
    text: [
      'Ziel addiert 1W4 auf alle Proben mit einer Fertigkeit deiner Wahl.',
      'The target adds 1d4 to all checks with one skill of your choice.',
    ],
  },
  {
    key: 'poison-spray',
    school: 'nec',
    info: ['9 m', '30 ft'],
    text: ['Fernkampf-Zauberangriff, 1W12 Gift.', 'Ranged spell attack, 1d12 poison.'],
  },
  {
    key: 'produce-flame',
    info: [
      'Bonusaktion, selbst, Wurf 18 m, 10 Minuten',
      'bonus action, self, thrown 60 ft, 10 minutes',
    ],
    text: [
      'Flamme in der Hand: Licht hell 6 m, dämmrig weitere 6 m; als Aktion geworfen: Fernkampf-Zauberangriff, 1W8 Feuer.',
      'A flame in your hand sheds bright light 20 ft, dim 20 ft more; thrown as an action: ranged spell attack, 1d8 fire.',
    ],
  },
  {
    key: 'resistance',
    text: [
      'Wähle eine Schadensart: Einmal je Zug sinkt solcher Schaden gegen das Ziel um 1W4.',
      'Choose a damage type: once per turn such damage to the target is reduced by 1d4.',
    ],
  },
  {
    key: 'shillelagh',
    info: ['Bonusaktion, Selbst, 1 Minute', 'bonus action, self, 1 minute'],
    text: [
      'Knüppel oder Kampfstab: Angriff und Schaden mit Zauberattribut, 1W8 Wucht oder Energie (1W10 ab Stufe 5, 1W12 ab 11, 2W6 ab 17).',
      'Club or quarterstaff: attack and damage with your spellcasting ability, 1d8 bludgeoning or force (1d10 from level 5, 1d12 from 11, 2d6 from 17).',
    ],
  },
  {
    key: 'shocking-grasp',
    text: [
      'Nahkampf-Zauberangriff, 1W8 Blitz; Ziel kann bis zu seinem nächsten Zug keine Gelegenheitsangriffe machen.',
      "Melee spell attack, 1d8 lightning; the target can't make opportunity attacks until its next turn.",
    ],
  },
  {
    key: 'spare-the-dying',
    info: ['4,5 m', '15 ft'],
    text: [
      'Stabilisiert eine Kreatur mit 0 TP (Reichweite 9 m ab Stufe 5, 18 m ab 11, 36 m ab 17).',
      'Stabilizes a creature at 0 HP (range 30 ft from level 5, 60 ft from 11, 120 ft from 17).',
    ],
  },
  {
    key: 'true-strike',
    info: ['Selbst', 'self'],
    text: [
      'Du greifst sofort einmal mit der Waffe an, Angriff und Schaden mit deinem Zauberattribut; Schaden der Waffe oder gleißend. Dazu +1W6 gleißend ab Stufe 5, 2W6 ab 11, 3W6 ab 17.',
      "You attack once with your weapon right away, attack and damage with your spellcasting ability; the weapon's damage or radiant. Plus 1d6 radiant from level 5, 2d6 from 11, 3d6 from 17.",
    ],
  },
  {
    key: 'vicious-mockery',
    roll: '1d6',
    scale: '1d6',
    text: [
      'WE-Rettungswurf oder 1W6 psychisch und Nachteil auf den nächsten Angriff.',
      'Wis save or 1d6 psychic and disadvantage on its next attack.',
    ],
  },
  {
    key: 'animal-friendship',
    text: [
      'Ein Tier: WE-Rettungswurf oder bezaubert, bis du oder Verbündete ihm schaden (+1 Tier je höherem Grad).',
      'One beast: Wis save or charmed until you or your allies harm it (+1 beast per higher level).',
    ],
  },
  {
    key: 'color-spray',
    roll: '',
    scale: '',
    text: [
      'KO-Rettungswurf oder blind bis zum Ende deines nächsten Zuges, für jede Kreatur im Kegel.',
      'Con save or blinded until the end of your next turn, for each creature in the cone.',
    ],
  },
  {
    key: 'cure-wounds',
    school: 'abj',
    roll: '2d8',
    scale: '2d8',
    text: [
      'Heilt 2W8 + Zaubermodifikator TP (+2W8 je höherem Grad).',
      'Heals 2d8 + spellcasting modifier HP (+2d8 per higher level).',
    ],
  },
  {
    key: 'divine-favor',
    school: 'tra',
    info: ['Bonusaktion, Selbst, 1 Minute', 'bonus action, self, 1 minute'],
  },
  {
    key: 'false-life',
    info: ['Selbst', 'self'],
    roll: '2d4+4',
    text: [
      'Du erhältst 2W4+4 temporäre TP (+5 je höherem Grad).',
      'You gain 2d4+4 temporary HP (+5 per higher level).',
    ],
  },
  {
    key: 'find-familiar',
    text: [
      'Ein Geist in Tiergestalt (Eule, Katze, Rabe, Fledermaus oder ein anderes Tier mit HG 0) dient dir als Vertrauter, bis er auf 0 TP fällt oder du ihn entlässt. Eigene Initiative, greift nicht an; als Bonusaktion siehst du durch seine Augen.',
      'A spirit in animal form (owl, cat, raven, bat or another beast of CR 0) serves you as a familiar until it drops to 0 HP or you dismiss it. Own initiative, does not attack; see through its eyes as a bonus action.',
    ],
  },
  {
    key: 'goodberry',
    info: ['Selbst', 'self'],
    text: [
      'Zehn Beeren, 24 Stunden haltbar: Eine zu essen (Bonusaktion) heilt 1 TP und sättigt für einen Tag.',
      'Ten berries that last 24 hours: eating one (bonus action) restores 1 HP and feeds a creature for a day.',
    ],
  },
  {
    key: 'healing-word',
    school: 'abj',
    roll: '2d4',
    scale: '2d4',
    text: [
      'Heilt 2W4 + Zaubermodifikator TP (+2W4 je höherem Grad).',
      'Heals 2d4 + spellcasting modifier HP (+2d4 per higher level).',
    ],
  },
  {
    key: 'hideous-laughter',
    text: [
      'WE-Rettungswurf oder 1 Minute liegend und kampfunfähig vor Lachen; Wiederholung am Zugende und bei Schaden (dann mit Vorteil). (+1 Ziel je höherem Grad)',
      'Wis save or prone and incapacitated with laughter for 1 minute; repeats the save at the end of each turn and on damage (then with advantage). (+1 target per higher level)',
    ],
  },
  {
    key: 'hunters-mark',
    text: [
      'Jeder deiner Angriffstreffer gegen das Ziel richtet zusätzlich 1W6 Energie an; Vorteil beim Aufspüren. Sinkt es auf 0 TP, als Bonusaktion ein neues Ziel wählen (Grad 3: 8 Stunden, Grad 5: 24 Stunden).',
      'Each of your attack hits deals an extra 1d6 force to the target; advantage on tracking it. If it drops to 0 HP, mark a new target as a bonus action (3rd level: 8 hours, 5th level: 24 hours).',
    ],
  },
  {
    key: 'inflict-wounds',
    roll: '2d10',
    text: [
      'KO-Rettungswurf, 2W10 nekrotisch (halb bei Erfolg; +1W10 je höherem Grad).',
      'Con save, 2d10 necrotic (half on success; +1d10 per higher level).',
    ],
  },
  {
    key: 'jump',
    info: ['Bonusaktion, Berührung, 1 Minute', 'bonus action, touch, 1 minute'],
    text: [
      'Das Ziel kann einmal je Zug für 3 m Bewegung bis zu 9 m weit springen (+1 Ziel je höherem Grad).',
      'Once on each of its turns the target can jump up to 30 ft by spending 10 ft of movement (+1 target per higher level).',
    ],
  },
  {
    key: 'sleep',
    info: [
      '18 m, Radius 1,5 m, Konzentration, 1 Minute',
      '60 ft, 5-ft radius, concentration, 1 minute',
    ],
    roll: '',
    scale: '',
    text: [
      'Gewählte Kreaturen: WE-Rettungswurf oder kampfunfähig bis zum Ende ihres nächsten Zuges, dann neuer Rettungswurf oder in tiefem Schlaf. Endet bei Schaden oder Wachrütteln; wer nicht schläft, ist gefeit.',
      "Chosen creatures: Wis save or incapacitated until the end of their next turn, then a new save or in a deep slumber. Ends on damage or when shaken awake; creatures that don't sleep are immune.",
    ],
  },
];
