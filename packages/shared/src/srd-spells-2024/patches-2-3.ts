import type { SrdSpellPatch } from './types';

/** Geänderte Zauber Grad 2 und 3 (SRD 5.2.1, CC BY 4.0; Nennung siehe srd.ts), nach Grad und Schlüssel. */
export const SPELL_PATCHES_2_3: readonly SrdSpellPatch[] = [
  {
    key: 'alter-self',
    text: [
      'Wahlweise Kiemen und Schwimmhäute, anderes Aussehen oder natürliche Waffen (1W6 Hieb, Stich oder Wucht, Angriff und Schaden mit Zauberattribut); als Aktion wechseln.',
      'Choose gills and webbing, a different appearance or natural weapons (1d6 bludgeoning, piercing or slashing, attack and damage with your spellcasting ability); switch as an action.',
    ],
  },
  {
    key: 'animal-messenger',
    text: [
      'Winziges Tier überbringt eine Nachricht von bis zu 25 Wörtern: 75 km am Tag fliegend, sonst 40 km. Rettungswurf auf CH; ein Tier mit HG über 0 schafft ihn immer (+48 Stunden je höherem Grad).',
      'A Tiny beast delivers a message of up to 25 words: 50 miles a day flying, otherwise 25 miles. Saving throw with Cha; a beast of CR above 0 always succeeds (+48 hours per higher level).',
    ],
  },
  {
    key: 'arcane-lock',
    text: [
      'Verschließt Tür, Fenster oder Behälter; ohne Magie nicht zu öffnen. Du und gewählte Kreaturen öffnen normal; ein Passwort schließt für 1 Minute auf (Goldstaub, 25 GM).',
      "Locks a door, window or container; it can't be unlocked by nonmagical means. You and chosen creatures open it normally; a password unlocks it for 1 minute (gold dust worth 25 gp).",
    ],
  },
  {
    key: 'barkskin',
    info: ['Bonusaktion, Berührung, 1 Stunde', 'bonus action, touch, 1 hour'],
    text: ['RK des Ziels ist mindestens 17.', "The target's AC can't be lower than 17."],
  },
  {
    key: 'blindness-deafness',
    school: 'tra',
    info: ['36 m', '120 ft'],
    text: [
      'KO-Rettungswurf oder 1 Minute blind oder taub, nach deiner Wahl; Wiederholung am Zugende (+1 Ziel je höherem Grad).',
      'Con save or blinded or deafened, your choice, for 1 minute; repeats the save at the end of each turn (+1 target per higher level).',
    ],
  },
  {
    key: 'darkvision',
    text: ['Das Ziel erhält Dunkelsicht 45 m.', 'The target gains darkvision 150 ft.'],
  },
  {
    key: 'enhance-ability',
    text: [
      'Vorteil auf Proben eines Attributs nach Wahl: ST, GE, IN, WE oder CH (+1 Ziel je höherem Grad).',
      'Advantage on checks with one ability of your choice: Str, Dex, Int, Wis or Cha (+1 target per higher level).',
    ],
  },
  {
    key: 'enthrall',
    info: ['18 m, Konzentration, 1 Minute', '60 ft, concentration, 1 minute'],
    text: [
      'WE-Rettungswurf oder −10 auf Proben und passive Werte in Wahrnehmung; wer gegen dich kämpft, schafft ihn automatisch.',
      'Wis save or −10 to Perception checks and passive Perception; anyone fighting you succeeds automatically.',
    ],
  },
  {
    key: 'find-steed',
    info: ['9 m', '30 ft'],
    text: [
      'Ruft ein jenseitiges Reittier (groß; Celestisches, Fee oder Unhold): RK 10 + Grad, TP 5 + 10 je Grad, Bewegung 18 m, ab Grad 4 Fliegen 18 m. Schlag mit deinem Zauberangriffsbonus: 1W8 + Grad. Handelt mit deiner Initiative und bleibt, bis es 0 TP hat.',
      'Summons an otherworldly steed (Large; celestial, fey or fiend): AC 10 + level, HP 5 + 10 per level, speed 60 ft, fly 60 ft from 4th level. Slam with your spell attack bonus: 1d8 + level. Acts on your initiative and stays until it drops to 0 HP.',
    ],
  },
  {
    key: 'flame-blade',
    scale: '1d6',
    text: [
      'Nahkampf-Zauberangriff, 3W6 + Zaubermodifikator Feuer; die Klinge leuchtet hell 3 m, dämmrig weitere 3 m (+1W6 je höherem Grad).',
      'Melee spell attack, 3d6 + spellcasting modifier fire; the blade sheds bright light 10 ft, dim 10 ft more (+1d6 per higher level).',
    ],
  },
  {
    key: 'lesser-restoration',
    info: ['Bonusaktion, Berührung', 'bonus action, touch'],
    text: [
      'Beendet einen Zustand: blind, taub, gelähmt oder vergiftet.',
      'Ends one condition: blinded, deafened, paralyzed or poisoned.',
    ],
  },
  {
    key: 'magic-weapon',
    info: ['Bonusaktion, Berührung, 1 Stunde', 'bonus action, touch, 1 hour'],
    text: [
      'Nichtmagische Waffe wird magisch: +1 auf Angriff und Schaden (+2 ab Grad 3, +3 ab Grad 6).',
      'A nonmagical weapon becomes magical: +1 to attack and damage (+2 from 3rd level, +3 from 6th level).',
    ],
  },
  {
    key: 'mirror-image',
    text: [
      'Drei Abbilder: Trifft dich ein Angriff, würfle 1W6 je verbliebenem Abbild; bei einer 3 oder höher trifft er stattdessen ein Abbild, das verschwindet. Wirkt nicht gegen Blinde, Blindsicht und Wahren Blick.',
      'Three duplicates: when an attack hits you, roll 1d6 per remaining duplicate; on any 3 or higher it hits a duplicate instead, which vanishes. No effect against the blinded, blindsight and truesight.',
    ],
  },
  {
    key: 'moonbeam',
    text: [
      'KO-Rettungswurf beim Erscheinen, beim Betreten oder am Zugende, einmal je Zug: 2W10 gleißend (halb bei Erfolg; +1W10 je höherem Grad). Verwandelte nehmen bei Misserfolg wahre Gestalt an. Per Aktion bis 18 m versetzen.',
      'Con save on appearing, on entering or at the end of a turn, once per turn: 2d10 radiant (half on success; +1d10 per higher level). Shape-shifted creatures revert on a failure. Move it up to 60 ft as an action.',
    ],
  },
  {
    key: 'prayer-of-healing',
    school: 'abj',
    text: [
      'Bis zu fünf Kreaturen: heilt je 2W8 TP und wirkt wie eine kurze Rast; je Kreatur einmal pro langer Rast (+1W8 je höherem Grad).',
      'Up to five creatures: heals 2d8 HP each and grants the benefits of a short rest; once per creature per long rest (+1d8 per higher level).',
    ],
  },
  {
    key: 'protection-from-poison',
    text: [
      'Beendet den Zustand vergiftet; danach Vorteil auf Rettungswürfe dagegen und Resistenz gegen Giftschaden.',
      'Ends the poisoned condition; then advantage on saves against it and resistance to poison damage.',
    ],
  },
  {
    key: 'ray-of-enfeeblement',
    text: [
      'Rettungswurf auf KO: bei Misserfolg Nachteil auf Würfe mit ST und −1W8 auf alle Schadenswürfe des Ziels; am Ende jedes seiner Züge neuer Rettungswurf. Bei Erfolg nur Nachteil auf den nächsten Angriff.',
      "Saving throw using Constitution: on a failure disadvantage on rolls using Strength and −1d8 to all the target's damage rolls; new saving throw at the end of each of its turns. On a success only disadvantage on the next attack.",
    ],
  },
  {
    key: 'spider-climb',
    text: [
      'Ziel klettert freihändig an Wänden und Decken mit seiner Bewegungsrate (+1 Ziel je höherem Grad).',
      'The target climbs walls and ceilings hands-free at its walking speed (+1 target per higher level).',
    ],
  },
  {
    key: 'spiritual-weapon',
    info: [
      'Bonusaktion, 18 m, Konzentration, 1 Minute',
      'bonus action, 60 ft, concentration, 1 minute',
    ],
    scale: '1d8',
    text: [
      'Schwebende Waffe: Nahkampf-Zauberangriff, 1W8 + Zaubermodifikator Energie (+1W8 je höherem Grad). Als Bonusaktion 6 m bewegen und erneut angreifen.',
      'Floating weapon: melee spell attack, 1d8 + spellcasting modifier force (+1d8 per higher level). As a bonus action move it 20 ft and attack again.',
    ],
  },
  {
    key: 'web',
    text: [
      'Klebrige Fäden, schwieriges Gelände, leicht verschleiert: Wer hineingerät oder darin den Zug beginnt, macht einmal je Zug einen GE-Rettungswurf oder ist festgesetzt (befreien: ST-Probe mit Athletik als Aktion).',
      'Sticky strands, difficult terrain, lightly obscured: whoever enters or starts a turn there makes a Dex save once per turn or is restrained (escape: Str (Athletics) check as an action).',
    ],
  },
  {
    key: 'bestow-curse',
    text: [
      'WE-Rettungswurf oder verflucht: Nachteil auf Proben und Rettungswürfe eines Attributs, Nachteil auf Angriffe gegen dich, zu Zugbeginn neuer Rettungswurf oder nur Ausweichen, oder +1W8 nekrotisch durch dich (Grad 4: 10 Minuten; ab Grad 5 ohne Konzentration: 8 Stunden, Grad 7: 24 Stunden, Grad 9: dauerhaft).',
      'Wis save or cursed: disadvantage on checks and saves with one ability, disadvantage on attacks against you, a new save at the start of its turns or only Dodge, or +1d8 necrotic from you (4th level: 10 minutes; from 5th level without holding focus: 8 hours, 7th: 24 hours, 9th: until dispelled).',
    ],
  },
  {
    key: 'blink',
    text: [
      'Am Ende jedes Zuges 1W6: bei 4–6 verschwindest du bis zum nächsten Zug auf die Ätherebene.',
      'At the end of each turn roll 1d6: on a 4–6 you vanish to the Ethereal Plane until your next turn.',
    ],
  },
  {
    key: 'clairvoyance',
    text: [
      'Unsichtbarer Sensor an einem bekannten oder naheliegenden Ort: sehen oder hören, als Bonusaktion wechseln (Fokus, 100 GM).',
      'An invisible sensor at a familiar or obvious place: see or hear, switch as a bonus action (focus worth 100 gp).',
    ],
  },
  {
    key: 'conjure-animals',
    info: ['18 m, Konzentration, 10 Minuten', '60 ft, concentration, 10 minutes'],
    roll: '3d10',
    scale: '1d10',
    text: [
      'Großes Rudel geisterhafter Tiere, zieht mit deiner Bewegung bis zu 9 m mit. Kreaturen in 3 m Nähe, wenn das Rudel oder sie herankommen oder dort den Zug beenden: GE-Rettungswurf oder 3W10 Hieb, einmal je Zug (+1W10 je höherem Grad). In 1,5 m Nähe zum Rudel hast du Vorteil auf ST-Rettung.',
      'Large pack of spectral animals, moves up to 30 ft along with you. Creatures within 10 ft when the pack or they come close or end their turn there: Dex save or 3d10 slashing, once per turn (+1d10 per higher level). Within 5 ft of the pack you have advantage on Strength saves.',
    ],
  },
  {
    key: 'counterspell',
    text: [
      'Der Zaubernde macht einen Rettungswurf auf KO; bei Misserfolg verpufft der Zauber samt Aktion, sein Zauberplatz bleibt aber erhalten.',
      "The caster makes a saving throw using Constitution; on a failure the spell and its action are wasted, but its slot isn't expended.",
    ],
  },
  {
    key: 'fly',
    text: [
      'Ziel erhält 18 m Flugbewegung für 10 Minuten und kann schweben (+1 Ziel je höherem Grad).',
      'The target gains a flying speed of 60 ft for 10 minutes and can hover (+1 target per higher level).',
    ],
  },
  {
    key: 'gaseous-form',
    text: [
      'Ziel wird zur Nebelwolke: Fliegen 3 m, passt durch Ritzen, Resistenz gegen Wucht, Stich und Hieb, Vorteil auf Rettungswürfe mit ST, GE und KO; kann weder angreifen noch zaubern (+1 Ziel je höherem Grad).',
      "The target becomes a misty cloud: fly 10 ft, passes through cracks, resistance to bludgeoning, piercing and slashing, advantage on saving throws with Str, Dex and Con; can't attack or cast (+1 target per higher level).",
    ],
  },
  {
    key: 'major-image',
    text: [
      'Illusion mit Ton, Geruch und Temperatur, als Aktion beweglich; Durchschauen: IN (Nachforschungen) gegen deinen Zauber-SG. Ab Grad 4 dauerhaft und ohne eigenes Zutun.',
      'An illusion with sound, smell and temperature, moved as an action; seen through with Int (Investigation) against your spell save DC. Until dispelled and without upkeep from 4th level.',
    ],
  },
  {
    key: 'mass-healing-word',
    school: 'abj',
    roll: '2d4',
    text: [
      'Bis zu sechs Kreaturen: heilt je 2W4 + Zaubermodifikator TP (+1W4 je höherem Grad).',
      'Up to six creatures: heals 2d4 + spellcasting modifier HP each (+1d4 per higher level).',
    ],
  },
  {
    key: 'meld-into-stone',
    text: [
      'Du verbirgst dich samt Ausrüstung in Stein; wird er beschädigt oder verformt, wirft er dich mit 6W6 Energie aus, bei völliger Zerstörung mit 50 Energie.',
      'You hide with your gear inside stone; if it is partly destroyed or reshaped, it expels you with 6d6 force, if fully destroyed with 50 force.',
    ],
  },
  { key: 'sending', school: 'div' },
  {
    key: 'sleet-storm',
    info: [
      '45 m, Radius 6 m, 12 m hoch, Konzentration, 1 Minute',
      '150 ft, 20-ft radius, 40 ft high, concentration, 1 minute',
    ],
    text: [
      'GE-Rettungswurf oder liegend samt Verlust der Konzentration, beim Betreten und zu Zugbeginn; Sicht komplett verschleiert, schwieriges Gelände.',
      'Dex save or prone and losing concentration, on entering and at the start of a turn; heavily obscured, difficult terrain.',
    ],
  },
  {
    key: 'spirit-guardians',
    text: [
      'Aura, die mitwandert: Feinde sind darin halb so schnell; wer hineingerät oder darin den Zug beendet, macht einen WE-Rettungswurf, 3W8 gleißend (halb bei Erfolg; +1W8 je höherem Grad), einmal je Zug. Böse Wirker: nekrotisch.',
      'Aura that moves with you: enemies are at half speed inside; whoever enters or ends a turn there makes a Wis save, 3d8 radiant (half on success; +1d8 per higher level), once per turn. Evil casters: necrotic.',
    ],
  },
  {
    key: 'stinking-cloud',
    text: [
      'Komplett verschleiert. KO-Rettungswurf zu Zugbeginn in der Wolke oder vergiftet bis zum Zugende, so lange weder Aktion noch Bonusaktion.',
      'Heavily obscured. Con save at the start of a turn in the cloud or poisoned until the end of that turn, with neither action nor bonus action.',
    ],
  },
  {
    key: 'tiny-hut',
    text: [
      'Unbewegliche Kuppel für dich und alle, die beim Wirken darin sind (sie müssen ganz hineinpassen): trocken, warm, von außen undurchsichtig; Fremde und Zauber bis Grad 3 kommen nicht hinein.',
      "An immobile dome for you and everyone inside when cast (they must fit completely): dry, warm, opaque from outside; strangers and spells of 3rd level or lower can't enter.",
    ],
  },
  {
    key: 'wind-wall',
    roll: '4d8',
    text: [
      'Beim Erscheinen: ST-Rettungswurf, 4W8 Wucht (halb bei Erfolg). Danach hält der Wind Nebel, Gas, Pfeile und kleine Flieger ab.',
      'On appearing: Str save, 4d8 bludgeoning (half on success). Afterwards the wind keeps out fog, gas, arrows and small flyers.',
    ],
  },
];
