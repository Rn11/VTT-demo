import { z } from 'zod';
import { handShape } from './hand-schema';
import { CONDITIONS, DRAWING_KINDS, SCENE_PARTICLES, STANCES, WEATHERS } from './types';
import { ATTACK_MAX_TARGETS } from './attack';
import { SPELL_LEVEL_MAX } from './uses';
import { curePickSchema } from './cures';
import { HEAL_MAX_TARGETS, healSchema } from './heal';
import { SAVE_ABILITIES, SAVE_MAX_TARGETS } from './save';
import { CHECK_MAX_DC, CHECK_MAX_TARGETS } from './check';
import { SANITY_LOSS_MAX_LENGTH } from './sanity';
import { damageTypeSchema } from './damage';
import { attackRangeSchema } from './range';
import { coverChoiceSchema } from './cover';
import { actionCostSchema } from './economy';
import { reactionSpellSchema } from './reactions';
import { BUFF_KEYS } from './buffs';
import { LANGUAGE_MAX } from './languages';
import { areaCastShape, areaMoveMessage, areaRemoveMessage, areaWindMessage } from './areas';
import { SUMMON_KEYS } from './summons';
import { formMessages } from './forms';
import { PDF_MAX_PAGES } from './pdf';

/** Größte Punktzahl einer Freihandzeichnung. */
export const DRAWING_MAX_POINTS = 1000;
/** Größte Anzahl Zeichnungen je Szene. */
export const DRAWING_MAX_PER_SCENE = 2000;
/** Größte Anzahl Zeichnungen eines Spielers je Szene. */
export const DRAWING_MAX_PER_PLAYER = 200;

/** Größter Radius/Länge einer Zauber-Schablone (Kartenpixel). */
export const TEMPLATE_MAX_SIZE = 5000;

/** Punktzahl passend zur Art: Text 1 Punkt, Linie/Rechteck/Kreis/Schablone 2, Freihand ≥ 2 (gerade). */
export function validDrawingShape(d: { kind: string; points: number[]; text: string }): boolean {
  const n = d.points.length;
  if (d.kind === 'text') return n === 2 && d.text.trim().length > 0;
  if (d.kind === 'free') return n >= 4 && n % 2 === 0;
  if (n !== 4) return false;
  if (d.kind !== 'cone' && d.kind !== 'burst') return true;
  const [x0, y0, x1, y1] = d.points as [number, number, number, number];
  return Math.hypot(x1 - x0, y1 - y0) <= TEMPLATE_MAX_SIZE;
}
import { combatMessages } from './combat';
import { tableMessages } from './tables';
import { clockMessages } from './clocks';
import { timeMessages } from './gametime';
import { mealMessages } from './meals';
import { calendarMessages } from './calendar';
import { SPELL_LIGHTS, torchMessages } from './torches';
import { crawlMessages } from './crawl';
import { cellPairs, travelMessages } from './travel';
import { FOG_BRUSH_MAX, FOG_BRUSH_MIN, validFogShape } from './fog';
import { deckMessages } from './decks';
import { encounterMessages } from './encounters';
import { prefabMessages } from './prefabs';
import { rewardMessages } from './rewards';
import { levelUpMessages } from './levelup';
import { prepareMessages } from './prepare';
import { lentSpellMessages } from './lent-spells';
import { chargenMessages } from './chargen';
import { chargen2024Messages } from './chargen-2024';
import { sdChargenMessages } from './chargen-sd';
import { invChargenMessages } from './chargen-inv';
import { mbChargenMessages } from './chargen-mb';
import { folderMessages, folderName } from './folders';
import { journalMessages } from './journal';
import { houseRuleMessages } from './houseRules';
import { loreMessages } from './lore';
import { playerNoteMessages } from './playerNotes';
import { wallMessages } from './walls';
import { regionMessages } from './regions';
import { pinMessages } from './pins';
import { lootMessages } from './loot';
import { propMessages } from './props';
import { LIGHT_MAX, lightMessages } from './lights';
import { MAX_PLAYLIST } from './audio';
import { sceneMoodMessages, sceneMoodSchema } from './sceneMood';
import { zoneListSchema, zoneMessages } from './zones';
import { rightsMessages } from './rights';
import { standInMessages } from './standIn';
import { knowledgeMessages } from './knowledge';
import { autoHpMessage } from './auto-hp';
import { editionMessage } from './edition';
import { pauseMessages } from './pause';
import { tableScreenMessages } from './tableScreen';
import { MOVE_WAYPOINTS_MAX, tokenGroupMessages } from './tokenGroup';
import { mapGroupMessages } from './mapGroup';
import { partyMessages } from './party';
import { percentMessages, tensSchema } from './percent';
import { ROLL_FIELD_MAX } from './skill-lines';
import { madnessMessages } from './madness';
import { bondMessages } from './bonds';
import { aidMessages } from './aid';
import { STRESS_KINDS } from './adapt';
import { sdMessages } from './sd-magic';
import { scrollMessages } from './scrolls';
import { bardicMessages } from './bardic';
import { classFeatureMessages } from './class-features';
import { casterMessages } from './caster-features';
import { masteryMessage } from './weapon-mastery';
import { metaSchema, metaTypeSchema } from './metamagic';
import { mbMessages } from './mb-attack';
import { percentDuelMessages } from './percentDuel';
import { percentAttackSchema } from './percentWeapons';
import { offerMessages } from './offers';
import { unidentifiedMessages } from './unidentified';
import { shopMessages } from './shops';
import { planMessages } from './sessionPlan';
import { effectMessages } from './effects';
import { safetyMessages } from './safety';
import { sheetTemplateMessages } from './sheet-templates';
import { carryMessages } from './carry';
import { lookMessages } from './looks';
import { mobMessages } from './mob';
import { heightMessages } from './height';
import { FLOOR_MAX, FLOOR_MIN, floorMessages } from './floors';
import { scheduleMessages } from './schedule';
import { sessionPollMessages } from './sessionPoll';
import { macroMessages } from './macros';
import { soundboardMessages } from './soundboard';
import { GRID_OFFSET_MAX, GRID_SIZE_MAX, GRID_SIZE_MIN } from './grid';
import { historyMessages } from './history';
import { sheetLogMessages } from './sheetLog';
import { darkZoneMessages } from './magicDarkness';
import { compendiumMessages } from './compendium';
import { attackRiderSchema, saveEffectShape } from './rider-schema';
import { hitEffectSchema } from './hit-effect';
import { SHEET_ITEMS_MAX, sheetItemSchema } from './sheet-item';
import { itemUseSchema } from './standard';

export { attackRiderSchema };

const id = z.string().min(1).max(64);
/** Größter Lichtradius einer Figur (Rasterfelder). */
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
/** Rasterversatz einer Szene in Kartenpixeln. */
export const gridOffset = z.number().min(0).max(GRID_OFFSET_MAX);

const coord = z.number().finite().min(-100_000).max(100_000);

/** Rettungswurf eines Schnellwurfs bzw. Zaubers. */
export const spellSaveSchema = z
  .object({
    ability: z.enum(SAVE_ABILITIES),
    half: z.boolean(),
    dc: z.number().int().min(1).max(40).optional(),
  })
  .extend(saveEffectShape());
/** Seite einer PDF auf der Bühne. */
export const pdfPage = z.number().int().min(1).max(PDF_MAX_PAGES);
const shortText = z.string().max(120);
const longText = z.string().max(20_000);
const channel = z.enum(['music', 'ambience']);

/** Grenzen für Lebenspunkte von Spielfiguren. */
export const TOKEN_HP_MIN = -9999;
export const TOKEN_HP_MAX = 99_999;
const hpValue = z.number().int().min(TOKEN_HP_MIN).max(TOKEN_HP_MAX);
/** Höchstzahl Figuren, die ein Schaden/eine Heilung auf einmal trifft. */
export const HP_DELTA_MAX_TARGETS = 50;

export const fieldValue = z.union([z.string().max(5000), z.number().finite(), z.boolean()]);

export const clientMessage = z.discriminatedUnion('type', [
  // Szenen
  z.object({
    type: z.literal('scene.create'),
    name: shortText.min(1),
    /** Szene ohne Karte mit diesen Gruppen (siehe zones.ts). */
    zones: zoneListSchema.optional(),
  }),
  ...zoneMessages,
  z.object({
    type: z.literal('scene.update'),
    id,
    name: shortText.min(1).optional(),
    mapAssetId: id.nullable().optional(),
    gridSize: z.number().min(GRID_SIZE_MIN).max(GRID_SIZE_MAX).optional(),
    gridOffsetX: gridOffset.optional(),
    gridOffsetY: gridOffset.optional(),
    gridVisible: z.boolean().optional(),
    gridType: z.enum(['square', 'hex']).optional(),
    gridDistance: z.number().min(0.01).max(10_000).optional(),
    gridUnit: z.string().trim().min(1).max(8).optional(),
    /** Von Hand gestellt: Die Szene folgt der Spielzeit nicht mehr. */
    darkness: z.number().min(0).max(1).optional(),
    /** Dunkelheit aus der Spielzeit; `true` geht vor `darkness`. */
    daylight: z.boolean().optional(),
    weather: z.enum(WEATHERS).optional(),
    particles: z.enum(SCENE_PARTICLES).optional(),
    mood: sceneMoodSchema.optional(),
  }),
  /**
   * Szene kopieren (SL); `npcs`: auch NSC mit eigenem Bogen und Begegnungen. `floors`: weitere
   * Stockwerke desselben Gebäudes, die mit ihren Treppen als neues Gebäude mitkommen.
   */
  z.object({
    type: z.literal('scene.copy'),
    id,
    name: shortText.min(1),
    npcs: z.boolean(),
    floors: z
      .array(z.object({ id, name: shortText.min(1) }))
      .max(FLOOR_MAX - FLOOR_MIN)
      .optional(),
  }),
  z.object({ type: z.literal('scene.delete'), id }),
  /** Erkundeten Nebel aller Spieler auf der Szene vergessen (SL). */
  z.object({ type: z.literal('explored.reset'), sceneId: id }),
  z.object({
    type: z.literal('fog.update'),
    sceneId: id,
    enabled: z.boolean().optional(),
    /** Neuer Bereich, der aufdeckt oder zudeckt. */
    add: z
      .object({
        op: z.enum(['reveal', 'hide']),
        points: z.array(coord).min(2).max(400),
        /** Pinselstrich mit diesem Radius statt Polygon. */
        brush: z.number().min(FOG_BRUSH_MIN).max(FOG_BRUSH_MAX).optional(),
      })
      .refine(validFogShape)
      .optional(),
    /** Einzelne Rasterfelder auf- oder zudecken. */
    cells: z.object({ op: z.enum(['reveal', 'hide']), at: cellPairs }).optional(),
    /** Alles aufdecken bzw. zudecken (ersetzt alle Bereiche). */
    reset: z.enum(['reveal', 'hide']).optional(),
    /** Nimmt den zuletzt gezeichneten Bereich zurück. */
    undo: z.boolean().optional(),
  }),
  z.object({ type: z.literal('scene.activate'), id }),
  // Szenen-Stimmung (siehe sceneMood.ts)
  ...sceneMoodMessages,
  // Reisen auf der Überlandkarte (siehe travel.ts)
  ...travelMessages,
  // Erkundungsrunden (siehe crawl.ts)
  ...crawlMessages,

  // Spielfiguren
  z.object({
    type: z.literal('token.create'),
    sceneId: id,
    name: shortText,
    assetId: id.nullable(),
    color,
    x: coord,
    y: coord,
    size: z.number().min(0.25).max(20),
    hidden: z.boolean(),
    ownerPlayerId: id.nullable(),
    stance: z.enum(STANCES).optional(),
  }),
  z.object({
    type: z.literal('token.update'),
    id,
    name: shortText.optional(),
    assetId: id.nullable().optional(),
    color: color.optional(),
    size: z.number().min(0.25).max(20).optional(),
    hidden: z.boolean().optional(),
    ownerPlayerId: id.nullable().optional(),
    stance: z.enum(STANCES).optional(),
    hp: hpValue.nullable().optional(),
    hpMax: hpValue.min(1).nullable().optional(),
    hpTemp: z.number().int().min(0).max(TOKEN_HP_MAX).nullable().optional(),
    hpVisible: z.boolean().optional(),
    conditions: z.array(z.enum(CONDITIONS)).max(CONDITIONS.length).optional(),
    locked: z.boolean().optional(),
    rideable: z.boolean().optional(),
    characterId: id.nullable().optional(),
    light: z.number().min(0).max(LIGHT_MAX).optional(),
    darkvision: z.number().min(0).max(LIGHT_MAX).optional(),
    blindsight: z.number().min(0).max(LIGHT_MAX).optional(),
    tremorsense: z.number().min(0).max(LIGHT_MAX).optional(),
    truesight: z.number().min(0).max(LIGHT_MAX).optional(),
  }),
  z.object({
    type: z.literal('token.move'),
    id,
    x: coord,
    y: coord,
    /** Zwischenstand beim Ziehen (zählt im Kampf erst beim Loslassen). */
    drag: z.boolean().optional(),
    /** Wegpunkte zwischen Start und Ziel: Kosten und Wandprüfung je Teilstrecke. */
    path: z
      .array(z.object({ x: coord, y: coord }))
      .max(MOVE_WAYPOINTS_MAX)
      .optional(),
  }),
  /** Letzte Bewegung der Figur zurücknehmen (Spieler: eigene Figur, im Kampf nur im selben Zug). */
  z.object({ type: z.literal('token.undoMove'), id }),
  z.object({ type: z.literal('token.delete'), id }),
  ...tokenGroupMessages,
  ...mapGroupMessages,
  // Reiten, Tragen, Fahrzeuge (siehe carry.ts)
  ...carryMessages,
  // Weitere Bilder einer Figur (siehe looks.ts)
  ...lookMessages,
  // Angriff einer ganzen Gruppe (siehe mob.ts)
  ...mobMessages,
  /** Schaden (< 0) oder Heilung (> 0) auf mehrere Figuren (Spieler: nur eigene); siehe `applyHpDelta`. */
  z.object({
    type: z.literal('token.hpDelta'),
    ids: z.array(id).min(1).max(HP_DELTA_MAX_TARGETS),
    delta: z
      .number()
      .int()
      .min(-TOKEN_HP_MAX)
      .max(TOKEN_HP_MAX)
      .refine((n) => n !== 0),
    /** Schadensart: Server rechnet Resistenz/Immunität/Verwundbarkeit je Ziel ein. */
    damageType: damageTypeSchema.optional(),
    /** Weiterer Schaden anderer Art aus demselben Treffer (Niederstrecken), nur bei `delta` < 0. */
    extra: z
      .array(
        z.object({
          amount: z.number().int().min(1).max(TOKEN_HP_MAX),
          damageType: damageTypeSchema.optional(),
        }),
      )
      .max(4)
      .optional(),
    /** Zauber im Protokoll, dessen Schaden angewendet wird (nur SL). */
    source: id.optional(),
  }),
  /** Protokollierten Schaden bzw. Heilung zurücknehmen (Spieler: nur eigene Einträge). */
  z.object({ type: z.literal('hp.undo'), messageId: id }),
  /** Gewürfelte Heilung auf Ziele des Wurfs anwenden (Spieler: eigene und verbündete). */
  z.object({
    type: z.literal('heal.apply'),
    messageId: id,
    tokenIds: z.array(id).min(1).max(HEAL_MAX_TARGETS),
  }),
  /** Heilung aus einem Vorrat verteilen (Massen-Heilung, Leben bewahren): Punkte je Figur. */
  z.object({
    type: z.literal('heal.share'),
    messageId: id,
    shares: z
      .array(z.object({ tokenId: id, points: z.number().int().min(1).max(TOKEN_HP_MAX) }))
      .min(1)
      .max(HEAL_MAX_TARGETS),
  }),

  // Kartensignal und geteiltes Lineal (flüchtig, nicht gespeichert)
  z.object({
    type: z.literal('map.ping'),
    sceneId: id,
    x: coord,
    y: coord,
    /** Nur Spielleitung: alle Ansichten dorthin ziehen. */
    focus: z.boolean().optional(),
    /** Nur mit focus: Zoomstufe der SL übernehmen. */
    zoom: z.number().min(0.05).max(10).optional(),
  }),
  z.object({
    type: z.literal('map.ruler'),
    sceneId: id,
    line: z.object({ ax: coord, ay: coord, bx: coord, by: coord }).nullable(),
  }),
  /** Zeigestock: eigener Zeiger live auf der Karte (null = weggenommen). */
  z.object({
    type: z.literal('map.pointer'),
    sceneId: id,
    at: z.object({ x: coord, y: coord }).nullable(),
  }),

  // Zeichnen (Spieler dürfen eigene Zeichnungen anlegen und löschen)
  z.object({
    type: z.literal('drawing.create'),
    sceneId: id,
    kind: z.enum(DRAWING_KINDS),
    points: z
      .array(coord)
      .min(2)
      .max(DRAWING_MAX_POINTS * 2),
    color,
    width: z.number().min(1).max(40),
    text: z.string().max(200),
    gmOnly: z.boolean(),
  }),
  z.object({ type: z.literal('drawing.delete'), id }),
  z.object({ type: z.literal('drawing.clear'), sceneId: id }),

  // Handouts
  z.object({
    type: z.literal('handout.create'),
    title: shortText.min(1),
    body: longText,
    assetId: id.nullable(),
    folder: folderName.optional(),
  }),
  z.object({
    type: z.literal('handout.update'),
    id,
    title: shortText.min(1).optional(),
    body: longText.optional(),
    assetId: id.nullable().optional(),
    folder: folderName.optional(),
    visibility: z.enum(['none', 'all', 'some']).optional(),
    playerIds: z.array(id).max(50).optional(),
  }),
  z.object({ type: z.literal('handout.delete'), id }),

  // Bühne: Bild/Handout groß zeigen (nur SL, flüchtig)
  z.object({
    type: z.literal('stage.show'),
    /** Handout zeigen (Titel, Text, Bild) … */
    handoutId: id.nullable(),
    /** … oder ein Bild aus der Bibliothek. */
    assetId: id.nullable(),
    /** Bei PDFs: gezeigte Seite (vorher hochgeladen, siehe `pdf.ts` im Server). */
    page: pdfPage.optional(),
    /** Empfänger (null = alle). */
    playerIds: z.array(id).max(50).nullable(),
  }),
  /** In der gezeigten PDF blättern; `n` = Nummer der Bühne, damit Verspätetes keine andere trifft. */
  z.object({ type: z.literal('stage.page'), n: z.number().int(), page: pdfPage }),
  z.object({ type: z.literal('stage.close') }),

  // Notizen (nur Spielleiter)
  z.object({
    type: z.literal('note.create'),
    title: shortText.min(1),
    body: longText,
    sceneId: id.nullable(),
    folder: folderName.optional(),
  }),
  z.object({
    type: z.literal('note.update'),
    id,
    title: shortText.min(1).optional(),
    body: longText.optional(),
    sceneId: id.nullable().optional(),
    folder: folderName.optional(),
  }),
  z.object({ type: z.literal('note.delete'), id }),
  ...folderMessages,

  // Charaktere
  z.object({
    type: z.literal('character.create'),
    name: shortText.min(1),
    templateId: z.string().max(40),
    ownerPlayerId: id.nullable(),
  }),
  z.object({
    type: z.literal('character.update'),
    id,
    name: shortText.min(1).optional(),
    /** Auch `tick_line:<Name>`: Steigerungshaken einer Zeile aus „Weitere Fertigkeiten“. */
    values: z.record(z.string().max(ROLL_FIELD_MAX), fieldValue).optional(),
    custom: z
      .array(z.object({ label: shortText, value: z.string().max(5000) }))
      .max(100)
      .optional(),
    quickRolls: z
      .array(
        z.object({
          label: z.string().trim().min(1).max(40),
          expression: z.string().trim().min(1).max(200),
          save: spellSaveSchema.optional(),
          onHit: attackRiderSchema.optional(),
          hitEffect: hitEffectSchema.optional(),
          damageType: damageTypeSchema.optional(),
          range: attackRangeSchema.optional(),
          percent: percentAttackSchema.optional(),
          cost: actionCostSchema.optional(),
        }),
      )
      .max(30)
      .optional(),
    items: z.array(sheetItemSchema).max(SHEET_ITEMS_MAX).optional(),
    conditions: z.array(z.enum(CONDITIONS)).max(CONDITIONS.length).optional(),
    ownerPlayerId: id.nullable().optional(),
  }),
  z.object({ type: z.literal('character.delete'), id }),
  /** Rast: frischt Nutzungen, Zauberplätze und (lang, D&D/Shadowdark) TP auf. */
  z.object({ type: z.literal('character.rest'), id, kind: z.enum(['short', 'long']) }),
  /** Trefferwürfel ausgeben (D&D 5e): Server würfelt Wurf + KO, heilt bis TP-Maximum. */
  z.object({
    type: z.literal('character.hitDie'),
    ...handShape,
    id,
    die: z.union([z.literal(6), z.literal(8), z.literal(10), z.literal(12)]),
  }),
  /** Rast für alle Spielercharaktere (nur Spielleitung). */
  z.object({ type: z.literal('party.rest'), kind: z.enum(['short', 'long']) }),
  /** Figur zum Bogen auf die aktive Szene setzen (Spieler: nur eigene, nicht in den Nebel). */
  z.object({ type: z.literal('character.place'), id, x: coord, y: coord }),
  /** Ausgewürfelten NSC als Bogen anlegen, auf Wunsch gleich mit Figur (nur Spielleitung). */
  z.object({
    type: z.literal('npc.create'),
    name: shortText.min(1),
    templateId: z.string().max(40),
    note: z.object({ label: shortText, value: z.string().max(5000) }),
    place: z.object({ sceneId: id, x: coord, y: coord, hidden: z.boolean() }).nullable(),
  }),

  // Teilnehmer (nur Spielleiter)
  z.object({
    type: z.literal('player.update'),
    id,
    name: z.string().trim().min(1).max(40).optional(),
    color: color.optional(),
    /** Zuschauer: nur sehen, keine Aktionen. */
    spectator: z.boolean().optional(),
  }),
  z.object({ type: z.literal('player.remove'), id }),
  /** Gruppe aufteilen: Spieler in eine andere Szene schicken (null = zurück zur aktiven Szene). */
  z.object({ type: z.literal('player.scene'), id, sceneId: id.nullable() }),

  // Protokoll; `as` = Charakter, für den gesprochen bzw. gewürfelt wird
  z.object({
    type: z.literal('chat.send'),
    text: z.string().min(1).max(2000),
    as: id.nullable().optional(),
    /** Flüstern: Spieler-IDs bzw. `gm`; leer/fehlend = an alle. */
    to: z.array(z.string().min(1).max(64)).max(20).optional(),
    /** Gesprochene Sprache: Nur wer sie laut Bogen kann, bekommt den Text. */
    language: z.string().trim().min(1).max(LANGUAGE_MAX).optional(),
    /** Groß mit Porträt zeigen statt als Sprechblase (nur Spielleitung). */
    big: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('dice.roll'),
    expression: z.string().min(1).max(200),
    label: z.string().max(120).optional(),
    hidden: z.boolean().optional(),
    as: id.nullable().optional(),
    /** Zielwert für Prozentwürfe (Erfolg bei Ergebnis ≤ Ziel). */
    target: z.number().int().min(0).max(1000).optional(),
    /** Art des W20-Wurfs (Attribut, Angriff, Rettung): Server baut Nachteil aus Erschöpfung ein. */
    rollKind: z.enum(['check', 'attack', 'save']).optional(),
    /** Bogenfeld (z. B. `stealth`: Server baut Rüstungs-Nachteil ein) oder Zeile (`line:Reiten`). */
    field: z.string().max(ROLL_FIELD_MAX).optional(),
    /** Prozentwurf vom Bogen (mit `field`): Bonus- bzw. Strafwürfel (Call of Cthulhu). */
    tens: tensSchema.optional(),
    /** Angriff: Wurf gegen die RK der Ziele prüfen, bei Treffer `damage` würfeln (Krit doppelt). */
    attack: z
      .object({
        targetIds: z.array(id).min(1).max(ATTACK_MAX_TARGETS),
        damage: z.string().trim().min(1).max(200).optional(),
        damageType: damageTypeSchema.optional(),
        /** Zusatzwirkung bei Treffer: getroffene Ziele würfeln Rettung (NSC sofort durch den Server). */
        onHit: attackRiderSchema.optional(),
        /** Folge bei Treffer ohne Rettungswurf. */
        hitEffect: hitEffectSchema.optional(),
        /** Reichweite der Waffe/des Zaubers: Server prüft Abstand und Nah-/Fernkampf. */
        range: attackRangeSchema.optional(),
        /** Deckung der Ziele: `auto` (Standard) = aus Wänden. */
        cover: coverChoiceSchema.optional(),
      })
      .optional(),
    /** Heilender Wurf (mit `as`): wen er heilt; leer = sich selbst. */
    heal: healSchema.optional(),
    /** Schlaf nach TP (2014): Figuren im Umkreis, die Schwächsten schlafen zuerst ein. */
    sleep: z.object({ targetIds: z.array(id).max(SAVE_MAX_TARGETS) }).optional(),
    /** Verbraucht Munition, Ladung, Anzahl oder Zauberplatz im Bogen des Sprechers. */
    use: itemUseSchema.optional(),
    /** Konzentrationszauber: Sprecher konzentriert sich (alter Zauber endet). */
    concentration: z.boolean().optional(),
    /** Aktionsökonomie im Kampf; fehlt = Angriff bei `attack`, sonst nichts. */
    cost: actionCostSchema.optional(),
    /** Metamagie, bezahlt mit Zauberpunkten. */
    meta: metaSchema.optional(),
    metaType: metaTypeSchema.optional(),
    /** Bereitgehaltene Aktion auslösen (kostet die Reaktion; Platz schon verbraucht). */
    readied: z.boolean().optional(),
    ...handShape,
  }),

  /** Zauber mit Rettungswurf: Schaden einmal würfeln, Ziele würfeln danach ihre Rettung. */
  z.object({
    type: z.literal('spell.cast'),
    label: z.string().trim().min(1).max(120),
    as: id.nullable().optional(),
    hidden: z.boolean().optional(),
    damage: z.string().trim().min(1).max(200).optional(),
    damageType: damageTypeSchema.optional(),
    targetIds: z.array(id).max(SAVE_MAX_TARGETS),
    ability: z.enum(SAVE_ABILITIES),
    dc: z.number().int().min(1).max(40),
    half: z.boolean(),
    ...saveEffectShape(),
    use: itemUseSchema.optional(),
    concentration: z.boolean().optional(),
    /** Aktionsökonomie; fehlt = Aktion. */
    cost: actionCostSchema.optional(),
    /** Bereitgehaltenen Zauber auslösen (kostet die Reaktion; Platz schon verbraucht). */
    readied: z.boolean().optional(),
    /** Metamagie, bezahlt mit Zauberpunkten. */
    meta: metaSchema.optional(),
    metaType: metaTypeSchema.optional(),
    /** Dauerwirkung bei misslungener Rettung (Verderben, Verlangsamen). */
    buff: z.enum(BUFF_KEYS).optional(),
    ...handShape,
  }),
  /** Zauber mit Dauerwirkung ohne Rettungswurf (Segnen, Hast …): wirkt sofort auf die Ziele. */
  z.object({
    type: z.literal('spell.buff'),
    label: z.string().trim().min(1).max(120),
    as: id,
    buff: z.enum(BUFF_KEYS),
    targetIds: z.array(id).min(1).max(SAVE_MAX_TARGETS),
    hidden: z.boolean().optional(),
    use: itemUseSchema.optional(),
    /** Aktionsökonomie; fehlt = Aktion. */
    cost: actionCostSchema.optional(),
    /** Metamagie, bezahlt mit Zauberpunkten. */
    meta: metaSchema.optional(),
    metaType: metaTypeSchema.optional(),
  }),
  /** Zauber eines Gegenstands ohne Wurf und eigene Regel: ansagen, bezahlen, konzentrieren. */
  z.object({
    type: z.literal('spell.use'),
    label: z.string().trim().min(1).max(120),
    as: id,
    hidden: z.boolean().optional(),
    use: itemUseSchema,
    concentration: z.boolean().optional(),
    /** Aktionsökonomie; fehlt = Aktion. */
    cost: actionCostSchema.optional(),
  }),
  /** Licht-Zauber (Licht, Tageslicht …): eine Figur leuchtet, bis die Dauer abläuft. */
  z.object({
    type: z.literal('spell.light'),
    label: z.string().trim().min(1).max(120),
    as: id,
    light: z.enum(SPELL_LIGHTS).exclude(['sacredWeapon']),
    targetId: id,
    hidden: z.boolean().optional(),
    use: itemUseSchema.optional(),
    /** Aktionsökonomie; fehlt = Aktion. */
    cost: actionCostSchema.optional(),
  }),
  /** Schwache, Vollständige Genesung: einen Zustand oder eine Stufe Erschöpfung beenden. */
  z.object({
    type: z.literal('spell.cure'),
    label: z.string().trim().min(1).max(120),
    as: id,
    targetId: id,
    pick: curePickSchema,
    hidden: z.boolean().optional(),
    use: itemUseSchema.optional(),
    /** Aktionsökonomie; fehlt = Aktion. */
    cost: actionCostSchema.optional(),
  }),
  /** Wachrütteln: `as` steht neben der Figur und beendet Schlaf oder Hypnose mit einer Aktion. */
  z.object({ type: z.literal('condition.shake'), as: id, targetId: id }),
  /** Bleibende Zauberfläche setzen bzw. Aura um die Figur des Wirkers legen. */
  z.object({
    ...areaCastShape,
    use: itemUseSchema.optional(),
    /** Aktionsökonomie; fehlt = Aktion. */
    cost: actionCostSchema.optional(),
    /** Metamagie, bezahlt mit Zauberpunkten. */
    meta: metaSchema.optional(),
    metaType: metaTypeSchema.optional(),
  }),
  /** Fläche oder Aura beenden (Wirker oder SL); eine Konzentration darauf endet mit. */
  areaRemoveMessage,
  areaMoveMessage,
  areaWindMessage,
  /** Beschwörung (Vertrauter, Tiere, Spirituelle Waffe): Figuren neben den Wirker setzen. */
  z.object({
    type: z.literal('summon.cast'),
    label: z.string().trim().min(1).max(120),
    as: id,
    summon: z.enum(SUMMON_KEYS),
    /** Gestalt aus dem Kompendium (fehlt bei der Spirituellen Waffe). */
    entryId: id.optional(),
    hidden: z.boolean().optional(),
    use: itemUseSchema.optional(),
    cost: actionCostSchema.optional(),
    lang: z.enum(['de', 'en']).optional(),
  }),
  /** Beschworene Figur entlassen (Besitzer oder SL). */
  z.object({ type: z.literal('summon.dismiss'), tokenId: id }),
  /** Begleiter (Tiergefährte) aus dem Kompendium an einen Bogen hängen. */
  z.object({
    type: z.literal('companion.add'),
    characterId: id,
    entryId: id,
    lang: z.enum(['de', 'en']).optional(),
  }),
  /** Begleiter-Bogen samt Figuren entfernen (Besitzer oder SL). */
  z.object({ type: z.literal('companion.remove'), id }),
  // Gestalt wechseln (Tiergestalt, Verwandlung, siehe forms.ts)
  ...formMessages,
  /** Rettungswürfe offener Ziele eines Zaubers (SL: alle, Spieler: eigene Figuren). */
  z.object({
    type: z.literal('save.roll'),
    messageId: id,
    tokenIds: z.array(id).min(1).max(SAVE_MAX_TARGETS),
    ...handShape,
  }),

  /** SL fordert eine Probe von Charakteren an (Feld des Bogens, optional SG). */
  z.object({
    type: z.literal('check.request'),
    /** Bogenfeld oder Zeile aus „Weitere Fertigkeiten“ (`line:<Name>`). */
    field: z.string().trim().min(1).max(ROLL_FIELD_MAX),
    characterIds: z.array(id).min(1).max(CHECK_MAX_TARGETS),
    dc: z.number().int().min(1).max(CHECK_MAX_DC).optional(),
    dcHidden: z.boolean().optional(),
    blind: z.boolean().optional(),
    group: z.boolean().optional(),
    /** Bonus- bzw. Strafwürfel (Call of Cthulhu). */
    tens: tensSchema.optional(),
    /** Stabilitätswurf: Verlust bei Erfolg/Misserfolg (Würfelausdruck, Server prüft). */
    sanity: z
      .object({
        success: z.string().trim().min(1).max(SANITY_LOSS_MAX_LENGTH),
        fail: z.string().trim().min(1).max(SANITY_LOSS_MAX_LENGTH),
      })
      .optional(),
    /** Gewalt oder Hilflosigkeit (Delta Green): zählt zur Gewöhnung. */
    stress: z.enum(STRESS_KINDS).optional(),
  }),
  /** Angeforderte Probe würfeln (SL: alle, Spieler: eigene Charaktere). */
  z.object({
    type: z.literal('check.roll'),
    messageId: id,
    characterIds: z.array(id).min(1).max(CHECK_MAX_TARGETS),
    advantage: z.enum(['normal', 'advantage', 'disadvantage']).optional(),
    ...handShape,
  }),

  /**
   * Inspiration bzw. Glücksmarke einsetzen: letzten W20-Wurf dieses Bogens neu würfeln;
   * `bardic`: stattdessen den Würfel der Bardischen Inspiration addieren.
   */
  z.object({
    type: z.literal('luck.spend'),
    ...handShape,
    messageId: id,
    characterId: id,
    bardic: z.boolean().optional(),
    /** Mörk Borg: Omen für DR −4 statt eines neuen Wurfs. */
    ease: z.boolean().optional(),
    /** Mörk Borg: Gabe, mit der die Probe von selbst gelingt. */
    gift: z.string().min(1).max(80).optional(),
  }),
  ...bardicMessages,
  ...classFeatureMessages,
  ...casterMessages,
  masteryMessage,

  // Forcierter Wurf, Glück ausgeben, Steigerungsphase (siehe percent.ts)
  ...percentMessages,
  ...percentDuelMessages,

  // Wahnsinn (Call of Cthulhu), Bindungen und Zwischenzeit (Delta Green)
  ...madnessMessages,
  ...bondMessages,
  ...aidMessages,

  /** Reaktion aus einem Angebot im Protokoll. `slot`: gewählter Grad. `targetId`: neues Ziel (`redirect`). */
  z.object({
    type: z.literal('reaction.cast'),
    ...handShape,
    messageId: id,
    tokenId: id,
    spell: reactionSpellSchema,
    slot: z.number().int().min(1).max(SPELL_LEVEL_MAX).optional(),
    targetId: id.optional(),
    lang: z.enum(['de', 'en']).optional(),
  }),
  /** Gegenzauber 2024: ausstehender KO-Rettungswurf des Unterbrochenen (sein Spieler oder die SL). */
  z.object({ type: z.literal('reaction.save'), ...handShape, messageId: id }),
  /** Auf Reaktionen verzichten, die den Schaden noch ändern könnten (beim Gruppenangriff: auf alle). */
  z.object({ type: z.literal('reaction.pass'), messageId: id, tokenId: id }),

  /** Todesrettungswurf eines Charakters bei 0 TP (Spieler: nur eigener Bogen). */
  z.object({ type: z.literal('death.save'), as: id, ...handShape }),
  ...sdMessages,
  ...scrollMessages,
  ...mbMessages,

  // Musik und Geräusche (nur Spielleiter). `sceneId`: nur die abgetrennte Teilgruppe dort
  // (siehe sceneAudio.ts); ohne Angabe gilt der Ton der Gruppe.
  z.object({
    type: z.literal('audio.play'),
    channel,
    assetId: id,
    loop: z.boolean(),
    sceneId: id.optional(),
  }),
  z.object({
    type: z.literal('audio.playlist'),
    channel,
    assetIds: z.array(id).min(1).max(MAX_PLAYLIST),
    loop: z.boolean(),
    sceneId: id.optional(),
  }),
  /** Nächster Titel; `from` = Index des endenden Titels (verhindert doppeltes Weiterschalten). */
  z.object({
    type: z.literal('audio.next'),
    channel,
    from: z.number().int().min(0).optional(),
    sceneId: id.optional(),
  }),
  z.object({ type: z.literal('audio.pause'), channel, sceneId: id.optional() }),
  z.object({ type: z.literal('audio.resume'), channel, sceneId: id.optional() }),
  z.object({ type: z.literal('audio.stop'), channel, sceneId: id.optional() }),
  z.object({
    type: z.literal('audio.loop'),
    channel,
    loop: z.boolean(),
    sceneId: id.optional(),
  }),
  z.object({
    type: z.literal('audio.volume'),
    channel,
    volume: z.number().min(0).max(1),
    sceneId: id.optional(),
  }),
  /** Spur einer Teilgruppe folgt wieder der Gruppe. */
  z.object({ type: z.literal('audio.follow'), channel, sceneId: id }),
  /** Geräusch einmal abspielen; mit `sceneId` nur für Spieler auf dieser Szene. */
  z.object({
    type: z.literal('sfx.play'),
    assetId: id,
    volume: z.number().min(0).max(1),
    sceneId: id.optional(),
  }),
  // Klangbrett (nur Spielleitung, siehe soundboard.ts)
  ...soundboardMessages,

  // Kampf und Initiative (siehe combat.ts)
  ...combatMessages,

  // Zufallstabellen (nur Spielleiter, siehe tables.ts)
  ...tableMessages,

  // Fortschrittsuhren (siehe clocks.ts)
  ...clockMessages,
  // Spielzeit (siehe gametime.ts)
  ...timeMessages,
  ...mealMessages,
  // Kalender der Spielwelt (siehe calendar.ts)
  ...calendarMessages,
  // Brennende Lichtquellen (siehe torches.ts)
  ...torchMessages,
  // Kartenstapel (siehe decks.ts)
  ...deckMessages,
  // Vorbereitete Begegnungen (siehe encounters.ts, nur SL)
  ...encounterMessages,
  // Bausteine: Teile einer Szene als Vorlage (siehe prefabs.ts, nur SL)
  ...prefabMessages,
  // Belohnung nach dem Kampf (siehe rewards.ts, nur SL)
  ...rewardMessages,
  // Stufenaufstieg (siehe levelup.ts)
  ...levelUpMessages,
  ...prepareMessages,
  ...lentSpellMessages,
  // Geführte Charaktererstellung (siehe chargen.ts)
  ...chargenMessages,
  ...chargen2024Messages,
  ...sdChargenMessages,
  ...invChargenMessages,
  ...mbChargenMessages,
  // Gemeinsames Tagebuch (siehe journal.ts)
  ...journalMessages,
  // Eigene Notizen der Spieler (nur Verfasser, siehe playerNotes.ts)
  ...playerNoteMessages,

  // Personen und Orte (siehe lore.ts)
  ...loreMessages,
  // Hausregeln in der Regelhilfe (nur Spielleitung, siehe houseRules.ts)
  ...houseRuleMessages,
  // Wände für Licht (nur Spielleitung, siehe walls.ts)
  ...wallMessages,
  // Regionen mit Wirkung (Spieler nur Entschärfen, siehe regions.ts)
  ...regionMessages,
  // Kartennotizen (nur Spielleitung, siehe pins.ts)
  ...pinMessages,
  // Beute auf der Karte (SL füllt, alle nehmen, Spieler knacken, siehe loot.ts)
  ...lootMessages,
  // Objekte unter den Figuren (Spieler nur Bedienen, siehe props.ts)
  ...propMessages,
  // Feste Lichtquellen (nur Spielleitung, siehe lights.ts)
  ...lightMessages,
  // Rechte der Spieler (nur Spielleitung, siehe rights.ts)
  ...rightsMessages,
  ...standInMessages,
  // Was Spieler über Gegner wissen (nur Spielleitung, siehe knowledge.ts)
  ...knowledgeMessages,
  editionMessage,
  autoHpMessage,
  // Spiel anhalten (nur Spielleitung, siehe pause.ts)
  ...pauseMessages,

  // Tisch-Bildschirm (Ausschnitt nur SL, siehe tableScreen.ts)
  ...tableScreenMessages,
  // Gruppenkasse und Gruppeninventar (alle, siehe party.ts)
  ...partyMessages,
  // Gegenstände weitergeben (siehe offers.ts)
  ...offerMessages,
  // Unerkannte Gegenstände: verdecken nur SL, erkennen alle (siehe unidentified.ts)
  ...unidentifiedMessages,
  // Händler: anlegen und bestücken nur SL, handeln alle (siehe shops.ts)
  ...shopMessages,
  // Ablaufplan und Aufgaben (nur SL, siehe sessionPlan.ts)
  ...planMessages,
  // Eigene Effekte und ihre Vorlagen (nur SL, siehe effects.ts)
  ...effectMessages,
  // X-Karte, Linien und Schleier (siehe safety.ts)
  ...safetyMessages,
  // Eigene Bogen-Vorlagen (nur Spielleitung, siehe sheet-templates.ts)
  ...sheetTemplateMessages,
  // Figurenhöhe (siehe height.ts) und Stockwerke (nur Spielleitung, siehe floors.ts)
  ...heightMessages,
  ...floorMessages,
  // Terminplanung (SL setzt, Spieler antworten, siehe schedule.ts)
  ...scheduleMessages,
  ...sessionPollMessages,
  // Makroleiste (jede Person ihre eigene, siehe macros.ts)
  ...macroMessages,
  ...darkZoneMessages,
  // Rückgängig/Wiederholen (nur Spielleitung, siehe server/history.ts)
  ...historyMessages,
  // Verlauf eines Bogens (Besitzer und SL, siehe server/sheetLog.ts)
  ...sheetLogMessages,
  // Kompendium (nur Spielleitung, siehe compendium.ts)
  ...compendiumMessages,
]);

export type ClientMessage = z.infer<typeof clientMessage>;
export type ClientMessageType = ClientMessage['type'];

/** Aktionen, die Spieler grundsätzlich ausführen dürfen (Feinprüfung im Server). */
export const PLAYER_ACTIONS: ReadonlySet<ClientMessageType> = new Set<ClientMessageType>([
  'player.absence',
  'sheet.log',
  'sheet.undo',
  'token.move',
  'token.moveMany',
  'token.undoMove',
  'token.elevate',
  'token.mount',
  'token.look',
  'map.ping',
  'map.ruler',
  'map.pointer',
  'drawing.create',
  'drawing.delete',
  'character.create',
  'character.update',
  'character.place',
  'character.rest',
  'character.hitDie',
  'character.levelUp',
  'character.prepare',
  'character.land',
  'character.tome',
  'character.build',
  'character.build2024',
  'character.buildShadowdark',
  'character.buildInvestigator',
  'character.buildMorkBorg',
  'chat.send',
  'dice.roll',
  'spell.cast',
  'spell.buff',
  'spell.light',
  'spell.cure',
  'condition.shake',
  'spell.use',
  'spell.check',
  'scroll.read',
  'area.cast',
  'area.remove',
  'area.move',
  'summon.cast',
  'summon.dismiss',
  'companion.add',
  'companion.remove',
  'form.take',
  'form.end',
  'save.roll',
  'check.roll',
  'luck.spend',
  'bardic.give',
  'feature.use',
  'feature.strike',
  'feature.mastery',
  'caster.use',
  'caster.boost',
  'percent.push',
  'percent.luck',
  'percent.attack',
  'percent.defend',
  'percent.maneuver',
  'mb.attack',
  'mb.defend',
  'mb.shield',
  'mb.omen',
  'mb.strike',
  'mb.use',
  'bond.project',
  'disorder.roll',
  'aid.treat',
  'madness.reality',
  'downtime.spend',
  'food.eat',
  'death.save',
  'death.stabilize',
  'reaction.cast',
  'reaction.save',
  'reaction.pass',
  'combat.roll',
  'combat.next',
  'combat.delay',
  'combat.swap',
  'combat.dash',
  'combat.stand',
  'combat.economy',
  'combat.standard',
  'combat.maneuver',
  'crawl.next',
  'clock.tick',
  'deck.draw',
  'journal.create',
  'journal.update',
  'journal.delete',
  'playerNote.create',
  'playerNote.update',
  'playerNote.delete',
  'lore.remark',
  'lore.unremark',
  'door.toggle',
  'door.try',
  'door.search',
  'chest.try',
  'trap.disarm',
  'prop.use',
  'light.use',
  'darkzone.add',
  'darkzone.remove',
  'safety.card',
  'safety.add',
  'token.hpDelta',
  'hp.undo',
  'heal.apply',
  'heal.share',
  'torch.light',
  'torch.out',
  'compendium.give',
  'party.coins',
  'party.item.save',
  'party.item.remove',
  'party.item.give',
  'loot.take',
  'item.give',
  'item.accept',
  'item.decline',
  'item.identify',
  'shop.buy',
  'shop.sell',
  'schedule.answer',
  'schedule.poll.vote',
  'macro.set',
  'macro.swap',
]);
