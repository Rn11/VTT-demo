import type { Portrait } from './compendium';

/**
 * Eingebaute Mörk-Borg-Inhalte (inoffiziell). Kreaturen, Gegenstände und Kräfte sind selbst
 * ausgedacht und geschrieben ([de, en]); aus dem Regelwerk stammt nur die Mechanik (Würfelgrößen,
 * Rüstungsstufen, Moral, DR).
 */

type Bi = readonly [string, string];

export interface MbCreatureIn {
  key: string;
  name: Bi;
  type: Bi;
  text: Bi;
  notes: Bi;
  portrait: Portrait;
  size?: number;
  hp: number;
  /** Fehlt = kennt keine Furcht. */
  morale?: number;
  tier?: number;
  /** Abweichende DR, um zu treffen bzw. abzuwehren. */
  attackDr?: number;
  defenseDr?: number;
  attacks: readonly { name: Bi; damage: string; text: Bi }[];
}

const HUMAN: Bi = ['Mensch', 'Human'];
const UNDEAD: Bi = ['Untot', 'Undead'];
const BEAST: Bi = ['Tier', 'Beast'];
const HORROR: Bi = ['Ungeheuer', 'Horror'];

export const MB_CREATURES: readonly MbCreatureIn[] = [
  {
    key: 'corpse-robber',
    name: ['Leichenfledderer', 'Corpse robber'],
    type: HUMAN,
    text: [
      'Hungrig, feige und selten allein. Nimmt auch, was noch atmet.',
      'Hungry, craven and rarely alone. Takes from those still breathing, too.',
    ],
    notes: [
      'Trägt 1W6 × 5 Silber und einen fremden Ring.',
      'Carries 1d6 × 5 silver and somebody else’s ring.',
    ],
    portrait: 'npc',
    hp: 5,
    morale: 6,
    attacks: [
      { name: ['Schartiges Messer', 'Notched knife'], damage: '1d4', text: ['1W4.', '1d4.'] },
    ],
  },
  {
    key: 'ash-penitent',
    name: ['Aschebüßer', 'Ash penitent'],
    type: HUMAN,
    text: [
      'Predigt das Ende und hilft gern nach. Die Haut ist grau von Asche und Narben.',
      'Preaches the end and gladly helps it along. Skin grey with ash and scars.',
    ],
    notes: [
      'Wer ihn tötet, hört die Predigt bis zum nächsten Morgen im Kopf.',
      'Whoever kills one hears the sermon in their head until next morning.',
    ],
    portrait: 'npc',
    hp: 7,
    morale: 10,
    attacks: [{ name: ['Dornengeißel', 'Thorn scourge'], damage: '1d6', text: ['1W6.', '1d6.'] }],
  },
  {
    key: 'toll-knight',
    name: ['Zollritter', 'Toll knight'],
    type: HUMAN,
    text: [
      'Bewacht eine Brücke, die längst eingestürzt ist, und verlangt trotzdem Wegegeld.',
      'Guards a bridge that collapsed long ago and still demands the toll.',
    ],
    notes: [
      'Rüstung −W6. Lässt sich bestechen: 40 Silber.',
      'Armor −d6. Can be bribed: 40 silver.',
    ],
    portrait: 'hero',
    hp: 12,
    morale: 8,
    tier: 3,
    attackDr: 10,
    attacks: [{ name: ['Langaxt', 'Long axe'], damage: '1d10', text: ['1W10.', '1d10.'] }],
  },
  {
    key: 'grave-thrall',
    name: ['Grabknecht', 'Grave thrall'],
    type: UNDEAD,
    text: [
      'Ein Toter, der weitergräbt, weil ihm niemand das Aufhören befohlen hat.',
      'A dead man who keeps digging because nobody told him to stop.',
    ],
    notes: ['Langsam. Kennt keine Furcht.', 'Slow. Knows no fear.'],
    portrait: 'zombie',
    hp: 9,
    defenseDr: 10,
    attacks: [{ name: ['Spaten', 'Spade'], damage: '1d6', text: ['1W6.', '1d6.'] }],
  },
  {
    key: 'bone-choir',
    name: ['Knochenchor', 'Bone choir'],
    type: UNDEAD,
    text: [
      'Ein Dutzend Schädel auf einem Gerippe. Sie singen mehrstimmig und falsch.',
      'A dozen skulls on one skeleton. They sing in harmony, and out of tune.',
    ],
    notes: [
      'Gesang: Wer ihn zum ersten Mal hört, schafft Präsenz DR 12 oder verliert den nächsten Zug.',
      'Song: whoever hears it first tests Presence DR 12 or loses their next turn.',
    ],
    portrait: 'skeleton',
    hp: 16,
    tier: 1,
    attacks: [{ name: ['Viele Kiefer', 'Many jaws'], damage: '1d8', text: ['1W8.', '1d8.'] }],
  },
  {
    key: 'plague-dog',
    name: ['Seuchenhund', 'Plague dog'],
    type: BEAST,
    text: [
      'Fell in Büscheln, Schaum am Maul, treu nur dem Hunger.',
      'Fur in tufts, foam at the mouth, loyal to hunger alone.',
    ],
    notes: [
      'Biss: Zähigkeit DR 10, sonst ist die Wunde entzündet.',
      'Bite: Toughness DR 10 or the wound is infected.',
    ],
    portrait: 'beast',
    hp: 6,
    morale: 7,
    defenseDr: 14,
    attacks: [
      { name: ['Biss', 'Bite'], damage: '1d6', text: ['1W6, Entzündung.', '1d6, infection.'] },
    ],
  },
  {
    key: 'crow-swarm',
    name: ['Galgenkrähen', 'Gallows crows'],
    type: BEAST,
    text: [
      'Ein Schwarm, der sprechen gelernt hat, aber nur letzte Worte kennt.',
      'A swarm that learned to speak but only knows last words.',
    ],
    notes: [
      'Schwer zu treffen (DR 14). Feuer vertreibt den Schwarm sofort.',
      'Hard to hit (DR 14). Fire drives the swarm off at once.',
    ],
    portrait: 'beast',
    hp: 8,
    morale: 6,
    attackDr: 14,
    attacks: [{ name: ['Schnäbel', 'Beaks'], damage: '1d4', text: ['1W4.', '1d4.'] }],
  },
  {
    key: 'bog-mother',
    name: ['Moormutter', 'Bog mother'],
    type: HORROR,
    text: [
      'Sie hält jeden, der versinkt, für ihr Kind, und lässt keines wieder gehen.',
      'She takes everyone who sinks for her child and lets none of them go.',
    ],
    notes: [
      'Umarmung: Wer getroffen ist, kommt nur mit Stärke DR 14 frei und nimmt sonst jede Runde 1W4 Schaden.',
      'Embrace: anyone hit only breaks free with Strength DR 14 and otherwise takes 1d4 damage each round.',
    ],
    portrait: 'horror',
    size: 2,
    hp: 24,
    morale: 9,
    tier: 1,
    attacks: [
      {
        name: ['Schlammarme', 'Arms of mud'],
        damage: '1d8',
        text: ['1W8, hält fest.', '1d8, holds on.'],
      },
    ],
  },
  {
    key: 'candle-eater',
    name: ['Kerzenfresser', 'Candle eater'],
    type: HORROR,
    text: [
      'Bleich, augenlos, mit warmem Atem. Es kommt immer dann, wenn das Licht flackert.',
      'Pale, eyeless, with warm breath. It always comes when the light flickers.',
    ],
    notes: [
      'Löscht mit einem Treffer eine Flamme in der Nähe. In völliger Dunkelheit: Abwehr DR 16.',
      'A hit snuffs out one flame nearby. In total darkness: defence DR 16.',
    ],
    portrait: 'horror',
    hp: 11,
    morale: 8,
    attacks: [{ name: ['Lange Finger', 'Long fingers'], damage: '1d6', text: ['1W6.', '1d6.'] }],
  },
  {
    key: 'tallow-golem',
    name: ['Talggolem', 'Tallow golem'],
    type: HORROR,
    text: [
      'Aus Kerzenresten eines ganzen Klosters geknetet. In seinem Bauch brennt noch ein Docht.',
      'Kneaded from the candle ends of an entire abbey. A wick still burns in its belly.',
    ],
    notes: [
      'Klingen bleiben stecken: Natürliche 1 im Nahkampf, und die Waffe sitzt fest. Feuer macht doppelten Schaden.',
      'Blades get stuck: on a natural 1 in melee the weapon stays in it. Fire deals double damage.',
    ],
    portrait: 'ooze',
    size: 2,
    hp: 20,
    tier: 2,
    defenseDr: 10,
    attacks: [{ name: ['Heiße Faust', 'Hot fist'], damage: '1d10', text: ['1W10.', '1d10.'] }],
  },
  {
    key: 'hanged-judge',
    name: ['Gehenkter Richter', 'Hanged judge'],
    type: UNDEAD,
    text: [
      'Das eigene Urteil hat ihn nicht gehalten. Den Strick trägt er als Amtskette.',
      'His own sentence did not hold him. He wears the noose as a chain of office.',
    ],
    notes: [
      'Urteil: Einmal je Kampf nennt er eine Schuld. Wer sie leugnet, nimmt 1W6 Schaden ohne Rüstung.',
      'Verdict: once per fight he names a guilt. Whoever denies it takes 1d6 damage, ignoring armor.',
    ],
    portrait: 'zombie',
    hp: 18,
    morale: 11,
    tier: 1,
    attackDr: 14,
    attacks: [
      { name: ['Richtschwert', 'Executioner’s sword'], damage: '1d8', text: ['1W8.', '1d8.'] },
    ],
  },
  {
    key: 'sun-swallower',
    name: ['Sonnenschlinger', 'Sun swallower'],
    type: HORROR,
    text: [
      'Ein Wurm mit zu vielen Flügeln. Wo er ruht, wird es nie wieder richtig Tag.',
      'A worm with too many wings. Where it rests, full day never returns.',
    ],
    notes: [
      'Dunkelodem (alle 1W4 Runden): Gewandtheit DR 14 oder 2W6 Schaden, alle in der Nähe.',
      'Breath of dark (every 1d4 rounds): Agility DR 14 or 2d6 damage, everyone nearby.',
    ],
    portrait: 'dragon',
    size: 3,
    hp: 45,
    morale: 10,
    tier: 3,
    defenseDr: 14,
    attacks: [
      { name: ['Schlund', 'Maw'], damage: '2d8', text: ['2W8.', '2d8.'] },
      {
        name: ['Dunkelodem', 'Breath of dark'],
        damage: '2d6',
        text: ['Gewandtheit DR 14.', 'Agility DR 14.'],
      },
    ],
  },
];

export interface MbItemIn {
  key: string;
  name: Bi;
  meta: Bi;
  text: Bi;
  roll?: string;
  uses?: number;
}

const melee = (n: number): Bi => [`Nahkampfwaffe · W${n}`, `Melee weapon · d${n}`];
const ranged = (n: number): Bi => [`Fernkampfwaffe · W${n}`, `Ranged weapon · d${n}`];
const GEAR: Bi = ['Ausrüstung', 'Gear'];
const armor = (tier: number, die: number): Bi => [
  `Rüstung · Stufe ${tier} · −W${die}`,
  `Armor · tier ${tier} · −d${die}`,
];

/** Waffen, vom Schwächsten zum Stärksten: Der Würfel der Klasse bestimmt, wie weit man kommt. */
export const MB_WEAPONS = [
  {
    key: 'thighbone',
    name: ['Oberschenkelknochen', 'Thigh bone'],
    meta: melee(4),
    roll: '1d4',
    text: ['Von wem, weiß niemand mehr.', 'Nobody remembers whose.'],
  },
  {
    key: 'cudgel',
    name: ['Knüppel', 'Cudgel'],
    meta: melee(4),
    roll: '1d4',
    text: ['Ein Ast mit Vergangenheit.', 'A branch with a past.'],
  },
  {
    key: 'gutting-knife',
    name: ['Ausbeinmesser', 'Boning knife'],
    meta: melee(4),
    roll: '1d4',
    text: ['Passt in jeden Stiefel.', 'Fits any boot.'],
  },
  {
    key: 'sickle',
    name: ['Sichel', 'Sickle'],
    meta: melee(4),
    roll: '1d4',
    text: ['Die Ernte fällt dieses Jahr aus.', 'There will be no harvest this year.'],
  },
  {
    key: 'hatchet',
    name: ['Beil', 'Hatchet'],
    meta: melee(6),
    roll: '1d6',
    text: ['Öffnet Holz, Türen und Gespräche.', 'Opens wood, doors and conversations.'],
  },
  {
    key: 'hunting-bow',
    name: ['Jagdbogen', 'Hunting bow'],
    meta: ranged(6),
    roll: '1d6',
    text: ['Mit zwanzig krummen Pfeilen.', 'With twenty crooked arrows.'],
  },
  {
    key: 'rusty-sword',
    name: ['Rostiges Schwert', 'Rusty sword'],
    meta: melee(6),
    roll: '1d6',
    text: ['Ein fremdes Wappen am Knauf.', 'A stranger’s crest on the pommel.'],
  },
  {
    key: 'spiked-mace',
    name: ['Stachelkeule', 'Spiked mace'],
    meta: melee(8),
    roll: '1d8',
    text: ['Schwer, ehrlich, laut.', 'Heavy, honest, loud.'],
  },
  {
    key: 'crossbow',
    name: ['Armbrust', 'Crossbow'],
    meta: ranged(8),
    roll: '1d8',
    text: ['Mit zehn Bolzen. Laden dauert eine Runde.', 'With ten bolts. Takes a round to load.'],
  },
  {
    key: 'headsman-blade',
    name: ['Henkersklinge', 'Headsman’s blade'],
    meta: melee(10),
    roll: '1d10',
    text: ['Braucht beide Hände und keinen Schild.', 'Needs both hands and no shield.'],
  },
] as const satisfies readonly MbItemIn[];
export type MbWeaponKey = (typeof MB_WEAPONS)[number]['key'];

export const MB_ARMORS = [
  {
    key: 'rags',
    tier: 1,
    name: ['Lumpen und Leder', 'Rags and leather'],
    meta: armor(1, 2),
    text: ['Zieht W2 vom Schaden ab. Leise genug.', 'Takes d2 off damage. Quiet enough.'],
  },
  {
    key: 'ring-coat',
    tier: 2,
    name: ['Kettenrock', 'Ring coat'],
    meta: armor(2, 4),
    text: [
      'Zieht W4 vom Schaden ab. Abwehr und Gewandtheit werden um 2 schwerer, Kräfte versagen.',
      'Takes d4 off damage. Defence and Agility get 2 harder, powers fail.',
    ],
  },
  {
    key: 'grave-plate',
    tier: 3,
    name: ['Grabplatten', 'Grave plate'],
    meta: armor(3, 6),
    text: [
      'Zieht W6 vom Schaden ab. Abwehr um 2, Gewandtheit um 4 schwerer, Kräfte versagen.',
      'Takes d6 off damage. Defence gets 2, Agility 4 harder, powers fail.',
    ],
  },
] as const satisfies readonly (MbItemIn & { tier: number })[];

export const MB_GEAR = [
  {
    key: 'sack',
    name: ['Jutesack', 'Burlap sack'],
    meta: GEAR,
    text: ['Fasst zehn gewöhnliche Dinge.', 'Holds ten ordinary things.'],
  },
  {
    key: 'backpack',
    name: ['Rucksack', 'Backpack'],
    meta: GEAR,
    text: ['Fasst sieben Dinge und hält trocken.', 'Holds seven things and keeps them dry.'],
  },
  {
    key: 'pannier',
    name: ['Tragekiepe', 'Pannier'],
    meta: GEAR,
    text: [
      'Fasst zwölf Dinge und knarrt bei jedem Schritt.',
      'Holds twelve things and creaks at every step.',
    ],
  },
  {
    key: 'barrow',
    name: ['Schubkarre', 'Wheelbarrow'],
    meta: GEAR,
    text: ['Trägt eine Leiche oder alles andere.', 'Carries one corpse or everything else.'],
  },
  {
    key: 'donkey',
    name: ['Störrischer Esel', 'Stubborn donkey'],
    meta: GEAR,
    text: [
      'Trägt viel, wenn er will. Hört auf keinen Namen.',
      'Carries a lot if it feels like it. Answers to no name.',
    ],
  },
  {
    key: 'waterskin',
    name: ['Wasserschlauch', 'Waterskin'],
    meta: GEAR,
    text: ['Reicht vier Tage.', 'Lasts four days.'],
  },
  {
    key: 'rations',
    name: ['Trockenes Brot', 'Dry bread'],
    meta: GEAR,
    text: ['Eine Tagesration je Laib.', 'One day’s food per loaf.'],
  },
  {
    key: 'rope',
    name: ['Seil (10 m)', 'Rope (30 ft)'],
    meta: GEAR,
    text: ['Hat schon jemanden gehalten.', 'Has held somebody before.'],
  },
  {
    key: 'torch',
    name: ['Fackel', 'Torch'],
    meta: GEAR,
    text: ['Brennt eine Stunde.', 'Burns for an hour.'],
  },
  {
    key: 'lantern',
    name: ['Laterne', 'Lantern'],
    meta: GEAR,
    text: ['Mit Öl für sechs Stunden.', 'With oil for six hours.'],
  },
  {
    key: 'hooks',
    name: ['Kletterhaken', 'Climbing hooks'],
    meta: GEAR,
    text: ['Fünf Stück und ein Hammer.', 'Five of them and a hammer.'],
  },
  {
    key: 'crowbar',
    name: ['Brecheisen', 'Crowbar'],
    meta: GEAR,
    text: ['Überzeugt Kisten und Sargdeckel.', 'Persuades crates and coffin lids.'],
  },
  {
    key: 'picks',
    name: ['Dietriche', 'Lockpicks'],
    meta: GEAR,
    text: ['Aus Haarnadeln und Gräten.', 'Made of hairpins and fish bones.'],
  },
  {
    key: 'trap',
    name: ['Bärenfalle', 'Bear trap'],
    meta: GEAR,
    roll: '1d8',
    text: [
      'Präsenz DR 14 zum Entdecken, sonst 1W8 Schaden.',
      'Presence DR 14 to notice, otherwise 1d8 damage.',
    ],
  },
  {
    key: 'salve',
    name: ['Wundsalbe', 'Wound salve'],
    meta: GEAR,
    roll: '1d6',
    uses: 3,
    text: ['Heilt 1W6 TP und stoppt eine Entzündung.', 'Heals 1d6 HP and stops an infection.'],
  },
  {
    key: 'black-brew',
    name: ['Schwarzer Sud', 'Black brew'],
    meta: GEAR,
    roll: '1d6',
    uses: 2,
    text: [
      'Zähigkeit DR 12 oder 1W6 Schaden und eine Stunde blind.',
      'Toughness DR 12 or 1d6 damage and blind for an hour.',
    ],
  },
  {
    key: 'fire-oil',
    name: ['Brandöl', 'Fire oil'],
    meta: GEAR,
    roll: '1d6',
    uses: 1,
    text: [
      'Brennt eine Runde lang auf allem, 1W6 Schaden.',
      'Burns on anything for a round, 1d6 damage.',
    ],
  },
  {
    key: 'shield',
    name: ['Schild', 'Shield'],
    meta: ['Schild · −1 Schaden', 'Shield · −1 damage'],
    text: [
      'Ein Treffer lässt sich ganz abfangen, dann ist der Schild hin.',
      'Can absorb one hit completely, then the shield is gone.',
    ],
  },
  {
    key: 'chalk',
    name: ['Weihkreide', 'Hallowed chalk'],
    meta: GEAR,
    text: [
      'Tote überschreiten einen damit gezogenen Strich nur ungern.',
      'The dead are loath to cross a line drawn with it.',
    ],
  },
  {
    key: 'mirror',
    name: ['Blinder Spiegel', 'Blind mirror'],
    meta: GEAR,
    text: ['Zeigt nur, was hinter einem steht.', 'Shows only what stands behind you.'],
  },
  {
    key: 'tooth',
    name: ['Zahn eines Heiligen', 'Saint’s tooth'],
    meta: GEAR,
    text: ['Welcher Heilige, ist umstritten.', 'Which saint is disputed.'],
  },
  {
    key: 'ravens-foot',
    name: ['Rabenfuß am Band', 'Raven’s foot on a string'],
    meta: GEAR,
    text: ['Zuckt, wenn in der Nähe jemand stirbt.', 'Twitches when somebody nearby dies.'],
  },
] as const satisfies readonly MbItemIn[];
export type MbGearKey = (typeof MB_GEAR)[number]['key'];

export interface MbPowerIn {
  key: string;
  side: 'black' | 'white';
  name: Bi;
  roll?: string;
  text: Bi;
}

/** Kräfte: schwarze Rollen schaden, weiße helfen (meistens). */
export const MB_POWERS: readonly MbPowerIn[] = [
  {
    key: 'hungry-shadow',
    side: 'black',
    name: ['Hungriger Schatten', 'Hungry shadow'],
    roll: '1d8',
    text: [
      'Der Schatten eines Gegners beißt seinen Besitzer: 1W8 Schaden, Rüstung zählt nicht.',
      'An enemy’s shadow bites its owner: 1d8 damage, armor does not count.',
    ],
  },
  {
    key: 'salt-in-blood',
    side: 'black',
    name: ['Salz im Blut', 'Salt in the blood'],
    roll: '1d4',
    text: [
      'Bis zu 1W4 Gegner krümmen sich eine Runde lang und greifen nicht an.',
      'Up to 1d4 enemies double over for a round and do not attack.',
    ],
  },
  {
    key: 'grave-call',
    side: 'black',
    name: ['Ruf ins Grab', 'Call into the grave'],
    roll: '1d4',
    text: [
      '1W4 Tote in der Nähe stehen auf und gehorchen, bis die Sonne aufgeht. Danach sind sie nachtragend.',
      '1d4 nearby dead rise and obey until sunrise. After that they bear a grudge.',
    ],
  },
  {
    key: 'rust-prayer',
    side: 'black',
    name: ['Rostgebet', 'Rust prayer'],
    text: [
      'Ein Stück Metall in Sichtweite zerfällt. Rüstung verliert eine Stufe.',
      'One piece of metal in sight crumbles. Armor loses a tier.',
    ],
  },
  {
    key: 'tongue-knot',
    side: 'black',
    name: ['Zungenknoten', 'Tongue knot'],
    text: [
      'Eine Person kann zehn Minuten lang nur noch die Wahrheit sagen oder schweigen.',
      'One person can only speak the truth or stay silent for ten minutes.',
    ],
  },
  {
    key: 'black-rain',
    side: 'black',
    name: ['Schwarzer Regen', 'Black rain'],
    roll: '2d6',
    text: [
      'Es regnet Pech. Alle Gegner in der Nähe teilen sich 2W6 Schaden.',
      'It rains pitch. All nearby enemies share 2d6 damage.',
    ],
  },
  {
    key: 'borrowed-breath',
    side: 'white',
    name: ['Geliehener Atem', 'Borrowed breath'],
    roll: '1d10',
    text: [
      'Eine Person heilt 1W10 TP. Irgendwo hört ein Fremder auf zu atmen.',
      'One person heals 1d10 HP. Somewhere a stranger stops breathing.',
    ],
  },
  {
    key: 'last-candle',
    side: 'white',
    name: ['Letzte Kerze', 'Last candle'],
    text: [
      'Kaltes Licht, eine Stunde lang. Unsichtbares wirft darin einen Schatten.',
      'Cold light for an hour. The unseen casts a shadow in it.',
    ],
  },
  {
    key: 'pardon',
    side: 'white',
    name: ['Gnadenfrist', 'Stay of execution'],
    text: [
      'Wer vor höchstens einer Runde gestorben ist, lebt mit 1 TP weiter. Je Person nur einmal.',
      'Someone who died no more than a round ago lives on with 1 HP. Only once per person.',
    ],
  },
  {
    key: 'paper-skin',
    side: 'white',
    name: ['Haut aus Pergament', 'Parchment skin'],
    roll: '2d6',
    text: [
      'Gebete bedecken deine Haut und fangen die nächsten 2W6 Schaden ab.',
      'Prayers cover your skin and absorb the next 2d6 damage.',
    ],
  },
  {
    key: 'door-of-dust',
    side: 'white',
    name: ['Tür aus Staub', 'Door of dust'],
    text: [
      'Eine Wand gibt für zehn Atemzüge den Weg frei. Wer dann noch darin steht, bleibt.',
      'A wall opens for ten breaths. Whoever still stands in it then, stays.',
    ],
  },
  {
    key: 'quiet-hour',
    side: 'white',
    name: ['Stille Stunde', 'Quiet hour'],
    text: [
      'Kein Geräusch der Gruppe dringt nach außen, solange niemand Blut vergießt, höchstens eine Stunde.',
      'No sound of the party carries as long as nobody sheds blood, for an hour at most.',
    ],
  },
];
