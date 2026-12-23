/**
 * Textproben für `parseStatblock`. Englisch 2014: aus dem SRD 5.1 (Wizards of the Coast, CC BY 4.0,
 * Nennung in srd.ts). Alles andere ist selbst geschrieben. Keine Werteblöcke aus Büchern einfügen!
 */

/** SRD 5.1, wie aus einem PDF kopiert (Zeilen umgebrochen). */
export const SRD_DRAGON = `Adult Red Dragon
Huge dragon, chaotic evil
Armor Class 19 (natural armor)
Hit Points 256 (19d12 + 133)
Speed 40 ft., climb 40 ft., fly 80 ft.
STR DEX CON INT WIS CHA
27 (+8) 10 (+0) 25 (+7) 16 (+3) 13 (+1) 21 (+5)
Saving Throws Dex +6, Con +13, Wis +7, Cha +11
Skills Perception +13, Stealth +6
Damage Immunities fire
Senses blindsight 60 ft., darkvision 120 ft., passive
Perception 23
Languages Common, Draconic
Challenge 17 (18,000 XP)
Legendary Resistance (3/Day). If the dragon fails a
saving throw, it can choose to succeed instead.
Actions
Multiattack. The dragon can use its Frightful Presence.
It then makes three attacks: one with its bite and two
with its claws.
Bite. Melee Weapon Attack: +14 to hit, reach 10 ft., one
target. Hit: 19 (2d10 + 8) piercing damage plus 7 (2d6)
fire damage.
Claw. Melee Weapon Attack: +14 to hit, reach 5 ft., one
target. Hit: 15 (2d6 + 8) slashing damage.
Tail. Melee Weapon Attack: +14 to hit, reach 15 ft., one
target. Hit: 17 (2d8 + 8) bludgeoning damage.
Frightful Presence. Each creature of the dragon’s choice
that is within 120 feet of the dragon and aware of it must
succeed on a DC 19 Wisdom saving throw or become
frightened for 1 minute. A creature can repeat the saving
throw at the end of each of its turns, ending the effect on
itself on a success.
Fire Breath (Recharge 5–6). The dragon exhales fire in a
60-foot cone. Each creature in that area must make a DC
21 Dexterity saving throw, taking 63 (18d6) fire damage
on a failed save, or half as much damage on a successful
one.
Legendary Actions
The dragon can take 3 legendary actions, choosing from
the options below. Only one legendary action option can
be used at a time and only at the end of another creature’s
turn. The dragon regains spent legendary actions at the
start of its turn.
Detect. The dragon makes a Wisdom (Perception) check.
Tail Attack. The dragon makes a tail attack.
Wing Attack (Costs 2 Actions). The dragon beats its
wings. Each creature within 10 feet of the dragon must
succeed on a DC 22 Dexterity saving throw or take 15
(2d6 + 8) bludgeoning damage and be knocked prone.
The dragon can then fly up to half its flying speed.`;

/** SRD 5.1, wie von einer Webseite (Attribute untereinander, Markdown). */
export const SRD_GHOUL = `# Ghoul
*Medium undead, chaotic evil*

**Armor Class** 12
**Hit Points** 22 (5d8)
**Speed** 30 ft.

STR
13 (+1)
DEX
15 (+2)
CON
10 (+0)
INT
7 (−2)
WIS
10 (+0)
CHA
6 (−2)

**Damage Immunities** poison
**Condition Immunities** charmed, exhaustion, poisoned
**Senses** darkvision 60 ft., passive Perception 10
**Languages** Common
**Challenge** 1 (200 XP)

### Actions
***Bite.*** *Melee Weapon Attack:* +2 to hit, reach 5 ft., one creature. *Hit:* 9 (2d6 + 2) piercing damage.

***Claws.*** *Melee Weapon Attack:* +4 to hit, reach 5 ft., one target. *Hit:* 7 (2d4 + 2) slashing damage. If the target is a creature other than an elf or undead, it must succeed on a DC 10 Constitution saving throw or be paralyzed for 1 minute. The target can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success.`;

/** SRD 5.1: Gift mit halbem Schaden, Folge bei 0 TP, Fernkampf ohne Schaden. */
export const SRD_SPIDER = `Giant Spider
Large beast, unaligned
Armor Class 14 (natural armor)
Hit Points 26 (4d10 + 4)
Speed 30 ft., climb 30 ft.
STR DEX CON INT WIS CHA
14 (+2) 16 (+3) 12 (+1) 2 (−4) 11 (+0) 4 (−3)
Skills Stealth +7
Senses blindsight 10 ft., darkvision 60 ft., passive Perception 10
Languages —
Challenge 1 (200 XP)
Spider Climb. The spider can climb difficult surfaces, including upside down on ceilings, without needing to make an ability check.
Web Walker. The spider ignores movement restrictions caused by webbing.
Actions
Bite. Melee Weapon Attack: +5 to hit, reach 5 ft., one creature. Hit: 7 (1d8 + 3) piercing damage, and the target must make a DC 11 Constitution saving throw, taking 9 (2d8) poison damage on a failed save, or half as much damage on a successful one. If the poison damage reduces the target to 0 hit points, the target is stable but poisoned for 1 hour, even after regaining hit points, and is paralyzed while poisoned in this way.
Web (Recharge 5–6). Ranged Weapon Attack: +5 to hit, range 30/60 ft., one creature. Hit: The target is restrained by webbing.`;

/** Selbst geschrieben, Aufbau wie in deutschen Büchern. */
export const GERMAN_BOOK = `NEBELSCHREITER
Großer Elementar, neutral böse
Rüstungsklasse 15 (natürliche Rüstung)
Trefferpunkte 95 (10W10 + 40)
Bewegungsrate 9 m, Fliegen 18 m (schweben)
STR GES KON INT WEI CHA
18 (+4) 14 (+2) 18 (+4) 8 (–1) 12 (+1) 10 (+0)
Rettungswürfe Kon +7, Wei +4
Fertigkeiten Heimlichkeit +5, Wahrnehmung +4
Schadensresistenzen Kälte, Säure; Hieb, Stich und Wucht durch
nichtmagische Angriffe
Schadensimmunitäten Gift
Zustandsimmunitäten Erschöpft, Vergiftet
Sinne Dunkelsicht 18 m, passive Wahrnehmung 14
Sprachen Aural
Herausforderungsgrad 6 (2.300 EP)
Feuchte Gestalt. Der Nebelschreiter kann sich durch Ritzen bewe-
gen, die 2,5 cm schmal sind. Er bleibt dabei lautlos.
Aktionen
Mehrfachangriff. Der Nebelschreiter führt drei Angriffe aus:
einen mit seinem Biss und zwei mit seinen Klauen.
Biss. Nahkampfwaffenangriff: +7 auf Treffer, Reichweite 1,5 m,
ein Ziel. Treffer: 13 (2W8 + 4) Stichschaden plus 7 (2W6)
Kälteschaden.
Klaue. Nahkampfwaffenangriff: +7 auf Treffer, Reichweite 3 m,
ein Ziel innerhalb der Reichweite. Treffer: 11 (2W6 + 4)
Hiebschaden, und das Ziel muss einen SG-15-Stärkerettungswurf
bestehen, oder es wird umgestoßen und ist liegend.
Eisiger Atem (Aufladung 5–6). Der Nebelschreiter atmet in einem
Kegel von 9 m aus. Jede Kreatur im Bereich muss einen
Konstitutionsrettungswurf gegen SG 15 ausführen und erleidet
bei einem Misserfolg 27 (6W8) Kälteschaden, bei einem Erfolg
die Hälfte.
Reaktionen
Ausweichen im Dunst. Wird er getroffen, halbiert er den Schaden.
Legendäre Aktionen
Der Nebelschreiter kann zwei legendäre Aktionen ausführen.
Gleiten. Er bewegt sich bis zur Hälfte seiner Bewegungsrate.
Klauenhieb (kostet 2 Aktionen). Er führt einen Klauenangriff aus.
Hortaktionen
Bei Initiative 20 wirkt der Hort.
• Dichter Nebel steigt auf, bis zur nächsten Runde ist alles verschleiert.
• Der Boden gefriert.`;

/** Selbst geschrieben, Aufbau von 2024. */
export const MODERN = `Lantern Warden
Medium Construct, Lawful Neutral
AC 16 Initiative +4 (14)
HP 60 (8d8 + 24)
Speed 30 ft.
Mod Save Mod Save Mod Save
STR 16 +3 +5 DEX 12 +1 +1 CON 16 +3 +3
INT 8 −1 −1 WIS 14 +2 +4 CHA 6 −2 −2
Skills Perception +4
Immunities Poison, Psychic; Charmed, Poisoned
Gear Lantern, Spear
Senses Darkvision 60 ft.; Passive Perception 14
Languages Understands Common but can’t speak
CR 4 (XP 1,100; PB +2)
Traits
Steady Glow. The warden sheds Bright Light in a 20-foot radius.
Legendary Resistance (2/Day, or 3/Day in Lair). If the warden fails a saving throw, it can choose to succeed instead.
Actions
Multiattack. The warden makes two attacks, using Hooked Spear or Light Bolt in any combination.
Hooked Spear. Melee Attack Roll: +5, reach 10 ft. Hit: 8 (1d10 + 3) Piercing damage plus 3 (1d6) Radiant damage.
Light Bolt. Ranged Attack Roll: +4, range 60 ft. Hit: 9 (2d6 + 2) Radiant damage.
Blinding Flare (Recharge 6). Constitution Saving Throw: DC 13, each creature in a 15-foot Emanation originating from the warden. Failure: 18 (4d8) Radiant damage, and the target has the Blinded condition until the end of its next turn. Success: Half damage only.
Bonus Actions
Dim. The warden puts out its light.
Reactions
Riposte. Trigger: A creature misses the warden. Response: Melee Attack Roll: +5, reach 5 ft. Hit: 5 (1d4 + 3) Piercing damage.`;

/** Zauberwirker, selbst geschrieben. */
export const CASTER = `Marsh Hermit
Medium humanoid (any race), any alignment
Armor Class 12
Hit Points 40 (9d8)
Speed 30 ft.
STR DEX CON INT WIS CHA
10 (+0) 14 (+2) 10 (+0) 12 (+1) 17 (+3) 11 (+0)
Skills Nature +4, Basket Weaving +9
Senses passive Perception 13
Languages Common
Challenge 1/2 (100 XP)
Spellcasting. The hermit is a 4th-level spellcaster. Its spell-
casting ability is Wisdom (spell save DC 13, +5 to hit with
spell attacks). It has the following spells prepared:
Cantrips (at will): druidcraft, produce flame
1st level (4 slots): entangle, fog cloud,
healing word
2nd level (3 slots): barkskin
Sure Step. The hermit ignores difficult terrain made of mud.
Actions
Staff. Melee Weapon Attack: +2 to hit, reach 5 ft., one target. Hit: 1 bludgeoning damage.`;

/** Kurzform von Shadowdark, selbst geschrieben. */
export const SHADOWDARK_EN = `ROOT STALKER
A knot of wet roots that walks on
three legs.
AC 13, HP 14, ATK 2 lash +4 (1d8 + grab) or 1 thorn (far)
+2 (1d4), MV near (climb), S +3, D +1, C +2, I -3, W +0,
Ch -4, AL C, LV 3
Grab. The target is stuck until it passes a DC 12 Strength check.
Mudborn. Half damage from fire.`;

export const SHADOWDARK_DE = `Pfützengeist
RK 12, TP 5, ATK 1 Schwall +2 (1W6), BEW nah, S -2, G +2, K +1, I -1, W +0, Ch -1, GES N, ST 1
Fließend. Passt durch jeden Spalt.`;
