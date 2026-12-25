/**
 * Fehlermeldungen des Servers mit Code. Der Server schickt `code` + `params` mit,
 * der Client zeigt den Text in der gewählten Sprache. Deutsch ist zugleich der Rückfall-Text.
 */

export type ErrorLang = 'de' | 'en';
export type ErrorParams = Record<string, string | number>;

const ENTITIES = {
  adventure: ['Abenteuer', 'Adventure'],
  scene: ['Szene', 'Scene'],
  token: ['Spielfigur', 'Token'],
  message: ['Protokolleintrag', 'Log entry'],
  handout: ['Handout', 'Handout'],
  note: ['Notiz', 'Note'],
  character: ['Charakter', 'Character'],
  player: ['Spieler', 'Player'],
  image: ['Bild', 'Image'],
  audio: ['Audiodatei', 'Audio file'],
  pdfPage: ['PDF-Seite', 'PDF page'],
  file: ['Datei', 'File'],
  table: ['Tabelle', 'Table'],
  combatant: ['Kampfteilnehmer', 'Combatant'],
  drawing: ['Zeichnung', 'Drawing'],
  clock: ['Uhr', 'Clock'],
  deck: ['Kartenstapel', 'Deck'],
  journal: ['Tagebucheintrag', 'Journal entry'],
  lore: ['Eintrag', 'Entry'],
  houseRule: ['Hausregel', 'House rule'],
  door: ['Tür', 'Door'],
  area: ['Zauberfläche', 'Spell area'],
  darkZone: ['Dunkelzone', 'Darkness area'],
  region: ['Region', 'Region'],
  pin: ['Kartennotiz', 'Map note'],
  loot: ['Beute', 'Loot'],
  session: ['Termin', 'Session'],
  calendarEvent: ['Kalendereintrag', 'Calendar entry'],
  partyItem: ['Gegenstand der Gruppe', 'Party item'],
  shop: ['Laden', 'Shop'],
  ware: ['Ware', 'Ware'],
  planStep: ['Schritt', 'Step'],
  quest: ['Aufgabe', 'Quest'],
  boundary: ['Eintrag', 'Entry'],
  sheetTemplate: ['Bogenvorlage', 'Sheet template'],
  spell: ['Zauber', 'Spell'],
  compendium: ['Kompendium-Eintrag', 'Compendium entry'],
  encounter: ['Begegnung', 'Encounter'],
  reinforcement: ['Verstärkung', 'Reinforcements'],
  prefab: ['Baustein', 'Prefab'],
  prop: ['Objekt', 'Object'],
  light: ['Licht', 'Light'],
  zone: ['Gruppe', 'Group'],
} as const satisfies Record<string, readonly [string, string]>;

export type ErrorEntity = keyof typeof ENTITIES;

const TEXTS = {
  forbidden: ['Dafür fehlt dir die Berechtigung.', "You don't have permission to do that."],
  rightDisabled: [
    'Das hat die Spielleitung gerade nicht freigegeben.',
    'The game master has not enabled this right now.',
  ],
  previewReadOnly: [
    'Spieleransicht: nur ansehen. Zum Handeln die Ansicht beenden.',
    'Player view is read-only. Leave it to act.',
  ],
  handDice: [
    'Die eingetragenen Augen passen nicht (mehr) zu diesem Wurf. Bitte noch einmal würfeln.',
    'The numbers entered do not match this roll (any more). Please roll again.',
  ],
  gamePaused: [
    'Das Spiel ist angehalten: Figuren und Türen bleiben, wie sie sind.',
    'The game is paused: tokens and doors stay as they are.',
  ],
  lightFixed: [
    'Das Licht dieser Figur hat die Spielleitung festgelegt.',
    "The game master has set this token's light.",
  ],
  lightBrighter: [
    'Diese Figur trägt schon ein mindestens so helles Licht.',
    'This token already carries a light at least as bright.',
  ],
  lightCovered: [
    'Hier liegt noch ein abgedeckter Licht-Zauber: erst freigeben.',
    'A covered light spell is still here: uncover it first.',
  ],
  formForeign: [
    'Diese Verwandlung hält ein anderer Wirker. Sie endet mit dessen Konzentration, bei 0 TP oder durch die SL.',
    'Another caster holds this polymorph. It ends with their concentration, at 0 HP or through the GM.',
  ],
  lightSelf: ['Dieser Zauber leuchtet nur am Wirker selbst.', 'This spell only lights its caster.'],
  noLightSource: ['Nichts zum Anzünden im Inventar.', 'Nothing to light in the inventory.'],
  noLanternOil: [
    'Für die Laterne fehlt Laterne oder Öl im Inventar.',
    'The inventory lacks a lantern or oil for it.',
  ],
  standInUnfit: [
    'Vertreten kann nur, wer selbst mitspielt und heute da ist.',
    'Only a present player who is not a spectator can stand in.',
  ],
  spectatorReadOnly: ['Zuschauer können nur zusehen.', 'Spectators can only watch.'],
  notFound: ['{what} nicht gefunden.', '{what} not found.'],
  blockedByWall: ['Da ist eine Wand im Weg.', 'A wall is in the way.'],
  hpUndoStale: [
    'Zurücknehmen geht nicht mehr (Gestalt gewechselt oder Figur gelöscht).',
    'Can no longer be undone (shape changed or token deleted).',
  ],
  sheetUndoStale: [
    'Davon ist nichts mehr übrig: Der Bogen wurde seither geändert.',
    'Nothing left to undo: the sheet has changed since.',
  ],
  sheetUndoLater: [
    'Erst den späteren Aufstieg zurücknehmen (Stufe oder Klasse hat sich seither geändert).',
    'Undo the later level-up first (level or class has changed since).',
  ],
  luckNone: ['Keine Inspiration bzw. Glücksmarke übrig.', 'No inspiration or luck token left.'],
  rerollLate: [
    'Das kam erst nach diesem Wurf dazu, es gilt für den nächsten.',
    'You only got that after this roll; it counts for the next one.',
  ],
  bardicNoBard: ['Nur Barden geben Bardische Inspiration.', 'Only bards grant Bardic Inspiration.'],
  bardicTarget: [
    'Bardische Inspiration geht nur an einen anderen D&D-Charakter der Gruppe.',
    'Bardic Inspiration only goes to another D&D character of the party.',
  ],
  bardicHeld: [
    '{name} hat schon einen Inspirationswürfel.',
    '{name} already holds an inspiration die.',
  ],
  bardicRange: [
    '{name} ist zu weit weg: {dist} m, Bardische Inspiration reicht {reach} m.',
    '{name} is too far away: {dist} m, Bardic Inspiration reaches {reach} m.',
  ],
  featureMissing: [
    'Der Bogen hat dieses Klassenmerkmal nicht.',
    'This sheet does not have that class feature.',
  ],
  featureTurn: [
    'Das geht nur im eigenen Zug im Kampf.',
    'Only possible on your own turn in combat.',
  ],
  featureGone: [
    'Dieser Angriff lässt sich nicht mehr verstärken (nur ein Treffer im laufenden Zug).',
    'This attack can no longer be boosted (only a hit in the current turn).',
  ],
  featureDamage: [
    'Der Schaden ist schon angewendet: erst im Protokoll zurücknehmen.',
    'The damage has already been applied: undo it in the log first.',
  ],
  offhandUsed: [
    'Mit der leichten Zweitwaffe geht nur ein Angriff je Zug.',
    'Only one extra attack with a second light weapon per turn.',
  ],
  masteryPlace: [
    'Dafür muss deine Figur auf derselben Karte stehen.',
    'Your token has to be on the same map for that.',
  ],
  cleaveTarget: [
    'Spalten: eine zweite Figur direkt neben der ersten als Ziel wählen.',
    'Cleave: target a second creature right next to the first one.',
  ],
  cleaveUsed: ['Spalten geht nur einmal je Zug.', 'Cleave works only once per turn.'],
  brutalLate: [
    'Brutaler Hieb geht nur im eigenen Zug nach „Rücksichtsloser Angriff“, einmal je Zug.',
    'Brutal Strike only works on your turn after Reckless Attack, once per turn.',
  ],
  cunningPick: [
    'Diese Wirkungen passen nicht zu den Würfeln des Hinterhältigen Angriffs.',
    'These effects do not fit the Sneak Attack dice.',
  ],
  dazedTurn: [
    '{name} ist irritiert: im Zug nur bewegen, Aktion oder Bonusaktion.',
    '{name} is dazed: only move, take an action or a Bonus Action this turn.',
  ],
  savageUsed: [
    'Wilder Angreifer geht nur einmal je Zug.',
    'Savage Attacker works only once per turn.',
  ],
  metaTransmute: [
    'Verwandelter Zauber: nur für Säure, Kälte, Feuer, Blitz, Gift oder Schall, und nur in eine andere davon.',
    'Transmuted Spell: only acid, cold, fire, lightning, poison or thunder, and only into another of them.',
  ],
  sparkTarget: [
    'Göttlicher Funke: eine andere Figur in höchstens {n} m Entfernung auswählen.',
    'Divine Spark: select one other creature within {n} m.',
  ],
  abjureTarget: [
    'Feinde einschüchtern: höchstens {max} andere Figuren in {n} m Umkreis auswählen.',
    'Abjure Foes: select at most {max} other creatures within {n} m.',
  ],
  swapLate: [
    'Initiative tauschen geht nur vor Kampfbeginn, direkt nach dem eigenen Wurf und einmal je Wurf.',
    'Initiative can only be swapped before combat starts, right after your own roll and once per roll.',
  ],
  swapTarget: [
    'Tauschen geht nur mit einem handlungsfähigen Verbündeten, der schon gewürfelt hat.',
    'You can only swap with an ally who is able to act and has already rolled.',
  ],
  stunUsed: [
    'Betäubender Schlag geht nur einmal je Zug.',
    'Stunning Strike works only once per turn.',
  ],
  metaTwinUpcast: [
    'Zwillingszauber: nur Zauber, die mit höherem Platz ein weiteres Ziel treffen, und mindestens zwei Ziele.',
    'Twinned Spell: only spells that affect another target with a higher slot, and at least two targets.',
  ],
  sorcererLevel: [
    'Für einen Platz dieses Grads fehlt die Zaubererstufe.',
    'Your sorcerer level is too low for a slot of this level.',
  ],
  sneakUsed: [
    'Hinterhältiger Angriff geht nur einmal je Zug.',
    'Sneak Attack works only once per turn.',
  ],
  rageActive: ['{name} ist schon im Kampfrausch.', '{name} is already raging.'],
  rageArmor: [
    'In schwerer Rüstung wirkt der Kampfrausch nicht.',
    'Rage has no effect in heavy armor.',
  ],
  rageSpell: [
    'Im Kampfrausch kann {name} nicht zaubern.',
    "{name} can't cast spells while raging.",
  ],
  recklessLate: [
    'Tollkühn nur vor dem ersten Angriff im Zug.',
    'Reckless only before your first attack this turn.',
  ],
  sacredWeapon: [
    'Dafür braucht es eine Waffe im Inventar.',
    'This needs a weapon in the inventory.',
  ],
  layTarget: ['Handauflegen wirkt hier nicht.', 'Lay on Hands has no effect here.'],
  layPool: ['Im Vorrat sind nur noch {left} TP.', 'Only {left} HP left in the pool.'],
  layTooFar: [
    'Zum Handauflegen direkt daneben stehen.',
    'Stand right next to the target to lay on hands.',
  ],
  poolEmpty: [
    'Nicht genug übrig: {name} {left}, nötig {need}.',
    'Not enough left: {name} {left}, needed {need}.',
  ],
  poolFull: [
    'Der Vorrat an Zauberpunkten ist schon voll.',
    'Your sorcery points are already full.',
  ],
  slotFull: [
    'Von diesem Grad ist kein Zauberplatz verbraucht.',
    'No spell slot of that level has been spent.',
  ],
  recoverySlots: [
    'Diese Auswahl geht nicht: nur verbrauchte Plätze, zusammen höchstens {n} Grade.',
    'That selection is not possible: spent slots only, {n} levels in total at most.',
  ],
  recoveryCombat: [
    'Arkane Erholung gehört zur kurzen Rast, nicht in den Kampf.',
    'Arcane Recovery belongs to a short rest, not to combat.',
  ],
  flurryFirst: [
    'Schlaghagel geht erst nach einem Angriff mit der Aktion.',
    'Flurry of Blows only works after attacking with your action.',
  ],
  flurryTarget: [
    'Für den Schlaghagel erst ein Ziel auswählen.',
    'Select a target for Flurry of Blows first.',
  ],
  metaUnknown: [
    'Diese Metamagie ist im Bogen nicht gewählt.',
    'That metamagic is not chosen on the sheet.',
  ],
  metaSpell: [
    'Metamagie wirkt nur auf Zauber aus dem Bogen.',
    'Metamagic only works on spells from the sheet.',
  ],
  metaAction: [
    'Beschleunigen geht nur bei Zaubern mit einer Aktion.',
    'Only spells cast as an action can be quickened.',
  ],
  metaTwin: [
    'Zwillingszauber: genau zwei Ziele und ein Zauber, der sonst nur eins trifft.',
    'Twinned Spell: exactly two targets and a spell that normally affects only one.',
  ],
  metaDuration: [
    'Verlängern geht nur bei einer Dauer ab 1 Minute.',
    'Only a duration of 1 minute or longer can be extended.',
  ],
  metaSave: [
    'Diese Metamagie braucht einen Zauber mit Rettungswurf und ausgewählte Ziele.',
    'This metamagic needs a spell with a saving throw and selected targets.',
  ],
  metaDamage: [
    'Kein Schadenswürfel liegt niedrig genug zum Neuwürfeln.',
    'No damage die is low enough to reroll.',
  ],
  metaSpare: [
    'Unter den Zielen ist niemand, den der Zauber verschonen kann.',
    'There is nobody among the targets for the spell to spare.',
  ],
  rerollGone: [
    'Dieser Wurf lässt sich nicht mehr wiederholen (nur der letzte eigene W20-Wurf).',
    'This roll can no longer be rerolled (only your latest d20 roll).',
  ],
  rerollDamage: [
    'Der Schaden ist schon angewendet: erst im Protokoll zurücknehmen, dann neu würfeln.',
    'The damage has already been applied: undo it in the log first, then reroll.',
  ],
  nothingToUndo: ['Nichts zum Rückgängigmachen.', 'Nothing to undo.'],
  mountTooFar: [
    'Zu weit weg: Die Figuren müssen direkt nebeneinander stehen.',
    'Too far away: the tokens must be next to each other.',
  ],
  movementExceeded: [
    'Zu weit: in diesem Zug bleiben noch {left} m Bewegung.',
    'Too far: {left} m of movement left this turn.',
  ],
  notProne: ['{name} liegt nicht am Boden.', '{name} is not prone.'],
  standNoMove: [
    'Zum Aufstehen fehlt {name} die Bewegung (halbe Bewegungsrate).',
    '{name} lacks the movement to stand up (half your speed).',
  ],
  actionSpent: [
    '{name} hat die Aktion in diesem Zug schon verbraucht.',
    '{name} has already used the action this turn.',
  ],
  bonusSpent: [
    '{name} hat die Bonusaktion in diesem Zug schon verbraucht.',
    '{name} has already used the bonus action this turn.',
  ],
  reactionSpent: [
    '{name} hat die Reaktion schon verbraucht (neu ab dem eigenen Zug).',
    '{name} has already used the reaction (back on their own turn).',
  ],
  counterPending: [
    'Erst muss der Rettungswurf gegen den Gegenzauber fallen.',
    'The save against the counterspell has to be rolled first.',
  ],
  redirectPick: [
    'Zum Umleiten zuerst eine andere Figur auswählen.',
    'Select another token first to redirect the attack.',
  ],
  redirectTarget: [
    'Umleiten geht nur auf eine Figur, die du siehst, in {reach} m.',
    'You can only redirect to a token you can see within {reach} m.',
  ],
  reactionExpired: [
    'Die Gelegenheit für diese Reaktion ist vorbei.',
    'The chance for this reaction has passed.',
  ],
  checkField: [
    'Diese Probe gibt es nicht auf allen gewählten Bögen (gleiche Vorlage, Feld mit Würfelknopf).',
    'This check is not available on all chosen sheets (same template, field with a roll button).',
  ],
  sanityLoss: [
    'Stabilitätsverlust nur bei der Stabilität (CoC, Delta Green) und als Würfelausdruck wie 0/1W6.',
    'Sanity loss only for Sanity (CoC, Delta Green) and as a dice expression like 0/1d6.',
  ],
  checkGroupNpc: [
    'Gruppenproben nur mit Spielercharakteren (NSC-Ergebnisse sähen Spieler nicht).',
    'Group checks only with player characters (players would not see NPC results).',
  ],
  spellCountered: ['Der Zauber wurde per Gegenzauber unterbrochen.', 'The spell was countered.'],
  lairNotOnTurn: ['Der Hort ist gerade nicht an der Reihe.', 'It is not the lair’s turn.'],
  lairSpent: [
    'Der Hort hat diese Runde schon gehandelt.',
    'The lair has already acted this round.',
  ],
  lairRepeat: [
    'Dieselbe Hortaktion geht nicht zweimal hintereinander.',
    'The same lair action can’t be used twice in a row.',
  ],
  delayOff: ['Zug verzögern ist an diesem Tisch aus.', 'Delaying turns is off at this table.'],
  delayBegun: ['{name} hat in diesem Zug schon gehandelt.', '{name} has already acted this turn.'],
  delayLast: [
    'Der Zug lässt sich diese Runde nicht weiter nach hinten schieben.',
    'The turn can’t be delayed any further this round.',
  ],
  noLegendary: ['{name} hat keine legendären Aktionen.', '{name} has no legendary actions.'],
  legendaryOwnTurn: [
    'Legendäre Aktionen gehen nur am Ende fremder Züge.',
    'Legendary actions only work at the end of other creatures’ turns.',
  ],
  legendarySpent: [
    '{name} hat nicht mehr genug legendäre Aktionen.',
    '{name} has too few legendary actions left.',
  ],
  languageUnknown: [
    '{name} kann diese Sprache nicht: {language}. Sprachen stehen auf dem Bogen im Feld „Sprachen“.',
    '{name} doesn’t know this language: {language}. Languages are listed on the sheet under “Languages”.',
  ],
  notReadied: ['Keine bereitgehaltene Aktion zum Auslösen.', 'No readied action to trigger.'],
  readyLost: [
    'Der bereitgehaltene Zauber ist verloren (Konzentration unterbrochen).',
    'The readied spell is lost (concentration broken).',
  ],
  maneuverTarget: [
    'Packen/Stoßen: erst ein fremdes Ziel auf der Karte auswählen.',
    'Grapple/Shove: select another creature on the map first.',
  ],
  maneuverTooFar: [
    '{name} steht nicht direkt neben dem Ziel (1,5 m).',
    '{name} is not next to the target (5 ft).',
  ],
  maneuverTooLarge: [
    'Das Ziel ist mehr als eine Größenkategorie größer.',
    'The target is more than one size larger.',
  ],
  notGrappling: ['Diese Figur wird nicht festgehalten.', 'Nobody is holding this creature.'],
  notGrappled: ['Die Figur ist nicht gepackt.', 'The creature is not grappled.'],
  helpTarget: [
    'Helfen: erst ein Ziel auf der Karte auswählen.',
    'Help: select a target on the map first.',
  ],
  shakeTooFar: [
    '{name} steht nicht direkt neben dem Ziel (Wachrütteln braucht 1,5 m).',
    '{name} is not next to the target (shaking awake needs 5 ft).',
  ],
  shakeSelf: ['Wachrütteln muss jemand anderes.', 'Someone else has to shake you awake.'],
  notShakeable: ['{name} lässt sich nicht wachrütteln.', '{name} can’t be shaken awake.'],
  cureNothing: [
    'Der Zauber hat an {name} nichts zu beenden.',
    'The spell has nothing to end on {name}.',
  ],
  helpTooFar: [
    '{name} steht nicht direkt neben dem Ziel (Helfen braucht 1,5 m).',
    '{name} is not next to the target (Help needs 5 ft).',
  ],
  noCunningAction: [
    '{name} hat keine Raffinierte Aktion (Bonusaktion nicht möglich).',
    '{name} has no Cunning Action (no bonus action possible).',
  ],
  outOfReach: [
    '{name} ist außer Reichweite: {dist} m entfernt, Nahkampf reicht {reach} m.',
    '{name} is out of reach: {dist} m away, melee reaches {reach} m.',
  ],
  outOfRange: [
    '{name} ist außer Reichweite: {dist} m entfernt, höchstens {range} m.',
    '{name} is out of range: {dist} m away, at most {range} m.',
  ],
  totalCover: [
    '{name} hat volle Deckung und lässt sich nicht anvisieren.',
    '{name} has total cover and cannot be targeted.',
  ],
  doorTooFar: [
    'Zu weit weg: Stell deine Figur neben die Tür.',
    'Too far away: move your token next to the door.',
  ],
  tokenMoving: [
    'Die Figur ist noch in Bewegung: erst loslassen.',
    'The token is still moving: release it first.',
  ],
  thingTooFar: [
    'Zu weit weg: Stell deine Figur daneben.',
    'Too far away: move your token next to it.',
  ],
  doorLocked: ['Die Tür ist verschlossen.', 'The door is locked.'],
  doorNoWay: ['So lässt sich das nicht öffnen.', 'It cannot be opened that way.'],
  doorBroken: [
    'Aufgebrochen: Das lässt sich nicht mehr schließen.',
    'Broken open: it no longer closes.',
  ],
  windowFixed: ['Das Fenster lässt sich nicht öffnen.', 'The window does not open.'],
  notFoundGeneric: ['Nicht gefunden.', 'Not found.'],
  tooManyDoors: ['Zu viele Türen in dieser Szene.', 'Too many doors in this scene.'],
  tooManyWalls: ['Zu viele Wände in dieser Szene.', 'Too many walls in this scene.'],
  nothingToRedo: ['Nichts zum Wiederholen.', 'Nothing to redo.'],
  undoStale: [
    'Schritt nicht mehr möglich (Szene oder Verknüpfung gelöscht).',
    'Step no longer possible (scene or link deleted).',
  ],
  tooManyLights: ['Zu viele Lichter in der Karte.', 'Too many lights in the map.'],
  uvttInvalid: [
    'Die Datei ist keine gültige Universal-VTT-Karte (.dd2vtt/.uvtt).',
    'The file is not a valid Universal VTT map (.dd2vtt/.uvtt).',
  ],
  tooManyFogShapes: [
    'Zu viele Nebelbereiche. Bitte einmal alles auf- oder zudecken.',
    'Too many fog areas. Please reveal or cover everything once.',
  ],
  crawlOff: ['Es laufen keine Erkundungsrunden.', 'No exploration rounds are running.'],
  crawlInCombat: [
    'Während eines Kampfes ruhen die Erkundungsrunden.',
    'Exploration rounds rest while a combat is running.',
  ],
  crawlNoBack: ['Weiter zurück geht es nicht.', 'You cannot go back any further.'],
  travelInCombat: [
    'Während eines Kampfes wird nicht gereist.',
    'No travelling while a combat is running.',
  ],
  travelTooFar: [
    'Zu weit für eine Reise am Stück. Bitte ein näheres Ziel wählen.',
    'Too far for a single journey. Please pick a closer destination.',
  ],
  travelForcedTooLong: [
    'Ein Gewaltmarsch geht höchstens 24 Stunden am Stück. Danach braucht die Gruppe eine Rast.',
    'A forced march lasts 24 hours at most. After that the party needs a rest.',
  ],
  travelNowhere: ['Die Gruppe steht schon dort.', 'The party is already there.'],
  tooManyTerrain: [
    'Zu viele Felder mit eigenem Gelände. Bitte das häufigste als übliches Gelände wählen.',
    'Too many fields with their own terrain. Please make the most common one the default.',
  ],
  quickRollInvalid: ['Schnellwurf „{label}“: {detail}', 'Quick roll “{label}”: {detail}'],
  diceExpression: ['Würfelausdruck: {detail}', 'Dice expression: {detail}'],
  invalidDrawing: ['Ungültige Zeichnung.', 'Invalid drawing.'],
  tooManyPins: ['Zu viele Notizen auf dieser Karte.', 'Too many notes on this map.'],
  tooManyLoot: ['Zu viel Beute auf dieser Karte.', 'Too much loot on this map.'],
  nothingToPaste: ['Das Kopierte gibt es nicht mehr.', 'What you copied no longer exists.'],
  tooManyProps: ['Zu viele Objekte auf dieser Karte.', 'Too many objects on this map.'],
  tooManySceneLights: ['Zu viele Lichter auf dieser Karte.', 'Too many lights on this map.'],
  lootClosed: ['Noch nicht freigegeben.', 'Not released yet.'],
  lootGone: ['Das ist schon weg.', 'That is already gone.'],
  lootChanged: [
    'Jemand hat gerade etwas genommen. Bitte noch einmal bearbeiten.',
    'Someone just took something. Please edit again.',
  ],
  tooManyRegions: ['Zu viele Regionen auf dieser Karte.', 'Too many regions on this map.'],
  areaFixed: ['Diese Fläche lässt sich nicht versetzen.', 'This area cannot be moved.'],
  areaTooFar: [
    'Zu weit: Die Fläche lässt sich höchstens {max} Felder versetzen.',
    'Too far: the area can be moved at most {max} cells.',
  ],
  areaMovedAlready: [
    'In diesem Zug ist die Fläche schon mitgezogen.',
    'The area has already moved along this turn.',
  ],
  areaNotYourTurn: [
    'Die Fläche lässt sich nur im eigenen Zug versetzen.',
    'You can only move the area on your own turn.',
  ],
  tooManyAreas: ['Zu viele Zauberflächen.', 'Too many spell areas.'],
  noCasterToken: [
    'Der Wirker hat keine Figur auf dieser Karte.',
    'The caster has no token on this map.',
  ],
  tooManyDarkZones: [
    'Zu viele Zonen magischer Dunkelheit auf dieser Karte.',
    'Too many areas of magical darkness on this map.',
  ],
  tooManyDrawings: [
    'Zu viele Zeichnungen auf dieser Karte. Bitte aufräumen.',
    'Too many drawings on this map. Please clean up.',
  ],
  tooManyOwnDrawings: [
    'Du hast hier schon sehr viele Zeichnungen. Bitte alte wegradieren.',
    'You already have a lot of drawings here. Please erase old ones.',
  ],
  unknownTemplate: ['Unbekannte Bogenvorlage.', 'Unknown sheet template.'],
  tooManyTemplates: [
    'Zu viele eigene Bogenvorlagen in diesem Abenteuer.',
    'Too many custom sheet templates in this adventure.',
  ],
  templateInUse: [
    'Die Vorlage wird noch benutzt (Bögen oder Bausteine).',
    'This template is still in use (sheets or prefabs).',
  ],
  tooManyFields: ['Zu viele Felder.', 'Too many fields.'],
  sheetTooLarge: ['Der Bogen ist zu groß.', 'The sheet is too large.'],
  attuneLimit: ['Höchstens {max} eingestimmte Gegenstände.', 'At most {max} attuned items.'],
  deathSaveNotDying: [
    'Todesrettungswürfe nur bei 0 TP (nicht stabil, nicht tot).',
    'Death saves only at 0 HP (not stable, not dead).',
  ],
  tooManyPlayers: [
    'Das Abenteuer hat schon {max} Spieler.',
    'This adventure already has {max} players.',
  ],
  tableEmpty: ['Die Tabelle ist leer.', 'The table is empty.'],
  tableAllDrawn: [
    'Alle Einträge sind abgehakt. Bitte erst zurücklegen.',
    'All entries are ticked off. Please put them back first.',
  ],
  tableResultGone: [
    'Dieser Wurf ist nicht mehr da. Bitte neu würfeln.',
    'This roll is gone. Please roll again.',
  ],
  notAMonster: [
    'Nur Monster lassen sich auf die Karte setzen.',
    'Only monsters can be placed on the map.',
  ],
  notAnItem: [
    'Nur Gegenstände und Zauber lassen sich in einen Bogen legen.',
    'Only items and spells can be added to a sheet.',
  ],
  noSheet: ['Diese Figur hat keinen Bogen.', 'This token has no sheet.'],
  noUses: ['Davon ist nichts mehr übrig.', 'None left.'],
  notAttuned: [
    'Der Gegenstand wirkt erst nach der Einstimmung.',
    'The item only works once you are attuned to it.',
  ],
  noAmmo: ['Keine Munition mehr.', 'Out of ammunition.'],
  noSpellSlot: ['Kein passender Zauberplatz frei.', 'No suitable spell slot left.'],
  noMonsterSpells: [
    'Im Bogen steht kein Zauber, den das Kompendium kennt.',
    'The sheet lists no spell the compendium knows.',
  ],
  notHungry: ['{name} hat keinen Hunger.', '{name} is not hungry.'],
  noRations: [
    'Keine Rationen im Bogen und im Gruppeninventar.',
    'No rations on the sheet or in the party inventory.',
  ],
  noHitDice: ['Keine Trefferwürfel dieser Art mehr übrig.', 'No hit dice of that size left.'],
  hpFull: ['Die Trefferpunkte sind schon voll.', 'Hit points are already full.'],
  tooManyItems: ['Der Bogen hat zu viele Einträge.', 'The sheet has too many entries.'],
  compendiumFull: ['Zu viele eigene Kompendium-Einträge.', 'Too many custom compendium entries.'],
  buildMissing: ['Diesem Eintrag fehlen die Angaben.', 'This entry is missing its details.'],
  className: [
    'Der Name darf nicht so heißen wie etwas aus dem SRD. Bei Klassen und Unterklassen gehen außerdem keine Klammern, Kommas oder Schrägstriche und keine Zahl am Ende.',
    'The name must differ from anything in the SRD. For classes and subclasses, brackets, commas, slashes and a number at the end are not allowed either.',
  ],
  buildNameTaken: [
    'Eigenes Material dieser Art mit diesem Namen gibt es schon.',
    'Custom material of this kind with this name already exists.',
  ],
  buildGone: [
    'Diese eigene Klasse, dieses Volk oder dieser Hintergrund ist nicht mehr im Kompendium.',
    'This custom class, species or background is no longer in the compendium.',
  ],
  monsterMissing: ['Monster-Einträge brauchen Werte.', 'Monster entries need stats.'],
  slotThisTurn: [
    '{name} hat in diesem Zug schon einen Zauberplatz verbraucht. Je Zug geht nur ein Zauber mit Zauberplatz.',
    '{name} has already spent a spell slot this turn. Only one spell with a slot is possible per turn.',
  ],
  surprised: [
    '{name} ist überrascht: bis zum Ende des ersten Zugs keine Bewegung, Aktion oder Reaktion.',
    '{name} is surprised: no movement, actions or reactions until their first turn ends.',
  ],
  groupOnTurn: [
    'Die Gruppe ist gerade am Zug. Erst den Zug beenden, dann lösen.',
    'The group is taking its turn. End the turn first, then split it.',
  ],
  mobNobody: [
    'Niemand aus der Gruppe kann angreifen (außer Reichweite: {reach}, Aktion verbraucht: {spent}, handlungsunfähig oder ohne diesen Angriff: {unable}).',
    'Nobody in the group can attack (out of reach: {reach}, action spent: {spent}, incapacitated or without this attack: {unable}).',
  ],
  mobTooMany: [
    'Zu viele Angriffe auf einmal (höchstens {max}).',
    'Too many attacks at once (at most {max}).',
  ],
  mobReaction: [
    'Es ist noch eine Reaktion möglich (z. B. Schild).',
    'A reaction is still possible (e.g. Shield).',
  ],
  noCombat: ['Es läuft kein Kampf.', 'No combat is running.'],
  tooManyCombatants: ['Zu viele Kampfteilnehmer.', 'Too many combatants.'],
  tooManyCalendarEvents: ['Zu viele Kalendereinträge.', 'Too many calendar entries.'],
  tooManyClocks: ['Zu viele Uhren.', 'Too many clocks.'],
  tooManyCharacters: [
    'Du hast schon sehr viele Charaktere. Bitte alte löschen lassen.',
    'You already have a lot of characters. Please have old ones deleted.',
  ],
  tooManyFloors: ['Mehr Stockwerke gehen nicht.', 'No more floors possible.'],
  notSameBuilding: [
    'Die Figur kann nur auf ein Stockwerk desselben Gebäudes wechseln.',
    'The token can only move to a floor of the same building.',
  ],
  needsMap: ['Das geht nur in einer Szene mit Karte.', 'This only works in a scene with a map.'],
  needsZones: [
    'Gruppen gibt es nur in Szenen ohne Karte.',
    'Groups only exist in scenes without a map.',
  ],
  cannotMove: ['{name} kann sich gerade nicht bewegen.', '{name} cannot move right now.'],
  noActiveScene: ['Es ist keine Szene aktiv.', 'No scene is active.'],
  placeInFog: [
    'Dort liegt noch Nebel. Bitte an eine aufgedeckte Stelle setzen.',
    'That spot is still fogged. Please place it somewhere revealed.',
  ],
  placeBehindWall: [
    'Auf Karten mit Wänden nur in Sichtlinie einer eigenen Figur setzen. Sonst setzt die Spielleitung die Figur.',
    'On maps with walls, place only in line of sight of one of your tokens. Otherwise the GM places it.',
  ],
  alreadyPlaced: [
    'Dieser Charakter steht schon auf der Karte.',
    'This character is already on the map.',
  ],
  tooManyDecks: ['Zu viele Kartenstapel.', 'Too many decks.'],
  tooManyEncounters: ['Zu viele Begegnungen.', 'Too many encounters.'],
  tooManyPrefabs: ['Zu viele Bausteine.', 'Too many prefabs.'],
  prefabEmpty: [
    'Im Baustein wäre nichts: Figuren der Spieler, Begleiter und Beschworenes gehören nicht hinein.',
    'The prefab would be empty: player tokens, companions and summons are left out.',
  ],
  rewardNotPlayer: [
    'Belohnungen gehen nur an Spielercharaktere.',
    'Rewards can only go to player characters.',
  ],
  rewardEmpty: ['Die Belohnung ist leer.', 'The reward is empty.'],
  rewardSanity: [
    'Stabilität bitte als Zahl oder Würfel angeben, zum Beispiel 1W6.',
    'Please enter Sanity as a number or dice, for example 1d6.',
  ],
  partyCoinsShort: ['So viele Münzen sind nicht da.', 'There are not that many coins.'],
  itemGone: ['Der Gegenstand ist nicht mehr da.', 'That item is no longer there.'],
  notUnidentified: ['Der Gegenstand ist schon erkannt.', 'That item is already identified.'],
  noIdentifySpell: [
    'Dieser Charakter kann „Identifizieren“ nicht wirken.',
    'This character cannot cast Identify.',
  ],
  noStudyRest: [
    'Erst nach einer kurzen Rast lässt sich ein Gegenstand untersuchen, einer je Rast.',
    'An item can only be studied after a short rest, one per rest.',
  ],
  offerGone: ['Das Angebot gilt nicht mehr.', 'That offer is no longer valid.'],
  tooManyOffers: ['Zu viele offene Angebote.', 'Too many open offers.'],
  shopClosed: ['Der Laden ist geschlossen.', 'The shop is closed.'],
  shopSoldOut: ['So viel ist nicht mehr auf Lager.', 'There is not enough left in stock.'],
  shopNoPrice: ['Dafür kennt der Händler keinen Preis.', 'The merchant has no price for that.'],
  shopPriceChanged: ['Der Preis hat sich geändert.', 'The price has changed.'],
  shopFull: ['Das Sortiment ist voll.', 'The stock list is full.'],
  tooManyShops: ['Zu viele Läden in diesem Abenteuer.', 'Too many shops in this adventure.'],
  planFull: ['Der Ablaufplan ist voll.', 'The session plan is full.'],
  planStepEmpty: ['Der Schritt braucht einen Text.', 'The step needs some text.'],
  tooManyBoundaries: ['Die Liste ist voll.', 'The list is full.'],
  tooManyQuests: ['Zu viele Aufgaben in diesem Abenteuer.', 'Too many quests in this adventure.'],
  partyFull: ['Das Gruppeninventar ist voll.', 'The party inventory is full.'],
  partyEmpty: ['Die Gruppenkasse ist leer.', 'The party fund is empty.'],
  partyNoMembers: [
    'Die Gruppe hat keine Spielercharaktere.',
    'The party has no player characters.',
  ],
  sessionNoRepeat: ['Dieser Termin wiederholt sich nicht.', 'This session does not repeat.'],
  sessionPollChanged: [
    'Dieser Vorschlag steht nicht mehr zur Wahl.',
    'This proposal is no longer up for a vote.',
  ],
  sessionPast: ['Der Termin liegt in der Vergangenheit.', 'That date is in the past.'],
  sessionChanged: [
    'Der Termin wurde gerade verschoben. Bitte neu antworten.',
    'The session was just moved. Please answer again.',
  ],
  levelUpMax: ['Höchste Stufe erreicht.', 'Maximum level reached.'],
  levelUpAsiCap: [
    'Ein Attribut kann so nicht über 20 steigen.',
    'An ability score cannot go above 20 this way.',
  ],
  levelUpFeat: [
    'Dieses Talent passt so nicht: Voraussetzung oder Auswahl prüfen.',
    'This feat does not fit: check its prerequisite or choices.',
  ],
  levelUpSpells: [
    'Diese Zauberwahl passt nicht zur Klassenstufe.',
    'This spell choice does not fit the class level.',
  ],
  prepareTooMany: [
    'So viele Zauber kann der Charakter nicht vorbereiten.',
    'This character cannot prepare that many spells.',
  ],
  levelUpChoice: [
    'Diese Wahl passt nicht zur Klassenstufe.',
    'This choice does not fit the class level.',
  ],
  lentUnknown: ['Diese Zauber stehen hier nicht zur Wahl.', 'These spells are not available here.'],
  lentLocked: ['Neu wählen geht erst nach einer Rast.', 'You can choose again after a rest.'],
  prepareUnknown: [
    'Diese Zauber kann der Charakter nicht vorbereiten.',
    'This character cannot prepare these spells.',
  ],
  prepareLocked: [
    'Zauber neu vorbereiten geht erst nach einer langen Rast.',
    'Spells can only be prepared again after a long rest.',
  ],
  scrollCheck: [
    'Der Zauber ist zu hoch für dich: erst die Probe zum Lesen der Schriftrolle.',
    'The spell is too high for you: make the check to read the scroll first.',
  ],
  spellLost: [
    '„{name}“ ist nach einer misslungenen Zauberprobe weg.',
    '“{name}” is gone after a failed spellcasting check.',
  ],
  mbPowerSpent: ['Für heute sind keine Kräfte mehr übrig.', 'No powers left for today.'],
  mbPowerArmor: [
    'In mittlerer oder schwerer Rüstung wirken keine Kräfte.',
    'Powers do not work in medium or heavy armor.',
  ],
  mbPowerHands: [
    'Mit einem Zweihänder in den Händen wirken keine Kräfte. Erst wegstecken.',
    'Powers do not work with a two-handed weapon in hand. Put it away first.',
  ],
  mbGiftGone: ['Das lässt sich hier nicht einsetzen.', 'That can’t be used here.'],
  mbNoFight: ['Das wirkt nur im Kampf.', 'That only works in combat.'],
  mbNobody: ['Kein Spielercharakter für Mörk Borg.', 'No Mörk Borg player character.'],
  mbOmenGone: ['Hier lässt sich kein Omen mehr einsetzen.', 'An omen can no longer be used here.'],
  mbNoMorale: ['Kein Gegner mit Moralwert im Kampf.', 'No enemy with a morale value in combat.'],
  notDying: ['{name} liegt nicht im Sterben.', '{name} is not dying.'],
  deathTimerAuto: [
    'Im Kampf läuft die Sterbeuhr am Zugende von selbst.',
    'In combat the death timer runs by itself at the end of the turn.',
  ],
  spellNotPrepared: ['Dieser Zauber ist nicht vorbereitet.', 'This spell is not prepared.'],
  levelUpUnsupported: [
    'Für diesen Bogen gibt es keinen Stufenaufstieg.',
    'This sheet has no level-up.',
  ],
  chargenScores: [
    'Die Attributswerte passen nicht zur gewählten Methode.',
    'The ability scores do not match the chosen method.',
  ],
  chargenEdition: [
    'Der Regelstand des Abenteuers hat sich geändert. Bitte die Erstellung neu öffnen.',
    'The rules edition of this adventure has changed. Please reopen the character builder.',
  ],
  chargenChoice: [
    'Die Auswahl ist unvollständig oder passt nicht zusammen.',
    'The choices are incomplete or do not fit together.',
  ],
  chargenSkills: [
    'Die Fertigkeitswahl ist unvollständig oder doppelt.',
    'The skill choices are incomplete or duplicated.',
  ],
  chargenPoints: [
    'Die Fertigkeitspunkte passen nicht zu Beruf und Werten.',
    'The skill points do not fit the occupation and scores.',
  ],
  chargenAge: [
    'Die Altersfolgen passen nicht zu Alter und Werten.',
    'The effects of age do not fit the age and characteristics.',
  ],
  chargenSpells: [
    'Die Zauberwahl passt nicht zur Klasse.',
    'The spell choices do not fit the class.',
  ],
  encounterNoStart: [
    'Mindestens eine Gruppe muss von Anfang an dabei sein.',
    'At least one group must be there from the start.',
  ],
  encounterEmpty: ['Die Begegnung enthält keine Monster.', 'The encounter has no monsters.'],
  tooManyPlayerNotes: ['Du hast zu viele Notizen.', 'You have too many notes.'],
  tooManyTexts: [
    'Mehr als {max} Notizen oder Handouts gehen nicht in ein Abenteuer.',
    'An adventure cannot hold more than {max} notes or handouts.',
  ],
  tooManyHouseRules: ['Zu viele Hausregeln.', 'Too many house rules.'],
  tooManyLore: ['Zu viele Personen und Orte.', 'Too many people and places.'],
  tooManyRemarks: ['Dieser Eintrag hat zu viele Anmerkungen.', 'This entry has too many comments.'],
  tooManyJournal: ['Zu viele Tagebucheinträge.', 'Too many journal entries.'],
  deckEmpty: ['Der Stapel ist leer. Bitte neu mischen.', 'The deck is empty. Please reshuffle.'],
  tooManyEffectTemplates: ['Zu viele Vorlagen für Effekte.', 'Too many effect templates.'],
  tooManyEffects: ['Zu viele Effekte.', 'Too many effects.'],
  healDone: ['{name} hat die Heilung schon.', '{name} has already received the healing.'],
  healPool: ['Nur noch {left} Punkte zu verteilen.', 'Only {left} points left to distribute.'],
  healImmune: [
    '{name}: wirkt nicht auf Untote und Konstrukte.',
    '{name}: no effect on undead and constructs.',
  ],
  healNobody: ['Niemand in Reichweite, den das heilt.', 'Nobody in range to heal.'],
  healNoHp: ['{name} hat keine Lebenspunkte.', '{name} has no hit points.'],
  healDead: ['{name} ist tot, Heilung wirkt nicht mehr.', '{name} is dead; healing has no effect.'],
  buffTargets: [
    'Dieser Zauber wirkt auf höchstens {max} Ziele.',
    'This spell affects at most {max} targets.',
  ],
  summonNoToken: [
    'Der Wirker braucht eine Figur auf der aktiven Szene.',
    'The caster needs a token on the active scene.',
  ],
  summonForm: ['Diese Gestalt passt nicht zu dem Zauber.', 'This form does not fit the spell.'],
  tooManySummons: ['Zu viele beschworene Figuren.', 'Too many summoned tokens.'],
  notASummon: ['Das ist keine beschworene Figur.', 'This is not a summoned token.'],
  tooManyCompanions: ['Zu viele Begleiter an diesem Bogen.', 'Too many companions on this sheet.'],
  formNotAllowed: [
    'Diese Gestalt kann der Charakter nicht annehmen.',
    'This character cannot take that form.',
  ],
  formUnsupported: [
    'Gestalten gibt es nur für D&D-5e-Bögen.',
    'Forms are only available for D&D 5e sheets.',
  ],
  formActive: ['Bitte erst zurückverwandeln.', 'Please change back first.'],
  formDown: ['Mit 0 TP ist kein Gestaltwechsel möglich.', 'You cannot change form at 0 HP.'],
  formNone: ['Der Charakter hat schon seine eigene Gestalt.', 'This character is not transformed.'],
  tooManyActions: ['Zu viele Aktionen auf einmal.', 'Too many actions at once.'],
  invalidMessage: ['Ungültige Nachricht.', 'Invalid message.'],
  invalidInput: ['Ungültige Eingabe.', 'Invalid input.'],
  invalidRequest: ['Ungültige Anfrage.', 'Invalid request.'],
  internal: ['Interner Fehler.', 'Internal error.'],
  tooManyAttempts: [
    'Zu viele Versuche. Bitte kurz warten.',
    'Too many attempts. Please wait a moment.',
  ],
  loginRequired: ['Bitte als Spielleiter anmelden.', 'Please sign in as game master.'],
  setupDone: ['Die Einrichtung ist bereits abgeschlossen.', 'Setup has already been completed.'],
  wrongLogin: ['Name oder Passwort stimmt nicht.', 'Name or password is incorrect.'],
  wrongPassword: ['Das bisherige Passwort stimmt nicht.', 'The current password is incorrect.'],
  passwordIncorrect: ['Das Passwort stimmt nicht.', 'The password is incorrect.'],
  backupFirstGmOnly: [
    'Die Vollsicherung gibt es nur für das zuerst angelegte Konto.',
    'Only the first account created can download the full backup.',
  ],
  backupRunning: [
    'Es wird schon eine Vollsicherung geladen. Bitte warten, bis sie fertig ist.',
    'A full backup is already being downloaded. Please wait until it has finished.',
  ],
  backupFailed: [
    'Die Sicherung hat nicht geklappt. Oft ist die Platte voll; der Grund steht im Server-Log.',
    'The backup failed. The disk is often full; the reason is in the server log.',
  ],
  backupExpired: [
    'Diese Vollsicherung ist abgelaufen. Bitte auf der Übersicht neu anfordern.',
    'This full backup has expired. Please request it again from the overview.',
  ],
  nameTaken: ['Diesen Namen gibt es schon.', 'This name is already taken.'],
  inviteInvalid: [
    'Dieser Einladungslink ist ungültig oder wurde erneuert.',
    'This invite link is invalid or has been renewed.',
  ],
  coGmInvalid: [
    'Dieser Link ist ungültig, abgelaufen oder wurde schon benutzt.',
    'This link is invalid, has expired or has already been used.',
  ],
  tooManyCoGms: [
    'Höchstens {max} weitere Spielleitungen (offene Einladungen zählen mit).',
    'At most {max} co-GMs (open invitations count too).',
  ],
  rejoinInvalid: [
    'Dieser persönliche Link ist ungültig oder wurde schon benutzt.',
    'This personal link is invalid or has already been used.',
  ],
  tooManyReturns: [
    'Gerade warten zu viele Anfragen. Bitte versuch es in ein paar Minuten noch einmal.',
    'Too many requests are waiting right now. Please try again in a few minutes.',
  ],
  returnGone: [
    'Diese Anfrage gibt es nicht mehr (zurückgezogen oder abgelaufen).',
    'This request no longer exists (withdrawn or expired).',
  ],
  noFile: ['Keine Datei empfangen.', 'No file received.'],
  fileTooLarge: ['Die Datei ist zu groß.', 'The file is too large.'],
  fileTooLargeMax: [
    'Die Datei ist zu groß (höchstens {mb} MB).',
    'The file is too large (at most {mb} MB).',
  ],
  imageUnreadable: ['Das Bild konnte nicht gelesen werden.', 'The image could not be read.'],
  portraitFormat: [
    'Porträts bitte als PNG, JPG oder WebP hochladen.',
    'Please upload portraits as PNG, JPG or WebP.',
  ],
  portraitTooBig: [
    'Das Bild ist zu groß (höchstens {max} Pixel Kantenlänge).',
    'The image is too large (at most {max} pixels per side).',
  ],
  videoUnreadable: [
    'Das Video konnte nicht gelesen werden (WebM oder MP4, das dieser Browser abspielt).',
    'The video could not be read (WebM or MP4 that this browser can play).',
  ],
  pdfUnreadable: [
    'Die PDF konnte nicht gelesen werden (beschädigt oder mit Passwort geschützt).',
    'The PDF could not be read (damaged or password-protected).',
  ],
  unsupportedFileType: [
    'Dieser Dateityp wird nicht unterstützt. Erlaubt sind Bilder (PNG, JPG, WebP, GIF), Videos für Karten und Figuren (WebM, MP4), Audio (MP3, OGG, WAV, M4A) und PDF für Handouts.',
    'This file type is not supported. Allowed are images (PNG, JPG, WebP, GIF), videos for maps and tokens (WebM, MP4), audio (MP3, OGG, WAV, M4A) and PDF for handouts.',
  ],
  characterFileInvalid: [
    'Das ist keine gültige Charakterdatei (oder sie stammt aus einer neueren Version).',
    'This is not a valid character file (or it comes from a newer version).',
  ],
  materialFileInvalid: [
    'Das ist keine gültige Kompendium-Datei (oder sie stammt aus einer neueren Version).',
    'This is not a valid compendium file (or it comes from a newer version).',
  ],
  importNotZip: ['Die Datei ist kein gültiges ZIP-Archiv.', 'The file is not a valid ZIP archive.'],
  importTooLarge: ['Das Archiv ist entpackt zu groß.', 'The archive is too large once unpacked.'],
  importMissingJson: [
    'In der Datei fehlt adventure.json.',
    'adventure.json is missing from the file.',
  ],
  importUnknownFormat: [
    'adventure.json hat ein unbekanntes Format.',
    'adventure.json has an unknown format.',
  ],
  diceEmpty: ['Leerer Ausdruck', 'Empty expression'],
  diceBadChars: ['Ungültige Zeichen im Ausdruck', 'Invalid characters in expression'],
  diceBadExpr: ['Ungültiger Ausdruck', 'Invalid expression'],
  diceTooManyTerms: ['Höchstens {max} Teile', 'At most {max} parts'],
  diceNumberTooBig: ['Zahl zu groß', 'Number too large'],
  diceUnknownPart: ['Unbekannter Teil: {part}', 'Unknown part: {part}'],
  diceCount: ['Anzahl der Würfel: 1 bis {max}', 'Number of dice: 1 to {max}'],
  diceSides: ['Seitenzahl: 2 bis {max}', 'Number of sides: 2 to {max}'],
  diceTooManyDice: ['Höchstens {max} Würfel insgesamt', 'At most {max} dice in total'],
  diceReroll: ['Wiederwurf: 1 bis {max}', 'Reroll: 1 to {max}'],
  diceSuccess: ['Erfolgswert: 1 bis {max}', 'Success value: 1 to {max}'],
  diceBrackets: ['Klammern passen nicht zusammen', 'Unbalanced brackets'],
  diceMultiply: ['Malnehmen geht nur mit einer festen Zahl', 'Can only multiply by a fixed number'],
  diceTens: [
    'Bonus-/Strafwürfel nur am einzelnen W100, höchstens {max} (W100b1, W100p2).',
    'Bonus/penalty dice only on a single d100, at most {max} (d100b1, d100p2).',
  ],
  percentNoAttack: [
    'Dieser Angriff steht nicht auf dem Bogen.',
    'This attack is not on the sheet.',
  ],
  percentNoFire: ['Diese Waffe kann so nicht schießen.', 'This weapon cannot fire that way.'],
  percentHeld: [
    '{name} wird festgehalten und kann sich nur losreißen.',
    '{name} is being held and can only break free.',
  ],
  percentDove: [
    '{name} hat sich in Deckung geworfen und kann in diesem Zug nicht angreifen.',
    '{name} dived for cover and cannot attack this turn.',
  ],
  percentTooStrong: [
    'Das Ziel ist für dieses Manöver viel zu kräftig.',
    'The target is far too strong for this maneuver.',
  ],
  percentTarget: [
    'Manöver: erst ein fremdes Ziel auf der Karte auswählen.',
    'Maneuver: select another creature on the map first.',
  ],
  aidNone: [
    'Hier gibt es gerade nichts zu versorgen.',
    'There is nothing to treat here right now.',
  ],
  aidDone: [
    'Diese Wunde ist schon versorgt; erst eine neue Verletzung lässt sich wieder behandeln.',
    'This wound has been treated already; only a new injury can be treated again.',
  ],
  aidFirst: [
    'Erst muss Erste Hilfe das Sterben aufhalten.',
    'First aid has to stop the dying first.',
  ],
  aidNoKit: ['Keine Heilerausrüstung mit Anwendungen übrig.', "No healer's kit with uses left."],
  aidUnable: ['Wer selbst am Boden liegt, kann nicht helfen.', 'Someone out cold cannot help.'],
  aidTooFar: [
    '{name} ist zu weit weg: direkt daneben stellen.',
    '{name} is too far away: stand right next to them.',
  ],
  aidCombat: [
    'Medizin braucht mindestens eine Stunde Ruhe, das geht nicht im Kampf.',
    'Medicine takes at least an hour of quiet, not possible in combat.',
  ],
  aidWeek: [
    'Eine Behandlung mit Medizin hilft höchstens einmal je Woche Spielzeit.',
    'Medicine helps at most once per week of game time.',
  ],
  realityNone: [
    'Eine Realitätsprüfung ist gerade nicht möglich.',
    'A reality check is not possible right now.',
  ],
  careNone: ['Diese Behandlung passt hier nicht.', 'This treatment does not fit here.'],
  percentGone: [
    'Dieser Wurf lässt sich so nicht mehr ändern.',
    'This roll can no longer be changed that way.',
  ],
  bondGone: [
    'Dieser Verlust lässt sich nicht mehr auf diese Bindung abwälzen.',
    'This loss can no longer be projected onto that bond.',
  ],
  disorderGone: ['Hier ist keine Störung offen.', 'There is no disorder to roll here.'],
  downtimeNone: [
    'Für diesen Charakter ist gerade keine Zwischenzeit offen.',
    'This character has no downtime right now.',
  ],
  downtimeAgents: [
    'Kein Spielercharakter nutzt einen Bogen für Delta Green.',
    'No player character uses a Delta Green sheet.',
  ],
  downtimeChoice: ['Bitte erst alles auswählen.', 'Please choose everything first.'],
  madnessCoc: [
    'Das geht nur mit einem Bogen für Call of Cthulhu.',
    'This needs a Call of Cthulhu sheet.',
  ],
  improveNone: [
    'Kein Spielercharakter hat etwas zu steigern.',
    'No player character has anything to improve.',
  ],
  diceKeep: [
    'Behalten-Anzahl muss zwischen 1 und der Würfelanzahl liegen',
    'Keep count must be between 1 and the number of dice',
  ],
} as const satisfies Record<string, readonly [string, string]>;

export type ErrorCode = keyof typeof TEXTS;

export function isErrorCode(code: unknown): code is ErrorCode {
  return typeof code === 'string' && Object.hasOwn(TEXTS, code);
}

/**
 * Text zu einem Fehlercode. Besondere Parameter:
 * `what` = Entitätsart (übersetzt), `reason` = innerer Fehlercode (wird zu `{detail}`).
 */
export function errorText(
  code: ErrorCode,
  params: ErrorParams = {},
  lang: ErrorLang = 'de',
): string {
  const i = lang === 'de' ? 0 : 1;
  const vars: ErrorParams = { ...params };
  const what = params['what'];
  if (typeof what === 'string' && Object.hasOwn(ENTITIES, what))
    vars['what'] = ENTITIES[what as ErrorEntity][i];
  const reason = params['reason'];
  if (isErrorCode(reason) && reason !== code) vars['detail'] = errorText(reason, params, lang);
  // Ein Durchgang mit Funktion: Werte wie `$&` oder `{detail}` bleiben wörtlich.
  return TEXTS[code][i].replace(/\{(\w+)\}/g, (m, k: string) =>
    Object.hasOwn(vars, k) ? String(vars[k]) : m,
  );
}

/** Fehler mit Code; `message` ist der deutsche Text (Logs, Rückfall). */
export class CodedError extends Error {
  constructor(
    public readonly code: ErrorCode,
    public readonly params: ErrorParams = {},
  ) {
    super(errorText(code, params, 'de'));
  }
}

/** Fehler aus Server-Antwort in der gewünschten Sprache; unbekannte Codes → mitgelieferter Text. */
export function localizeError(
  e: { message?: string; code?: unknown; params?: unknown },
  lang: ErrorLang,
): string {
  if (isErrorCode(e.code)) {
    const params = e.params && typeof e.params === 'object' ? (e.params as ErrorParams) : undefined;
    return errorText(e.code, params, lang);
  }
  return e.message ?? errorText('internal', {}, lang);
}
