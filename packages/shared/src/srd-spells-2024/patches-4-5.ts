import type { SrdSpellPatch } from './types';

/** Geänderte Zauber Grad 4 und 5 (SRD 5.2.1, CC BY 4.0; Nennung siehe srd.ts), nach Grad und Schlüssel. */
export const SPELL_PATCHES_4_5: readonly SrdSpellPatch[] = [
  {
    key: 'arcane-eye',
    text: [
      'Unsichtbares, unverwundbares Auge mit Dunkelsicht 9 m, als Bonusaktion 9 m bewegen; passt durch Öffnungen ab 2,5 cm.',
      'An invisible, invulnerable eye with darkvision 30 ft, moved 30 ft as a bonus action; fits through openings of 1 inch.',
    ],
  },
  {
    key: 'banishment',
    info: ['9 m, Konzentration, 1 Minute', '30 ft, concentration, 1 minute'],
    text: [
      'CH-Rettungswurf oder verbannt und kampfunfähig; Aberrationen, Celestische, Elementare, Feen und Unholde kehren nach voller Dauer nicht zurück (+1 Ziel je höherem Grad).',
      "Cha save or banished and incapacitated; aberrations, celestials, elementals, fey and fiends don't return after the full duration (+1 target per higher level).",
    ],
  },
  {
    key: 'black-tentacles',
    text: [
      'ST-Rettungswurf oder 3W6 Wucht und festgesetzt, beim Erscheinen, beim Betreten und am Zugende, einmal je Zug; befreien mit ST-Probe (Athletik) als Aktion. Schwieriges Gelände.',
      'Str save or 3d6 bludgeoning and restrained, on appearing, on entering and at the end of a turn, once per turn; escape with a Str (Athletics) check as an action. Difficult terrain.',
    ],
  },
  {
    key: 'blight',
    text: [
      'KO-Rettungswurf, 8W8 nekrotisch (halb bei Erfolg); Pflanzenwesen scheitern automatisch, gewöhnliche Pflanzen verdorren (+1W8 je höherem Grad).',
      'Con save, 8d8 necrotic (half on success); plant creatures fail automatically, ordinary plants wither (+1d8 per higher level).',
    ],
  },
  {
    key: 'confusion',
    text: [
      'WE-Rettungswurf oder verwirrt: weder Bonusaktionen noch Reaktionen, Verhalten je Zug per W10; neuer Rettungswurf am Zugende (+1,5 m Radius je höherem Grad).',
      'Wis save or confused: neither bonus actions nor reactions, behavior each turn by d10; new save at the end of each turn (+5 ft radius per higher level).',
    ],
  },
  {
    key: 'conjure-minor-elementals',
    info: [
      'Selbst, Umkreis 4,5 m, Konzentration, 10 Minuten',
      'self, 15-ft emanation, concentration, 10 minutes',
    ],
    roll: '2d8',
    scale: '1d8',
    text: [
      'Deine Angriffe gegen Kreaturen im Umkreis richten zusätzlich 2W8 Schaden nach Wahl an: Säure, Kälte, Feuer oder Blitz (+1W8 je höherem Grad). Schwieriges Gelände für Feinde.',
      'Your attacks against creatures in the emanation deal an extra 2d8 damage of your choice: acid, cold, fire or lightning (+1d8 per higher level). Difficult terrain for enemies.',
    ],
  },
  {
    key: 'conjure-woodland-beings',
    info: [
      'Selbst, Umkreis 3 m, Konzentration, 10 Minuten',
      'self, 10-ft emanation, concentration, 10 minutes',
    ],
    roll: '5d8',
    scale: '1d8',
    text: [
      'Naturgeister um dich: Wer hineingerät oder dort den Zug beendet, macht einen WE-Rettungswurf, 5W8 Energie (halb bei Erfolg; +1W8 je höherem Grad), einmal je Zug. Du kannst dich als Bonusaktion lösen.',
      'Nature spirits around you: whoever enters or ends a turn there makes a Wis save, 5d8 force (half on success; +1d8 per higher level), once per turn. You can Disengage as a bonus action.',
    ],
  },
  {
    key: 'faithful-hound',
    text: [
      'Unsichtbarer Wachhund bellt bei Fremden ohne Losungswort (9 m) und beißt zu Beginn deiner Züge einen Feind in 1,5 m Nähe: GE-Rettungswurf oder 4W8 Energie.',
      'An invisible watchdog barks at strangers without the password (30 ft) and bites one foe within 5 ft at the start of your turns: Dex save or 4d8 force.',
    ],
  },
  {
    key: 'freedom-of-movement',
    text: [
      'Bis 1 Stunde: schwieriges Gelände und Magie senken die Bewegungsrate nicht, keine Lähmung oder Festsetzung, Schwimmen mit voller Bewegungsrate; 1,5 m Bewegung befreit aus Fesseln (+1 Ziel je höherem Grad).',
      "For 1 hour difficult terrain and magic don't reduce speed, can't be paralyzed or restrained, swims at full speed; 5 ft of movement escapes nonmagical restraints (+1 target per higher level).",
    ],
  },
  {
    key: 'giant-insect',
    school: 'con',
    info: ['18 m, Konzentration, 10 Minuten', '60 ft, concentration, 10 minutes'],
    text: [
      'Ruft einen riesigen Tausendfüßler, eine Spinne oder eine Wespe: RK 11 + Grad, TP 30 (+10 je höherem Grad), Bewegung und Klettern 12 m, Wespe fliegt 12 m. Angriffe in halber Höhe des Grads mit deinem Zauberangriffsbonus, 1W6 + 3 + Grad Stich und 1W4 Gift. Handelt gleich nach dir.',
      'Summons a giant centipede, spider or wasp: AC 11 + level, HP 30 (+10 per higher level), speed and climb 40 ft, wasp flies 40 ft. Attacks equal to half the level with your spell attack bonus, 1d6 + 3 + level piercing and 1d4 poison. Acts right after you.',
    ],
  },
  {
    key: 'ice-storm',
    roll: '2d10+4d6',
    scale: '1d10',
    text: [
      'GE-Rettungswurf, 2W10 Wucht + 4W6 Kälte (halb bei Erfolg); Gelände schwierig bis zum Ende deines nächsten Zuges (+1W10 Wucht je höherem Grad).',
      'Dex save, 2d10 bludgeoning + 4d6 cold (half on success); difficult terrain until the end of your next turn (+1d10 bludgeoning per higher level).',
    ],
  },
  {
    key: 'locate-creature',
    text: [
      'Spürt die Richtung einer bekannten Kreatur oder Art im Umkreis von 300 m; Blei in jeder Dicke blockiert.',
      'Senses the direction to a familiar creature or kind within 1,000 ft; any thickness of lead blocks it.',
    ],
  },
  {
    key: 'phantasmal-killer',
    roll: '4d10',
    scale: '1d10',
    text: [
      'WE-Rettungswurf oder 4W10 psychisch (halb bei Erfolg, dann endet der Zauber) und 1 Minute Nachteil auf Proben und Angriffe; Wiederholung am Zugende, bei Misserfolg erneut Schaden (+1W10 je höherem Grad).',
      'Wis save or 4d10 psychic (half on success, then the spell ends) and disadvantage on checks and attacks for 1 minute; repeats the save at the end of each turn, taking the damage again on a failure (+1d10 per higher level).',
    ],
  },
  {
    key: 'polymorph',
    text: [
      'WE-Rettungswurf oder Ziel wird zu einem Tier (HG ≤ Stufe) und erhält temporäre TP in Höhe der TP des Tiers; sind sie weg, endet der Zauber.',
      "Wis save or the target turns into a beast (CR ≤ level) and gains temporary HP equal to the beast's HP; once they are gone, the spell ends.",
    ],
  },
  { key: 'resilient-sphere', school: 'abj' },
  {
    key: 'stoneskin',
    school: 'tra',
    text: [
      'Resistenz gegen Hieb-, Stich- und Wuchtschaden (Diamantstaub, 100 GM).',
      'Resistance to bludgeoning, piercing and slashing damage (diamond dust worth 100 gp).',
    ],
  },
  {
    key: 'animate-objects',
    text: [
      'So viele Gegenstände wie dein Zaubermodifikator (groß zählt 2, riesig 3) kämpfen für dich, Befehl als Bonusaktion. RK 15, Angriff mit deinem Zauberangriffsbonus: bis mittelgroß 10 TP, 1W4+3; groß 20 TP, 2W6+3 + Modifikator; riesig 40 TP, 2W12+3 + Modifikator, alles Energie (+1W4, +1W6 oder +1W12 je höherem Grad).',
      'As many objects as your spellcasting modifier (Large counts as 2, Huge as 3) fight for you, commanded as a bonus action. AC 15, attacking with your spell attack bonus: up to Medium 10 HP, 1d4+3; Large 20 HP, 2d6+3 + modifier; Huge 40 HP, 2d12+3 + modifier, all force (+1d4, +1d6 or +1d12 per higher level).',
    ],
  },
  {
    key: 'arcane-hand',
    roll: '5d8',
    text: [
      'Große Hand (RK 20, TP wie dein Maximum), als Bonusaktion 18 m bewegen: Faust (Nahkampf-Zauberangriff, 5W8 Energie, +2W8 je höherem Grad), Stoßen (Rettungswurf auf ST), Packen (Rettungswurf auf GE, Zerquetschen 4W6 Wucht + Zaubermodifikator, +2W6 je höherem Grad) oder Deckung geben.',
      'Large hand (AC 20, HP equal to your maximum), moved 60 ft as a bonus action: fist (melee spell attack, 5d8 force, +2d8 per higher level), push (saving throw with Str), grapple (saving throw with Dex, crushing 4d6 bludgeoning + spellcasting modifier, +2d6 per higher level) or give cover.',
    ],
  },
  {
    key: 'cloudkill',
    text: [
      'KO-Rettungswurf beim Erscheinen, beim Betreten oder am Zugende, einmal je Zug: 5W8 Gift (halb bei Erfolg; +1W8 je höherem Grad). Zieht zu Beginn deines Zugs 3 m von dir weg.',
      'Con save on appearing, on entering or at the end of a turn, once per turn: 5d8 poison (half on success; +1d8 per higher level). Drifts 10 ft away from you at the start of your turn.',
    ],
  },
  {
    key: 'conjure-elemental',
    info: ['18 m, Konzentration, 10 Minuten', '60 ft, concentration, 10 minutes'],
    roll: '8d8',
    scale: '1d8',
    text: [
      'Großer Elementargeist, das Element bestimmt die Schadensart (Luft, Erde, Feuer, Wasser). Wer hineingerät oder in 1,5 m Nähe den Zug beginnt: GE-Rettungswurf oder 8W8 Schaden und festgesetzt; zu Zugbeginn neuer Rettungswurf, sonst 4W8. Hält nur eine Kreatur zugleich (+1W8 je höherem Grad).',
      'Large elemental spirit, its element sets the damage type (air, earth, fire, water). Whoever enters it or starts a turn within 5 ft: Dex save or 8d8 damage and restrained; new save at the start of each turn or 4d8. Holds one creature at a time (+1d8 per higher level).',
    ],
  },
  {
    key: 'contact-other-plane',
    text: [
      'Dein eigener Rettungswurf auf IN gegen SG 15: Erfolg erlaubt fünf Fragen mit kurzen Antworten, Misserfolg 6W6 psychisch und kampfunfähig bis zur langen Rast.',
      'Your own saving throw using Intelligence against DC 15: success allows five questions with short answers, failure 6d6 psychic and incapacitated until a long rest.',
    ],
  },
  {
    key: 'contagion',
    roll: '11d8',
    text: [
      'KO-Rettungswurf oder 11W8 nekrotisch und vergiftet, dazu Nachteil auf Rettungswürfe eines Attributs. Am Ende jedes Zuges neuer Rettungswurf: drei Erfolge beenden es, drei Misserfolge lassen es 7 Tage wirken.',
      'Con save or 11d8 necrotic and poisoned, plus disadvantage on saves with one ability. New save at the end of each turn: three successes end it, three failures make it last 7 days.',
    ],
  },
  {
    key: 'flame-strike',
    roll: '10d6',
    scale: '2d6',
    text: [
      'GE-Rettungswurf, 5W6 Feuer + 5W6 gleißend (halb bei Erfolg; je +1W6 je höherem Grad).',
      'Dex save, 5d6 fire + 5d6 radiant (half on success; +1d6 to each per higher level).',
    ],
  },
  {
    key: 'hallow',
    school: 'abj',
    text: [
      'Aberrationen, Celestische, Elementare, Feenwesen, Unholde und Untote (nach Wahl) können nicht hinein; dazu eine Zusatzwirkung wie Mut, Dunkelheit, Stille, Schutz oder Verwundbarkeit (1.000 GM).',
      "Aberrations, celestials, elementals, fey, fiends and undead (your choice) can't enter; plus one extra effect such as courage, darkness, silence, protection or vulnerability (1,000 gp).",
    ],
  },
  {
    key: 'mass-cure-wounds',
    school: 'abj',
    roll: '5d8',
    text: [
      'Bis zu sechs Kreaturen heilen je 5W8 + Zaubermodifikator TP (+1W8 je höherem Grad).',
      'Up to six creatures regain 5d8 + spellcasting modifier HP (+1d8 per higher level).',
    ],
  },
  {
    key: 'reincarnate',
    school: 'nec',
    text: [
      'Humanoid, höchstens 10 Tage tot, kehrt in einem neuen Körper zufälliger Spezies zurück (Öle, 1.000 GM).',
      'A humanoid dead for no more than 10 days returns in a new body of a random species (oils worth 1,000 gp).',
    ],
  },
  {
    key: 'telekinesis',
    text: [
      'Als Aktion eine Kreatur bis riesig (ST-Rettungswurf oder festgesetzt) oder einen Gegenstand bis riesig bis zu 9 m weit bewegen; die Kreatur bleibt bis zum Ende deines nächsten Zuges gehalten.',
      'As an action move a creature up to Huge (Str save or restrained) or an object up to Huge up to 30 ft; the creature stays held until the end of your next turn.',
    ],
  },
];
