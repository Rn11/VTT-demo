/**
 * Tabellen zum Wahnsinn (Call of Cthulhu) und zu Störungen (Delta Green): komplett selbst
 * geschrieben, keine Texte aus Regelwerken. Texte jeweils [deutsch, englisch].
 */

type Bi = readonly [string, string];

export interface BoutEntry {
  name: Bi;
  /** Im Kampf: gilt Runde für Runde. */
  now: Bi;
  /** Außerhalb: was in den verlorenen Stunden geschah. */
  later: Bi;
  /** Hinterlässt eine Angst oder einen Zwang. */
  trait?: true;
}

/** Anfall, 1W10 (Reihenfolge = Augenzahl). */
export const BOUTS = {
  blank: {
    name: ['Filmriss', 'Blackout'],
    now: [
      'Die letzten Stunden sind weg. Wer sind diese Leute, und warum schreien alle?',
      'The last few hours are gone. Who are these people, and why is everyone screaming?',
    ],
    later: [
      'Kommt an einem fremden Ort zu sich, ohne jede Erinnerung an den Weg dorthin.',
      'Comes to in a strange place with no memory of getting there.',
    ],
  },
  senses: {
    name: ['Versagende Sinne', 'Failing senses'],
    now: [
      'Augen, Ohren oder Stimme versagen, obwohl dem Körper nichts fehlt.',
      'Eyes, ears or voice give out although nothing is wrong with the body.',
    ],
    later: [
      'Wird hilflos aufgegriffen: taub, blind oder stumm, bis der Anfall abklingt.',
      'Is picked up helpless: deaf, blind or mute until the bout fades.',
    ],
  },
  rage: {
    name: ['Blinde Wut', 'Blind rage'],
    now: [
      'Schlägt auf das Nächstbeste ein, ob Freund, Feind oder Möbel.',
      'Lashes out at whatever is closest, friend, foe or furniture.',
    ],
    later: [
      'Findet sich zwischen Trümmern wieder, mit blutigen Knöcheln und wütenden Zeugen.',
      'Wakes among wreckage with bloody knuckles and angry witnesses.',
    ],
  },
  suspicion: {
    name: ['Alle stecken dahinter', 'They are all in on it'],
    now: [
      'Traut niemandem mehr und hält auch die eigenen Leute für Verschwörer.',
      'Trusts no one and takes even friends for conspirators.',
    ],
    later: [
      'Hat sich verschanzt oder Beweise gegen die Gefährten gesammelt. Etwas Wichtiges fehlt oder ist versteckt.',
      'Has barricaded the door or gathered evidence against the others. Something important is missing or hidden.',
    ],
  },
  familiar: {
    name: ['Vertrautes Gesicht', 'Familiar face'],
    now: [
      'Sieht in einem Anwesenden einen geliebten Menschen und handelt danach.',
      'Sees a loved one in someone present and acts accordingly.',
    ],
    later: [
      'Hat alles stehen lassen, um zu einem geliebten Menschen zu gelangen, tot oder lebendig.',
      'Dropped everything to reach a loved one, dead or alive.',
    ],
  },
  collapse: {
    name: ['Zusammenbruch', 'Collapse'],
    now: [
      'Sackt weg und rührt sich nicht, bis der Anfall vorbei ist.',
      'Slumps to the ground and does not stir until the bout is over.',
    ],
    later: [
      'Wird reglos gefunden. Fremde haben geholfen, oder sich bedient.',
      'Is found motionless. Strangers have helped, or helped themselves.',
    ],
  },
  flight: {
    name: ['Nur weg', 'Run'],
    now: [
      'Flieht auf dem schnellsten Weg, auch wenn er ins Verderben führt.',
      'Flees by the fastest route, even if it leads to ruin.',
    ],
    later: [
      'Ist kilometerweit gerannt oder in den nächsten Zug gestiegen. Das Gepäck ist weg.',
      'Ran for miles or boarded the next train. The luggage is gone.',
    ],
  },
  outburst: {
    name: ['Haltloses Lachen', 'Helpless laughter'],
    now: [
      'Lacht, weint oder kreischt, laut und ohne aufhören zu können.',
      'Laughs, weeps or shrieks, loudly and without being able to stop.',
    ],
    later: [
      'Hat stundenlang gelacht und geweint. Die Stimme ist heiser, die Nachbarn reden.',
      'Laughed and wept for hours. The voice is hoarse, the neighbors are talking.',
    ],
  },
  fear: {
    name: ['Neue Angst', 'A new fear'],
    now: [
      'Etwas Harmloses in der Nähe wird zum Inbegriff des Grauens.',
      'Something harmless nearby becomes the essence of horror.',
    ],
    later: [
      'Hat sich vor etwas Harmlosem versteckt. Die Angst davor bleibt.',
      'Hid from something harmless. The fear of it stays.',
    ],
    trait: true,
  },
  urge: {
    name: ['Neuer Zwang', 'A new compulsion'],
    now: [
      'Muss eine sinnlose Handlung wiederholen, egal was ringsum geschieht.',
      'Has to repeat a pointless act no matter what happens around.',
    ],
    later: [
      'Hat Stunden mit einer sinnlosen Handlung verbracht. Der Drang bleibt.',
      'Spent hours on a pointless act. The urge stays.',
    ],
    trait: true,
  },
} as const satisfies Record<string, BoutEntry>;

export type BoutKey = keyof typeof BOUTS;

export interface MindTrait {
  name: Bi;
  text: Bi;
}

/** Bleibende Ängste und Zwänge (Call of Cthulhu), 1W20: die ersten zehn Ängste, dann Zwänge. */
export const COC_TRAITS = {
  dark: {
    name: ['Angst vor Dunkelheit', 'Fear of the dark'],
    text: ['Schläft nur bei Licht.', 'Sleeps only with a light on.'],
  },
  water: {
    name: ['Angst vor tiefem Wasser', 'Fear of deep water'],
    text: ['Meidet Boote, Brücken und Badewannen.', 'Avoids boats, bridges and bathtubs.'],
  },
  narrow: {
    name: ['Angst vor Enge', 'Fear of tight spaces'],
    text: [
      'Kein Keller, kein Fahrstuhl, keine geschlossene Tür.',
      'No cellar, no elevator, no closed door.',
    ],
  },
  mirrors: {
    name: ['Angst vor Spiegeln', 'Fear of mirrors'],
    text: ['Verhängt jede spiegelnde Fläche.', 'Covers every reflecting surface.'],
  },
  crowds: {
    name: ['Angst vor Menschenmengen', 'Fear of crowds'],
    text: ['Bahnhöfe und Feste sind eine Qual.', 'Stations and parties are torture.'],
  },
  books: {
    name: ['Angst vor alten Büchern', 'Fear of old books'],
    text: ['Fasst vergilbtes Papier nicht mehr an.', 'Will not touch yellowed paper.'],
  },
  insects: {
    name: ['Angst vor Gekrabbel', 'Fear of crawling things'],
    text: ['Jedes Insekt könnte ein Vorbote sein.', 'Any insect could be a herald.'],
  },
  sleep: {
    name: ['Angst vor dem Einschlafen', 'Fear of falling asleep'],
    text: ['Bleibt wach, bis der Körper aufgibt.', 'Stays awake until the body gives up.'],
  },
  silence: {
    name: ['Angst vor Stille', 'Fear of silence'],
    text: ['Redet, summt oder lässt das Radio laufen.', 'Talks, hums or keeps the radio on.'],
  },
  sky: {
    name: ['Angst vor dem Nachthimmel', 'Fear of the night sky'],
    text: [
      'Zieht die Vorhänge zu, bevor Sterne zu sehen sind.',
      'Draws the curtains before the stars come out.',
    ],
  },
  counting: {
    name: ['Zählzwang', 'Compulsive counting'],
    text: ['Zählt Stufen, Türen, Atemzüge.', 'Counts steps, doors, breaths.'],
  },
  washing: {
    name: ['Waschzwang', 'Compulsive washing'],
    text: ['Die Hände werden nie sauber genug.', 'The hands never get clean enough.'],
  },
  hoarding: {
    name: ['Sammelzwang', 'Compulsive hoarding'],
    text: [
      'Wirft nichts weg, es könnte ein Hinweis sein.',
      'Throws nothing away, it might be a clue.',
    ],
  },
  signs: {
    name: ['Zeichendrang', 'Urge to draw signs'],
    text: [
      'Kritzelt Schutzzeichen auf jede freie Fläche.',
      'Scribbles warding signs on every free surface.',
    ],
  },
  fire: {
    name: ['Drang zum Feuer', 'Urge for fire'],
    text: ['Was brennt, kann nicht zurückkommen.', 'What burns cannot come back.'],
  },
  truth: {
    name: ['Redezwang', 'Compulsive confession'],
    text: [
      'Muss jedem erzählen, was wirklich geschah.',
      'Has to tell everyone what really happened.',
    ],
  },
  locks: {
    name: ['Kontrollzwang', 'Compulsive checking'],
    text: [
      'Prüft jedes Schloss dreimal, dann noch einmal.',
      'Checks every lock three times, then once more.',
    ],
  },
  letters: {
    name: ['Schreibzwang', 'Compulsive writing'],
    text: [
      'Füllt Heft um Heft mit Beobachtungen.',
      'Fills notebook after notebook with observations.',
    ],
  },
  wandering: {
    name: ['Wandertrieb', 'Compulsive wandering'],
    text: [
      'Hält es nirgends länger als eine Nacht aus.',
      'Cannot stay anywhere for more than one night.',
    ],
  },
  relic: {
    name: ['Talisman', 'Talisman'],
    text: [
      'Geht ohne einen bestimmten Gegenstand nirgends hin.',
      'Goes nowhere without one particular object.',
    ],
  },
} as const satisfies Record<string, MindTrait>;

/** Störungen am Bruchpunkt (Delta Green), 1W12. */
export const DG_DISORDERS = {
  insomnia: {
    name: ['Schlaflosigkeit', 'Sleeplessness'],
    text: ['Drei Stunden Schlaf sind eine gute Nacht.', 'Three hours of sleep make a good night.'],
  },
  drinking: {
    name: ['Sucht', 'Addiction'],
    text: [
      'Ohne Stoff oder Schnaps geht unter Druck nichts mehr.',
      'Nothing works under pressure without a fix or a drink.',
    ],
  },
  paranoia: {
    name: ['Verfolgungswahn', 'Persecution mania'],
    text: ['Jeder parkende Wagen ist ein Beschatter.', 'Every parked car is a tail.'],
  },
  numbness: {
    name: ['Gefühlstaubheit', 'Emotional numbness'],
    text: [
      'Nichts berührt mehr, auch nicht die eigene Familie.',
      'Nothing gets through any more, not even family.',
    ],
  },
  flashbacks: {
    name: ['Wiedererleben', 'Reliving it'],
    text: [
      'Ein Geruch oder Geräusch, und alles ist wieder da.',
      'One smell or sound and it is all back.',
    ],
  },
  temper: {
    name: ['Jähzorn', 'Violent temper'],
    text: ['Kleinigkeiten enden mit Geschrei oder Fäusten.', 'Trifles end in shouting or fists.'],
  },
  gloom: {
    name: ['Schwermut', 'Deep gloom'],
    text: [
      'Aufstehen ist die schwerste Aufgabe des Tages.',
      'Getting up is the hardest task of the day.',
    ],
  },
  obsession: {
    name: ['Besessenheit', 'Obsession'],
    text: [
      'Der alte Fall lässt nicht los, Akten bedecken die Wände.',
      'The old case will not let go, files cover the walls.',
    ],
  },
  panic: {
    name: ['Panikanfälle', 'Panic attacks'],
    text: [
      'Herzrasen und Atemnot im unpassendsten Moment.',
      'Racing heart and no air at the worst moment.',
    ],
  },
  recklessness: {
    name: ['Todesverachtung', 'Recklessness'],
    text: [
      'Immer zuerst durch die Tür, auch allein.',
      'Always first through the door, even alone.',
    ],
  },
  voices: {
    name: ['Stimmen', 'Voices'],
    text: [
      'Jemand flüstert, und manchmal hat er recht.',
      'Someone whispers, and sometimes they are right.',
    ],
  },
  rituals: {
    name: ['Schutzrituale', 'Protective rituals'],
    text: [
      'Vor jeder Tür dieselben Handgriffe, sonst geht es schief.',
      'The same gestures before every door, or it all goes wrong.',
    ],
  },
} as const satisfies Record<string, MindTrait>;
