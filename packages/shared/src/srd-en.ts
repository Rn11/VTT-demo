import { SRD_MONSTER_ROWS, monsterEnFromRow } from './srd-monsters';
import { SRD_ITEM_ROWS, itemMeta } from './srd-items';
import { SRD_SPELL_ROWS, spellMetaEn } from './srd-spells';
import type { EntryEn } from './compendium-i18n';

/**
 * Englische Texte zu den eingebauten SRD-Einträgen (srd.ts), angezeigt bei englischer Oberfläche.
 * Quelle: System Reference Document 5.1 von Wizards of the Coast LLC, CC BY 4.0 – gekürzt.
 */

type Pair = [string, string];

const ITEMS: Record<string, Pair> = {
  dagger: ['Simple melee weapon · finesse, light, thrown 20/60 ft', '1d4 piercing.'],
  club: ['Simple melee weapon · light', '1d4 bludgeoning.'],
  quarterstaff: ['Simple melee weapon · versatile (1d8)', '1d6 bludgeoning.'],
  mace: ['Simple melee weapon', '1d6 bludgeoning.'],
  spear: ['Simple melee weapon · thrown 20/60 ft, versatile (1d8)', '1d6 piercing.'],
  shortbow: ['Simple ranged weapon · 80/320 ft, two-handed', '1d6 piercing.'],
  'light-crossbow': ['Simple ranged weapon · 80/320 ft, loading', '1d8 piercing.'],
  shortsword: ['Martial weapon · finesse, light', '1d6 piercing.'],
  longsword: ['Martial weapon · versatile (1d10)', '1d8 slashing.'],
  rapier: ['Martial weapon · finesse', '1d8 piercing.'],
  battleaxe: ['Martial weapon · versatile (1d10)', '1d8 slashing.'],
  warhammer: ['Martial weapon · versatile (1d10)', '1d8 bludgeoning.'],
  greataxe: ['Martial weapon · heavy, two-handed', '1d12 slashing.'],
  greatsword: ['Martial weapon · heavy, two-handed', '2d6 slashing.'],
  whip: ['Martial melee weapon · 10 ft, finesse', '1d4 slashing. Reach.'],
  glaive: ['Martial melee weapon · 10 ft, heavy, two-handed', '1d10 slashing. Reach.'],
  halberd: ['Martial melee weapon · 10 ft, heavy, two-handed', '1d10 slashing. Reach.'],
  pike: ['Martial melee weapon · 10 ft, heavy, two-handed', '1d10 piercing. Reach.'],
  lance: [
    'Martial melee weapon · 10 ft',
    '1d12 piercing. Reach. Disadvantage against targets right next to you; two-handed on foot.',
  ],
  longbow: ['Martial ranged weapon · 150/600 ft, heavy, two-handed', '1d8 piercing.'],
  'heavy-crossbow': ['Martial ranged weapon · 100/400 ft, loading, heavy', '1d10 piercing.'],
  handaxe: ['Simple melee weapon · light, thrown 20/60 ft', '1d6 slashing.'],
  javelin: ['Simple melee weapon · thrown 30/120 ft', '1d6 piercing.'],
  dart: ['Simple ranged weapon · finesse, thrown 20/60 ft', '1d4 piercing.'],
  scimitar: ['Martial weapon · finesse, light', '1d6 slashing.'],
  greatclub: ['Simple melee weapon · two-handed', '1d8 bludgeoning.'],
  'light-hammer': ['Simple melee weapon · light, thrown 20/60 ft', '1d4 bludgeoning.'],
  sickle: ['Simple melee weapon · light', '1d4 slashing.'],
  sling: ['Simple ranged weapon · 30/120 ft', '1d4 bludgeoning.'],
  flail: ['Martial melee weapon', '1d8 bludgeoning.'],
  maul: ['Martial melee weapon · heavy, two-handed', '2d6 bludgeoning.'],
  morningstar: ['Martial melee weapon', '1d8 piercing.'],
  trident: ['Martial melee weapon · thrown 20/60 ft, versatile (1d8)', '1d6 piercing.'],
  'war-pick': ['Martial melee weapon', '1d8 piercing.'],
  blowgun: ['Martial ranged weapon · 25/100 ft, loading', '1 piercing.'],
  'hand-crossbow': ['Martial ranged weapon · 30/120 ft, light, loading', '1d6 piercing.'],
  padded: ['Light armor · AC 11 + Dex', 'Quilted layers of cloth. Disadvantage on Stealth.'],
  leather: ['Light armor · AC 11 + Dex', 'Stiffened leather.'],
  'studded-leather': ['Light armor · AC 12 + Dex', 'Leather reinforced with rivets.'],
  hide: ['Medium armor · AC 12 + Dex (max 2)', 'Thick furs and pelts.'],
  'chain-shirt': ['Medium armor · AC 13 + Dex (max 2)', 'Can be worn under clothing.'],
  'scale-mail': ['Medium armor · AC 14 + Dex (max 2)', 'Disadvantage on Stealth.'],
  breastplate: ['Medium armor · AC 14 + Dex (max 2)', 'Fitted metal chest piece with leather.'],
  'half-plate': ['Medium armor · AC 15 + Dex (max 2)', 'Disadvantage on Stealth.'],
  'ring-mail': ['Heavy armor · AC 14', 'Disadvantage on Stealth.'],
  'chain-mail': ['Heavy armor · AC 16, Str 13', 'Disadvantage on Stealth.'],
  splint: ['Heavy armor · AC 17, Str 15', 'Disadvantage on Stealth.'],
  plate: ['Heavy armor · AC 18, Str 15', 'Disadvantage on Stealth.'],
  shield: ['Shield · +2 AC', ''],
  torch: ['Gear · 1 hour of light', 'Bright light 20 ft, dim light another 20 ft.'],
  candle: ['Gear · 1 hour of light', 'Bright light 5 ft, dim light another 5 ft.'],
  lantern: [
    'Gear · 6 hours per oil',
    'Bright light 30 ft, dim light another 30 ft. Uses a flask of oil.',
  ],
  oil: ['Gear', 'Fuels a lantern for 6 hours.'],
  rope: ['Gear', 'Can be burst with a DC 17 Strength check.'],
  rations: ['Gear', 'Jerky, hardtack, nuts.'],
  'thieves-tools': ['Tool', 'For picking locks and disarming traps.'],
  'healers-kit': ['Gear · 10 uses', 'Stabilizes a creature at 0 HP without a check.'],
  'potion-healing': ['Potion · common', 'Heals 2d4+2 HP.'],
  'potion-greater-healing': ['Potion · uncommon', 'Heals 4d4+4 HP.'],
  'potion-superior-healing': ['Potion · rare', 'Heals 8d4+8 HP.'],
  'weapon-plus-1': ['Magic weapon · uncommon', '+1 to attack and damage rolls.'],
  'weapon-plus-2': ['Magic weapon · rare', '+2 to attack and damage rolls.'],
  'weapon-plus-3': ['Magic weapon · very rare', '+3 to attack and damage rolls.'],
  'shield-plus-1': ['Shield · uncommon · +3 AC', 'Shield with +1 to AC (on top of +2).'],
  'shield-plus-2': ['Shield · rare · +4 AC', 'Shield with +2 to AC (on top of +2).'],
  'shield-plus-3': ['Shield · very rare · +5 AC', 'Shield with +3 to AC (on top of +2).'],
  'bracers-of-defense': [
    'Wondrous item · rare (attunement)',
    '+2 to AC while wearing no armor and no shield.',
  ],
  'gauntlets-of-ogre-power': [
    'Wondrous item · uncommon (attunement)',
    'Your Strength score becomes 19 (no effect if already higher).',
  ],
  'headband-of-intellect': [
    'Wondrous item · uncommon (attunement)',
    'Your Intelligence score becomes 19 (no effect if already higher).',
  ],
  'amulet-of-health': [
    'Wondrous item · rare (attunement)',
    'Your Constitution score becomes 19 (no effect if already higher).',
  ],
  'belt-of-hill-giant-strength': [
    'Wondrous item · rare (attunement)',
    'Your Strength score becomes 21 (no effect if already higher).',
  ],
  'belt-of-stone-giant-strength': [
    'Wondrous item · very rare (attunement)',
    'Your Strength score becomes 23 (no effect if already higher).',
  ],
  'belt-of-frost-giant-strength': [
    'Wondrous item · very rare (attunement)',
    'Your Strength score becomes 23 (no effect if already higher).',
  ],
  'belt-of-fire-giant-strength': [
    'Wondrous item · very rare (attunement)',
    'Your Strength score becomes 25 (no effect if already higher).',
  ],
  'belt-of-cloud-giant-strength': [
    'Wondrous item · legendary (attunement)',
    'Your Strength score becomes 27 (no effect if already higher).',
  ],
  'belt-of-storm-giant-strength': [
    'Wondrous item · legendary (attunement)',
    'Your Strength score becomes 29 (no effect if already higher).',
  ],
  'cloak-of-protection': ['Wondrous item · uncommon (attunement)', '+1 to AC and saving throws.'],
  'ring-of-protection': ['Ring · rare (attunement)', '+1 to AC and saving throws.'],
  'bag-of-holding': [
    'Wondrous item · uncommon',
    'Bigger inside than outside: holds up to 500 lb, always weighs 15 lb.',
  ],
  'boots-of-elvenkind': [
    'Wondrous item · uncommon',
    'Silent steps; advantage on Stealth checks to move silently.',
  ],
  'wand-of-magic-missiles': [
    'Wand · uncommon · 7 charges',
    'Casts magic missile (1 charge per spell level). Regains 1d6+1 charges daily.',
  ],
  'flame-tongue': [
    'Magic weapon · rare (attunement)',
    'On command the blade bursts into flame: +2d6 fire on hits, light 40 ft.',
  ],
  'javelin-of-lightning': [
    'Magic weapon · uncommon · 1/day',
    'When thrown it becomes a bolt of lightning: line 5 × 120 ft, DC 13 Dex save, 4d6 lightning.',
  ],
  'immovable-rod': [
    'Rod · uncommon',
    'Press the button: it stays fixed in place and holds up to 8,000 lb.',
  ],
};

const SPELLS: Record<string, Pair> = {
  'fire-bolt': [
    'Cantrip · Evocation · 120 ft',
    'Ranged spell attack, 1d10 fire (increases at levels 5, 11, 17).',
  ],
  'ray-of-frost': [
    'Cantrip · Evocation · 60 ft',
    'Ranged spell attack, 1d8 cold, speed −10 ft until your next turn.',
  ],
  'sacred-flame': [
    'Cantrip · Evocation · 60 ft',
    'Dex save or 1d8 radiant; no benefit from cover.',
  ],
  'eldritch-blast': [
    'Cantrip · Evocation · 120 ft',
    'Ranged spell attack, 1d10 force; more beams from level 5.',
  ],
  light: [
    'Cantrip · Evocation · touch',
    'An object sheds light for 1 hour: bright 20 ft, dim 20 ft more.',
  ],
  'mage-hand': ['Cantrip · Conjuration · 30 ft', 'A spectral hand moves objects up to 10 lb.'],
  guidance: [
    'Cantrip · Divination · touch, concentration',
    'The target adds 1d4 to one ability check.',
  ],
  'magic-missile': [
    '1st level · Evocation · 120 ft',
    'Three darts hit automatically, 1d4+1 force each (+1 dart per higher level).',
  ],
  'cure-wounds': [
    '1st level · Evocation · touch',
    'Heals 1d8 + spellcasting modifier HP (+1d8 per higher level).',
  ],
  'healing-word': [
    '1st level · Evocation · bonus action, 60 ft',
    'Heals 1d4 + spellcasting modifier HP (+1d4 per higher level).',
  ],
  shield: [
    '1st level · Abjuration · reaction',
    '+5 AC until the start of your next turn, no damage from magic missile.',
  ],
  'burning-hands': ['1st level · Evocation · 15-ft cone', 'Dex save, 3d6 fire (half on success).'],
  thunderwave: [
    '1st level · Evocation · 15-ft cube',
    'Con save, 2d8 thunder and pushed 10 ft (half, no push on success).',
  ],
  sleep: [
    '1st level · Enchantment · 90 ft, 20-ft radius',
    'Creatures with up to 5d8 HP in total fall asleep (weakest first).',
  ],
  bless: [
    '1st level · Enchantment · 30 ft, concentration',
    'Up to three creatures add 1d4 to attack rolls and saving throws.',
  ],
  bane: [
    '1st level · Enchantment · 30 ft, concentration',
    'Up to three creatures: Cha save or subtract 1d4 from attack rolls and saving throws for 1 minute.',
  ],
  haste: [
    '3rd level · Transmutation · 30 ft, concentration',
    'One creature: +2 AC, doubled speed, advantage on Dex saves, one extra action each turn; 1 minute.',
  ],
  slow: [
    '3rd level · Transmutation · 120 ft, concentration',
    'Up to six creatures: Wis save or for 1 minute −2 AC, half speed, −2 Dex saves, no reactions.',
  ],
  'guiding-bolt': [
    '1st level · Evocation · 120 ft',
    'Ranged spell attack, 4d6 radiant; next attack against the target has advantage.',
  ],
  'misty-step': [
    '2nd level · Conjuration · bonus action, self',
    'Teleport up to 30 ft to a spot you can see.',
  ],
  entangle: [
    '1st level · Conjuration · 90 ft, 20-ft square, concentration',
    'Str save or restrained for 1 minute; escape with a Str check as an action.',
  ],
  'blindness-deafness': [
    '2nd level · Necromancy · 30 ft',
    'Con save or blinded for 1 minute; repeats the save at the end of each turn.',
  ],
  'hypnotic-pattern': [
    '3rd level · Illusion · 120 ft, 30-ft cube, concentration',
    'Wis save or charmed and incapacitated for 1 minute; damage or a shake ends it.',
  ],
  'hold-monster': [
    '5th level · Enchantment · 90 ft, concentration',
    'Wis save or paralyzed for 1 minute; repeats the save at the end of each turn.',
  ],
  'hold-person': [
    '2nd level · Enchantment · 60 ft, concentration',
    'Wis save or paralyzed for 1 minute; repeats the save at the end of each turn.',
  ],
  'scorching-ray': [
    '2nd level · Evocation · 120 ft',
    'Three rays, each a ranged spell attack for 2d6 fire.',
  ],
  'spiritual-weapon': [
    '2nd level · Evocation · bonus action, 60 ft',
    'Floating weapon for 1 minute: melee spell attack, 1d8 + spellcasting modifier force. As a bonus action move it 20 ft and attack again.',
  ],
  fireball: [
    '3rd level · Evocation · 150 ft, 20-ft radius',
    'Dex save, 8d6 fire (half on success).',
  ],
  'lightning-bolt': [
    '3rd level · Evocation · 100-ft line',
    'Dex save, 8d6 lightning (half on success).',
  ],
  counterspell: [
    '3rd level · Abjuration · reaction, 60 ft',
    'Interrupts a spell of 3rd level or lower; higher: check DC 10 + spell level.',
  ],
  'dispel-magic': [
    '3rd level · Abjuration · 120 ft',
    'Ends spells of 3rd level or lower; higher: check DC 10 + spell level.',
  ],
  darkness: [
    '2nd level · Evocation · 60 ft, 15-ft radius, concentration',
    "Magical darkness (10 minutes): darkvision can't see through it, nonmagical light can't illuminate it.",
  ],
  fly: [
    '3rd level · Transmutation · touch, concentration',
    'The target gains a flying speed of 60 ft for 10 minutes.',
  ],
  revivify: [
    '3rd level · Necromancy · touch',
    'Returns a creature dead for no longer than 1 minute to life with 1 HP (diamond 300 gp).',
  ],
  'ice-storm': [
    '4th level · Evocation · 300 ft, 20-ft cylinder',
    'Dex save, 2d8 bludgeoning + 4d6 cold (half on success); difficult terrain.',
  ],
  polymorph: [
    '4th level · Transmutation · 60 ft, concentration',
    'Wis save or the target turns into a beast (CR ≤ level).',
  ],
  'cone-of-cold': ['5th level · Evocation · 60-ft cone', 'Con save, 8d8 cold (half on success).'],
  'chill-touch': [
    'Cantrip · Necromancy · 120 ft',
    "Ranged spell attack, 1d8 necrotic; the target can't regain HP until your next turn.",
  ],
  'poison-spray': ['Cantrip · Conjuration · 10 ft', 'Con save or 1d12 poison.'],
  'produce-flame': [
    'Cantrip · Conjuration · self, thrown 30 ft',
    'A flame in your hand sheds light 10 ft; thrown: ranged spell attack, 1d8 fire.',
  ],
  shillelagh: [
    'Cantrip · Transmutation · bonus action, touch',
    'Club or quarterstaff: attack with your spellcasting ability, 1d8 bludgeoning, 1 minute.',
  ],
  'vicious-mockery': [
    'Cantrip · Enchantment · 60 ft',
    'Wis save or 1d4 psychic and disadvantage on its next attack.',
  ],
  'minor-illusion': [
    'Cantrip · Illusion · 30 ft',
    'A sound or the image of an object (5-ft cube) for 1 minute.',
  ],
  prestidigitation: [
    'Cantrip · Transmutation · 10 ft',
    'Minor magical tricks: sparks, clean, warm, flavor, small marks.',
  ],
  thaumaturgy: [
    'Cantrip · Transmutation · 30 ft',
    'A minor wonder: booming voice, flickering flames, harmless tremors.',
  ],
  druidcraft: [
    'Cantrip · Transmutation · 30 ft',
    'Minor nature tricks: predict weather, make a flower bloom, harmless sensory effects.',
  ],
  'mage-armor': [
    '1st level · Abjuration · touch',
    'Unarmored target: AC 13 + Dex modifier for 8 hours.',
  ],
  'detect-magic': [
    '1st level · Divination · self, concentration',
    'Sense magic within 30 ft for 10 minutes.',
  ],
  'charm-person': [
    '1st level · Enchantment · 30 ft',
    'Wis save (advantage in combat) or charmed for 1 hour.',
  ],
  'hellish-rebuke': [
    '1st level · Evocation · reaction, 60 ft',
    'Dex save, 2d10 fire (half on success).',
  ],
  'faerie-fire': [
    '1st level · Evocation · 20-ft cube, concentration',
    'Dex save or outlined in light: attacks against it have advantage, 1 minute.',
  ],
  'shield-of-faith': [
    '1st level · Abjuration · bonus action, 60 ft, concentration',
    'One creature gains +2 AC for 10 minutes.',
  ],
  'inflict-wounds': [
    '1st level · Necromancy · touch',
    'Melee spell attack, 3d10 necrotic (+1d10 per higher level).',
  ],
  'expeditious-retreat': [
    '1st level · Transmutation · bonus action, self, concentration',
    'Dash as a bonus action for 10 minutes.',
  ],
  'find-familiar': [
    '1st level · Conjuration · ritual, 10 ft',
    'A spirit in animal form (owl, cat, raven, bat …) serves you as a familiar until it drops to 0 HP or you dismiss it. Own initiative, does not attack.',
  ],
  'conjure-animals': [
    '3rd level · Conjuration · 60 ft, concentration',
    'Fey spirits in beast form for 1 hour: one beast CR 2, two CR 1, four CR 1/2 or eight CR 1/4. 5th level: twice as many, 7th: three times, 9th: four times. Vanish at 0 HP.',
  ],
  'protection-from-evil-and-good': [
    '1st level · Abjuration · touch, concentration',
    "For 10 minutes aberrations, celestials, elementals, fey, fiends and undead have disadvantage on attacks against the target; it can't be charmed, frightened or possessed by them.",
  ],
  sanctuary: [
    '1st level · Abjuration · bonus action, 30 ft',
    'Anyone targeting the creature with an attack or harmful spell must first succeed on a Wis save or choose a new target. Ends if the target attacks or deals damage (1 minute).',
  ],
  'lesser-restoration': [
    '2nd level · Abjuration · touch',
    'Ends one disease or condition: blinded, deafened, paralyzed or poisoned.',
  ],
  'zone-of-truth': [
    '2nd level · Enchantment · 60 ft, 15-ft radius',
    "Cha save or can't speak a deliberate lie in the zone (10 minutes). Affected creatures know it.",
  ],
  'beacon-of-hope': [
    '3rd level · Abjuration · 30 ft, concentration',
    'For 1 minute targets have advantage on Wis and death saves and regain the maximum from healing.',
  ],
  'death-ward': [
    '4th level · Abjuration · touch',
    'The first time the target would drop to 0 HP within 8 hours, it drops to 1 HP instead; also negates one instant-death effect.',
  ],
  'guardian-of-faith': [
    '4th level · Conjuration · 30 ft',
    'Large spectral guardian for 8 hours: enemies moving within 10 ft make a Dex save, 20 radiant (half on success). Vanishes after dealing 60 damage.',
  ],
  'freedom-of-movement': [
    '4th level · Abjuration · touch',
    "For 1 hour difficult terrain and magic don't reduce speed, can't be paralyzed or restrained; 5 ft of movement escapes nonmagical restraints.",
  ],
  'mass-cure-wounds': [
    '5th level · Evocation · 60 ft, 30-ft sphere',
    'Up to six creatures regain 3d8 + spellcasting modifier HP (+1d8 per higher level).',
  ],
  'raise-dead': [
    '5th level · Necromancy · touch, 1 hour',
    'Returns a creature dead for no more than 10 days with 1 HP; −4 to rolls, reduced by 1 per long rest (diamond 500 gp).',
  ],
  commune: [
    '5th level · Divination · ritual, self, 1 minute',
    'Ask your deity up to three yes-or-no questions; casting again before a long rest may fail.',
  ],
  web: [
    '2nd level · Conjuration · 60 ft, 20-ft cube, concentration, 1 hour',
    'Sticky strands, difficult terrain: whoever starts a turn there or enters makes a Dex save or is restrained (escape: Str check as an action).',
  ],
  moonbeam: [
    '2nd level · Evocation · 120 ft, 5-ft cylinder, concentration, 1 minute',
    'Whoever starts a turn there or enters makes a Con save, 2d10 radiant (half on success; +1d10 per higher level). Move it up to 60 ft as an action.',
  ],
  'spirit-guardians': [
    '3rd level · Conjuration · self, 15-ft radius, concentration, 10 minutes',
    'Aura that moves with you: enemies are at half speed inside; whoever starts a turn there or enters makes a Wis save, 3d8 radiant (half on success; +1d8 per higher level).',
  ],
  cloudkill: [
    '5th level · Conjuration · 120 ft, 20-ft sphere, concentration, 10 minutes',
    'Whoever starts a turn there or enters makes a Con save, 5d8 poison (half on success; +1d8 per higher level). Drifts 10 ft away from you at the start of your turn.',
  ],
  'wall-of-fire': [
    '4th level · Evocation · 120 ft, wall 60 ft long and 20 ft high, concentration, 1 minute',
    'Opaque wall of flames: whoever ends a turn in it or enters makes a Dex save, 5d8 fire (half on success; +1d8 per higher level).',
  ],
  'wind-wall': [
    '3rd level · Evocation · 120 ft, wall 50 ft long and 15 ft high, concentration, 1 minute',
    'On appearing: Str save, 3d8 bludgeoning (half on success). Afterwards the wind keeps out fog, gas, arrows and small flyers.',
  ],
  'flame-strike': [
    '5th level · Evocation · 60 ft, 10-ft cylinder',
    'Dex save, 4d6 fire + 4d6 radiant (half on success; +1d6 per higher level).',
  ],
};

const DV60 = 'darkvision 60 ft';
const PACK: Pair = ['Pack Tactics', 'Advantage on attacks if an ally is next to the target.'];
const SUN: Pair = [
  'Sunlight Sensitivity',
  'Disadvantage on attacks and sight-based Perception in sunlight.',
];
const ONE_LANG = 'any one language';

/** [Text, Typ, Gesinnung, Sinne, Sprachen, weitere Bewegung], Merkmale, Aktionen. */
type MonsterEn = [[string, string, string, string?, string?, string?], Pair[], Pair[]];

const MONSTERS: Record<string, MonsterEn> = {
  commoner: [
    [
      'Peasants, servants, merchants – ordinary folk without combat training.',
      'Medium humanoid',
      'any alignment',
      '',
      ONE_LANG,
    ],
    [],
    [['Club', 'Melee, 5 ft. 2 (1d4) bludgeoning.']],
  ],
  kobold: [
    [
      'Small, cowardly reptilian creatures that fight in packs and with traps.',
      'Small humanoid',
      'lawful evil',
      DV60,
      'Common, Draconic',
    ],
    [SUN, PACK],
    [
      ['Dagger', 'Melee, 5 ft. 4 (1d4+2) piercing.'],
      ['Sling', 'Ranged, 30/120 ft. 4 (1d4+2) bludgeoning.'],
    ],
  ],
  'giant-rat': [
    ['Dog-sized rats in sewers and cellars.', 'Small beast', 'unaligned', DV60],
    [['Keen Smell', 'Advantage on Perception checks that rely on smell.'], PACK],
    [['Bite', 'Melee, 5 ft. 4 (1d4+2) piercing.']],
  ],
  bandit: [
    ['Highwaymen who rob travellers.', 'Medium humanoid', 'any non-lawful alignment', '', ONE_LANG],
    [],
    [
      ['Scimitar', 'Melee, 5 ft. 4 (1d6+1) slashing.'],
      ['Light Crossbow', 'Ranged, 80/320 ft. 5 (1d8+1) piercing.'],
    ],
  ],
  guard: [
    ['City watch, gate sentries and bodyguards.', 'Medium humanoid', 'any alignment', '', ONE_LANG],
    [],
    [['Spear', 'Melee or thrown, 5 ft or 20/60 ft. 4 (1d6+1) piercing, two-handed 1d8+1.']],
  ],
  cultist: [
    [
      'Followers of dark powers, fanatical and secretive.',
      'Medium humanoid',
      'any non-good alignment',
      '',
      ONE_LANG,
    ],
    [['Dark Devotion', 'Advantage on saving throws against being charmed or frightened.']],
    [['Scimitar', 'Melee, 5 ft. 4 (1d6+1) slashing.']],
  ],
  goblin: [
    [
      'Small, spiteful humanoids who strike from ambush.',
      'Small humanoid',
      'neutral evil',
      DV60,
      'Common, Goblin',
    ],
    [['Nimble Escape', 'Can Disengage or Hide as a bonus action.']],
    [
      ['Scimitar', 'Melee, 5 ft. 5 (1d6+2) slashing.'],
      ['Shortbow', 'Ranged, 80/320 ft. 5 (1d6+2) piercing.'],
    ],
  ],
  skeleton: [
    [
      'Animated bones that silently obey orders.',
      'Medium undead',
      'lawful evil',
      DV60,
      'understands the languages it knew in life',
    ],
    [
      [
        'Vulnerable and Immune',
        'Vulnerable to bludgeoning; immune to poison, exhaustion and poisoned.',
      ],
    ],
    [
      ['Shortsword', 'Melee, 5 ft. 5 (1d6+2) piercing.'],
      ['Shortbow', 'Ranged, 80/320 ft. 5 (1d6+2) piercing.'],
    ],
  ],
  zombie: [
    ['Shambling corpses, tough and tireless.', 'Medium undead', 'neutral evil', DV60],
    [
      [
        'Undead Fortitude',
        'If reduced to 0 HP, Con save DC 5 + damage (not radiant or a critical hit): on success it drops to 1 HP instead.',
      ],
    ],
    [['Slam', 'Melee, 5 ft. 4 (1d6+1) bludgeoning.']],
  ],
  wolf: [
    ['Pack hunters of the forest that drag their prey down.', 'Medium beast', 'unaligned'],
    [
      ['Keen Hearing and Smell', 'Advantage on Perception checks that rely on hearing or smell.'],
      PACK,
    ],
    [['Bite', 'Melee, 5 ft. 7 (2d4+2) piercing. Target: DC 11 Str save or knocked prone.']],
  ],
  cat: [
    ['Silent huntress, a popular familiar.', 'Tiny beast', 'unaligned', '', '', 'climb 30 ft'],
    [['Keen Smell', 'Advantage on Perception checks that rely on smell.']],
    [['Claws', 'Melee, 5 ft. 1 slashing.']],
  ],
  owl: [
    [
      'Nocturnal scout with sharp eyes.',
      'Tiny beast',
      'unaligned',
      'darkvision 120 ft',
      '',
      'fly 60 ft',
    ],
    [
      ['Flyby', "Doesn't provoke opportunity attacks when it flies out of reach."],
      ['Keen Hearing and Sight', 'Advantage on Perception checks that rely on hearing or sight.'],
    ],
    [['Talons', 'Melee, 5 ft. 1 slashing.']],
  ],
  raven: [
    ['Clever black bird that mimics voices.', 'Tiny beast', 'unaligned', '', '', 'fly 50 ft'],
    [['Mimicry', 'Mimics simple sounds and voices (DC 10 Wis check to see through it).']],
    [['Beak', 'Melee, 5 ft. 1 piercing.']],
  ],
  bat: [
    [
      'Fluttering night creature that sees by echo.',
      'Tiny beast',
      'unaligned',
      'blindsight 60 ft',
      '',
      'fly 30 ft',
    ],
    [
      ['Echolocation', "Can't use its blindsight while deafened."],
      ['Keen Hearing', 'Advantage on Perception checks that rely on hearing.'],
    ],
    [['Bite', 'Melee, 5 ft. 1 piercing.']],
  ],
  panther: [
    ['Lithe big cat that pounces from ambush.', 'Medium beast', 'unaligned', '', '', 'climb 40 ft'],
    [
      ['Keen Smell', 'Advantage on Perception checks that rely on smell.'],
      [
        'Pounce',
        'After moving 20 ft straight it hits with its claws: DC 12 Str save or knocked prone, then a bite as a bonus action.',
      ],
    ],
    [
      ['Bite', 'Melee, 5 ft. 5 (1d6+2) piercing.'],
      ['Claw', 'Melee, 5 ft. 4 (1d4+2) slashing.'],
    ],
  ],
  boar: [
    ['Furious boar that fights to the last.', 'Medium beast', 'unaligned'],
    [
      [
        'Charge',
        'After moving 20 ft straight, +3 (1d6) slashing on a hit; DC 11 Str save or knocked prone.',
      ],
      [
        'Relentless (1/rest)',
        'If 7 damage or less would drop it to 0 HP, it drops to 1 HP instead.',
      ],
    ],
    [['Tusk', 'Melee, 5 ft. 4 (1d6+1) slashing.']],
  ],
  'black-bear': [
    ['Climbing forest bear, usually shy.', 'Medium beast', 'unaligned', '', '', 'climb 30 ft'],
    [
      ['Keen Smell', 'Advantage on Perception checks that rely on smell.'],
      ['Multiattack', 'One bite and one claws attack.'],
    ],
    [
      ['Bite', 'Melee, 5 ft. 5 (1d6+2) piercing.'],
      ['Claws', 'Melee, 5 ft. 7 (2d4+2) slashing.'],
    ],
  ],
  'dire-wolf': [
    ['Huge wolf that leads wild packs.', 'Large beast', 'unaligned'],
    [
      ['Keen Hearing and Smell', 'Advantage on Perception checks that rely on hearing or smell.'],
      PACK,
    ],
    [['Bite', 'Melee, 5 ft. 10 (2d6+3) piercing. Target: DC 13 Str save or knocked prone.']],
  ],
  orc: [
    ['Savage warriors who raid in hordes.', 'Medium humanoid', 'chaotic evil', DV60, 'Common, Orc'],
    [['Aggressive', 'As a bonus action, can move up to its speed toward an enemy.']],
    [
      ['Greataxe', 'Melee, 5 ft. 9 (1d12+3) slashing.'],
      ['Javelin', 'Melee or thrown, 5 ft or 30/120 ft. 6 (1d6+3) piercing.'],
    ],
  ],
  hobgoblin: [
    [
      'Disciplined, well armed, fights in formation.',
      'Medium humanoid',
      'lawful evil',
      DV60,
      'Common, Goblin',
    ],
    [['Martial Advantage', 'Once per turn +2d6 damage if an ally is next to the target.']],
    [
      ['Longsword', 'Melee, 5 ft. 5 (1d8+1) slashing, two-handed 1d10+1.'],
      ['Longbow', 'Ranged, 150/600 ft. 5 (1d8+1) piercing.'],
    ],
  ],
  gnoll: [
    ['Hyena-headed raiders driven by hunger.', 'Medium humanoid', 'chaotic evil', DV60, 'Gnoll'],
    [
      [
        'Rampage',
        'When it reduces a creature to 0 HP, it can move half its speed and bite as a bonus action.',
      ],
    ],
    [
      ['Bite', 'Melee, 5 ft. 4 (1d4+2) piercing.'],
      ['Spear', 'Melee or thrown. 5 (1d6+2) piercing.'],
      ['Longbow', 'Ranged, 150/600 ft. 5 (1d8+1) piercing.'],
    ],
  ],
  bugbear: [
    [
      'Big, hairy goblinoids, surprisingly quiet.',
      'Medium humanoid',
      'chaotic evil',
      DV60,
      'Common, Goblin',
    ],
    [
      ['Brute', 'Melee weapons deal one extra weapon die of damage (already included).'],
      ['Surprise Attack', 'Hitting a surprised creature in the first round: +2d6 damage.'],
    ],
    [
      ['Morningstar', 'Melee, 5 ft. 11 (2d8+2) piercing.'],
      ['Javelin', 'Melee 2d6+2, thrown 30/120 ft 1d6+2 piercing.'],
    ],
  ],
  ghoul: [
    ['Corpse eaters whose claws paralyze.', 'Medium undead', 'chaotic evil', DV60, 'Common'],
    [['Immunities', 'Immune to poison, charmed, exhaustion and poisoned.']],
    [
      ['Bite', 'Melee, 5 ft, one target. 9 (2d6+2) piercing.'],
      [
        'Claws',
        'Melee, 5 ft. 7 (2d4+2) slashing. Target (not elf or undead): DC 10 Con save or paralyzed for 1 minute (repeats at end of turn).',
      ],
    ],
  ],
  'giant-spider': [
    [
      'Horse-sized spiders that hunt with webs.',
      'Large beast',
      'unaligned',
      'blindsight 10 ft, darkvision 60 ft',
      '',
      'climb 30 ft',
    ],
    [
      ['Spider Climb', 'Climbs walls and ceilings without a check.'],
      ['Web Sense', 'Knows about anything touching its web.'],
      ['Web Walker', 'Ignores movement restrictions caused by webbing.'],
    ],
    [
      [
        'Bite',
        'Melee, 5 ft. 7 (1d8+3) piercing; DC 11 Con save or 9 (2d8) poison (half on success).',
      ],
      [
        'Web (Recharge 5–6)',
        'Ranged, 30/60 ft. Target is restrained (DC 12 Str check to escape; web AC 10, 5 HP).',
      ],
    ],
  ],
  'brown-bear': [
    ['Powerful bear, dangerous when provoked.', 'Large beast', 'unaligned', '', '', 'climb 30 ft'],
    [
      ['Keen Smell', 'Advantage on Perception checks that rely on smell.'],
      ['Multiattack', 'One bite and one claws attack.'],
    ],
    [
      ['Bite', 'Melee, 5 ft. 8 (1d8+4) piercing.'],
      ['Claws', 'Melee, 5 ft. 11 (2d6+4) slashing.'],
    ],
  ],
  'bandit-captain': [
    [
      'Leader of a band of robbers, agile and cunning.',
      'Medium humanoid',
      'any non-lawful alignment',
      '',
      'any two languages',
    ],
    [
      ['Multiattack', 'Two scimitar attacks and one dagger attack.'],
      ['Parry (Reaction)', '+2 AC against one melee hit while holding a weapon.'],
    ],
    [
      ['Scimitar', 'Melee, 5 ft. 6 (1d6+3) slashing.'],
      ['Dagger', 'Melee or thrown 20/60 ft. 5 (1d4+3) piercing.'],
    ],
  ],
  ogre: [
    [
      'Huge, dim-witted brutes of tremendous strength.',
      'Large giant',
      'chaotic evil',
      DV60,
      'Common, Giant',
    ],
    [],
    [
      ['Greatclub', 'Melee, 5 ft. 13 (2d8+4) bludgeoning.'],
      ['Javelin', 'Melee or thrown 30/120 ft. 11 (2d6+4) piercing.'],
    ],
  ],
  'gelatinous-cube': [
    [
      'Nearly invisible cube of slime that eats dungeon corridors clean.',
      'Large ooze',
      'unaligned',
      'blindsight 60 ft (blind beyond)',
    ],
    [
      [
        'Ooze Cube',
        'Fills its whole space; creatures inside are engulfed and take 6d6 acid at the start of their turn.',
      ],
      ['Transparent', 'While motionless, only spotted with a DC 15 Perception check.'],
    ],
    [
      ['Pseudopod', 'Melee, 5 ft. 10 (3d6) acid.'],
      ['Engulf', 'Moves into creatures: DC 12 Dex save or engulfed (3d6 acid, restrained).'],
    ],
  ],
  mimic: [
    ['Shapechanger disguised as a chest or door.', 'Medium monstrosity', 'neutral', DV60],
    [
      ['Adhesive', 'In object form, anything touching it sticks (escape DC 13).'],
      ['False Appearance', 'While motionless, indistinguishable from an object.'],
    ],
    [
      ['Pseudopod', 'Melee, 5 ft. 7 (1d8+3) bludgeoning; target is stuck.'],
      ['Bite', 'Melee, 5 ft. 7 (1d8+3) piercing plus 4 (1d8) acid.'],
    ],
  ],
  owlbear: [
    [
      'Monster with the body of a bear and the head of an owl, unpredictable and hungry.',
      'Large monstrosity',
      'unaligned',
      DV60,
    ],
    [
      ['Keen Sight and Smell', 'Advantage on Perception checks that rely on sight or smell.'],
      ['Multiattack', 'One beak and one claws attack.'],
    ],
    [
      ['Beak', 'Melee, 5 ft. 10 (1d10+5) piercing.'],
      ['Claws', 'Melee, 5 ft. 14 (2d8+5) slashing.'],
    ],
  ],
  minotaur: [
    [
      'Bull-headed giant, lord of labyrinths.',
      'Large monstrosity',
      'chaotic evil',
      DV60,
      'Abyssal',
    ],
    [
      [
        'Charge',
        'At least 10 ft straight and a horn hit: +2d8 piercing, DC 14 Str save or pushed 10 ft and knocked prone.',
      ],
      ['Labyrinthine Recall', 'Never forgets a path.'],
      ['Reckless', 'Can attack with advantage; attacks against it then have advantage.'],
    ],
    [
      ['Greataxe', 'Melee, 5 ft. 17 (2d12+4) slashing.'],
      ['Gore', 'Melee, 5 ft. 13 (2d8+4) piercing.'],
    ],
  ],
  veteran: [
    [
      'Battle-hardened mercenaries and former soldiers.',
      'Medium humanoid',
      'any alignment',
      '',
      ONE_LANG,
    ],
    [
      [
        'Multiattack',
        'Two longsword attacks; with a shortsword drawn, also one shortsword attack.',
      ],
    ],
    [
      ['Longsword', 'Melee, 5 ft. 7 (1d8+3) slashing, two-handed 1d10+3.'],
      ['Shortsword', 'Melee, 5 ft. 6 (1d6+3) piercing.'],
      ['Heavy Crossbow', 'Ranged, 100/400 ft. 6 (1d10+1) piercing.'],
    ],
  ],
  wight: [
    [
      'Undead warrior that steals life force.',
      'Medium undead',
      'neutral evil',
      DV60,
      'the languages it knew in life',
    ],
    [
      SUN,
      [
        'Multiattack',
        'Two longsword or two longbow attacks; one longsword attack can be replaced by Life Drain.',
      ],
    ],
    [
      [
        'Life Drain',
        'Melee, 5 ft. 5 (1d6+2) necrotic; DC 13 Con save or its HP maximum is reduced by the damage.',
      ],
      ['Longsword', 'Melee, 5 ft. 6 (1d8+2) slashing.'],
      ['Longbow', 'Ranged, 150/600 ft. 6 (1d8+2) piercing.'],
    ],
  ],
  troll: [
    [
      'Ravenous giants whose wounds close – except against fire and acid.',
      'Large giant',
      'chaotic evil',
      DV60,
      'Giant',
    ],
    [
      [
        'Regeneration',
        'Regains 10 HP at the start of its turn unless it took acid or fire damage since its last turn.',
      ],
      ['Multiattack', 'One bite and two attacks with claws.'],
    ],
    [
      ['Bite', 'Melee, 5 ft. 7 (1d6+4) piercing.'],
      ['Claws', 'Melee, 5 ft. 11 (2d6+4) slashing.'],
    ],
  ],
  'hill-giant': [
    ['Gluttonous giants that hurl boulders.', 'Huge giant', 'chaotic evil', '', 'Giant'],
    [['Multiattack', 'Two greatclub attacks.']],
    [
      ['Greatclub', 'Melee, 10 ft. 18 (3d8+5) bludgeoning.'],
      ['Rock', 'Ranged, 60/240 ft. 21 (3d10+5) bludgeoning.'],
    ],
  ],
  mage: [
    [
      'Learned spellcasters with a dangerous repertoire.',
      'Medium humanoid',
      'any alignment',
      '',
      'any four languages',
    ],
    [
      [
        'Spellcasting',
        '9th level, spell save DC 14, +6 to hit with spell attacks. Cantrips: fire bolt, light, mage hand, prestidigitation. Level 1 (4): detect magic, mage armor, magic missile, shield. Level 2 (3): misty step, suggestion. Level 3 (3): counterspell, fireball, fly. Level 4 (3): greater invisibility, ice storm. Level 5 (1): cone of cold.',
      ],
    ],
    [
      ['Dagger', 'Melee or thrown 20/60 ft. 4 (1d4+2) piercing.'],
      ['Fireball', '150 ft, 20-ft radius sphere: DC 14 Dex save, 8d6 fire (half on success).'],
    ],
  ],
  'young-red-dragon': [
    [
      'Proud, greedy dragon that breathes fire.',
      'Large dragon',
      'chaotic evil',
      'blindsight 30 ft, darkvision 120 ft',
      'Common, Draconic',
      'climb 40 ft, fly 80 ft',
    ],
    [
      ['Fire Immunity', 'Takes no fire damage.'],
      ['Multiattack', 'One bite and two attacks with claws.'],
    ],
    [
      ['Bite', 'Melee, 10 ft. 17 (2d10+6) piercing plus 3 (1d6) fire.'],
      ['Claw', 'Melee, 5 ft. 13 (2d6+6) slashing.'],
      [
        'Fire Breath (Recharge 5–6)',
        '30-ft cone: DC 17 Dex save, 56 (16d6) fire (half on success).',
      ],
    ],
  ],
  'adult-red-dragon': [
    [
      'Ancient terror of the mountains: breathes fire and acts on other creatures’ turns.',
      'Huge dragon',
      'chaotic evil',
      'blindsight 60 ft, darkvision 120 ft',
      'Common, Draconic',
      'climb 40 ft, fly 80 ft',
    ],
    [
      ['Fire Immunity', 'Takes no fire damage.'],
      [
        'Legendary Resistance (3/Day)',
        'If the dragon fails a saving throw, it can choose to succeed instead.',
      ],
      ['Multiattack', 'One bite and two claw attacks; it can use Frightful Presence first.'],
      [
        'Frightful Presence',
        'Each creature of its choice within 120 ft: DC 19 Wis save or frightened for 1 minute; repeats the save at the end of each turn.',
      ],
      [
        'Legendary Actions (3)',
        'Detect; Tail Attack; Wing Attack (costs 2 actions). Only at the end of another creature’s turn; regained at the start of its turn.',
      ],
    ],
    [
      ['Bite', 'Melee, 10 ft. 19 (2d10+8) piercing plus 7 (2d6) fire.'],
      ['Claw', 'Melee, 5 ft. 15 (2d6+8) slashing.'],
      ['Tail', 'Melee, 15 ft. 17 (2d8+8) bludgeoning.'],
      [
        'Fire Breath (Recharge 5–6)',
        '60-ft cone: DC 21 Dex save, 63 (18d6) fire (half on success).',
      ],
      [
        'Wing Attack',
        '10-ft radius around the dragon: DC 22 Dex save, 15 (2d6+8) bludgeoning and knocked prone; then flies up to half its flying speed.',
      ],
    ],
  ],
};

function monsterEn([
  [text, type, alignment, senses = '', languages = '', speedNote = ''],
  traits,
  actions,
]: MonsterEn): EntryEn {
  return { text, monster: { type, alignment, senses, languages, speedNote, traits, actions } };
}

/** Englische Texte je Eintrags-ID. */
export const SRD_EN: ReadonlyMap<string, EntryEn> = new Map<string, EntryEn>([
  ...Object.entries(ITEMS).map(([k, [meta, text]]): [string, EntryEn] => [
    `srd-i-${k}`,
    { meta, text },
  ]),
  ...SRD_ITEM_ROWS.map((r): [string, EntryEn] => [
    `srd-i-${r.key}`,
    { meta: itemMeta(r, 1), text: r.text[1] },
  ]),
  ...Object.entries(SPELLS).map(([k, [meta, text]]): [string, EntryEn] => [
    `srd-s-${k}`,
    { meta, text },
  ]),
  ...SRD_SPELL_ROWS.map((r): [string, EntryEn] => [
    `srd-s-${r.key}`,
    { meta: spellMetaEn(r), text: r.text[1] },
  ]),
  ...Object.entries(MONSTERS).map(([k, m]): [string, EntryEn] => [`srd-m-${k}`, monsterEn(m)]),
  ...SRD_MONSTER_ROWS.map(monsterEnFromRow),
]);
