# Sichtbarkeit

**Invariante:** SL-Geheimnisse (versteckte Figuren, Notizen, verdeckte Handouts, verdeckte Würfe, verdeckte
Kampfteilnehmer, Einladungslink) verlassen den Server nie in Richtung Spieler. Es wird nicht erst im Client
ausgeblendet, sondern gar nicht erst gesendet.

Zentrale Datei: `apps/server/src/visibility.ts`. Verteilt wird über `apps/server/src/rooms.ts`.

## Der Betrachter

```ts
export type Viewer =
  { role: 'gm'; gmId: string; name: string } | { role: 'player'; playerId: string; name: string };
```

`viewerFor` in `app.ts` bestimmt ihn beim WebSocket-Aufbau aus den Cookies. Die Spielleitung des Abenteuers geht vor
einem Spieler-Cookie. Die Spielleitung sieht alles, Spieler nur das Freigegebene.

**Zuschauer** (`players.spectator`, `viewer.spectator`) sind Spieler, die nichts senden dürfen. Sie sehen durch alle
Spielerfiguren ihrer Szene: `eyesOf(viewer)` liefert dann `GROUP_EYES` (`*`), verglichen wird mit `seesThrough`
(`packages/shared/src/rights.ts`). Lebenspunkte bekommen sie nur bei `hpVisible`, Geflüstertes nur, wenn es an sie geht.

**Vertretung** (`players.absence`, `viewer.standsFor`): `out` = heute nicht dabei, `gm` = SL spielt mit, sonst die ID des
Vertreters. `ownerPlayerId` in der Datenbank bleibt immer der Besitzer. Ob ein Spieler etwas darf, entscheidet überall
`owns(viewer, besitzer)` (`apps/server/src/standIn.ts`), nie ein direkter Vergleich mit `viewer.playerId`; Sicht und Bewegung
nehmen `eyesOf` bzw. `actingEyes` (mehrere IDs, `jointEyes`). An den Vertreter gehen Bögen und Figuren mit ihm selbst als
Besitzer und dem echten in `standInFor` (`asOwn`). Geflüstertes, Handouts, Bühne und verdeckte eigene Würfe hängen an
der Spieler-ID und bleiben beim Besitzer.

**Spieleransicht der SL** (`viewer.preview`): `/ws?adventure=<id>&as=<Spieler-ID>` ergibt für die SL dieses Abenteuers einen
Spieler-Betrachter und damit denselben Filter; alle anderen bekommen keinen Zugang. `handleAction` lehnt jede Aktion ab
(`previewReadOnly`). Anwesenheit, Verbindungsplätze und Makroleiste des Spielers bleiben unberührt (`viewerKey`). Dateien,
Protokoll und Statistik nehmen ebenfalls `?as=`. Im Client trägt `me.preview` die Spieler-ID; Bedienelemente prüfen
`actorId`/`watching` (`lib/rights.ts`).

## Regeln je Entität (`visibleEntity`)

| Entität      | Spielleitung | Spieler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `adventure`  | alles        | ohne `inviteToken`, `foeKnowledge`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `player`     | alle         | alle (Name, Farbe)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `scene`      | alle         | nur die **aktive** Szene (inkl. ihrer Nebelformen, die der Client zum Zeichnen braucht), ohne `level` (Stockwerke), `folder`, `travel` (Gelände, Tempo, Begegnungstabellen), `crawl` (Erkundungsrunden: Dauer, Begegnungen) und `daylight` (folgt der Spielzeit); `loot`: verborgene fehlt, verschlossene ohne Inhalt; `props`: nur sichtbare, von denen der Spieler einen Teil sieht (Nebel, Dunkelheit), ohne Name und zweites Bild; `lights`: nur brennende, deren Schein er sieht; `pins`: nur aufgedeckte, `handoutId` nur bei sichtbarem Handout |
| `token`      | alle         | nicht `hidden`, nur aktive Szene; fremde Figuren nur, wenn sie nicht unter Nebel liegen (`isRevealed`), im Dunkeln zählt auch `elevation`; **eigene** Figuren bleiben unter Nebel sichtbar; `hp`/`hpMax` nur bei eigenen oder `hpVisible`, sonst `null`                                                                                                                                                                                                                                                                                                |
| `handout`    | alle         | `visibility: 'all'`, oder `'some'` und eigene ID in `playerIds`; `playerIds` und `folder` werden für Spieler geleert                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `note`       | alle         | nie                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `character`  | alle         | nur mit Besitzer (`ownerPlayerId` gesetzt); NSC-Bögen nie. Es sind alle Spieler-Charaktere sichtbar, nicht nur eigene; ohne `folder` und `sort`                                                                                                                                                                                                                                                                                                                                                                                                        |
| `asset`      | alle         | nie (Listen); Dateien liefert `GET /api/assets/:id` nur an Mitglieder des Abenteuers                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `drawing`    | alle         | nicht `gmOnly`, nur aktive Szene; Entfernen geht nur an Empfänger, die sie sehen durften (`broadcastRemoveVisible`)                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `rollTable`  | alle         | nie                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `compendium` | alle         | nur Gegenstände und Zauber (`kind !== 'monster'`), `assetId` geleert; wird ein Eintrag zum Monster, geht vorher `remove` raus                                                                                                                                                                                                                                                                                                                                                                                                                          |
| unbekannt    | alle         | `default: return null`, also **standardmäßig unsichtbar**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

Weitere Filter außerhalb von `visibleEntity`:

| Was                    | Funktion                                               | Regel für Spieler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Protokoll              | `visibleMessage`                                       | verdeckte Nachrichten (`hidden`) nur für den Autor (`authorId === playerId`) und die Spielleitung                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Würfelstatistik        | `adventureStats` (`stats.ts`)                          | gezählt wird nur, was `visibleMessage` durchlässt; Sitzungsrückblick immer nur aus für alle sichtbaren Einträgen                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Kampf                  | `visibleCombat`                                        | verdeckte Teilnehmer entfernt; ist ein verdeckter Teilnehmer am Zug, ist `currentId` `null`; Aufladung und legendäre Vorräte (`stripMonsterState`) entfernt                                                                                                                                                                                                                                                                                                                                                                                                            |
| Erkundungsrunden       | `visibleCrawl`                                         | Figuren, die der Spieler nicht sehen darf, fehlen; ist eine davon dran, ist `currentId` `null`. Begegnungsprobe und Ergebnis gehen nur an die SL                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Gegnerwissen           | `knownToken`, `hideUnknown` (`knowledge.ts`)           | Figuren ohne Besitzer: Name, Bild, Zustand, RK, Abwehr nur, soweit in `tokens.knowledge` frei; Namen kommen als `UNKNOWN_NAME` an (Client übersetzt), im Protokoll nach dem Stand beim Entstehen (`messages.masked`, `unknown` am Ziel). Wer eine Figur in einer Nachricht nennt, gibt ihre ID in `who` mit; Texte werden nie nach Namen durchsucht (sonst ließen sich Namen erraten)                                                                                                                                                                                  |
| Figurenbilder          | `looksFor`, `ownerLooks` (`looks.ts`)                  | Weitere Bilder (`looks`) nur für Besitzer und Vertretung, ohne deren Namen und Größen; für alle anderen fehlt das Feld ganz                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Träger                 | `publicCarrier` (`visibility.ts`)                      | `token.carrier` fehlt, solange der Spieler die tragende Figur nicht sieht; taucht sie auf, kommt der Getragene erneut                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Audio                  | `audioForPlayer` (`shared/audio.ts`)                   | Playlists gekürzt: Spieler sehen nur den aktuellen Titel, keine kommenden                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Szenen-Stimmung        | `visibleEntity` (`scene.mood`)                         | immer leer; kommende Titel bleiben SL-Wissen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Ton je Teilgruppe      | `playerAudio` (`shared/sceneAudio.ts`)                 | Spieler bekommen nur den Ton ihrer Szene; Spuren anderer Teilgruppen nur die SL                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Klangbrett             | `buildSnapshot`, `sendSoundboard`                      | nur SL; Spieler bekommen beim Auslösen nur `sfx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Schleifen, Abbruch     | `loopsFor`, `stopSfx`                                  | Spieler: nur Schleifen ihrer Szene, ohne Kachel und Szene; Abbruch nur, wer das Geräusch bekam                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Spielzeit              | `gameTimeForPlayer` (`shared/gametime.ts`)             | `null`, solange die SL sie nicht einblendet, sonst ohne den Schalter `meals`; Protokolleinträge dazu dann `hidden`. Hunger steht im Bogen, SG und Würfe beim Jagen liest nur die SL                                                                                                                                                                                                                                                                                                                                                                                    |
| Kalender               | `calendarForPlayer` (`shared/calendar.ts`)             | `null` ohne eingeblendete Spielzeit; verdeckte Einträge fehlen, ihre Protokollzeilen sind `hidden`                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Tisch-Bildschirm       | `tableViewFor` (`tableScreen.ts`)                      | Ausschnitte: SL alle, Zuschauer nur den ihrer Szene (andere verrieten vorbereitete Szenen), Spieler nichts. Gemeldete Größen (`tableFrames`) nur an die SL                                                                                                                                                                                                                                                                                                                                                                                                             |
| Notizen der Spieler    | `seesPlayerNote` (`visibility.ts`)                     | nur der Verfasser (Spieler-ID, nicht `owns`: Vertreter bekommen nichts), geteilte auch die SL; Spieleransicht, Export und Zustandsbericht nie                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Personen und Orte      | `publicLore` (`visibility.ts`)                         | nur für alle (`shown`) oder für diesen Spieler (`playerIds`) aufgedeckte, ohne `gmText`, Ordner und Auswahl; `shown: false` heißt beim Spieler nur „nicht allen bekannt“. Wer einen Eintrag teilt, liest alle Anmerkungen daran samt Verfasser; Ort nur, wenn dem Spieler selbst bekannt, Tag nur bei eingeblendeter Spielzeit, Satz und Anmerkungen der SL durch `refs`. `refreshRevealed` schickt nur, was sich für den Empfänger ändert: Arbeit an Verdecktem oder am SL-Teil bleibt unbemerkt. Anmerkungen der Spieler bleiben wörtlich                            |
| Hausregeln             | `publicHouseRule` (`visibility.ts`)                    | nur die für alle, Text durch `refs`; die vom SL-Schirm fehlen ganz, Arbeit an ihnen bleibt unbemerkt                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Verweise in Texten     | `refFilter` (`refs.ts`)                                | `[[Name\|Text]]` in Handout, Kartennotiz, Kalender, Bühne kommt nur an, wenn der Leser das Ziel sieht, sonst bloß der angezeigte Text (verborgen und nicht vorhanden sehen gleich aus). Chat ebenso (`refs.chat`), der Verfasser sieht seinen Text wörtlich; bei Spielern als Verfasser zählt nicht, ob Verborgenes so heißt. Umbenennen (`refRename.ts`) schreibt neue Namen verborgener Ziele nur hinter eine Beschriftung und nie ins Tagebuch. Ändert sich eine Freigabe, zieht `refreshRefs` nur bei denen nach, deren Text sich ändert. Tagebuch bleibt wörtlich |
| Angebote               | `visibleOffers`                                        | nur Geber und Empfänger; die SL bekommt keine (sie gibt direkt)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Unerkannte Gegenstände | `publicItem`, `publicGoods` (`shared/unidentified.ts`) | gespeichert ist der Deckname, die Wahrheit steckt in `secret.real` und fehlt in Bogen, Beute, Gruppe, Laden, Angebot und eigener Charakterdatei; Änderungen am Bogen laufen durch `keepSecrets`                                                                                                                                                                                                                                                                                                                                                                        |
| Händler                | `playerShops` (`shared/shops.ts`)                      | nur offene Läden samt Preisen und Bestand; Handel mit geschlossenen und unbekannten endet gleich (`shopClosed`)                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Aufgaben               | `playerQuests` (`shared/sessionPlan.ts`), `questRefs`  | nur freigegebene, Verweise nach Sicht; Arbeit an verborgenen löst bei Spielern keine Nachricht aus. Titel stehen wörtlich                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Eigene Effekte         | `publicEffects`, `sendEffectTemplates`                 | verdeckte fehlen; an NSC nur Name, Symbol, Dauer; Vorlagen nie                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Merkmale der Gegner    | `openTraits`, `withoutSecret`, `stripMonsterState`     | Grund am Wurf (`secret`), Entrinnen und ausgesetzte Regeneration fehlen; Untote Zähigkeit, Regeneration und Durchhalten von NSC sind `hidden`                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Ablaufplan             | `sendPlan`                                             | fehlt bei Spielern ganz                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| X-Karte                | `sendSafetyCard`                                       | nur SL (auch in der Spieleransicht), ohne Absender; `safety.*` fehlt im Serverprotokoll. Spieler sehen höchstens eine gewöhnliche Pause                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Linien und Schleier    | `broadcastBoundaries`                                  | alle sehen dieselbe Liste; der Verfasser wird nicht gespeichert                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Bogen-Vorlagen         | `broadcastSheetTemplates`                              | alle sehen den Aufbau (Abschnitte, Felder, Würfe), keine Werte                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Ping/Lineal/Zeigestock | `pointers.ts`                                          | flüchtig; nur Signale der aktiven Szene an Spieler, Vorbereitungsszene nur SL                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Bauplan (Baukasten)    | `mapbuild.ts`                                          | nie im Szenen-Objekt; nur per `GET …/scenes/:id/layout` für die eigene SL                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Blick hinab            | `belowFor`, `belowImage` (`below.ts`)                  | nur durch sichtbare Öffnungen der eigenen Szene; Figuren ohne Werte, Bild auf die Öffnung zugeschnitten, Nebel und Dunkelheit beider Stockwerke eingebrannt; Schlüssel ohne Änderungen außerhalb des Ausschnitts                                                                                                                                                                                                                                                                                                                                                       |
| Snapshot               | `buildSnapshot`                                        | wendet alles oben auf einmal an; `me` enthält Rolle und eigene ID                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

Systemmeldungen, die etwas Verdecktes betreffen, werden mit `hidden` erzeugt (z. B. „Effekt … endet“ bei verdecktem
Teilnehmer in `combat.ts`, `announceExpired`). Initiative-Würfe verdeckter Teilnehmer sind ebenfalls `hidden`.

**Szene ohne Karte** (`zones`): Spieler bekommen nur sichtbare Gruppen mit `id`, `name` und `at`, nie `gap` oder `hidden`, und leeren Nebel. Auf dem Server liegt über jeder verborgenen Gruppe Nebel (`zoneFog`), so gelten für ihre Figuren alle Regeln oben. `at` ist die Stelle in der Reihe: Eine verborgene Gruppe zwischen zwei sichtbaren zeigt sich als größerer Abstand, darum gehören sie ans Ende.

## Pro-Empfänger-Filter

Es gibt **keinen** Broadcast der Rohdaten. Jede Verteilfunktion in `Rooms` läuft über die Verbindungen und filtert je
`Conn`:

```ts
broadcastEntity(adventureId, kind, item) {
  // ctx = aktive Szene + deren Nebel
  for (const c of this.connections(adventureId)) {
    const v = visibleEntity(c.viewer, kind, item, ctx);
    if (v) this.send(c, { type: 'upsert', kind, item: v });
    else this.send(c, { type: 'remove', kind, id: item.id });
  }
}
```

Wichtige Folgen:

- Wird etwas unsichtbar (Figur versteckt, Handout zugedeckt, Charakter zum NSC), bekommt der Spieler ein `remove`.
  Das ist gewollt und löscht den Eintrag im Client-Store.
- Wechselt die aktive Szene oder ändert sich der Nebel der aktiven Szene, reicht ein einzelnes `upsert` nicht
  (viele Figuren ändern ihre Sichtbarkeit). Dann: `rooms.resyncPlayers(advId)` → neuer Snapshot für alle Spieler.
- `token.move` schickt `upsert` je Empfänger; zieht die SL eine Figur in den Nebel, kommt beim Spieler ein `remove`.
- Wird eine Datei gelöscht, werden Verweise entfernt und alle bekommen einen frischen Snapshot (`app.ts`).
- Verdeckte Würfe zeigt `visibleMessage` auch dem werfenden Spieler selbst.
- Türen: SG nie; dass eine Tür verschlossen ist und was dagegen hilft (`ways`), erst nach dem ersten Versuch; Geheimtüren als Wandstück
- Prozentangriffe (`attack.duel`): Angaben zum Auflösen (`pending`), Panzerung sowie Fertigkeitswerte und Verteidigungswurf von
  SL-Figuren fehlen bei Spielern. Bei verdecktem Ziel bleibt nur der Erfolgsgrad des Angreifers.
- Kampfeintrag: Womit eine Figur zuletzt kämpfte (`wields`), kennt nur die SL. Fällt die Waffe einer für Spieler unsichtbaren Figur,
  liegt sie als verborgene Beute.
- Mörk Borg (`attack.mb`): Angaben zum Auflösen (`source`, `owner`) sowie Bogen, Rüstung und Schild von SL-Figuren fehlen bei
  Spielern, die DR ist offen. Bei verdecktem Ziel fehlt `mb` ganz. Moralwürfe sieht nur die SL.
- Regionen: verborgene Fallen und Fallgruben gar nicht (`trap.disarm` antwortet wie bei einer unbekannten ID, Suchen ohne Fund wie ohne Falle); gefundene ohne Werte, nur mit `disarm`, solange sie scharf und entschärfbar sind
- Hebel: Spieler erfahren nur, dass ein Objekt bedienbar ist (`usable`), nie woran es hängt (`lever`); ausgeschaltete Regionen (`off`) fehlen ganz. `prop.use` und `light.use` antworten bei Verborgenem, Ungesehenem und nicht Freigegebenem wie bei einer unbekannten ID
- Tiefe Dunkelheit ohne eigene (unversteckte) Figur auf der Szene: Es gilt die Sicht der ganzen Gruppe wie beim Zuschauer (`sightEyes` in
  `darkness.ts`, Server und Client gleich), auch beim erkundeten Nebel; ohne Figur der Gruppe ist nichts zu sehen. LP und Bogen-IDs bleiben
  davon unberührt. Besondere Sinne von Spielerfiguren kennen alle am Tisch, die von SL-Figuren nur die SL
- Gelöschte feste Lichter: nur freigegebene, und im Dunkeln nur in Griffweite einer eigenen Figur
- Druckplatten: Ziele (`lever`) und `once` nie; verborgene fehlen ganz, bis sie jemand auslöst
- Beute: SG und eingebaute Falle (`trap`, `found`) nie; an verschlossener steht nur, was man versuchen kann (`ways`), und bei entdeckter, scharfer Falle `trapped` bzw. `disarm`
- Gesprochenes (`speech`): nur an Leser der Chatzeile; `tokenIds` nennt nur Figuren, die der Empfänger sieht. Das Bild (`image`) fehlt bei unbekanntem Aussehen und wenn er keine Figur des NSC sieht; ohne Figur gilt die Voreinstellung für neue Gegner
- Angeforderte Proben (`check`): NSC-Bögen fallen weg, geheimer SG fehlt, bei verdeckter Probe kein Wurf/Ergebnis
  (nur `rolled`), auch nicht für den Werfenden; dort fehlt auch der Stabilitätsverlust (`sanity`).
  Fragt die SL eine Zeile aus „Weitere Fertigkeiten“ nur bei NSC ab, fehlt der ganze Eintrag.
  Auch Steigerungshaken und Angebote (Forcieren, Glück) bleiben dabei aus, sonst verrieten sie das Ergebnis.
- Wahnsinn: Folgen einer verdeckten Probe und alles zu NSC-Bögen meldet das Protokoll nur der SL. Der Bogen eines
  Spielercharakters zeigt Zustand und bleibende Folgen trotzdem (wie die neue STA), denn der Spieler muss sie spielen.
  Namen von Bindungen stehen nie im Protokoll.
- Erste Hilfe (`aid.treat`): Ist ein NSC-Bogen beteiligt, liest das Protokoll nur die SL. Spieler bekommen bei Bögen der SL
  denselben Fehler wie bei einer unbekannten ID.

Bekannte Grenze (steht auch in der README): Das Kartenbild selbst wird vom Nebel nur überdeckt, nicht serverseitig
beschnitten. Spieler können das Bild der aktiven Szene laden.

## Weitere Spielleitung

`Viewer` mit `role: 'gm'` und `coGmId` sieht alles wie der Besitzer, nur `Adventure.inviteToken` fehlt. HTTP-Routen am
Tisch prüfen `ledAdventure`, alles rund um Löschen, Export, Einladen und fremde Abenteuer `ownAdventure` (`app.ts`).

## Checkliste: neue Nachricht oder Entität

- [ ] Wer darf senden? Nur SL (Standard) oder auch Spieler (`PLAYER_ACTIONS` + Feinprüfung in `actions.ts`)?
- [ ] Wer darf das Ergebnis sehen? Regel in `visibleEntity` (neuer `case`; `default` liefert `null`, vergessen heißt unsichtbar).
- [ ] Neue Entität: `EntityMap` und `Snapshot` in `packages/shared/src/types.ts`, Feld in `AdventureData` (`repo.ts`),
      `buildSnapshot` in `visibility.ts`, `keyOf`/`empty` im Client-Store.
- [ ] Verteilt nur über `Rooms.broadcast*`, nie `ws.send` an alle.
- [ ] Alles Geheime in **Teilfeldern** (wie `Handout.playerIds`, `Adventure.inviteToken`) wird für Spieler entfernt, nicht
      nur das Gesamtobjekt gefiltert.
- [ ] Sichtbarkeit hängt von anderem Zustand ab (Szene, Nebel, Besitzer)? Dann muss eine Änderung dieses Zustands
      neu verteilen: `broadcastEntity` der betroffenen Entitäten oder `resyncPlayers`.
- [ ] Systemmeldungen/Protokolleinträge zu Verdecktem mit `hidden: true` anlegen.
- [ ] Derivate prüfen: Export/Import (`exporter.ts`) enthält nie Spieler-Zugangsdaten oder Einladungslink; `GET /api/assets/:id`.
- [ ] DB-Änderung mit Migration (`ensureColumn` in `db.ts`).
- [ ] Test im Muster unten: Spieler sieht es **nicht**, SL sieht es, Wechsel in beide Richtungen.
- [ ] Texte in `de.ts` und `en.ts`.
- [ ] Vor dem PR bei Auth-, Upload- oder WebSocket-Änderungen den Agenten `security-reviewer` laufen lassen.

## Testmuster

Server-Tests starten einen echten Server auf zufälligem Port mit temporärem `DATA_DIR`
(`apps/server/test/helpers.ts`: `startServer`, `setupGm`, `createAdventure(gm, samples)`, `joinPlayer`,
`Client.connect`). `Client` sammelt alle Servernachrichten (`messages`), hält den letzten Snapshot (`state`) und
bietet `send`, `next(pred)`, `act(msg, pred)` und `settle(since)`.

Muster 1: Snapshot vergleichen (`apps/server/test/server.test.ts`, „Sichtbarkeit“):

```ts
const gm = await setupGm(srv.base);
const adv = await createAdventure(gm, true); // true = Beispielinhalte inkl. verstecktem Monster
const player = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
const g = await connect(srv.base, adv.id, gm);
const p = await connect(srv.base, adv.id, player);

expect(p.state.tokens.some((t) => t.hidden)).toBe(false);
expect(p.state.notes).toEqual([]);
expect(p.state.adventure.inviteToken).toBeUndefined();
expect(JSON.stringify(p.messages)).not.toContain('Lauerndes Ungeheuer'); // nichts davon im ganzen Strom
```

Muster 2: Es darf **nichts** ankommen (Negativtest) mit `settle`:

```ts
const since = k.messages.length;
a.send({ type: 'dice.roll', expression: '2W6+1', hidden: true });
expect((await k.settle(since)).some((m) => m.type === 'message')).toBe(false);
```

Muster 3: Übergang beobachten (Figur verschwindet/taucht auf), siehe „Nebel des Krieges“ im selben File:

```ts
const gone = a.next((m) => m.type === 'remove' && m.kind === 'token');
g.send({ type: 'token.move', id: token.id, x: x + 500, y });
await expect(gone).resolves.toMatchObject({ id: token.id });
```

Muster 4: Spieler darf Aktion nicht ausführen:

```ts
const denied = await a.act(
  { type: 'fog.update', sceneId, enabled: true },
  (m) => m.type === 'error',
);
```

Reine Logik (z. B. `isRevealed`, `advance`, `sortCombatants`) wird ohne Server getestet
(`packages/shared/test/fog.test.ts`, `apps/server/test/combat.test.ts`).

← [Startseite](Home.md)
