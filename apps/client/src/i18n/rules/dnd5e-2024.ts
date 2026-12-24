import type { Condition } from '@vtt/shared';
import { DND5E } from './dnd5e';
import type { Bi, RuleBook, RuleSource } from './types';

/**
 * D&D 5e im Regelstand 2024 nach dem SRD 5.2.1 (CC BY 4.0), gekürzt und in eigenen Worten. Steht
 * nur, was sich gegenüber 2014 ändert; alles andere kommt aus `dnd5e.ts`.
 */

const CONDITIONS_2024: Partial<Record<Condition, Bi>> = {
  stunned: [
    '- Handlungsunfähig.\n- Rettungswürfe auf Stärke und Geschicklichkeit misslingen.\n- Angriffe gegen das Ziel mit Vorteil.\n- Darf sich bewegen, die Bewegungsrate bleibt.',
    '- Incapacitated.\n- Strength and Dexterity saves fail.\n- Attacks against it have advantage.\n- Can still move, its speed is unchanged.',
  ],
  charmed: [
    '- Kann den Bezaubernden nicht angreifen und ihm weder mit Schaden noch mit schädlicher Magie zusetzen.\n- Der Bezaubernde hat Vorteil bei sozialen Proben gegen das Ziel.',
    '- Cannot attack the charmer or target it with damage or harmful magic.\n- The charmer has advantage on social checks against it.',
  ],
  invisible: [
    '- Vorteil auf den Initiativewurf.\n- Wirkungen, die ein sichtbares Ziel brauchen, gehen ins Leere.\n- Eigene Angriffe mit Vorteil, Angriffe gegen das Ziel mit Nachteil; nicht gegenüber Kreaturen, die es doch sehen.',
    '- Advantage on initiative.\n- Effects that need a target they can see do not work.\n- Its own attacks have advantage, attacks against it have disadvantage; not with creatures that can see it anyway.',
  ],
  concentrating: [
    '- Hält einen Zauber aufrecht; ein zweiter Konzentrationszauber beendet den ersten.\n- Bei Schaden: Rettungswurf auf Konstitution gegen SG 10 oder den halben Schaden, je nachdem, was höher ist, höchstens SG 30.\n- Endet auch, wenn der Wirker handlungsunfähig wird oder stirbt.',
    '- Maintains a spell; a second concentration spell ends the first.\n- On damage: Constitution save against DC 10 or half the damage, whichever is higher, at most DC 30.\n- Also ends when the caster is incapacitated or dies.',
  ],
  grappled: [
    '- Bewegungsrate 0.\n- Nachteil auf Angriffe gegen alle außer dem Packenden.\n- Endet, wenn der Packende handlungsunfähig wird oder etwas die beiden trennt.\n- Befreien: Aktion, Athletik oder Akrobatik gegen SG 8 + Stärkemodifikator + Übungsbonus des Packenden.',
    '- Speed 0.\n- Disadvantage on attacks against anyone but the grappler.\n- Ends when the grappler is incapacitated or something pulls the two apart.\n- Escape: action, Athletics or Acrobatics against DC 8 + the grappler’s Strength modifier + proficiency bonus.',
  ],
  hidden: [
    '- Gilt als unsichtbar: Vorteil auf Initiative und eigene Angriffe, Angriffe gegen das Ziel mit Nachteil.\n- Das Ergebnis der Heimlichkeit ist der SG, um die Figur mit Wahrnehmung zu finden.\n- Endet durch ein Geräusch lauter als Flüstern, einen Angriff, einen Zauber mit Verbalkomponente oder wenn ein Feind sie findet.',
    '- Counts as invisible: advantage on initiative and its own attacks, attacks against it have disadvantage.\n- The Stealth total is the DC to find it with Perception.\n- Ends on a sound louder than a whisper, an attack, a spell with a verbal component or when an enemy finds it.',
  ],
  turned: [
    '- Verängstigt und handlungsunfähig, flieht in seinen Zügen so weit wie möglich.\n- Endet nach 1 Minute, sobald das Ziel Schaden nimmt oder der Vertreibende handlungsunfähig wird oder stirbt.',
    '- Frightened and incapacitated, flees as far as it can on its turns.\n- Ends after 1 minute, as soon as the target takes damage, or when the one who turned it is incapacitated or dies.',
  ],
};

const TEXTS_2024: Readonly<Record<string, Bi>> = {
  passive: [
    '- Passive Wahrnehmung: 10 + Modifikator der Wahrnehmung; Vorteil +5, Nachteil −5.\n- Feste SG ersetzen die meisten vergleichenden Proben.\n- Gruppenproben nennt das SRD 5.2.1 nicht mehr; wer mag, bleibt dabei: Die Hälfte der Gruppe muss es schaffen.',
    '- Passive Perception: 10 + Perception modifier; advantage +5, disadvantage −5.\n- Fixed DCs replace most contests.\n- The SRD 5.2.1 no longer mentions group checks; keep them if you like: half the group has to succeed.',
  ],
  exhaustion: [
    '- Jede Stufe: −2 auf alle W20-Prüfungen (Attributswürfe, Angriffe, Rettungswürfe) und −1,5 m Bewegungsrate.\n- Stufe 6: Tod.\n- Eine lange Rast senkt sie um eine Stufe.',
    '- Each level: −2 on all d20 tests (ability checks, attacks, saves) and −5 ft speed.\n- Level 6: death.\n- A long rest removes one level.',
  ],
  incapacitated: [
    'Keine Aktionen, Bonusaktionen und Reaktionen, kann nicht sprechen. Konzentration endet. Initiative mit Nachteil. Teil von betäubt, bewusstlos und gelähmt.',
    'No actions, bonus actions or reactions, cannot speak. Concentration ends. Initiative with disadvantage. Part of stunned, unconscious and paralyzed.',
  ],
  turn: [
    '- Bewegung bis zur Bewegungsrate, auch aufgeteilt vor und nach der Aktion.\n- Eine Aktion.\n- Eine Bonusaktion, wenn etwas eine erlaubt. Einen Trank trinken oder verabreichen ist eine.\n- Höchstens ein Zauber mit Zauberplatz je Zug, Reaktionen mitgezählt.\n- Eine Reaktion, zurück zu Beginn des eigenen Zugs.\n- Ein Gegenstand nebenbei: Tür öffnen, Waffe ziehen.',
    '- Move up to your speed, split before and after the action if you like.\n- One action.\n- One bonus action, if something grants one. Drinking or administering a potion is one.\n- At most one spell with a spell slot per turn, reactions included.\n- One reaction, regained at the start of your turn.\n- One object along the way: open a door, draw a weapon.',
  ],
  actions: [
    '- **Angriff:** ein Angriff mit Waffe oder unbewaffnet, mit Zusätzlichem Angriff mehr.\n- **Magie:** Zauber wirken, magischen Gegenstand oder magisches Merkmal nutzen.\n- **Spurt:** zusätzliche Bewegung in Höhe der Bewegungsrate.\n- **Rückzug:** keine Gelegenheitsangriffe bis Zugende.\n- **Ausweichen:** Angriffe sichtbarer Gegner gegen dich mit Nachteil, Geschicklichkeits-Rettungen mit Vorteil.\n- **Helfen:** Vorteil für einen Verbündeten: Probe mit einer Fertigkeit, die du selbst beherrschst, oder Angriff auf ein Ziel höchstens 1,5 m von dir.\n- **Verstecken:** Heimlichkeit gegen SG 15, außer Sicht der Feinde und in guter Deckung.\n- **Bereithalten:** Auslöser nennen, dann per Reaktion handeln.\n- **Suchen:** Weisheitsprobe, etwa Wahrnehmung oder Motiv erkennen.\n- **Nachforschen:** Intelligenzprobe, etwa Arkane Kunde oder Geschichte.\n- **Beeinflussen:** Kreatur überreden, täuschen, einschüchtern oder unterhalten.\n- **Verwenden:** Gegenstand, der eine ganze Aktion braucht.',
    '- **Attack:** one attack with a weapon or unarmed, more with Extra Attack.\n- **Magic:** cast a spell, use a magic item or a magical feature.\n- **Dash:** extra movement equal to your speed.\n- **Disengage:** no opportunity attacks until the end of the turn.\n- **Dodge:** attacks against you by enemies you can see have disadvantage, Dexterity saves have advantage.\n- **Help:** advantage for an ally: a check with a skill you are proficient in, or an attack on a target within 5 ft of you.\n- **Hide:** Stealth against DC 15, out of enemy sight and behind good cover.\n- **Ready:** name a trigger, then act with your reaction.\n- **Search:** Wisdom check such as Perception or Insight.\n- **Study:** Intelligence check such as Arcana or History.\n- **Influence:** persuade, deceive, intimidate or amuse a creature.\n- **Utilize:** an object that needs a full action.',
  ],
  grapple: [
    '- Ersetzt einen Angriff der Angriffsaktion; das Ziel ist höchstens eine Kategorie größer.\n- Das Ziel macht einen Rettungswurf auf Stärke oder Geschicklichkeit (seine Wahl) gegen SG 8 + dein Stärkemodifikator + Übungsbonus.\n- **Packen:** misslingt er, ist das Ziel gepackt; Mitschleifen kostet doppelte Bewegung.\n- **Stoßen:** misslingt er, liegt das Ziel oder rutscht 1,5 m weg.',
    '- Replaces one attack of the Attack action; the target is at most one size larger.\n- The target makes a Strength or Dexterity save (its choice) against DC 8 + your Strength modifier + proficiency bonus.\n- **Grapple:** on a failure the target is grappled; dragging it doubles the movement cost.\n- **Shove:** on a failure the target is knocked prone or pushed 5 ft.',
  ],
  dying: [
    '- Bei 0 TP bewusstlos; zu Beginn jedes Zugs W20: ab 10 Erfolg, sonst Fehlschlag.\n- Drei Erfolge: stabil. Drei Fehlschläge: tot.\n- Natürliche 20: 1 TP und wach. Natürliche 1: zwei Fehlschläge.\n- Schaden bei 0 TP: ein Fehlschlag, kritisch zwei.\n- Stabilisieren: Aktion Helfen, Heilkunde SG 10.\n- Im Nahkampf niederschlagen statt töten: Ziel hat 1 TP und ist bewusstlos.',
    '- Unconscious at 0 HP; d20 at the start of each turn: 10 or more succeeds, otherwise it fails.\n- Three successes: stable. Three failures: dead.\n- Natural 20: 1 HP and awake. Natural 1: two failures.\n- Damage at 0 HP: one failure, two on a crit.\n- Stabilize: Help action, Medicine DC 10.\n- Knocking out in melee instead of killing: the target has 1 HP and is unconscious.',
  ],
  rest: [
    '- **Kurze Rast** (1 Stunde): Trefferwürfel ausgeben, je Würfel + Konstitution heilen, mindestens 1 TP.\n- **Lange Rast** (8 Stunden, danach 16 Stunden Pause): alle TP, alle Trefferwürfel und Zauberplätze zurück, Erschöpfung −1.\n- Initiative, Schaden oder ein Zauber (kein Zaubertrick) unterbrechen eine Rast.',
    '- **Short rest** (1 hour): spend hit dice, each heals its roll + Constitution, at least 1 HP.\n- **Long rest** (8 hours, then wait 16 hours): regain all HP, all hit dice and spell slots, exhaustion −1.\n- Initiative, damage or a spell (not a cantrip) interrupts a rest.',
  ],
  hazards: [
    '- **Sturz:** 1W6 Wuchtschaden je 3 m, höchstens 20W6, danach liegend. Ins Wasser: Reaktion, Athletik oder Akrobatik SG 15 halbiert.\n- **Weitsprung:** mit Anlauf Stärkewert × 30 cm, aus dem Stand die Hälfte.\n- **Hochsprung:** mit Anlauf (3 + Stärkemodifikator) × 30 cm, aus dem Stand die Hälfte.\n- **Luft anhalten:** 1 + Konstitutionsmodifikator Minuten (mindestens 30 Sekunden), danach am Ende jedes Zugs eine Stufe Erschöpfung. Mit Luft vergehen diese Stufen wieder.\n- **Hunger:** fünf Tage ohne Essen, dann jeden Tag eine Stufe Erschöpfung.',
    '- **Falling:** 1d6 bludgeoning per 10 ft, at most 20d6, then prone. Into water: reaction, Athletics or Acrobatics DC 15 halves it.\n- **Long jump:** Strength score in feet with a run-up, half from standing.\n- **High jump:** 3 + Strength modifier in feet with a run-up, half from standing.\n- **Holding breath:** 1 + Constitution modifier minutes (at least 30 seconds), then one exhaustion level at the end of each turn. These levels vanish once it can breathe.\n- **Hunger:** five days without food, then one exhaustion level every day.',
  ],
  improvised: withNote(
    'improvised',
    'Tabelle aus dem SRD 5.1; das SRD 5.2.1 nennt keine eigene.',
    'Table from the SRD 5.1; the SRD 5.2.1 has none of its own.',
  ),
  travel: [
    '| Tempo | Je Stunde | Je Tag | Folge |\n| --- | --- | --- | --- |\n| Schnell | 6 km | 45 km | Nachteil auf Wahrnehmung, Überlebenskunst und Heimlichkeit |\n| Normal | 4,5 km | 36 km | Nachteil auf Heimlichkeit |\n| Langsam | 3 km | 27 km | Vorteil auf Wahrnehmung und Überlebenskunst |\n\nMehr als 8 Stunden: je Stunde Konstitutionsrettung SG 10 + 1 je weitere Stunde, sonst eine Stufe Erschöpfung.',
    '| Pace | Per hour | Per day | Effect |\n| --- | --- | --- | --- |\n| Fast | 4 miles | 30 miles | disadvantage on Perception, Survival and Stealth |\n| Normal | 3 miles | 24 miles | disadvantage on Stealth |\n| Slow | 2 miles | 18 miles | advantage on Perception and Survival |\n\nBeyond 8 hours: Constitution save each hour, DC 10 + 1 per extra hour, or one level of exhaustion.',
  ],
};

/** Text von 2014 mit einem Satz zur Herkunft. */
function withNote(key: string, de: string, en: string): Bi {
  const [textDe = '', textEn = ''] = DND5E.entries.find((e) => e.key === key)?.text ?? [];
  return [`${textDe}\n\n${de}`, `${textEn}\n\n${en}`];
}

/** Eigene Einträge, die es 2014 nicht gibt. */
const NEW_2024: readonly RuleSource[] = [
  {
    key: 'surprise',
    group: 'combat',
    title: ['Initiative und Überraschung', 'Initiative and surprise'],
    text: [
      '- Überrascht: Nachteil auf den Initiativewurf, sonst nichts. Kein Zug geht verloren.\n- Auch Handlungsunfähige würfeln mit Nachteil, Unsichtbare und Versteckte mit Vorteil.',
      '- Surprised: disadvantage on the initiative roll, nothing else. No turn is lost.\n- The incapacitated also roll with disadvantage, the invisible and hidden with advantage.',
    ],
  },
  {
    key: 'mastery',
    group: 'combat',
    title: ['Waffenbeherrschung', 'Weapon Mastery'],
    text: [
      '- Barbaren, Kämpfer, Paladine, Schurken und Waldläufer beherrschen einige Waffenarten (im Bogen wählbar).\n- Auslaugen: Nachteil auf den nächsten Angriff des Ziels.\n- Einkerben: Zusatzangriff mit der leichten Zweitwaffe ohne Bonusaktion.\n- Plagen: Vorteil auf den nächsten eigenen Angriff gegen das Ziel.\n- Spalten: einmal je Zug ein zweiter Angriff gegen eine Figur daneben, ohne Attributsmodifikator im Schaden.\n- Stoßen: bis zu 3 m weg, höchstens große Ziele.\n- Streifen: Fehlschlag macht Schaden in Höhe des Modifikators.\n- Umstoßen: Rettungswurf auf Konstitution, sonst liegend.\n- Verlangsamen: Bewegungsrate −3 m.',
      '- Barbarians, fighters, paladins, rangers and rogues master some kinds of weapons (chosen on the sheet).\n- Cleave: once per turn a second attack against a creature next to the first, without the ability modifier in the damage.\n- Graze: a miss deals damage equal to the modifier.\n- Nick: the extra attack with a second light weapon needs no bonus action.\n- Push: up to 10 ft away, Large or smaller.\n- Sap: disadvantage on the target’s next attack.\n- Slow: speed −10 ft.\n- Topple: Constitution save or prone.\n- Vex: advantage on your next attack against the target.',
    ],
  },
  {
    key: 'inspiration',
    group: 'checks',
    title: ['Heldische Inspiration', 'Heroic Inspiration'],
    text: [
      '- Direkt nach einem Wurf einen Würfel neu würfeln; das neue Ergebnis gilt, auch wenn es schlechter ist.\n- Nur eine zur Zeit. Wer schon eine hat, darf eine neue an einen Spielercharakter ohne weitergeben.',
      '- Reroll one die right after rolling it; the new result counts, even if it is worse.\n- Only one at a time. If you already have it, you may pass a new one to a player character without it.',
    ],
  },
];

export const DND5E_2024: RuleBook = {
  entries: [
    ...DND5E.entries.map((e) => ({ ...e, text: TEXTS_2024[e.key] ?? e.text })),
    ...NEW_2024,
  ],
  conditions: { ...DND5E.conditions, ...CONDITIONS_2024 },
};
