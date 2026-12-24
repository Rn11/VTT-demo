import type { DndClassKey } from './levelup-data';
import type { Edition } from './edition';
import { CLASS_SPELLS, words } from './spell-classes';

/**
 * Zauberlisten der Klassen, Grade 0–9, Regelstand 2024 (SRD 5.2.1, CC BY 4.0): Kompendium-Schlüssel
 * ohne `srd-s-` bzw. `srd24-s-`.
 */
export const CLASS_SPELLS_2024: Partial<Record<DndClassKey, readonly string[]>> = {
  bard: words(`
    dancing-lights light mage-hand mending message minor-illusion prestidigitation
    starry-wisp true-strike vicious-mockery
    animal-friendship bane charm-person color-spray command comprehend-languages cure-wounds
    detect-magic disguise-self dissonant-whispers faerie-fire feather-fall healing-word
    heroism hideous-laughter identify illusory-script longstrider silent-image sleep
    speak-with-animals thunderwave unseen-servant
    aid animal-messenger blindness-deafness calm-emotions detect-thoughts enhance-ability
    enlarge-reduce enthrall heat-metal hold-person invisibility knock lesser-restoration
    locate-animals-or-plants locate-object magic-mouth mirror-image phantasmal-force
    see-invisibility shatter silence suggestion zone-of-truth
    bestow-curse clairvoyance dispel-magic fear glyph-of-warding hypnotic-pattern
    major-image mass-healing-word nondetection plant-growth sending slow speak-with-dead
    speak-with-plants stinking-cloud tiny-hut tongues
    charm-monster compulsion confusion dimension-door freedom-of-movement
    greater-invisibility hallucinatory-terrain locate-creature phantasmal-killer polymorph
    animate-objects awaken dominate-person dream geas greater-restoration hold-monster
    legend-lore mass-cure-wounds mislead modify-memory planar-binding raise-dead scrying
    seeming telepathic-bond teleportation-circle
    eyebite find-the-path guards-and-wards heroes-feast irresistible-dance mass-suggestion
    programmed-illusion true-seeing
    arcane-sword etherealness forcecage magnificent-mansion mirage-arcane prismatic-spray
    project-image regenerate resurrection symbol teleport
    antipathy-sympathy befuddlement dominate-monster glibness mind-blank power-word-stun
    foresight power-word-heal power-word-kill prismatic-wall true-polymorph
  `),
  cleric: words(`
    guidance light mending resistance sacred-flame spare-the-dying thaumaturgy
    bane bless command create-or-destroy-water cure-wounds detect-evil-and-good detect-magic
    detect-poison-and-disease guiding-bolt healing-word inflict-wounds
    protection-from-evil-and-good purify-food-and-drink sanctuary shield-of-faith
    aid augury blindness-deafness calm-emotions continual-flame enhance-ability find-traps
    gentle-repose hold-person lesser-restoration locate-object prayer-of-healing
    protection-from-poison silence spiritual-weapon warding-bond zone-of-truth
    animate-dead beacon-of-hope bestow-curse clairvoyance create-food-and-water daylight
    dispel-magic glyph-of-warding magic-circle mass-healing-word meld-into-stone
    protection-from-energy remove-curse revivify sending speak-with-dead spirit-guardians
    tongues water-walk
    aura-of-life banishment control-water death-ward divination freedom-of-movement
    guardian-of-faith locate-creature stone-shape
    commune contagion dispel-evil-and-good flame-strike geas greater-restoration hallow
    insect-plague legend-lore mass-cure-wounds planar-binding raise-dead scrying
    blade-barrier create-undead find-the-path forbiddance harm heal heroes-feast planar-ally
    sunbeam true-seeing word-of-recall
    conjure-celestial divine-word etherealness fire-storm plane-shift regenerate
    resurrection symbol
    antimagic-field control-weather earthquake holy-aura sunburst
    astral-projection gate mass-heal power-word-heal true-resurrection
  `),
  druid: words(`
    druidcraft elementalism guidance mending message poison-spray produce-flame resistance
    shillelagh spare-the-dying starry-wisp
    animal-friendship charm-person create-or-destroy-water cure-wounds detect-magic
    detect-poison-and-disease entangle faerie-fire fog-cloud goodberry healing-word
    ice-knife jump longstrider protection-from-evil-and-good purify-food-and-drink
    speak-with-animals thunderwave
    aid animal-messenger augury barkskin continual-flame darkvision enhance-ability
    enlarge-reduce find-traps flame-blade flaming-sphere gust-of-wind heat-metal hold-person
    lesser-restoration locate-animals-or-plants locate-object moonbeam pass-without-trace
    protection-from-poison spike-growth
    call-lightning conjure-animals daylight dispel-magic meld-into-stone plant-growth
    protection-from-energy revivify sleet-storm speak-with-plants water-breathing water-walk
    wind-wall
    blight charm-monster confusion conjure-minor-elementals conjure-woodland-beings
    control-water divination dominate-beast fire-shield freedom-of-movement giant-insect
    hallucinatory-terrain ice-storm locate-creature polymorph stone-shape stoneskin
    wall-of-fire
    antilife-shell awaken commune-with-nature cone-of-cold conjure-elemental contagion geas
    greater-restoration insect-plague mass-cure-wounds planar-binding reincarnate scrying
    tree-stride wall-of-stone
    conjure-fey find-the-path flesh-to-stone heal heroes-feast move-earth sunbeam
    transport-via-plants wall-of-thorns wind-walk
    fire-storm mirage-arcane plane-shift regenerate reverse-gravity symbol
    animal-shapes antipathy-sympathy befuddlement control-weather earthquake
    incendiary-cloud sunburst tsunami
    foresight shapechange storm-of-vengeance true-resurrection
  `),
  paladin: words(`
    bless command cure-wounds detect-evil-and-good detect-magic detect-poison-and-disease
    divine-favor divine-smite heroism protection-from-evil-and-good purify-food-and-drink
    searing-smite shield-of-faith
    aid find-steed gentle-repose lesser-restoration locate-object magic-weapon
    prayer-of-healing protection-from-poison shining-smite warding-bond zone-of-truth
    create-food-and-water daylight dispel-magic magic-circle remove-curse revivify
    aura-of-life banishment death-ward locate-creature
    dispel-evil-and-good geas greater-restoration raise-dead
  `),
  ranger: words(`
    alarm animal-friendship cure-wounds detect-magic detect-poison-and-disease
    ensnaring-strike entangle fog-cloud goodberry hunters-mark jump longstrider
    speak-with-animals
    aid animal-messenger barkskin darkvision enhance-ability find-traps gust-of-wind
    lesser-restoration locate-animals-or-plants locate-object magic-weapon
    pass-without-trace protection-from-poison silence spike-growth
    conjure-animals daylight dispel-magic meld-into-stone nondetection plant-growth
    protection-from-energy revivify speak-with-plants water-breathing water-walk wind-wall
    conjure-woodland-beings dominate-beast freedom-of-movement locate-creature stoneskin
    commune-with-nature greater-restoration tree-stride
  `),
  sorcerer: words(`
    acid-splash chill-touch dancing-lights elementalism fire-bolt light mage-hand mending
    message minor-illusion poison-spray prestidigitation ray-of-frost shocking-grasp
    sorcerous-burst true-strike
    burning-hands charm-person chromatic-orb color-spray comprehend-languages detect-magic
    disguise-self expeditious-retreat false-life feather-fall fog-cloud grease ice-knife
    jump mage-armor magic-missile ray-of-sickness shield silent-image sleep thunderwave
    alter-self blindness-deafness blur darkness darkvision detect-thoughts dragons-breath
    enhance-ability enlarge-reduce flame-blade flaming-sphere gust-of-wind hold-person
    invisibility knock levitate magic-weapon mind-spike mirror-image misty-step
    phantasmal-force scorching-ray see-invisibility shatter spider-climb suggestion web
    blink clairvoyance counterspell daylight dispel-magic fear fireball fly gaseous-form
    haste hypnotic-pattern lightning-bolt major-image protection-from-energy sleet-storm
    slow stinking-cloud tongues vampiric-touch water-breathing water-walk
    banishment blight charm-monster confusion dimension-door dominate-beast fire-shield
    greater-invisibility ice-storm polymorph stoneskin vitriolic-sphere wall-of-fire
    animate-objects arcane-hand cloudkill cone-of-cold creation dominate-person hold-monster
    insect-plague seeming telekinesis teleportation-circle wall-of-stone
    chain-lightning circle-of-death disintegrate eyebite flesh-to-stone freezing-sphere
    globe-of-invulnerability mass-suggestion move-earth sunbeam true-seeing
    delayed-blast-fireball etherealness finger-of-death fire-storm plane-shift
    prismatic-spray reverse-gravity teleport
    demiplane dominate-monster earthquake incendiary-cloud power-word-stun sunburst
    gate meteor-swarm power-word-kill time-stop wish
  `),
  warlock: words(`
    chill-touch eldritch-blast mage-hand minor-illusion poison-spray prestidigitation
    true-strike
    bane charm-person comprehend-languages detect-magic expeditious-retreat hellish-rebuke
    hex hideous-laughter illusory-script protection-from-evil-and-good speak-with-animals
    unseen-servant
    darkness enthrall hold-person invisibility mind-spike mirror-image misty-step
    ray-of-enfeeblement spider-climb suggestion
    counterspell dispel-magic fear fly gaseous-form hypnotic-pattern magic-circle
    major-image remove-curse tongues vampiric-touch
    banishment blight charm-monster dimension-door hallucinatory-terrain
    contact-other-plane dream hold-monster mislead planar-binding scrying
    teleportation-circle
    circle-of-death create-undead eyebite true-seeing
    etherealness finger-of-death forcecage plane-shift
    befuddlement demiplane dominate-monster glibness power-word-stun
    astral-projection foresight gate imprisonment power-word-kill true-polymorph weird
  `),
  wizard: words(`
    acid-splash chill-touch dancing-lights elementalism fire-bolt light mage-hand mending
    message minor-illusion poison-spray prestidigitation ray-of-frost shocking-grasp
    true-strike
    alarm burning-hands charm-person chromatic-orb color-spray comprehend-languages
    detect-magic disguise-self expeditious-retreat false-life feather-fall find-familiar
    floating-disk fog-cloud grease hideous-laughter ice-knife identify illusory-script jump
    longstrider mage-armor magic-missile protection-from-evil-and-good ray-of-sickness
    shield silent-image sleep thunderwave unseen-servant
    acid-arrow alter-self arcane-lock arcanists-magic-aura augury blindness-deafness blur
    continual-flame darkness darkvision detect-thoughts dragons-breath enhance-ability
    enlarge-reduce flaming-sphere gentle-repose gust-of-wind hold-person invisibility knock
    levitate locate-object magic-mouth magic-weapon mind-spike mirror-image misty-step
    phantasmal-force ray-of-enfeeblement rope-trick scorching-ray see-invisibility shatter
    spider-climb suggestion web
    animate-dead bestow-curse blink clairvoyance counterspell dispel-magic fear fireball fly
    gaseous-form glyph-of-warding haste hypnotic-pattern lightning-bolt magic-circle
    major-image nondetection phantom-steed protection-from-energy remove-curse sending
    sleet-storm slow speak-with-dead stinking-cloud tiny-hut tongues vampiric-touch
    water-breathing
    arcane-eye banishment black-tentacles blight charm-monster confusion
    conjure-minor-elementals control-water dimension-door divination fabricate
    faithful-hound fire-shield greater-invisibility hallucinatory-terrain ice-storm
    locate-creature phantasmal-killer polymorph private-sanctum resilient-sphere
    secret-chest stone-shape stoneskin vitriolic-sphere wall-of-fire
    animate-objects arcane-hand cloudkill cone-of-cold conjure-elemental contact-other-plane
    creation dominate-person dream geas hold-monster legend-lore mislead modify-memory
    passwall planar-binding scrying seeming summon-dragon telekinesis telepathic-bond
    teleportation-circle wall-of-force wall-of-stone
    chain-lightning circle-of-death contingency create-undead disintegrate eyebite
    flesh-to-stone freezing-sphere globe-of-invulnerability guards-and-wards instant-summons
    irresistible-dance magic-jar mass-suggestion move-earth programmed-illusion sunbeam
    true-seeing wall-of-ice
    arcane-sword delayed-blast-fireball etherealness finger-of-death forcecage
    magnificent-mansion mirage-arcane plane-shift prismatic-spray project-image
    reverse-gravity sequester simulacrum symbol teleport
    antimagic-field antipathy-sympathy befuddlement clone control-weather demiplane
    dominate-monster incendiary-cloud maze mind-blank power-word-stun sunburst
    astral-projection foresight gate imprisonment meteor-swarm power-word-kill
    prismatic-wall shapechange time-stop true-polymorph weird wish
  `),
};

const LISTS: Record<Edition, typeof CLASS_SPELLS> = {
  '2014': CLASS_SPELLS,
  '2024': CLASS_SPELLS_2024,
};

/** Zauberliste der Klasse im Regelstand (Kompendium-Schlüssel). */
export const classSpells = (edition: Edition, cls: DndClassKey): readonly string[] =>
  LISTS[edition][cls] ?? [];
