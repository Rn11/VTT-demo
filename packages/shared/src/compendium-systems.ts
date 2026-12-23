import type { CompendiumEntry, CreatureAttack, CreatureStats, Portrait } from './compendium';
import type { EntryEn } from './compendium-i18n';
import { SD_HIGHER_SPELLS } from './sd-spells';
import { sdSpellDc } from './sd-magic';
import { CREATURE_ATTACK_FIELD, CREATURE_LAYOUT, type CreatureSystem } from './creature-edit';
import { MB_ARMORS, MB_CREATURES, MB_GEAR, MB_POWERS, MB_WEAPONS } from './mb-compendium-data';
import type { MbItemIn } from './mb-compendium-data';

/**
 * Eingebaute Kompendium-Einträge für Call of Cthulhu, Delta Green, Shadowdark und Mörk Borg.
 * Alles selbst geschrieben und generisch (keine Texte oder Werte aus Verlagsbüchern);
 * Namen klassischer Kreaturen stammen aus gemeinfreien Erzählungen (H. P. Lovecraft, † 1937).
 * Jeder Text liegt deutsch und englisch vor ([de, en]).
 */

type Bi = [string, string];

type System = CreatureSystem;
const TYPE_FIELD = (s: System) => CREATURE_LAYOUT[s].type;
const NOTES_FIELD = (s: System) => CREATURE_LAYOUT[s].notes;

const PREFIX: Record<System, string> = {
  coc7: 'coc',
  deltagreen: 'dg',
  shadowdark: 'sd',
  morkborg: 'mb',
};

const entries: CompendiumEntry[] = [];
const en: [string, EntryEn][] = [];

function base(
  system: System,
  kind: CompendiumEntry['kind'],
  key: string,
  [name, nameEn]: Bi,
  [meta, metaEn]: Bi,
  [text, textEn]: Bi,
): CompendiumEntry {
  const id = `${PREFIX[system]}-${kind[0]}-${key}`;
  en.push([id, { meta: metaEn, text: textEn }]);
  return {
    id,
    kind,
    name,
    nameEn,
    meta,
    text,
    roll: '',
    level: null,
    uses: null,
    monster: null,
    system,
    creature: null,
    assetId: null,
    source: 'builtin',
  };
}

interface AttackIn {
  name: Bi;
  text: Bi;
  skill: number | null;
  damage: string;
}
const atk = (name: Bi, skill: number | null, damage: string, text: Bi): AttackIn => ({
  name,
  skill,
  damage,
  text,
});

interface CreatureIn {
  name: Bi;
  type: Bi;
  meta: Bi;
  text: Bi;
  notes: Bi;
  portrait: Portrait;
  size?: number;
  values: Record<string, number | string>;
  attacks: AttackIn[];
}

function creature(system: System, key: string, c: CreatureIn): void {
  const e = base(system, 'monster', key, c.name, c.meta, c.text);
  const attacks: CreatureAttack[] = c.attacks.map((a) => ({
    name: a.name[0],
    text: a.text[0],
    skill: a.skill,
    damage: a.damage,
  }));
  const stats: CreatureStats = {
    values: { ...c.values, [TYPE_FIELD(system)]: c.type[0], [NOTES_FIELD(system)]: c.notes[0] },
    attacks,
    portrait: c.portrait,
    size: c.size ?? 1,
  };
  const overlay = en[en.length - 1]![1];
  overlay.values = { [TYPE_FIELD(system)]: c.type[1], [NOTES_FIELD(system)]: c.notes[1] };
  overlay.attacks = c.attacks.map((a) => [a.name[1], a.text[1]]);
  entries.push({ ...e, creature: stats });
}

function item(
  system: System,
  key: string,
  name: Bi,
  meta: Bi,
  roll: string,
  text: Bi,
  uses: number | null = null,
): void {
  entries.push({ ...base(system, 'item', key, name, meta, text), roll, uses });
}

function spell(
  system: System,
  key: string,
  name: Bi,
  level: number,
  meta: Bi,
  roll: string,
  text: Bi,
): void {
  entries.push({
    ...base(system, 'spell', key, name, meta, text),
    roll,
    level,
    // Auch mit englischer Kurzinfo („focus“) erkennbar.
    ...(/Konzentration/.test(meta[0]) ? { concentration: true } : {}),
  });
}

/* ---------------- Call of Cthulhu (1920er) ---------------- */

const coc = (key: string, c: CreatureIn) => creature('coc7', key, c);
const SAN = (loss: string): Bi => [`Stabilitätsverlust ${loss}`, `Sanity loss ${loss}`];
const cocMeta = (hp: number, loss: string): Bi => [
  `Kreatur · TP ${hp} · ${SAN(loss)[0]}`,
  `Creature · HP ${hp} · ${SAN(loss)[1]}`,
];

coc('cultist', {
  name: ['Kultist', 'Cultist'],
  type: ['Mensch', 'Human'],
  meta: cocMeta(11, '0'),
  text: [
    'Gewöhnliche Leute, die im Verborgenen etwas Uraltes anbeten.',
    'Ordinary people who worship something ancient in secret.',
  ],
  notes: [
    'Kennt vielleicht ein oder zwei Rituale. Flieht, wenn der Anführer fällt.',
    'May know one or two rituals. Flees when the leader falls.',
  ],
  portrait: 'npc',
  values: {
    str: 55,
    con: 50,
    siz: 60,
    dex: 55,
    int: 55,
    pow: 60,
    hp: 11,
    mp: 12,
    mov: 8,
    dodge: 27,
  },
  attacks: [
    atk(['Opfermesser', 'Ritual knife'], 40, '1d4+1d4', [
      '1W4 + Schadensbonus.',
      '1d4 + damage bonus.',
    ]),
    atk(['Faustschlag', 'Punch'], 50, '1d3', ['1W3.', '1d3.']),
  ],
});
coc('ghoul', {
  name: ['Ghul', 'Ghoul'],
  type: ['Leichenfresser', 'Corpse eater'],
  meta: cocMeta(13, '0/1W6'),
  text: [
    'Hündisch gebeugte Gestalten mit gummiartiger Haut, die unter Friedhöfen hausen.',
    'Hunched, dog-like figures with rubbery skin that dwell beneath graveyards.',
  ],
  notes: [
    'Hält sich an Gruppen; greift Einzelne im Dunkeln an. Lässt nach einem Biss nur mit ST-Wurf los.',
    'Sticks to packs; attacks loners in the dark. Only lets go of a bite after a STR roll.',
  ],
  portrait: 'zombie',
  values: {
    str: 80,
    con: 65,
    siz: 65,
    dex: 65,
    int: 65,
    pow: 65,
    hp: 13,
    mp: 13,
    mov: 9,
    dodge: 32,
  },
  attacks: [
    atk(['Klauen', 'Claws'], 40, '1d6+1d4', ['1W6 + Schadensbonus.', '1d6 + damage bonus.']),
    atk(['Biss', 'Bite'], 40, '1d6', [
      '1W6, beißt sich fest (jede Runde automatisch 1W4).',
      '1d6, holds on (1d4 automatically each round).',
    ]),
  ],
});
coc('deep-one', {
  name: ['Tiefes Wesen', 'Deep One'],
  type: ['Amphibisches Wesen', 'Amphibian being'],
  meta: cocMeta(16, '0/1W6'),
  text: [
    'Fischäugige Bewohner der Tiefsee, die sich mit Küstenorten verbünden.',
    'Fish-eyed dwellers of the deep sea that make pacts with coastal towns.',
  ],
  notes: [
    'Schuppen: 1 Punkt Panzerung. Schwimmen 10. Tritt meist in Gruppen aus dem Wasser.',
    'Scales: 1 point of armor. Swim 10. Usually emerges from the water in groups.',
  ],
  portrait: 'horror',
  values: {
    str: 85,
    con: 80,
    siz: 85,
    dex: 50,
    int: 65,
    pow: 50,
    hp: 16,
    armor: 1,
    mp: 10,
    mov: 8,
    dodge: 25,
  },
  attacks: [
    atk(['Klaue', 'Claw'], 45, '1d6+1d4', ['1W6 + Schadensbonus.', '1d6 + damage bonus.']),
    atk(['Harpune', 'Harpoon'], 30, '1d8+1d4', [
      'Fernkampf, 1W8 + Schadensbonus.',
      'Ranged, 1d8 + damage bonus.',
    ]),
  ],
});
coc('mi-go', {
  name: ['Mi-Go', 'Mi-Go'],
  type: ['Pilzartiger Besucher', 'Fungoid visitor'],
  meta: cocMeta(10, '0/1W6'),
  text: [
    'Geflügelte, krebsartige Pilzwesen von jenseits der Sterne, die in Bergen schürfen.',
    'Winged, crab-like fungi from beyond the stars that mine in the mountains.',
  ],
  notes: [
    'Fliegen 12. Ihre Geräte sind unbegreiflich; Fotos zeigen sie nur verschwommen.',
    'Fly 12. Their devices are incomprehensible; photographs show them only as a blur.',
  ],
  portrait: 'horror',
  values: {
    str: 50,
    con: 50,
    siz: 50,
    dex: 70,
    int: 80,
    pow: 65,
    hp: 10,
    mp: 13,
    mov: 7,
    dodge: 35,
  },
  attacks: [
    atk(['Zangen', 'Pincers'], 45, '1d6', [
      '1W6, danach Ringen möglich.',
      '1d6, may then grapple.',
    ]),
    atk(['Fremdes Gerät', 'Alien device'], 40, '1d10', [
      'Fernkampf, 1W10 Stromschlag; KO-Probe oder 1 Runde betäubt.',
      'Ranged, 1d10 shock; CON roll or stunned for 1 round.',
    ]),
  ],
});
coc('shoggoth', {
  name: ['Shoggoth', 'Shoggoth'],
  type: ['Protoplasmische Masse', 'Protoplasmic mass'],
  meta: cocMeta(60, '1W6/1W20'),
  text: [
    'Eine gewaltige, schillernde Masse voller Augen und Münder, die Gänge ausfüllt.',
    'A vast, iridescent mass full of eyes and mouths that fills entire tunnels.',
  ],
  notes: [
    'Füllt den Gang aus und rollt alles nieder. Regeneriert 2 TP pro Runde. Feuer und Elektrizität halbieren nicht.',
    'Fills the corridor and rolls over everything. Regenerates 2 HP per round. Fire and electricity deal full damage.',
  ],
  portrait: 'ooze',
  size: 3,
  values: {
    str: 250,
    con: 150,
    siz: 300,
    dex: 20,
    int: 35,
    pow: 50,
    hp: 60,
    mp: 10,
    mov: 10,
    dodge: 10,
  },
  attacks: [
    atk(['Zermalmen', 'Crush'], 70, '8d6', [
      'Alle Ziele in Reichweite; wer erfasst wird, wird verschlungen.',
      'Every target in reach; anyone caught is engulfed.',
    ]),
  ],
});
coc('guard-dog', {
  name: ['Wachhund', 'Guard dog'],
  type: ['Tier', 'Animal'],
  meta: cocMeta(9, '0'),
  text: [
    'Abgerichteter Hund auf einem Anwesen oder Schrottplatz.',
    'Trained dog guarding an estate or scrapyard.',
  ],
  notes: [
    'Schlägt an, bevor er angreift (Horchen +20 %).',
    'Barks before it attacks (Listen +20%).',
  ],
  portrait: 'beast',
  values: {
    str: 40,
    con: 55,
    siz: 35,
    dex: 70,
    int: 10,
    pow: 30,
    hp: 9,
    mp: 6,
    mov: 12,
    dodge: 42,
  },
  attacks: [atk(['Biss', 'Bite'], 50, '1d6', ['1W6.', '1d6.'])],
});

item(
  'coc7',
  'revolver',
  ['Revolver (.38)', 'Revolver (.38)'],
  ['Faustfeuerwaffe · 15 m · 6 Schuss', 'Handgun · 15 yd · 6 shots'],
  '1d10',
  ['1W10, Schüsse pro Runde 1 (3).', '1d10, shots per round 1 (3).'],
  6,
);
item(
  'coc7',
  'shotgun',
  ['Schrotflinte', 'Shotgun'],
  ['Flinte · 10/20/50 m · 2 Schuss', 'Shotgun · 10/20/50 yd · 2 shots'],
  '4d6',
  ['4W6 / 2W6 / 1W6 je nach Entfernung.', '4d6 / 2d6 / 1d6 by range.'],
  2,
);
item('coc7', 'knife', ['Klappmesser', 'Pocket knife'], ['Nahkampf', 'Melee'], '1d4', [
  '1W4 + Schadensbonus.',
  '1d4 + damage bonus.',
]);
item(
  'coc7',
  'dynamite',
  ['Dynamitstange', 'Stick of dynamite'],
  ['Wurf · Radius 3 m', 'Thrown · 3 yd radius'],
  '4d10',
  ['4W10, halber Schaden je weitere 3 m.', '4d10, half damage per further 3 yd.'],
);
item('coc7', 'kerosene', ['Petroleum', 'Kerosene'], ['Ausrüstung', 'Gear'], '', [
  'Füllt eine Sturmlaterne für etwa 6 Stunden.',
  'Fuels a storm lantern for about 6 hours.',
]);
item(
  'coc7',
  'lantern',
  ['Sturmlaterne', 'Storm lantern'],
  ['Ausrüstung · Petroleum', 'Gear · kerosene'],
  '',
  [
    'Leuchtet etwa 6 Stunden, geht im Wind nicht aus.',
    'Burns for about 6 hours, stays lit in the wind.',
  ],
);
item(
  'coc7',
  'first-aid',
  ['Verbandstasche', 'First aid kit'],
  ['Ausrüstung · 5 Anwendungen', 'Gear · 5 uses'],
  '',
  ['Bonuswürfel auf Erste Hilfe.', 'Bonus die on First Aid.'],
  5,
);
item(
  'coc7',
  'journal',
  ['Verschlissenes Tagebuch', 'Worn journal'],
  ['Okkultes Buch · Lesedauer 2 Wochen', 'Occult tome · 2 weeks to study'],
  '1d4',
  [
    'Lesen kostet 1W4 Stabilität, bringt +2 % Okkultismus und vielleicht ein Ritual.',
    'Reading costs 1d4 Sanity, grants +2% Occult and perhaps a ritual.',
  ],
);

spell(
  'coc7',
  'ward',
  ['Bannzeichen', 'Warding sign'],
  1,
  ['Ritual · 5 MP · 1W4 Stabilität', 'Ritual · 5 MP · 1d4 Sanity'],
  '1d4',
  [
    'Ein mit Kreide gezogenes Zeichen hält eine Kreatur eine Nacht lang fern (MA-Vergleich).',
    'A chalk sign keeps one creature away for a night (opposed POW).',
  ],
);
spell(
  'coc7',
  'glimpse',
  ['Blick hinter den Schleier', 'Glimpse beyond the veil'],
  1,
  ['Ritual · 3 MP · 1W6 Stabilität', 'Ritual · 3 MP · 1d6 Sanity'],
  '1d6',
  [
    'Für eine Minute sieht der Wirker, was an diesem Ort unsichtbar umgeht.',
    'For one minute the caster sees whatever unseen thing haunts this place.',
  ],
);
spell(
  'coc7',
  'wither',
  ['Glied verdorren lassen', 'Withering touch'],
  2,
  ['Ritual · 8 MP · 1W8 Stabilität', 'Ritual · 8 MP · 1d8 Sanity'],
  '1d8',
  [
    'Berührung: Ziel verliert 1W8 TP, ein Arm oder Bein wird unbrauchbar (KO-Probe halbiert).',
    'Touch: target loses 1d8 HP and a limb becomes useless (CON roll halves).',
  ],
);
spell(
  'coc7',
  'call',
  ['Herbeirufung', 'Summoning'],
  3,
  ['Ritual · 10+ MP · 1W10 Stabilität', 'Ritual · 10+ MP · 1d10 Sanity'],
  '1d10',
  [
    'Ruft eine Kreatur herbei – ob sie gehorcht, ist eine andere Frage.',
    'Calls a creature – whether it obeys is another matter.',
  ],
);

/* ---------------- Delta Green (Gegenwart) ---------------- */

const dg = (key: string, c: CreatureIn) => creature('deltagreen', key, c);
const dgMeta = (kind: Bi, hp: number, loss: string): Bi => [
  `${kind[0]} · TP ${hp} · SAN-Verlust ${loss}`,
  `${kind[1]} · HP ${hp} · SAN loss ${loss}`,
];
const HUMAN: Bi = ['Mensch', 'Human'];
const UNNATURAL: Bi = ['Unnatürlich', 'Unnatural'];

dg('cultist', {
  name: ['Bewaffneter Kultist', 'Armed cultist'],
  type: HUMAN,
  meta: dgMeta(HUMAN, 11, '0'),
  text: [
    'Gläubiger einer verbotenen Lehre, bereit zu töten.',
    'Believer in a forbidden teaching, willing to kill.',
  ],
  notes: [
    'Wachsamkeit 40 %, Ausweichen 30 %. Kennt vielleicht ein Ritual.',
    'Alertness 40%, Dodge 30%. May know one ritual.',
  ],
  portrait: 'npc',
  values: {
    str: 11,
    con: 11,
    dex: 11,
    int: 10,
    pow: 11,
    cha: 10,
    hp: 11,
    wp: 11,
    alertness: 40,
    dodge: 30,
    firearms: 40,
    melee: 30,
  },
  attacks: [
    atk(['Pistole', 'Pistol'], 40, '1d10', ['1W10.', '1d10.']),
    atk(['Messer', 'Knife'], 30, '1d4', ['1W4.', '1d4.']),
  ],
});
dg('contractor', {
  name: ['Sicherheitsdienstler', 'Private contractor'],
  type: HUMAN,
  meta: dgMeta(HUMAN, 13, '0'),
  text: [
    'Bezahlte Bewaffnete, die etwas bewachen, das sie nicht verstehen.',
    'Paid guns guarding something they do not understand.',
  ],
  notes: [
    'Schutzweste: Panzerung 3. Wachsamkeit 50 %. Funkt Verstärkung herbei.',
    'Body armor: Armor 3. Alertness 50%. Radios for backup.',
  ],
  portrait: 'agent',
  values: {
    str: 13,
    con: 13,
    dex: 12,
    int: 11,
    pow: 11,
    cha: 10,
    hp: 13,
    armor: 3,
    wp: 11,
    alertness: 50,
    dodge: 35,
    firearms: 50,
    melee: 50,
  },
  attacks: [
    atk(['Sturmgewehr', 'Rifle'], 50, '1d12', [
      '1W12, Feuerstoß möglich.',
      '1d12, burst fire possible.',
    ]),
    atk(['Waffenloser Kampf', 'Unarmed combat'], 50, '1d4+1', ['1W4+1.', '1d4+1.']),
  ],
});
dg('infected', {
  name: ['Infizierter', 'Infected'],
  type: UNNATURAL,
  meta: dgMeta(UNNATURAL, 15, '0/1W6'),
  text: [
    'Ein Mensch, in dem etwas anderes wächst. Er spürt keinen Schmerz mehr.',
    'A person in whom something else is growing. They no longer feel pain.',
  ],
  notes: [
    'Ignoriert Schmerz und Betäubung. Biss überträgt den Befall (KO×5 widerstehen).',
    'Ignores pain and stun. Bite transmits the infestation (resist with CON×5).',
  ],
  portrait: 'zombie',
  values: {
    str: 14,
    con: 16,
    dex: 8,
    int: 3,
    pow: 5,
    cha: 1,
    hp: 15,
    wp: 5,
    alertness: 30,
    melee: 40,
  },
  attacks: [
    atk(['Packen', 'Grab'], 40, '1d6', ['1W6, danach festgehalten.', '1d6, target is then held.']),
    atk(['Biss', 'Bite'], 40, '1d4', ['Nur gegen Festgehaltene.', 'Only against held targets.']),
  ],
});
dg('hungry-shape', {
  name: ['Hungrige Gestalt', 'Hungry shape'],
  type: UNNATURAL,
  meta: dgMeta(UNNATURAL, 19, '1/1W8'),
  text: [
    'Ein Ding aus Gliedern und Dunkelheit, das sich durch Lüftungsschächte zwängt.',
    'A thing of limbs and darkness that squeezes through air ducts.',
  ],
  notes: [
    'Panzerung 5. Kugeln richten nur halben Schaden an. Meidet helles Licht.',
    'Armor 5. Bullets deal half damage. Shuns bright light.',
  ],
  portrait: 'horror',
  size: 2,
  values: {
    str: 20,
    con: 18,
    dex: 14,
    int: 12,
    pow: 16,
    cha: 1,
    hp: 19,
    armor: 5,
    wp: 16,
    alertness: 60,
    stealth: 70,
    melee: 50,
  },
  attacks: [
    atk(['Tentakel', 'Tentacle'], 50, '1d10', [
      '1W10, zieht das Ziel 3 m heran.',
      '1d10, drags the target 3 m closer.',
    ]),
  ],
});
dg('visitor', {
  name: ['Gesichtsloser Besucher', 'Faceless visitor'],
  type: UNNATURAL,
  meta: dgMeta(UNNATURAL, 10, '1/1W6'),
  text: [
    'Eine hagere Gestalt im Anzug. Wer ihr Gesicht beschreiben soll, kann es nicht.',
    'A gaunt figure in a suit. No one can describe its face.',
  ],
  notes: [
    'Löscht Erinnerungen (WK-Vergleich). Verschwindet, sobald niemand hinsieht.',
    'Erases memories (opposed POW). Vanishes as soon as nobody is looking.',
  ],
  portrait: 'agent',
  values: {
    str: 10,
    con: 10,
    dex: 12,
    int: 18,
    pow: 20,
    cha: 4,
    hp: 10,
    wp: 20,
    alertness: 80,
    persuade: 70,
  },
  attacks: [
    atk(['Gedankengriff', 'Mind grip'], 60, '1d6', [
      '1W6 WK-Verlust, Ziel verliert die letzte Stunde.',
      '1d6 WP loss, target forgets the last hour.',
    ]),
  ],
});
dg('dog', {
  name: ['Diensthund', 'Service dog'],
  type: ['Tier', 'Animal'],
  meta: dgMeta(['Tier', 'Animal'], 9, '0'),
  text: ['Abgerichteter Spür- oder Schutzhund.', 'Trained detection or protection dog.'],
  notes: ['Wachsamkeit 70 %, Spurensuche per Geruch.', 'Alertness 70%, tracks by scent.'],
  portrait: 'beast',
  values: {
    str: 8,
    con: 11,
    dex: 14,
    int: 4,
    pow: 8,
    cha: 6,
    hp: 9,
    wp: 8,
    alertness: 70,
    melee: 50,
  },
  attacks: [atk(['Biss', 'Bite'], 50, '1d6', ['1W6.', '1d6.'])],
});

item(
  'deltagreen',
  'pistol',
  ['Pistole (9 mm)', 'Pistol (9 mm)'],
  ['Schusswaffe · 15 m · 15 Schuss', 'Firearm · 15 m · 15 rounds'],
  '1d10',
  ['1W10.', '1d10.'],
  15,
);
item(
  'deltagreen',
  'rifle',
  ['Sturmgewehr', 'Assault rifle'],
  ['Schusswaffe · 100 m · Feuerstoß', 'Firearm · 100 m · burst fire'],
  '1d12',
  [
    '1W12; ein Feuerstoß würfelt Tödlichkeit 10 % statt Schaden.',
    '1d12; a burst rolls lethality 10% instead of damage.',
  ],
  30,
);
item('deltagreen', 'vest', ['Schutzweste', 'Body armor'], ['Panzerung 3', 'Armor 3'], '', [
  'Zieht 3 Punkte von jedem Schaden durch Kugeln und Klingen ab.',
  'Subtracts 3 points from each bullet or blade hit.',
]);
item(
  'deltagreen',
  'flashlight',
  ['Taktische Taschenlampe', 'Tactical flashlight'],
  ['Ausrüstung', 'Gear'],
  '',
  ['Blendet auf kurze Entfernung (Ziel −20 %).', 'Blinds at close range (target −20%).'],
);
item(
  'deltagreen',
  'trauma-kit',
  ['Notfallset', 'Trauma kit'],
  ['Ausrüstung · 5 Anwendungen', 'Gear · 5 uses'],
  '1d4',
  ['Erste Hilfe heilt 1W4 TP.', 'First Aid heals 1d4 HP.'],
  5,
);
item('deltagreen', 'badge', ['Dienstausweis', 'Federal ID'], ['Ausrüstung', 'Gear'], '', [
  'Öffnet Türen – und sorgt für unbequeme Fragen.',
  'Opens doors – and invites awkward questions.',
]);

spell(
  'deltagreen',
  'circle',
  ['Schutzkreis', 'Circle of protection'],
  1,
  ['Ritual · 6 WK · 1W4 SAN', 'Ritual · 6 WP · 1d4 SAN'],
  '1d4',
  [
    'Ein Kreis aus Salz und Zeichen hält Unnatürliches eine Nacht lang draußen.',
    'A circle of salt and signs keeps the unnatural out for one night.',
  ],
);
spell(
  'deltagreen',
  'farsight',
  ['Fernsicht', 'Far sight'],
  1,
  ['Ritual · 4 WK · 1W6 SAN', 'Ritual · 4 WP · 1d6 SAN'],
  '1d6',
  ['Sieht durch die Augen eines Tieres in der Nähe.', 'See through the eyes of a nearby animal.'],
);
spell(
  'deltagreen',
  'compel',
  ['Einflüsterung', 'Compulsion'],
  2,
  ['Ritual · 8 WK · 1W8 SAN', 'Ritual · 8 WP · 1d8 SAN'],
  '1d8',
  [
    'Ein Mensch befolgt einen kurzen Befehl (WK-Vergleich).',
    'A person obeys a short command (opposed POW).',
  ],
);

/* ---------------- Shadowdark ---------------- */

const sd = (key: string, c: CreatureIn) => creature('shadowdark', key, c);
const sdMeta = (lv: number, ac: number, al: string): Bi => [
  `Stufe ${lv} · RK ${ac} · ${al}`,
  `Level ${lv} · AC ${ac} · ${al}`,
];
/** Shadowdark-Werte: Attributs-Modifikator → Wert für den Bogen (Mod +2 → 14). */
const abil = (mods: [number, number, number, number, number, number]) => {
  const k = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  return Object.fromEntries(mods.map((m, i) => [k[i]!, 10 + m * 2]));
};
const MONSTER: Bi = ['Monster', 'Monster'];

sd('giant-rat', {
  name: ['Riesenratte', 'Giant rat'],
  type: ['Tier', 'Beast'],
  meta: sdMeta(0, 12, 'N'),
  text: [
    'Räudige Ratten so groß wie Katzen, immer in Schwärmen.',
    'Mangy rats the size of cats, always in swarms.',
  ],
  notes: [
    'Krankheit: Biss, KON-Probe SG 9 oder 1 Tag lang Nachteil auf alles.',
    'Disease: bite, DC 9 CON check or disadvantage on everything for 1 day.',
  ],
  portrait: 'beast',
  values: {
    ...abil([-3, 2, 0, -4, 1, -3]),
    class: MONSTER[0],
    level: 0,
    alignment: 'N',
    ac: 12,
    hpMax: 3,
    hp: 3,
  },
  attacks: [atk(['Biss', 'Bite'], 1, '1d4', ['1W4 + Krankheit.', '1d4 + disease.'])],
});
sd('goblin', {
  name: ['Goblin', 'Goblin'],
  type: ['Humanoide', 'Humanoid'],
  meta: sdMeta(1, 11, 'C'),
  text: ['Kleine, grausame Plünderer, die Fallen lieben.', 'Small, cruel raiders who love traps.'],
  notes: [
    'Hinterhalt: Vorteil auf den ersten Angriff aus dem Versteck.',
    'Ambush: advantage on the first attack from hiding.',
  ],
  portrait: 'monster',
  values: {
    ...abil([0, 1, 1, 0, -1, -1]),
    class: MONSTER[0],
    level: 1,
    alignment: 'C',
    ac: 11,
    hpMax: 5,
    hp: 5,
  },
  attacks: [
    atk(['Speer', 'Spear'], 1, '1d6', ['Nahkampf oder Wurf, 1W6.', 'Melee or thrown, 1d6.']),
    atk(['Kurzbogen', 'Shortbow'], 1, '1d4', ['Fernkampf, 1W4.', 'Ranged, 1d4.']),
  ],
});
sd('skeleton', {
  name: ['Skelettwächter', 'Skeleton guard'],
  type: ['Untoter', 'Undead'],
  meta: sdMeta(2, 13, 'C'),
  text: [
    'Knochen in rostiger Rüstung, die eine längst vergessene Gruft bewachen.',
    'Bones in rusty armor guarding a long-forgotten tomb.',
  ],
  notes: [
    'Untot: immun gegen Gift und Furcht. Wucht richtet doppelten Schaden an.',
    'Undead: immune to poison and fear. Bludgeoning deals double damage.',
  ],
  portrait: 'skeleton',
  values: {
    ...abil([1, 0, 1, -3, 0, -3]),
    class: MONSTER[0],
    level: 2,
    alignment: 'C',
    ac: 13,
    hpMax: 11,
    hp: 11,
  },
  attacks: [atk(['Rostiges Schwert', 'Rusty sword'], 1, '1d6', ['1W6.', '1d6.'])],
});
sd('dire-wolf', {
  name: ['Schattenwolf', 'Shadow wolf'],
  type: ['Tier', 'Beast'],
  meta: sdMeta(3, 12, 'N'),
  text: [
    'Pechschwarzer Wolf, der in mondlosen Nächten jagt.',
    'Pitch-black wolf that hunts on moonless nights.',
  ],
  notes: [
    'Rudel: +1 auf Angriffe, wenn ein weiterer Wolf am Ziel steht.',
    'Pack: +1 to attacks if another wolf is next to the target.',
  ],
  portrait: 'beast',
  values: {
    ...abil([2, 2, 1, -3, 1, -2]),
    class: MONSTER[0],
    level: 3,
    alignment: 'N',
    ac: 12,
    hpMax: 14,
    hp: 14,
  },
  attacks: [
    atk(['Biss', 'Bite'], 3, '1d8', [
      '1W8; STÄ-Probe SG 12 oder liegend.',
      '1d8; DC 12 STR check or knocked prone.',
    ]),
  ],
});
sd('acid-ooze', {
  name: ['Säureschleim', 'Acid ooze'],
  type: ['Schleim', 'Ooze'],
  meta: sdMeta(4, 9, 'N'),
  text: [
    'Ein zitternder grüner Haufen, der Metall und Fleisch zersetzt.',
    'A quivering green heap that dissolves metal and flesh.',
  ],
  notes: [
    'Zersetzen: Metallwaffen, die treffen, erhalten −1 auf Schaden. Klettert an Decken.',
    'Corrode: metal weapons that hit it get −1 to damage. Climbs on ceilings.',
  ],
  portrait: 'ooze',
  size: 2,
  values: {
    ...abil([2, -2, 3, -4, -3, -4]),
    class: MONSTER[0],
    level: 4,
    alignment: 'N',
    ac: 9,
    hpMax: 20,
    hp: 20,
  },
  attacks: [atk(['Scheinfuß', 'Pseudopod'], 3, '1d8', ['1W8 Säure.', '1d8 acid.'])],
});
sd('cave-drake', {
  name: ['Höhlendrache', 'Cave drake'],
  type: ['Drache', 'Dragon'],
  meta: sdMeta(8, 15, 'C'),
  text: [
    'Ein junger Drache, der in der Tiefe auf einem kleinen Hort schläft.',
    'A young dragon sleeping on a small hoard in the deep.',
  ],
  notes: [
    'Feuerodem (1×/3 Runden): Kegel 9 m, GES-Probe SG 15 oder 3W8.',
    'Fire breath (1/3 rounds): 30-ft cone, DC 15 DEX check or 3d8.',
  ],
  portrait: 'dragon',
  size: 2,
  values: {
    ...abil([4, 1, 3, 1, 2, 2]),
    class: MONSTER[0],
    level: 8,
    alignment: 'C',
    ac: 15,
    hpMax: 40,
    hp: 40,
  },
  attacks: [
    atk(['Biss', 'Bite'], 6, '2d8', ['2W8.', '2d8.']),
    atk(['Feuerodem', 'Fire breath'], null, '3d8', [
      'Kegel 9 m, GES-Probe SG 15.',
      '30-ft cone, DC 15 DEX check.',
    ]),
  ],
});

item(
  'shadowdark',
  'torch',
  ['Fackel', 'Torch'],
  ['Ausrüstung · 1 Platz · 1 Stunde', 'Gear · 1 slot · 1 hour'],
  '',
  [
    'Licht im Umkreis von 9 m – in echter Zeit gemessen.',
    'Light within 30 ft – tracked in real time.',
  ],
);
item(
  'shadowdark',
  'lantern',
  ['Laterne', 'Lantern'],
  ['Ausrüstung · 1 Platz', 'Gear · 1 slot'],
  '',
  [
    'Leuchtet doppelt so weit wie eine Fackel, braucht Öl.',
    'Shines twice as far as a torch, needs oil.',
  ],
);
item(
  'shadowdark',
  'oil',
  ['Öl (Flasche)', 'Oil (flask)'],
  ['Ausrüstung · 1 Platz · 1 Stunde', 'Gear · 1 slot · 1 hour'],
  '',
  ['Füllt eine Laterne für eine Stunde.', 'Fuels a lantern for one hour.'],
);
item(
  'shadowdark',
  'longsword',
  ['Langschwert', 'Longsword'],
  ['Nahkampfwaffe · 1 Platz', 'Melee weapon · 1 slot'],
  '1d8',
  ['1W8.', '1d8.'],
);
item(
  'shadowdark',
  'shortbow',
  ['Kurzbogen', 'Shortbow'],
  ['Fernkampfwaffe · weit · zweihändig', 'Ranged weapon · far · two-handed'],
  '1d4',
  ['1W4.', '1d4.'],
);
item(
  'shadowdark',
  'leather',
  ['Lederrüstung', 'Leather armor'],
  ['Rüstung · RK 11 + GES · 1 Platz', 'Armor · AC 11 + DEX · 1 slot'],
  '',
  ['Gehärtetes Leder, leise und leicht.', 'Hardened leather, quiet and light.'],
);
item(
  'shadowdark',
  'chainmail',
  ['Kettenhemd', 'Chainmail'],
  ['Rüstung · RK 13 + GES · 2 Plätze', 'Armor · AC 13 + DEX · 2 slots'],
  '',
  ['Nachteil auf Heimlichkeit und Schwimmen.', 'Disadvantage on stealth and swimming.'],
);
item(
  'shadowdark',
  'plate',
  ['Plattenpanzer', 'Plate mail'],
  ['Rüstung · RK 15 (ohne GES) · 3 Plätze', 'Armor · AC 15 (no DEX) · 3 slots'],
  '',
  [
    'Nachteil auf Heimlichkeit. Wer darin ins Wasser fällt, kann nicht schwimmen.',
    'Disadvantage on stealth. Whoever falls into water in it cannot swim.',
  ],
);
item(
  'shadowdark',
  'shield',
  ['Schild', 'Shield'],
  ['Schild · +2 RK · 1 Platz', 'Shield · +2 AC · 1 slot'],
  '',
  ['Belegt eine Hand.', 'Occupies one hand.'],
);
item(
  'shadowdark',
  'healing-draught',
  ['Heiltrunk', 'Healing draught'],
  ['Trank · 1 Platz', 'Potion · 1 slot'],
  '1d6',
  ['Heilt 1W6 TP.', 'Heals 1d6 HP.'],
);
item(
  'shadowdark',
  'rations',
  ['Rationen (3 Tage)', 'Rations (3 days)'],
  ['Ausrüstung · 1 Platz', 'Gear · 1 slot'],
  '',
  ['Wer nicht isst, verliert jeden Tag 1 TP.', 'Anyone who does not eat loses 1 HP each day.'],
);

const tier = (n: number, rest: Bi): Bi => [`Stufe ${n} · ${rest[0]}`, `Tier ${n} · ${rest[1]}`];
spell(
  'shadowdark',
  'light',
  ['Licht', 'Light'],
  1,
  tier(1, ['nah · 1 Stunde', 'close · 1 hour']),
  '',
  [
    'Ein Gegenstand leuchtet wie eine Fackel. Zauberprobe SG 11.',
    'An object glows like a torch. Spellcasting check DC 11.',
  ],
);
spell(
  'shadowdark',
  'frost-dart',
  ['Frostpfeil', 'Frost dart'],
  1,
  tier(1, ['weit', 'far']),
  '1d6',
  [
    'Ein Eissplitter trifft automatisch: 1W6. Zauberprobe SG 11.',
    'A shard of ice hits automatically: 1d6. Spellcasting check DC 11.',
  ],
);
spell(
  'shadowdark',
  'mend',
  ['Wunden schließen', 'Mend wounds'],
  1,
  tier(1, ['Berührung', 'touch']),
  '1d6',
  ['Heilt 1W6 TP. Zauberprobe SG 11.', 'Heals 1d6 HP. Spellcasting check DC 11.'],
);
spell(
  'shadowdark',
  'ward',
  ['Schutzschimmer', 'Shimmering ward'],
  2,
  tier(2, ['selbst · 5 Runden', 'self · 5 rounds']),
  '',
  ['+2 RK. Zauberprobe SG 12.', '+2 AC. Spellcasting check DC 12.'],
);
spell(
  'shadowdark',
  'fire-burst',
  ['Flammenstoß', 'Flame burst'],
  3,
  tier(3, ['nah, Fläche', 'close, area']),
  '3d6',
  [
    'Alle im nahen Bereich: GES-Probe SG 13 oder 3W6. Zauberprobe SG 13.',
    'Everyone nearby: DC 13 DEX check or 3d6. Spellcasting check DC 13.',
  ],
);

// Weitere Stufe-1-Zauber für die geführte Erstellung (eigene Texte).
spell(
  'shadowdark',
  'slumber-mist',
  ['Schlummernebel', 'Slumber mist'],
  1,
  tier(1, ['nah, Fläche', 'close, area']),
  '',
  [
    'Schwacher Nebel: Kreaturen bis Stufe 2 im nahen Bereich schlafen ein, bis sie geweckt werden. Zauberprobe SG 11.',
    'A faint mist: creatures up to level 2 nearby fall asleep until woken. Spellcasting check DC 11.',
  ],
);
spell(
  'shadowdark',
  'feather-step',
  ['Federschritt', 'Feather step'],
  1,
  tier(1, ['selbst · sofort', 'self · instant']),
  '',
  [
    'Als Reaktion beim Sturz: Du sinkst sanft zu Boden. Zauberprobe SG 11.',
    'As a reaction when falling: you drift gently to the ground. Spellcasting check DC 11.',
  ],
);
spell(
  'shadowdark',
  'sense-magic',
  ['Magie spüren', 'Sense magic'],
  1,
  tier(1, ['nah · Konzentration', 'close · focus']),
  '',
  [
    'Magische Gegenstände und Wirkungen in der Nähe schimmern für dich. Zauberprobe SG 11.',
    'Magic items and effects nearby shimmer for you. Spellcasting check DC 11.',
  ],
);
spell(
  'shadowdark',
  'arcane-skin',
  ['Arkane Haut', 'Arcane skin'],
  1,
  tier(1, ['selbst · 10 Runden', 'self · 10 rounds']),
  '',
  [
    'Deine Haut wird hart wie Stein: RK 14 + GES, wenn du keine Rüstung trägst. Zauberprobe SG 11.',
    'Your skin hardens like stone: AC 14 + DEX while unarmored. Spellcasting check DC 11.',
  ],
);
spell(
  'shadowdark',
  'blessing',
  ['Segen', 'Blessing'],
  1,
  tier(1, ['nah · 3 Runden', 'close · 3 rounds']),
  '',
  [
    'Ein Verbündeter würfelt seine nächsten Proben und Angriffe mit Vorteil. Zauberprobe SG 11.',
    'One ally makes their next checks and attacks with advantage. Spellcasting check DC 11.',
  ],
);
spell(
  'shadowdark',
  'warding-circle',
  ['Bannkreis', 'Warding circle'],
  1,
  tier(1, ['Berührung · Konzentration', 'touch · focus']),
  '',
  [
    'Untote und Dämonen greifen das Ziel mit Nachteil an und können es nicht bezaubern. Zauberprobe SG 11.',
    'Undead and demons attack the target with disadvantage and cannot charm it. Spellcasting check DC 11.',
  ],
);
spell(
  'shadowdark',
  'true-word',
  ['Wahres Wort', 'True word'],
  1,
  tier(1, ['nah · 5 Runden', 'close · 5 rounds']),
  '',
  [
    'Du spürst, wenn eine Kreatur in deiner Nähe bewusst lügt. Zauberprobe SG 11.',
    'You sense when a nearby creature knowingly lies. Spellcasting check DC 11.',
  ],
);

for (const s of SD_HIGHER_SPELLS) {
  const dc = sdSpellDc(s.tier);
  spell('shadowdark', s.key, [...s.name], s.tier, tier(s.tier, [...s.meta]), s.roll ?? '', [
    `${s.text[0]} Zauberprobe SG ${dc}.`,
    `${s.text[1]} Spellcasting check DC ${dc}.`,
  ]);
}

/* ---------------- Mörk Borg ---------------- */

for (const m of MB_CREATURES) {
  const morale: Bi = m.morale
    ? [`Moral ${m.morale}`, `Morale ${m.morale}`]
    : ['kennt keine Furcht', 'knows no fear'];
  creature('morkborg', m.key, {
    name: [...m.name],
    type: [...m.type],
    meta: [`${m.type[0]} · TP ${m.hp} · ${morale[0]}`, `${m.type[1]} · HP ${m.hp} · ${morale[1]}`],
    text: [...m.text],
    notes: [...m.notes],
    portrait: m.portrait,
    ...(m.size ? { size: m.size } : {}),
    values: {
      hpMax: m.hp,
      hp: m.hp,
      ...(m.morale ? { morale: m.morale } : {}),
      ...(m.tier ? { armorTier: m.tier } : {}),
      ...(m.attackDr ? { attackDr: m.attackDr } : {}),
      ...(m.defenseDr ? { defenseDr: m.defenseDr } : {}),
    },
    attacks: m.attacks.map((a) => atk([...a.name], null, a.damage, [...a.text])),
  });
}
const mbItems: readonly MbItemIn[] = [...MB_WEAPONS, ...MB_ARMORS, ...MB_GEAR];
for (const i of mbItems)
  item('morkborg', i.key, [...i.name], [...i.meta], i.roll ?? '', [...i.text], i.uses ?? null);
for (const p of MB_POWERS)
  spell(
    'morkborg',
    p.key,
    [...p.name],
    1,
    p.side === 'black'
      ? ['Schriftrolle · schwarz', 'Scroll · black']
      : ['Schriftrolle · weiß', 'Scroll · white'],
    p.roll ?? '',
    [...p.text],
  );

/** Eingebaute Einträge für CoC, Delta Green, Shadowdark und Mörk Borg. */
export const SYSTEM_ENTRIES: readonly CompendiumEntry[] = entries;
/** Englische Texte dazu (Eintrags-ID → Texte). */
export const SYSTEM_EN: ReadonlyMap<string, EntryEn> = new Map(en);

/** Bogenwerte einer Kreatur: Grundwerte + Angriffe als Text im Ausrüstungsfeld. */
export function creatureSheetValues(c: CreatureStats): Record<string, string | number> {
  const attacks = c.attacks
    .map((a) => `${a.name}: ${a.text}`)
    .join('\n')
    .slice(0, 5000);
  return { ...c.values, [CREATURE_ATTACK_FIELD]: attacks };
}
