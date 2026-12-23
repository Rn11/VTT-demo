import type { ConditionTexts, RuleBook, RuleSource } from './types';

/** D&D 5e nach dem SRD 5.1 (CC BY 4.0), gekürzt und in eigenen Worten. */

const conditions: ConditionTexts = {
  poisoned: [
    'Nachteil auf Angriffswürfe und Attributswürfe (auch Fertigkeiten).',
    'Disadvantage on attack rolls and ability checks (skills included).',
  ],
  unconscious: [
    '- Handlungsunfähig, bewegungslos, nimmt nichts wahr; lässt Gehaltenes fallen und liegt am Boden.\n- Rettungswürfe auf Stärke und Geschicklichkeit misslingen.\n- Angriffe gegen das Ziel mit Vorteil; Treffer aus höchstens 1,5 m sind kritisch.',
    '- Incapacitated, cannot move, unaware of its surroundings; drops what it holds and falls prone.\n- Strength and Dexterity saves fail.\n- Attacks against it have advantage; hits from within 5 ft are critical.',
  ],
  prone: [
    '- Kann nur kriechen (doppelte Kosten); Aufstehen kostet die halbe Bewegungsrate.\n- Eigene Angriffe mit Nachteil.\n- Angriffe gegen das Ziel: aus höchstens 1,5 m mit Vorteil, sonst mit Nachteil.',
    '- Can only crawl (double cost); standing up costs half the speed.\n- Its own attacks have disadvantage.\n- Attacks against it: advantage from within 5 ft, otherwise disadvantage.',
  ],
  blinded: [
    '- Sieht nichts; Proben, die Sicht brauchen, misslingen.\n- Eigene Angriffe mit Nachteil, Angriffe gegen das Ziel mit Vorteil.',
    '- Cannot see; checks that need sight fail.\n- Its own attacks have disadvantage, attacks against it have advantage.',
  ],
  stunned: [
    '- Handlungsunfähig und bewegungslos, spricht nur stockend.\n- Rettungswürfe auf Stärke und Geschicklichkeit misslingen.\n- Angriffe gegen das Ziel mit Vorteil.',
    '- Incapacitated, cannot move, speaks only falteringly.\n- Strength and Dexterity saves fail.\n- Attacks against it have advantage.',
  ],
  restrained: [
    '- Bewegungsrate 0.\n- Eigene Angriffe mit Nachteil, Angriffe gegen das Ziel mit Vorteil.\n- Rettungswürfe auf Geschicklichkeit mit Nachteil.',
    '- Speed 0.\n- Its own attacks have disadvantage, attacks against it have advantage.\n- Dexterity saves have disadvantage.',
  ],
  frightened: [
    '- Nachteil auf Angriffe und Attributswürfe, solange die Quelle der Furcht zu sehen ist.\n- Kann sich der Quelle nicht freiwillig nähern.',
    '- Disadvantage on attacks and ability checks while the source of its fear is in sight.\n- Cannot willingly move closer to the source.',
  ],
  charmed: [
    '- Kann den Bezaubernden nicht angreifen und ihm nicht gezielt schaden.\n- Der Bezaubernde hat Vorteil bei sozialen Proben gegen das Ziel.',
    '- Cannot attack the charmer or target it with harmful effects.\n- The charmer has advantage on social checks against it.',
  ],
  invisible: [
    '- Ohne Magie oder besondere Sinne nicht zu sehen; Geräusche und Spuren verraten den Ort.\n- Eigene Angriffe mit Vorteil, Angriffe gegen das Ziel mit Nachteil.',
    '- Cannot be seen without magic or special senses; noise and tracks give its position away.\n- Its own attacks have advantage, attacks against it have disadvantage.',
  ],
  bleeding: [
    'Kein Zustand aus dem SRD, sondern eine Merkhilfe am Tisch. Die SL legt fest, was die Wunde bewirkt, etwa Schaden zu Beginn jedes Zugs, bis jemand sie versorgt.',
    'Not an SRD condition but a table reminder. The GM decides what the wound does, for example damage at the start of each turn until someone tends to it.',
  ],
  concentrating: [
    '- Hält einen Zauber aufrecht; ein zweiter Konzentrationszauber beendet den ersten.\n- Bei Schaden: Rettungswurf auf Konstitution gegen SG 10 oder den halben Schaden, je nachdem, was höher ist.\n- Endet auch, wenn der Wirker handlungsunfähig wird oder stirbt.',
    '- Maintains a spell; a second concentration spell ends the first.\n- On damage: Constitution save against DC 10 or half the damage, whichever is higher.\n- Also ends when the caster is incapacitated or dies.',
  ],
  dead: [
    'Keine Trefferpunkte mehr und nicht zu heilen; nur Magie wie Wiederbeleben hilft. Sofort tot ist, wer bei 0 TP noch Restschaden mindestens in Höhe seines TP-Maximums erleidet.',
    'Out of hit points and beyond healing; only magic such as Revivify helps. Damage left over at 0 HP that equals or exceeds the hit point maximum kills outright.',
  ],
  burning: [
    'Kein Zustand aus dem SRD, sondern eine Merkhilfe am Tisch. Üblich: Feuerschaden zu Beginn jedes Zugs (oft 1W6), bis jemand das Feuer mit einer Aktion löscht.',
    'Not an SRD condition but a table reminder. Common ruling: fire damage at the start of each turn (often 1d6) until someone uses an action to put it out.',
  ],
  blessed: [
    'Zauber Segnen: +1W4 auf Angriffswürfe und Rettungswürfe, solange der Wirker sich konzentriert (höchstens 1 Minute).',
    'Bless spell: +1d4 on attack rolls and saves while the caster concentrates (up to 1 minute).',
  ],
  paralyzed: [
    '- Handlungsunfähig, kann sich weder bewegen noch sprechen.\n- Rettungswürfe auf Stärke und Geschicklichkeit misslingen.\n- Angriffe gegen das Ziel mit Vorteil; Treffer aus höchstens 1,5 m sind kritisch.',
    '- Incapacitated, can neither move nor speak.\n- Strength and Dexterity saves fail.\n- Attacks against it have advantage; hits from within 5 ft are critical.',
  ],
  grappled: [
    '- Bewegungsrate 0.\n- Endet, wenn der Packende handlungsunfähig wird oder etwas die beiden trennt.\n- Befreien: Aktion, Athletik oder Akrobatik gegen Athletik des Packenden.',
    '- Speed 0.\n- Ends when the grappler is incapacitated or something pulls the two apart.\n- Escape: action, Athletics or Acrobatics against the grappler’s Athletics.',
  ],
  hidden: [
    '- Ungesehen und ungehört: eigener Angriff mit Vorteil, Angriffe gegen das Ziel mit Nachteil.\n- Ein Angriff verrät das Versteck, egal ob er trifft.',
    '- Unseen and unheard: its own attack has advantage, attacks against it have disadvantage.\n- Attacking gives the position away, hit or miss.',
  ],
  flying: [
    'In der Luft. Stürzt ab, wenn die Figur umgeworfen wird oder ihre Bewegungsrate auf 0 fällt, außer sie schwebt oder Magie hält sie. Sturz: 1W6 je 3 m, höchstens 20W6.',
    'Airborne. Falls when knocked prone or when its speed drops to 0, unless it hovers or is held up by magic. Falling: 1d6 per 10 ft, at most 20d6.',
  ],
  turned: [
    '- Flieht so weit wie möglich und nähert sich nicht freiwillig auf weniger als 9 m.\n- Keine Reaktionen; als Aktion nur Spurt oder Befreien, sonst Ausweichen.\n- Endet nach 1 Minute oder sobald das Ziel Schaden nimmt.',
    '- Flees as far as it can and does not willingly come within 30 ft.\n- No reactions; its only actions are Dash or breaking free, otherwise Dodge.\n- Ends after 1 minute or as soon as the target takes damage.',
  ],
  dying: [
    'Kein Zustand aus dem SRD: Bei 0 TP würfelt die Figur Todesrettungswürfe, drei Erfolge oder drei Misserfolge entscheiden.',
    'Not an SRD condition: at 0 HP the character rolls death saves; three successes or three failures decide.',
  ],
};

const entries: readonly RuleSource[] = [
  {
    key: 'dc',
    group: 'checks',
    title: ['Schwierigkeitsgrade', 'Difficulty classes'],
    text: [
      '| Aufgabe | SG |\n| --- | --- |\n| Sehr leicht | 5 |\n| Leicht | 10 |\n| Mittel | 15 |\n| Schwer | 20 |\n| Sehr schwer | 25 |\n| Fast unmöglich | 30 |\n\nNur würfeln lassen, wenn Scheitern möglich und spannend ist.',
      '| Task | DC |\n| --- | --- |\n| Very easy | 5 |\n| Easy | 10 |\n| Medium | 15 |\n| Hard | 20 |\n| Very hard | 25 |\n| Nearly impossible | 30 |\n\nOnly ask for a roll when failure is possible and interesting.',
    ],
  },
  {
    key: 'advantage',
    group: 'checks',
    title: ['Vorteil und Nachteil', 'Advantage and disadvantage'],
    text: [
      '- Vorteil: 2W20, der höhere zählt. Nachteil: der niedrigere.\n- Mehrere Quellen zählen nur einmal.\n- Kommt beides zusammen, hebt es sich auf, egal wie viele Quellen es gibt.',
      '- Advantage: 2d20, keep the higher. Disadvantage: keep the lower.\n- Several sources count only once.\n- If both apply they cancel out, no matter how many sources there are.',
    ],
  },
  {
    key: 'passive',
    group: 'checks',
    title: ['Passive Werte und Gruppenproben', 'Passive scores and group checks'],
    text: [
      '- Passiver Wert: 10 + alle Modifikatoren der Probe; Vorteil +5, Nachteil −5.\n- Gruppenprobe: gelingt, wenn mindestens die Hälfte der Gruppe es schafft.\n- Vergleichende Probe: höheres Ergebnis gewinnt, bei Gleichstand bleibt alles, wie es war.',
      '- Passive score: 10 + all modifiers of the check; advantage +5, disadvantage −5.\n- Group check: succeeds if at least half the group does.\n- Contest: the higher total wins, on a tie nothing changes.',
    ],
  },
  {
    key: 'exhaustion',
    group: 'conditions',
    title: ['Erschöpfung', 'Exhaustion'],
    text: [
      '| Stufe | Wirkung (dazu alle niedrigeren) |\n| --- | --- |\n| 1 | Nachteil auf Attributswürfe |\n| 2 | Bewegungsrate halbiert |\n| 3 | Nachteil auf Angriffe und Rettungswürfe |\n| 4 | TP-Maximum halbiert |\n| 5 | Bewegungsrate 0 |\n| 6 | Tod |\n\nEine lange Rast mit Essen und Trinken senkt sie um eine Stufe.',
      '| Level | Effect (plus all lower ones) |\n| --- | --- |\n| 1 | Disadvantage on ability checks |\n| 2 | Speed halved |\n| 3 | Disadvantage on attacks and saves |\n| 4 | Hit point maximum halved |\n| 5 | Speed 0 |\n| 6 | Death |\n\nA long rest with food and drink removes one level.',
    ],
  },
  {
    key: 'incapacitated',
    group: 'conditions',
    title: ['Handlungsunfähig', 'Incapacitated'],
    text: [
      'Keine Aktionen und keine Reaktionen. Konzentration endet. Teil von betäubt, bewusstlos und gelähmt.',
      'No actions and no reactions. Concentration ends. Part of stunned, unconscious and paralyzed.',
    ],
  },
  {
    key: 'turn',
    group: 'actions',
    title: ['Dein Zug', 'Your turn'],
    text: [
      '- Bewegung bis zur Bewegungsrate, auch aufgeteilt vor und nach der Aktion.\n- Eine Aktion.\n- Eine Bonusaktion, wenn ein Merkmal oder Zauber eine erlaubt.\n- Eine Reaktion je Runde, zurück zu Beginn des eigenen Zugs.\n- Ein Gegenstand nebenbei: Tür öffnen, Waffe ziehen.',
      '- Move up to your speed, split before and after the action if you like.\n- One action.\n- One bonus action, if a feature or spell grants one.\n- One reaction per round, regained at the start of your turn.\n- One object along the way: open a door, draw a weapon.',
    ],
  },
  {
    key: 'actions',
    group: 'actions',
    title: ['Aktionen im Kampf', 'Actions in combat'],
    text: [
      '- **Angriff:** ein Nahkampf- oder Fernkampfangriff, mit Zusätzlichem Angriff mehr.\n- **Zauber wirken:** Zeitaufwand des Zaubers beachten.\n- **Spurt:** zusätzliche Bewegung in Höhe der Bewegungsrate.\n- **Rückzug:** keine Gelegenheitsangriffe bis Zugende.\n- **Ausweichen:** Angriffe sichtbarer Gegner gegen dich mit Nachteil, Geschicklichkeits-Rettungen mit Vorteil.\n- **Helfen:** nächste Probe oder nächster Angriff eines Verbündeten mit Vorteil (Angriff: Ziel höchstens 1,5 m von dir).\n- **Verstecken:** Heimlichkeit gegen passive Wahrnehmung.\n- **Bereithalten:** Auslöser nennen, dann per Reaktion handeln.\n- **Suchen:** Wahrnehmung oder Nachforschungen.\n- **Gegenstand benutzen:** wenn er eine ganze Aktion braucht.',
      '- **Attack:** one melee or ranged attack, more with Extra Attack.\n- **Cast a spell:** mind the casting time.\n- **Dash:** extra movement equal to your speed.\n- **Disengage:** no opportunity attacks until the end of the turn.\n- **Dodge:** attacks against you by enemies you can see have disadvantage, Dexterity saves have advantage.\n- **Help:** an ally’s next check or attack has advantage (attack: target within 5 ft of you).\n- **Hide:** Stealth against passive Perception.\n- **Ready:** name a trigger, then act with your reaction.\n- **Search:** Perception or Investigation.\n- **Use an object:** when it needs a full action.',
    ],
  },
  {
    key: 'opportunity',
    group: 'actions',
    title: ['Gelegenheitsangriff', 'Opportunity attack'],
    text: [
      'Verlässt ein sichtbarer Feind aus eigener Kraft deine Reichweite, darfst du ihn per Reaktion einmal im Nahkampf angreifen. Nicht bei Rückzug, Teleport oder wenn er gestoßen wird.',
      'When an enemy you can see leaves your reach by its own movement, you may use your reaction for one melee attack. Not on Disengage, teleporting or being pushed.',
    ],
  },
  {
    key: 'grapple',
    group: 'actions',
    title: ['Packen und Stoßen', 'Grapple and shove'],
    text: [
      '- Ersetzt einen Angriff der Angriffsaktion; das Ziel ist höchstens eine Kategorie größer.\n- Eigene Athletik gegen Athletik oder Akrobatik des Ziels.\n- **Packen:** Ziel ist gepackt; Mitschleifen mit halber Bewegungsrate.\n- **Stoßen:** Ziel liegt oder rutscht 1,5 m weg.',
      '- Replaces one attack of the Attack action; the target is at most one size larger.\n- Your Athletics against the target’s Athletics or Acrobatics.\n- **Grapple:** the target is grappled; dragging it halves your speed.\n- **Shove:** the target is knocked prone or pushed 5 ft.',
    ],
  },
  {
    key: 'cover',
    group: 'combat',
    title: ['Deckung', 'Cover'],
    text: [
      '| Deckung | Wirkung |\n| --- | --- |\n| Halb (niedrige Mauer, Kreatur) | +2 RK und GE-Rettungen |\n| Drei Viertel (Schießscharte) | +5 RK und GE-Rettungen |\n| Voll | nicht direkt anvisierbar |\n\nNur die beste Deckung zählt.',
      '| Cover | Effect |\n| --- | --- |\n| Half (low wall, creature) | +2 AC and DEX saves |\n| Three-quarters (arrow slit) | +5 AC and DEX saves |\n| Total | cannot be targeted directly |\n\nOnly the best cover counts.',
    ],
  },
  {
    key: 'crit',
    group: 'combat',
    title: ['Treffer, Krit und Reichweite', 'Hits, crits and range'],
    text: [
      '- Natürliche 20 trifft immer und verdoppelt die Schadenswürfel, natürliche 1 verfehlt immer.\n- Fernkampf auf große Reichweite oder mit einem Feind direkt daneben: Nachteil.\n- Resistenz halbiert, Verwundbarkeit verdoppelt Schaden, beides nach allen anderen Änderungen.',
      '- A natural 20 always hits and doubles the damage dice, a natural 1 always misses.\n- Ranged attacks at long range or with an enemy right next to you: disadvantage.\n- Resistance halves and vulnerability doubles damage, after all other changes.',
    ],
  },
  {
    key: 'dying',
    group: 'combat',
    title: ['Sterben und Todesrettung', 'Dying and death saves'],
    text: [
      '- Bei 0 TP bewusstlos; zu Beginn jedes Zugs W20: ab 10 Erfolg, sonst Fehlschlag.\n- Drei Erfolge: stabil. Drei Fehlschläge: tot.\n- Natürliche 20: 1 TP und wach. Natürliche 1: zwei Fehlschläge.\n- Schaden bei 0 TP: ein Fehlschlag, kritisch zwei.\n- Stabilisieren: Aktion, Heilkunde SG 10.',
      '- Unconscious at 0 HP; d20 at the start of each turn: 10 or more succeeds, otherwise it fails.\n- Three successes: stable. Three failures: dead.\n- Natural 20: 1 HP and awake. Natural 1: two failures.\n- Damage at 0 HP: one failure, two on a crit.\n- Stabilize: action, Medicine DC 10.',
    ],
  },
  {
    key: 'rest',
    group: 'combat',
    title: ['Rasten', 'Resting'],
    text: [
      '- **Kurze Rast** (mindestens 1 Stunde): Trefferwürfel ausgeben, je Würfel + Konstitution heilen.\n- **Lange Rast** (mindestens 8 Stunden, einmal in 24 Stunden): alle TP, Zauberplätze und die Hälfte der Trefferwürfel zurück.',
      '- **Short rest** (at least 1 hour): spend hit dice, each heals its roll + Constitution.\n- **Long rest** (at least 8 hours, once per 24 hours): regain all HP, spell slots and half your hit dice.',
    ],
  },
  {
    key: 'light',
    group: 'combat',
    title: ['Licht und Sicht', 'Light and vision'],
    text: [
      '- **Dämmerlicht** und leichter Nebel: Nachteil auf Wahrnehmung mit den Augen.\n- **Dunkelheit** und dichter Nebel: wie blind.\n- **Dunkelsicht:** in Reichweite gilt Dunkelheit als Dämmerlicht und Dämmerlicht als hell.\n- Fackel: 6 m hell, weitere 6 m dämmrig, 1 Stunde.',
      '- **Dim light** and light fog: disadvantage on Perception that relies on sight.\n- **Darkness** and heavy fog: as if blinded.\n- **Darkvision:** within range darkness counts as dim light and dim light as bright.\n- Torch: 20 ft bright, another 20 ft dim, 1 hour.',
    ],
  },
  {
    key: 'hazards',
    group: 'combat',
    title: ['Stürzen, Springen, Ersticken', 'Falling, jumping, suffocating'],
    text: [
      '- **Sturz:** 1W6 Wuchtschaden je 3 m, höchstens 20W6, danach liegend.\n- **Weitsprung:** mit Anlauf Stärkewert × 30 cm, aus dem Stand die Hälfte.\n- **Hochsprung:** mit Anlauf (3 + Stärkemodifikator) × 30 cm, aus dem Stand die Hälfte.\n- **Luft anhalten:** 1 + Konstitutionsmodifikator Minuten (mindestens 30 Sekunden), danach so viele Runden wie der Modifikator (mindestens 1), dann 0 TP.',
      '- **Falling:** 1d6 bludgeoning per 10 ft, at most 20d6, then prone.\n- **Long jump:** Strength score in feet with a run-up, half from standing.\n- **High jump:** 3 + Strength modifier in feet with a run-up, half from standing.\n- **Holding breath:** 1 + Constitution modifier minutes (at least 30 seconds), then as many rounds as the modifier (at least 1), then 0 HP.',
    ],
  },
  {
    key: 'improvised',
    group: 'checks',
    gm: true,
    title: ['Schaden für Fallen und Gefahren', 'Trap and hazard damage'],
    text: [
      '| Stufe | Rückschlag | Gefährlich | Tödlich |\n| --- | --- | --- | --- |\n| 1–4 | 1W10 | 2W10 | 4W10 |\n| 5–10 | 2W10 | 4W10 | 10W10 |\n| 11–16 | 4W10 | 10W10 | 18W10 |\n| 17–20 | 10W10 | 18W10 | 24W10 |\n\n| Gefahr | Rettungs-SG | Angriff |\n| --- | --- | --- |\n| Rückschlag | 10–11 | +3 bis +5 |\n| Gefährlich | 12–15 | +6 bis +8 |\n| Tödlich | 16–20 | +9 bis +12 |',
      '| Level | Setback | Dangerous | Deadly |\n| --- | --- | --- | --- |\n| 1–4 | 1d10 | 2d10 | 4d10 |\n| 5–10 | 2d10 | 4d10 | 10d10 |\n| 11–16 | 4d10 | 10d10 | 18d10 |\n| 17–20 | 10d10 | 18d10 | 24d10 |\n\n| Danger | Save DC | Attack |\n| --- | --- | --- |\n| Setback | 10–11 | +3 to +5 |\n| Dangerous | 12–15 | +6 to +8 |\n| Deadly | 16–20 | +9 to +12 |',
    ],
  },
  {
    key: 'objects',
    group: 'checks',
    gm: true,
    title: ['Gegenstände zerstören', 'Breaking objects'],
    text: [
      '| Material | RK |\n| --- | --- |\n| Stoff, Papier, Seil | 11 |\n| Glas, Eis, Kristall | 13 |\n| Holz, Knochen | 15 |\n| Stein | 17 |\n| Eisen, Stahl | 19 |\n| Mithril | 21 |\n| Adamant | 23 |\n\n| Größe | Zerbrechlich | Robust |\n| --- | --- | --- |\n| Winzig (Schloss) | 2 (1W4) | 5 (2W4) |\n| Klein (Truhe) | 3 (1W6) | 10 (3W6) |\n| Mittel (Fass) | 4 (1W8) | 18 (4W8) |\n| Groß (Wagen) | 5 (1W10) | 27 (5W10) |\n\nImmun gegen Gift- und psychischen Schaden.',
      '| Material | AC |\n| --- | --- |\n| Cloth, paper, rope | 11 |\n| Glass, ice, crystal | 13 |\n| Wood, bone | 15 |\n| Stone | 17 |\n| Iron, steel | 19 |\n| Mithral | 21 |\n| Adamantine | 23 |\n\n| Size | Fragile | Resilient |\n| --- | --- | --- |\n| Tiny (lock) | 2 (1d4) | 5 (2d4) |\n| Small (chest) | 3 (1d6) | 10 (3d6) |\n| Medium (barrel) | 4 (1d8) | 18 (4d8) |\n| Large (cart) | 5 (1d10) | 27 (5d10) |\n\nImmune to poison and psychic damage.',
    ],
  },
  {
    key: 'travel',
    group: 'checks',
    gm: true,
    title: ['Reisetempo', 'Travel pace'],
    text: [
      '| Tempo | Je Stunde | Je Tag | Folge |\n| --- | --- | --- | --- |\n| Schnell | 6 km | 45 km | −5 passive Wahrnehmung |\n| Normal | 4,5 km | 36 km | keine |\n| Langsam | 3 km | 27 km | Schleichen möglich |\n\nSchwieriges Gelände halbiert. Mehr als 8 Stunden: je Stunde Konstitutionsrettung SG 10 + 1 je weitere Stunde, sonst eine Stufe Erschöpfung.',
      '| Pace | Per hour | Per day | Effect |\n| --- | --- | --- | --- |\n| Fast | 4 miles | 30 miles | −5 passive Perception |\n| Normal | 3 miles | 24 miles | none |\n| Slow | 2 miles | 18 miles | can use Stealth |\n\nDifficult terrain halves this. Beyond 8 hours: Constitution save each hour, DC 10 + 1 per extra hour, or one level of exhaustion.',
    ],
  },
];

export const DND5E: RuleBook = { entries, conditions };
