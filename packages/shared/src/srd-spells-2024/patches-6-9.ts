import type { SrdSpellPatch } from './types';

/** Geänderte Zauber Grad 6 bis 9 (SRD 5.2.1, CC BY 4.0; Nennung siehe srd.ts), nach Grad und Schlüssel. */
export const SPELL_PATCHES_6_9: readonly SrdSpellPatch[] = [
  {
    key: 'blade-barrier',
    text: [
      'Wand aus wirbelnden Klingen, gerade 30 × 6 × 1,5 m oder Ring mit 18 m Durchmesser: Dreivierteldeckung, schwieriges Gelände. GE-Rettungswurf beim Erscheinen, beim Betreten oder am Zugende, sonst 6W10 Energie (halb bei Erfolg), einmal je Zug.',
      'Wall of whirling blades, straight 100 × 20 × 5 ft or a ring 60 ft across: three-quarters cover, difficult terrain. Dex save on appearing, on entering or at the end of a turn, or 6d10 force (half on success), once per turn.',
    ],
  },
  {
    key: 'circle-of-death',
    roll: '8d8',
    scale: '2d8',
    text: [
      'KO-Rettungswurf oder 8W8 nekrotisch (halb bei Erfolg, +2W8 je höherem Grad).',
      'Con save or 8d8 necrotic (half on success, +2d8 per higher level).',
    ],
  },
  {
    key: 'conjure-fey',
    info: ['18 m, Konzentration, 10 Minuten', '60 ft, concentration, 10 minutes'],
    roll: '3d12',
    scale: '1d12',
    text: [
      'Feengeist: Nahkampf-Zauberangriff in 1,5 m Nähe zu ihm, 3W12 + Zaubermodifikator psychisch, Ziel verängstigt bis zu deinem nächsten Zug. Als Bonusaktion 9 m weit teleportieren und erneut angreifen (+1W12 je höherem Grad).',
      'Fey spirit: melee spell attack within 5 ft of it, 3d12 + spellcasting modifier psychic, target frightened until your next turn. As a bonus action teleport it 30 ft and attack again (+1d12 per higher level).',
    ],
  },
  { key: 'contingency', school: 'abj' },
  {
    key: 'flesh-to-stone',
    text: [
      'KO-Rettungswurf oder festgesetzt; bei Erfolg Bewegung 0 bis zu deinem nächsten Zug. Das Ziel würfelt am Ende jedes Zuges erneut: drei Erfolge beenden den Zauber, drei Misserfolge versteinern es. Volle Dauer gehalten: bleibt versteinert, bis der Effekt entfernt wird.',
      'Con save or restrained; on success speed 0 until your next turn. The target rolls again after each of its turns: three successes end the spell, three failures turn it to stone. Held for the full duration, it stays petrified until the effect is removed.',
    ],
  },
  {
    key: 'forbiddance',
    text: [
      'Schützt bis zu 3.700 m² Boden (9 m hoch) vor Teleportation und Ebenenreisen. Gewählte Kreaturenarten (Aberrationen, Celestische, Elementare, Feen, Unholde, Untote) erleiden beim Betreten oder am Zugende 5W10 gleißend oder nekrotisch; ein Passwort schützt. 30 Tage in Folge gewirkt: dauerhaft.',
      'Wards up to 40,000 sq ft of floor (30 ft high) against teleportation and planar travel. Chosen kinds of creatures (aberrations, celestials, elementals, fey, fiends, undead) take 5d10 radiant or necrotic on entering or at the end of their turn; a password protects. Cast 30 days in a row: permanent.',
    ],
  },
  {
    key: 'guards-and-wards',
    info: ['Zeitaufwand 1 Stunde, Berührung, 24 Stunden', 'casting time 1 hour, touch, 24 hours'],
  },
  {
    key: 'harm',
    text: [
      'KO-Rettungswurf oder 14W6 nekrotisch (halb bei Erfolg). Bei Misserfolg sinkt das TP-Maximum um den Schaden, nie unter 1.',
      'Con save or 14d6 necrotic (half on success). On a failure the HP maximum drops by the damage, never below 1.',
    ],
  },
  {
    key: 'heal',
    school: 'abj',
    text: [
      'Heilt 70 TP (+10 je höherem Grad) und beendet Blindheit, Taubheit und Vergiftung.',
      'Restores 70 HP (+10 per higher level) and ends blindness, deafness and poisoning.',
    ],
  },
  {
    key: 'heroes-feast',
    info: ['Zeitaufwand 10 Minuten, Selbst', 'casting time 10 minutes, self'],
    text: [
      'Festmahl für bis zu 12, dauert 1 Stunde. Danach 24 Stunden: Resistenz gegen Giftschaden, nicht zu verängstigen oder zu vergiften, TP und TP-Maximum +2W10 (Schale, 1.000 GM, verbraucht).',
      "Feast for up to 12, takes 1 hour. Then for 24 hours: resistance to poison damage, can't be frightened or poisoned, HP and HP maximum +2d10 (bowl worth 1,000 gp, consumed).",
    ],
  },
  {
    key: 'irresistible-dance',
    text: [
      'WE-Rettungswurf oder 1 Minute bezaubert: tanzt auf der Stelle, verbraucht alle Bewegung, Nachteil auf GE-Rettung und Angriffe, Angriffe gegen das Ziel haben Vorteil. Neuer Rettungswurf als Aktion. Bei Erfolg tanzt es nur bis zum Ende seines nächsten Zuges.',
      'Wis save or charmed for 1 minute: dances in place, uses all its movement, disadvantage on Dexterity saves and attacks, attacks against it have advantage. New save as an action. On success it dances only until the end of its next turn.',
    ],
  },
  {
    key: 'sunbeam',
    text: [
      'KO-Rettungswurf oder 6W8 gleißend und geblendet bis zu deinem nächsten Zug (Schaden halb bei Erfolg). Jede Runde als Aktion ein neuer Strahl; Sonnenlicht um dich (9 m hell, 9 m dämmrig).',
      'Con save or 6d8 radiant and blinded until your next turn (half damage on success). A new beam each round as an action; sunlight around you (30 ft bright, 30 ft dim).',
    ],
  },
  {
    key: 'transport-via-plants',
    info: ['3 m, 1 Minute', '10 ft, 1 minute'],
    text: [
      'Verbindet eine große Pflanze mit einer anderen auf derselben Ebene, die du kennst: 1 Minute lang kann jeder für 1,5 m Bewegung hindurch.',
      'Links a Large plant with another on the same plane that you know: for 1 minute anyone can step through for 5 ft of movement.',
    ],
  },
  {
    key: 'arcane-sword',
    info: ['27 m, Konzentration, 1 Minute', '90 ft, concentration, 1 minute'],
    roll: '4d12',
    text: [
      'Schwebendes Schwert aus Energie: Nahkampf-Zauberangriff, 4W12 + Zaubermodifikator Energie. Als Bonusaktion 9 m bewegen und erneut angreifen.',
      'Hovering sword of force: melee spell attack, 4d12 + spellcasting modifier force. As a bonus action move it 30 ft and attack again.',
    ],
  },
  {
    key: 'conjure-celestial',
    info: [
      '27 m, Zylinder 3 m, Konzentration, 10 Minuten',
      '90 ft, 10-ft cylinder, concentration, 10 minutes',
    ],
    roll: '6d12',
    scale: '1d12',
    text: [
      'Lichtsäule, 12 m hoch, zieht mit deiner Bewegung bis zu 9 m mit. Je Kreatur darin (beim Erscheinen, Betreten, Zugende; einmal je Zug) wählst du: GE-Rettungswurf gegen 6W12 gleißend (halb bei Erfolg) oder sie erhält 4W12 + Zaubermodifikator TP zurück (beides +1W12 je höherem Grad).',
      'Pillar of light, 40 ft high, moves up to 30 ft along with you. For each creature inside (on appearing, entering, ending a turn; once per turn) choose: Dex save against 6d12 radiant (half on success) or it regains 4d12 + spellcasting modifier HP (both +1d12 per higher level).',
    ],
  },
  {
    key: 'etherealness',
    school: 'con',
    text: [
      'Du betrittst den Rand der Ätherebene: siehst 18 m in die normale Welt, niemand dort kann dich beeinflussen. Je höherem Grad bis zu drei Willige (du eingerechnet).',
      'You step into the Border Ethereal: see 60 ft into the normal world, nobody there can affect you. Up to three willing creatures (including you) per higher level.',
    ],
  },
  {
    key: 'fire-storm',
    text: [
      'Bis zu zehn aneinandergrenzende 3-m-Würfel: GE-Rettungswurf oder 7W10 Feuer (halb bei Erfolg). Entzündet brennbare Gegenstände, die niemand trägt.',
      'Up to ten connected 10-ft cubes: Dex save or 7d10 fire (half on success). Ignites flammable objects nobody carries.',
    ],
  },
  { key: 'forcecage', info: ['30 m, Konzentration, 1 Stunde', '100 ft, concentration, 1 hour'] },
  {
    key: 'plane-shift',
    text: [
      'Du und bis zu acht Willige reist auf eine andere Ebene, auch zu einem bekannten Teleportationskreis dort (Stimmgabel, 250 GM).',
      'You and up to eight willing creatures travel to another plane, also to a known teleportation circle there (forked rod worth 250 gp).',
    ],
  },
  {
    key: 'prismatic-spray',
    roll: '12d6',
    text: [
      'GE-Rettungswurf; je Ziel 1W8 für die Farbe. 1–5: 12W6 (halb bei Erfolg), Schadensart je Farbe. 6 Versteinerung in Stufen, 7 Blindheit und Verbannung, 8 zwei Strahlen.',
      'Dex save; 1d8 per target for the colour. 1–5: 12d6 (half on success), damage type by colour. 6 petrification in stages, 7 loss of sight and banishment, 8 two rays.',
    ],
  },
  {
    key: 'project-image',
    text: [
      'Trugbild von dir an einem Ort, den du kennst. Du siehst und hörst durch es und bewegst es als Aktion bis zu 18 m. Schaden zerstört es.',
      'Illusory copy of yourself at a place you know. You see and hear through it and move it up to 60 ft as an action. Damage destroys it.',
    ],
  },
  {
    key: 'symbol',
    text: [
      'Verborgene Glyphe mit Auslöser; wirkt danach 10 Minuten im Radius von 18 m. Rettungswurf je nach Art: Furcht, Schlaf, Schmerz, Streit, Tod (10W10 nekrotisch) oder Betäubung (Diamantstaub, 1.000 GM, verbraucht).',
      'Hidden glyph with a trigger; then active for 10 minutes in a 60-ft radius. Saving throw by kind: fear, sleep, pain, discord, death (10d10 necrotic) or stunning (diamond dust worth 1,000 gp, consumed).',
    ],
  },
  {
    key: 'animal-shapes',
    info: ['9 m, 24 Stunden', '30 ft, 24 hours'],
    text: [
      'Beliebig viele Willige werden zu Tieren bis HG 4, höchstens groß; als Aktion neue Gestalten. Eigene TP bleiben, dazu temporäre TP in Höhe der TP der ersten Gestalt.',
      'Any number of willing creatures become beasts of CR 4 or lower, Large at most; new forms as an action. They keep their own HP and gain temporary HP equal to the HP of the first form.',
    ],
  },
  {
    key: 'antipathy-sympathy',
    text: [
      'Ziel oder Ort stößt eine Kreaturenart ab oder zieht sie an, Rettungswurf auf WE in 36 m Nähe: verängstigt und flieht bzw. bezaubert und muss sich nähern. Neuer Rettungswurf, wenn der Zug über 36 m entfernt endet.',
      'A target or place repels or attracts one kind of creature, saving throw with Wis within 120 ft: frightened and flees, or charmed and must approach. New saving throw when it ends its turn more than 120 ft away.',
    ],
  },
  { key: 'glibness', school: 'enc' },
  {
    key: 'holy-aura',
    text: [
      'Gewählte Kreaturen: Vorteil auf Rettungswürfe, Angriffe gegen sie haben Nachteil. Unholde und Untote, die sie im Nahkampf treffen: Rettungswurf auf KO oder blind bis zum Ende ihres nächsten Zuges (Reliquiar, 1.000 GM).',
      'Chosen creatures: advantage on saving throws, attacks against them have disadvantage. Fiends and undead that hit them in melee: saving throw with Con or blinded until the end of their next turn (reliquary worth 1,000 gp).',
    ],
  },
  {
    key: 'power-word-stun',
    text: [
      'Ziel mit höchstens 150 TP ist betäubt, ohne Rettungswurf; sonst Bewegung 0 bis zu deinem nächsten Zug. Am Ende jedes Zuges Rettungswurf auf KO, um die Betäubung zu beenden.',
      'A target with 150 HP or fewer is stunned, no save at first; otherwise its speed is 0 until your next turn. At the end of each of its turns a saving throw with Con ends the stun.',
    ],
  },
  {
    key: 'sunburst',
    text: [
      'KO-Rettungswurf oder 12W6 gleißend und 1 Minute blind; Wiederholung am Zugende (Schaden halb bei Erfolg). Vertreibt magische Dunkelheit.',
      'Con save or 12d6 radiant and blinded for 1 minute; repeat the save at the end of each turn (half damage on success). Dispels magical darkness.',
    ],
  },
  {
    key: 'foresight',
    text: [
      'Das Ziel hat Vorteil auf Angriffe, Proben und Rettungswürfe; Angriffe gegen es haben Nachteil.',
      'The target has advantage on attacks, checks and saving throws; attacks against it have disadvantage.',
    ],
  },
  {
    key: 'imprisonment',
    text: [
      'Rettungswurf auf WE, sonst gefangen: begraben, angekettet, eigener Kerker, im Edelstein geschrumpft oder im Schlummer. Altert nicht, unauffindbar für Erkenntniszauber. Du legst eine Bedingung zur Befreiung fest; wer widersteht, ist 24 Stunden immun (Statuette, 5.000 GM).',
      "Saving throw with Wis, or imprisoned: buried, chained, own prison, shrunk in a gem or slumbering. Doesn't age, hidden from divination. You set a condition for release; whoever resists is immune for 24 hours (statuette worth 5,000 gp).",
    ],
  },
  {
    key: 'mass-heal',
    school: 'abj',
    text: [
      'Verteilt bis zu 700 TP auf beliebig viele Kreaturen und beendet Blindheit, Taubheit und Vergiftung.',
      'Distributes up to 700 HP among any number of creatures and ends blindness, deafness and poisoning.',
    ],
  },
  {
    key: 'power-word-kill',
    roll: '12d12',
    text: [
      'Ein Ziel mit höchstens 100 TP stirbt sofort, sonst erleidet es 12W12 psychisch; ohne Rettungswurf.',
      'A target with 100 HP or fewer dies instantly, otherwise it takes 12d12 psychic; no saving throw.',
    ],
  },
  {
    key: 'prismatic-wall',
    text: [
      'Wand bis 27 × 9 m oder Kugel mit 9 m Durchmesser aus sieben Schichten. Nähe (6 m): Rettungswurf auf KO oder 1 Minute blind. Durchqueren: je Schicht Rettungswurf auf GE; fünf Schichten je 12W6 (Feuer, Säure, Blitz, Gift, Kälte), dann Versteinerung und Verbannung.',
      'Wall up to 90 × 30 ft or a sphere 30 ft across with seven layers. Nearby (20 ft): saving throw with Con or blinded for 1 minute. Passing through: a saving throw with Dex per layer; five layers of 12d6 each (fire, acid, lightning, poison, cold), then petrification and banishment.',
    ],
  },
  {
    key: 'shapechange',
    text: [
      'Du wirst zu einer Kreatur, die du schon gesehen hast, bis HG gleich deiner Stufe (keine Konstrukte, keine Untoten), behältst Geist, Fertigkeiten und eigene TP und erhältst temporäre TP in Höhe der TP der ersten Gestalt. Als Aktion neue Gestalt (Jadereif, 1.500 GM).',
      'You become a creature you have seen of CR up to your level (no constructs, no undead), keeping your mind, skills and own HP and gaining temporary HP equal to the HP of the first form. New form as an action (jade circlet worth 1,500 gp).',
    ],
  },
  {
    key: 'storm-of-vengeance',
    info: [
      '1,5 km, Radius 90 m, Konzentration, 1 Minute',
      '1 mile, 300-ft radius, concentration, 1 minute',
    ],
    text: [
      'KO-Rettungswurf oder 2W6 Schall und taub. Folgende Runden: 2) Säureregen 4W6; 3) sechs Blitze, je 10W6 (mit GE nur die Hälfte); 4) Hagel 2W6 Wucht; 5–10) Sturm und Kälte 1W6, schwieriges Gelände, komplett verschleiert, kein Fernkampf mit Waffen.',
      'Con save or 2d6 thunder and deafened. Following rounds: 2) acid rain 4d6; 3) six bolts, 10d6 each (half with Dex); 4) hail 2d6 bludgeoning; 5–10) gales and cold 1d6, difficult terrain, heavily obscured, no ranged weapon attacks.',
    ],
  },
  {
    key: 'weird',
    roll: '10d10',
    text: [
      'WE-Rettungswurf oder 10W10 psychisch und 1 Minute verängstigt (Schaden halb bei Erfolg); Wiederholung am Zugende, je Misserfolg 5W10 psychisch.',
      'Wis save or 10d10 psychic and frightened for 1 minute (half damage on success); repeats the save at the end of each turn, taking 5d10 psychic on each failure.',
    ],
  },
];
