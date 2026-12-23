/**
 * Eigene Shadowdark-Zauber ab Stufe 2 (inoffiziell). Alles selbst geschrieben ([de, en]); aus dem
 * Regelwerk stammt nur die Mechanik (Stufe, Zauberprobe, Entfernungen). Den SG ergänzt das Kompendium.
 */

type Bi = readonly [string, string];

export interface SdSpellText {
  key: string;
  name: Bi;
  tier: number;
  /** Klasse, Reichweite, Dauer. */
  meta: Bi;
  roll?: string;
  text: Bi;
}

export const SD_HIGHER_SPELLS: readonly SdSpellText[] = [
  {
    key: 'acid-jet',
    name: ['Ätzstrahl', 'Acid jet'],
    tier: 2,
    meta: ['Magier · fern', 'Wizard · far'],
    roll: '2d6',
    text: [
      'Ein grüner Strahl trifft automatisch: 2W6. Ein Schloss oder dünnes Metall löst sich dabei auf.',
      'A green jet hits automatically: 2d6. A lock or thin metal dissolves along with it.',
    ],
  },
  {
    key: 'mirror-step',
    name: ['Spiegelschritt', 'Mirror step'],
    tier: 2,
    meta: ['Magier · selbst · sofort', 'Wizard · self · instant'],
    text: [
      'Du trittst durch dein Spiegelbild und stehst an einer freien Stelle, die du im nahen Bereich siehst.',
      'You step through your reflection and stand on a free spot you can see nearby.',
    ],
  },
  {
    key: 'gloom-cloak',
    name: ['Zwielichtmantel', 'Gloom cloak'],
    tier: 2,
    meta: ['Magier · Berührung · Konzentration', 'Wizard · touch · focus'],
    text: [
      'Das Ziel verschwimmt mit seiner Umgebung und ist nicht zu sehen, bis es angreift oder zaubert.',
      'The target blends into its surroundings and cannot be seen until it attacks or casts.',
    ],
  },
  {
    key: 'clutching-roots',
    name: ['Klammerwurzeln', 'Clutching roots'],
    tier: 2,
    meta: ['Magier, Priester · nah, Fläche · Konzentration', 'Wizard, priest · near, area · focus'],
    text: [
      'Wurzeln brechen aus dem Boden. Wer in der Fläche steht, schafft eine ST-Probe SG 12 oder kommt nicht vom Fleck; jede Runde neu.',
      'Roots burst from the ground. Anyone in the area makes a DC 12 STR check or cannot move; again every round.',
    ],
  },
  {
    key: 'hushed-bell',
    name: ['Stumme Glocke', 'Hushed bell'],
    tier: 2,
    meta: ['Magier, Priester · fern, Fläche · Konzentration', 'Wizard, priest · far, area · focus'],
    text: [
      'Im nahen Umkreis eines Punkts ist kein Laut zu hören. Zaubern geht dort nicht.',
      'No sound can be heard around one point. Spells cannot be cast there.',
    ],
  },
  {
    key: 'clear-blood',
    name: ['Klares Blut', 'Clear blood'],
    tier: 2,
    meta: ['Priester · Berührung · sofort', 'Priest · touch · instant'],
    roll: '1d6',
    text: [
      'Ein Gift oder eine Krankheit verlässt den Körper, dazu heilt das Ziel 1W6 TP.',
      'One poison or disease leaves the body, and the target heals 1d6 HP.',
    ],
  },
  {
    key: 'forebears-arm',
    name: ['Arm der Ahnen', 'Forebears’ arm'],
    tier: 2,
    meta: ['Priester · Berührung · 5 Runden', 'Priest · touch · 5 rounds'],
    text: [
      'Eine Waffe schimmert golden: +2 auf Schaden, und sie gilt als magisch.',
      'A weapon glows golden: +2 damage, and it counts as magical.',
    ],
  },
  {
    key: 'storm-lance',
    name: ['Sturmlanze', 'Storm lance'],
    tier: 3,
    meta: ['Magier · fern, Linie', 'Wizard · far, line'],
    roll: '4d6',
    text: [
      'Ein Blitz fährt in gerader Linie durch alles: GE-Probe SG 13 oder 4W6.',
      'Lightning tears through everything in a straight line: DC 13 DEX check or 4d6.',
    ],
  },
  {
    key: 'bat-wings',
    name: ['Fledermausschwingen', 'Bat wings'],
    tier: 3,
    meta: ['Magier · selbst · Konzentration', 'Wizard · self · focus'],
    text: [
      'Dir wachsen Schwingen. Du fliegst je Zug bis zu einer nahen Stelle und kannst schweben.',
      'You grow wings. Each turn you fly to a spot nearby, and you can hover.',
    ],
  },
  {
    key: 'unravel',
    name: ['Zauber auftrennen', 'Unravel magic'],
    tier: 3,
    meta: ['Magier, Priester · fern · sofort', 'Wizard, priest · far · instant'],
    text: [
      'Eine magische Wirkung bis Stufe 3 endet. Bei stärkeren entscheidet die SL, ob sie flackert.',
      'One magical effect up to tier 3 ends. The GM decides whether stronger ones flicker.',
    ],
  },
  {
    key: 'warm-river',
    name: ['Warmer Strom', 'Warm river'],
    tier: 3,
    meta: ['Priester · nah', 'Priest · near'],
    roll: '3d6',
    text: [
      'Wärme fließt in eine Wunde, die du siehst: heilt 3W6 TP.',
      'Warmth flows into a wound you can see: heals 3d6 HP.',
    ],
  },
  {
    key: 'last-breath',
    name: ['Letzter Atemzug', 'Last breath'],
    tier: 3,
    meta: ['Magier, Priester · Berührung', 'Wizard, priest · touch'],
    text: [
      'Ein Toter antwortet auf drei Fragen, knapp und nur mit dem, was er zu Lebzeiten wusste.',
      'A dead body answers three questions, briefly and only with what it knew in life.',
    ],
  },
  {
    key: 'sunburst',
    name: ['Morgenglanz', 'Dawnflare'],
    tier: 3,
    meta: ['Priester · nah, Fläche', 'Priest · near, area'],
    roll: '3d6',
    text: [
      'Gleißendes Licht verbrennt Untote und Dämonen im nahen Bereich: KO-Probe SG 13 oder 3W6. Alle anderen blinzeln nur.',
      'Blazing light burns undead and demons nearby: DC 13 CON check or 3d6. Everyone else merely blinks.',
    ],
  },
  {
    key: 'winter-breath',
    name: ['Winterhauch', 'Winter breath'],
    tier: 4,
    meta: ['Magier · nah, Kegel', 'Wizard · near, cone'],
    roll: '5d6',
    text: [
      'Eisiger Atem füllt einen Kegel: KO-Probe SG 14 oder 5W6. Wasser darin gefriert.',
      'Icy breath fills a cone: DC 14 CON check or 5d6. Water within it freezes.',
    ],
  },
  {
    key: 'rock-bar',
    name: ['Felsriegel', 'Rock bar'],
    tier: 4,
    meta: ['Magier · nah · 10 Runden', 'Wizard · near · 10 rounds'],
    text: [
      'Eine mannshohe, bis zu 9 m lange Felswand schiebt sich aus dem Boden und versperrt Weg und Sicht.',
      'A wall of rock as tall as a person and up to 30 ft long rises from the ground and blocks path and sight.',
    ],
  },
  {
    key: 'wandering-eye',
    name: ['Wanderndes Auge', 'Wandering eye'],
    tier: 4,
    meta: ['Magier · Konzentration', 'Wizard · focus'],
    text: [
      'Ein unsichtbares Auge schwebt voraus. Du siehst durch es, solange du dich konzentrierst; Türen halten es auf.',
      'An unseen eye floats ahead. You see through it while you focus; doors stop it.',
    ],
  },
  {
    key: 'verdict',
    name: ['Urteilsspruch', 'Verdict'],
    tier: 4,
    meta: ['Priester · fern', 'Priest · far'],
    roll: '5d6',
    text: [
      'Eine Säule aus Licht trifft einen Gegner automatisch: 5W6. Untote und Dämonen können danach eine Runde nicht handeln.',
      'A pillar of light hits one enemy automatically: 5d6. Undead and demons then lose their next action.',
    ],
  },
  {
    key: 'life-thread',
    name: ['Lebensfaden', 'Life thread'],
    tier: 4,
    meta: ['Priester · Berührung · bis zur Rast', 'Priest · touch · until rest'],
    text: [
      'Fällt das Ziel das nächste Mal auf 0 TP, bleibt es stattdessen mit 1 TP stehen. Danach reißt der Faden.',
      'The next time the target drops to 0 HP it stays up with 1 HP instead. Then the thread snaps.',
    ],
  },
  {
    key: 'falling-star',
    name: ['Sternensturz', 'Falling star'],
    tier: 5,
    meta: ['Magier · fern, Fläche', 'Wizard · far, area'],
    roll: '8d6',
    text: [
      'Ein glühender Brocken schlägt ein. Alle im nahen Umkreis: GE-Probe SG 15 oder 8W6, sonst die Hälfte.',
      'A glowing rock strikes. Everyone near the impact: DC 15 DEX check or 8d6, otherwise half.',
    ],
  },
  {
    key: 'world-door',
    name: ['Weltentür', 'World door'],
    tier: 5,
    meta: ['Magier · nah · 3 Runden', 'Wizard · near · 3 rounds'],
    text: [
      'Eine Tür öffnet sich an einen Ort, an dem du schon warst. Wer hindurchgeht, ist dort.',
      'A door opens to a place you have been before. Whoever walks through is there.',
    ],
  },
  {
    key: 'stolen-moment',
    name: ['Gestohlener Augenblick', 'Stolen moment'],
    tier: 5,
    meta: ['Magier · selbst · sofort', 'Wizard · self · instant'],
    text: [
      'Für alle anderen steht die Welt still: Du hast sofort zwei weitere Züge. Wen du dabei angreifst, der erwacht.',
      'The world stops for everyone else: you take two more turns at once. Anyone you attack wakes up.',
    ],
  },
  {
    key: 'called-home',
    name: ['Heimruf der Seele', 'Soul called home'],
    tier: 5,
    meta: ['Priester · Berührung · 1 Stunde', 'Priest · touch · 1 hour'],
    text: [
      'Wer höchstens einen Tag tot ist, kehrt mit 1 TP zurück, sofern die Seele will.',
      'Someone dead for no more than a day returns with 1 HP, if the soul is willing.',
    ],
  },
  {
    key: 'golden-rain',
    name: ['Goldener Regen', 'Golden rain'],
    tier: 5,
    meta: ['Priester · nah, Fläche', 'Priest · near, area'],
    roll: '4d8',
    text: [
      'Alle Verbündeten im nahen Bereich heilen 4W8 TP; einmal würfeln, für alle gleich.',
      'All allies nearby heal 4d8 HP; roll once for everyone.',
    ],
  },
];
