import { COMMON_CONDITIONS } from './common';
import type { RuleBook } from './types';

/** Shadowdark und Mörk Borg: Kurzfassungen, komplett selbst geschrieben. */

export const SHADOWDARK: RuleBook = {
  conditions: COMMON_CONDITIONS,
  entries: [
    {
      key: 'dc',
      group: 'checks',
      title: ['Schwierigkeitsgrade', 'Difficulty classes'],
      text: [
        '| Aufgabe | SG |\n| --- | --- |\n| Leicht | 9 |\n| Normal | 12 |\n| Schwer | 15 |\n| Extrem | 18 |\n\nWer passend ausgebildet ist und Zeit hat, schafft es ohne Wurf.',
        '| Task | DC |\n| --- | --- |\n| Easy | 9 |\n| Normal | 12 |\n| Hard | 15 |\n| Extreme | 18 |\n\nWith the right training and enough time no roll is needed.',
      ],
    },
    {
      key: 'advantage',
      group: 'checks',
      title: ['Vorteil, Nachteil, Glück', 'Advantage, disadvantage, luck'],
      text: [
        '- Vorteil: 2W20, der höhere zählt. Nachteil: der niedrigere. Beides hebt sich auf.\n- Glücksmarke: einen eigenen Wurf wiederholen, das neue Ergebnis gilt.',
        '- Advantage: 2d20, keep the higher. Disadvantage: keep the lower. They cancel out.\n- Luck token: reroll one of your rolls, the new result stands.',
      ],
    },
    {
      key: 'turn',
      group: 'actions',
      title: ['Dein Zug', 'Your turn'],
      text: [
        '- Eine Handlung und eine Bewegung bis „nah“. Wer nicht handelt, darf sich noch einmal bewegen.\n- Handlungen: angreifen, zaubern, verstecken, improvisieren.\n- Auch außerhalb des Kampfs geht es reihum.',
        '- One action and one move up to “near”. If you skip the action you may move again.\n- Actions: attack, cast, hide, improvise.\n- Turns go around the table outside combat, too.',
      ],
    },
    {
      key: 'distance',
      group: 'actions',
      title: ['Entfernungen', 'Distances'],
      text: [
        '- **Direkt daneben:** 1,5 m\n- **Nah:** bis 9 m, eine Bewegung\n- **Fern:** in Sichtweite',
        '- **Close:** 5 ft\n- **Near:** up to 30 ft, one move\n- **Far:** within sight',
      ],
    },
    {
      key: 'spells',
      group: 'actions',
      title: ['Zaubern', 'Spellcasting'],
      text: [
        '- W20 + Attribut gegen SG 10 + Zaubergrad.\n- Misserfolg: Zauber bis zur nächsten Rast weg.\n- Natürliche 20: ein Zahlenwert des Zaubers verdoppelt. Natürliche 1: Missgeschick bei Magiern, Buße bei Priestern.\n- Fokuszauber: zu Beginn jedes Zugs erneut proben.',
        '- d20 + ability against DC 10 + spell tier.\n- Failure: the spell is gone until your next rest.\n- Natural 20: double one of the spell’s numbers. Natural 1: mishap for wizards, penance for priests.\n- Focus spells: check again at the start of each turn.',
      ],
    },
    {
      key: 'cover',
      group: 'combat',
      title: ['Deckung und Überraschung', 'Cover and surprise'],
      text: [
        '- Faustregel: halb verdeckt +2 RK, ganz verdeckt nicht anvisierbar.\n- Angriffe gegen Überraschte mit Vorteil, gegen Ungesehene mit Nachteil.\n- Natürliche 20: Waffenwürfel verdoppeln.',
        '- Rule of thumb: half covered +2 AC, fully covered cannot be targeted.\n- Attacks against the surprised have advantage, against the unseen disadvantage.\n- Natural 20: double the weapon dice.',
      ],
    },
    {
      key: 'dying',
      group: 'combat',
      title: ['Sterben', 'Dying'],
      text: [
        '- Bei 0 TP bewusstlos; 1W4 + Konstitution Runden bis zum Tod (mindestens 1).\n- Jeden Zug W20: Bei einer natürlichen 20 steht man mit 1 TP wieder auf.\n- Stabilisieren: Intelligenz SG 15, direkt daneben.',
        '- Unconscious at 0 HP; 1d4 + Constitution rounds until death (at least 1).\n- d20 each turn: on a natural 20 you get up with 1 HP.\n- Stabilize: Intelligence DC 15, right next to them.',
      ],
    },
    {
      key: 'light',
      group: 'combat',
      title: ['Licht und Rast', 'Light and rest'],
      text: [
        '- Eine Fackel brennt eine Stunde echte Spielzeit.\n- In völliger Dunkelheit: Nachteil auf alles, was Sicht braucht. Monster sehen im Dunkeln.\n- Rast: 8 Stunden und eine Ration, danach alle TP, Zauber und Talente zurück.',
        '- A torch burns for one hour of real time.\n- In total darkness: disadvantage on anything that needs sight. Monsters see in the dark.\n- Rest: 8 hours and one ration, then regain all HP, spells and talents.',
      ],
    },
    {
      key: 'morale',
      group: 'checks',
      gm: true,
      title: ['Moral und Begegnungen', 'Morale and encounters'],
      text: [
        '- **Moral:** Ist die Hälfte der Gegner gefallen (ein einzelner bei halben TP), Weisheit SG 15 oder Flucht.\n- **Zufallsbegegnung:** 1W6, bei 1 kommt etwas. Je gefährlicher der Ort, desto öfter würfeln; im Dunkeln jede Runde.',
        '- **Morale:** once half the enemies are down (a lone one at half HP), Wisdom DC 15 or they flee.\n- **Random encounter:** 1d6, on a 1 something shows up. The more dangerous the place, the more often; every round in the dark.',
      ],
    },
  ],
};

export const MORK_BORG: RuleBook = {
  conditions: COMMON_CONDITIONS,
  entries: [
    {
      key: 'dr',
      group: 'checks',
      title: ['Schwierigkeit (DR)', 'Difficulty rating (DR)'],
      text: [
        '| Aufgabe | DR |\n| --- | --- |\n| Kinderleicht | 6 |\n| Routine | 8 |\n| Einfach | 10 |\n| Normal | 12 |\n| Schwierig | 14 |\n| Richtig schwer | 16 |\n| Eigentlich unmöglich | 18 |\n\nW20 + Fähigkeit, mindestens so hoch wie die DR.',
        '| Task | DR |\n| --- | --- |\n| Child’s play | 6 |\n| Routine | 8 |\n| Simple | 10 |\n| Normal | 12 |\n| Difficult | 14 |\n| Really hard | 16 |\n| All but impossible | 18 |\n\nd20 + ability, at least as high as the DR.',
      ],
    },
    {
      key: 'omens',
      group: 'checks',
      title: ['Omen', 'Omens'],
      text: [
        'Ein Omen ausgeben, um höchsten Schaden zu machen, einen Wurf zu wiederholen, eine DR um 4 zu senken, 1W6 Schaden abzuwenden oder einen Krit oder Patzer aufzuheben.',
        'Spend an omen to deal maximum damage, reroll a die, lower a DR by 4, prevent 1d6 damage or cancel a crit or fumble.',
      ],
    },
    {
      key: 'fight',
      group: 'actions',
      title: ['Angriff und Abwehr', 'Attack and defense'],
      text: [
        '- Es würfeln nur die Spieler.\n- Nahkampf: Stärke DR 12. Fernkampf: Präsenz DR 12.\n- Abwehr: Gewandtheit DR 12, sonst trifft der Gegner.\n- Reihenfolge: W6, bei 1–3 beginnen die Gegner.',
        '- Only the players roll.\n- Melee: Strength DR 12. Ranged: Presence DR 12.\n- Defense: Agility DR 12, or the enemy hits.\n- Order: d6, on 1–3 the enemies go first.',
      ],
    },
    {
      key: 'crits',
      group: 'actions',
      title: ['Krit und Patzer', 'Crits and fumbles'],
      text: [
        '| Wurf | Natürliche 20 | Natürliche 1 |\n| --- | --- | --- |\n| Angriff | doppelter Schaden, Rüstung des Ziels eine Stufe schlechter | Waffe zerbricht oder ist weg |\n| Abwehr | freier Angriff | doppelter Schaden, eigene Rüstung eine Stufe schlechter |',
        '| Roll | Natural 20 | Natural 1 |\n| --- | --- | --- |\n| Attack | double damage, target’s armor one tier worse | weapon breaks or is lost |\n| Defense | free attack | double damage, own armor one tier worse |',
      ],
    },
    {
      key: 'powers',
      group: 'actions',
      title: ['Kräfte aus Schriftrollen', 'Powers from scrolls'],
      text: [
        'Präsenz DR 12. Misslingt es: 1W2 Schaden und eine Stunde lang benommen; wer es trotzdem versucht, riskiert Schlimmeres. Geht nicht mit Zweihänder, mittlerer oder schwerer Rüstung.',
        'Presence DR 12. On a failure: 1d2 damage and dizzy for an hour; trying anyway risks worse. Not with two-handed weapons, medium or heavy armor.',
      ],
    },
    {
      key: 'armor',
      group: 'combat',
      title: ['Rüstung und Deckung', 'Armor and cover'],
      text: [
        '| Rüstung | Schaden | Nachteil |\n| --- | --- | --- |\n| Leicht | −1W2 | keiner |\n| Mittel | −1W4 | Gewandtheit DR +2 |\n| Schwer | −1W6 | Gewandtheit DR +4, Abwehr DR +2 |\n\nSchild: 1 Schaden weniger oder einen Angriff ganz abfangen, dann ist er hin. Deckung: Faustregel DR 2 besser.',
        '| Armor | Damage | Drawback |\n| --- | --- | --- |\n| Light | −1d2 | none |\n| Medium | −1d4 | Agility DR +2 |\n| Heavy | −1d6 | Agility DR +4, defense DR +2 |\n\nShield: 1 less damage or absorb one attack entirely, then it is gone. Cover: rule of thumb, DR 2 better.',
      ],
    },
    {
      key: 'broken',
      group: 'combat',
      title: ['Zerbrochen und tot', 'Broken and dead'],
      text: [
        '- Genau 0 TP: zerbrochen. 1W4 entscheidet zwischen Ohnmacht, schwerer Verletzung, Verbluten und Tod.\n- Unter 0 TP: tot.\n- Durchatmen heilt 1W4, eine Nacht Schlaf 1W6; ohne Essen und Trinken heilt nichts.',
        '- Exactly 0 HP: broken. 1d4 decides between passing out, a severe injury, bleeding out and death.\n- Below 0 HP: dead.\n- Catching your breath heals 1d4, a night’s sleep 1d6; without food and drink nothing heals.',
      ],
    },
    {
      key: 'morale',
      group: 'checks',
      gm: true,
      title: ['Moral und Reaktion', 'Morale and reaction'],
      text: [
        '- **Moral:** 2W6, wenn der Anführer fällt, die Hälfte tot ist oder ein einzelner Gegner nur noch ein Drittel TP hat. Höher als sein Moralwert: Flucht oder Aufgabe.\n- **Reaktion:** 2W6 bei unklarer Lage. Niedrig ist feindselig, hoch ist hilfsbereit.',
        '- **Morale:** 2d6 when the leader falls, half are dead or a lone enemy is down to a third of its HP. Above its morale value: they flee or surrender.\n- **Reaction:** 2d6 when things are unclear. Low is hostile, high is helpful.',
      ],
    },
  ],
};
