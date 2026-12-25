# Protokoll

Alle Echtzeit-Nachrichten laufen als JSON über **einen** WebSocket pro Client (`/ws?adventure=<id>`,
Spieleransicht der SL zusätzlich `&as=<Spieler-ID>`, nur lesend).

- **Client → Server:** `ClientMessage`, definiert als zod-`discriminatedUnion('type', …)` in
  `packages/shared/src/protocol.ts` (Teile in `combat.ts` und `tables.ts`).
- **Server → Client:** `ServerMessage`, ein reiner TypeScript-Typ in `packages/shared/src/types.ts`.
- **Rechte:** `PLAYER_ACTIONS` (`protocol.ts`) nennt, was Spieler grundsätzlich senden dürfen. Alles andere ist
  Spielleitung. Die Feinprüfung steht in `apps/server/src/actions.ts` (und `combat.ts`).

Fehler gehen als `{ type: 'error', message }` nur an den Absender zurück.

## Server → Client

| Nachricht                                                              | Wirkung im Client (`useGame.apply`)                                                                                                                                                                                               | Wann                                                    |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `snapshot { state }`                                                   | ersetzt den gesamten Zustand (gefiltert für diesen Empfänger)                                                                                                                                                                     | Verbindungsaufbau, Szenenwechsel, Nebel, Datei gelöscht |
| `upsert { kind, item }`                                                | legt eine Entität an oder ersetzt sie                                                                                                                                                                                             | jede Änderung, die der Empfänger sehen darf             |
| `remove { kind, id }`                                                  | entfernt die Entität (auch wenn sie nur für diesen Empfänger unsichtbar wurde)                                                                                                                                                    | Löschen oder Unsichtbar-Werden                          |
| `message { item }`                                                     | hängt einen Protokolleintrag an (max. 500 im Speicher)                                                                                                                                                                            | Chat, Wurf, Systemmeldung                               |
| `speech { speech }`                                                    | Sprechblase über `tokenIds` bzw. mit `big` großes Porträt; Text steht in der Nachricht `messageId`                                                                                                                                | nach `chat.send` mit Sprecher, nur an Leser der Zeile   |
| `audio { state, serverTime }`                                          | setzt den Audio-Zustand (Spieler: ihrer Szene; SL zusätzlich `scenes`) und die Zeit-Abweichung                                                                                                                                    | jede Audio-Änderung                                     |
| `sfx { id, assetId, volume }`                                          | löst ein einmaliges Geräusch aus                                                                                                                                                                                                  | `sfx.play`                                              |
| `sfx.stop { id }`                                                      | bricht ein Geräusch ab (`null` = alle)                                                                                                                                                                                            | nur an Empfänger, die es bekamen                        |
| `loops { state }`                                                      | ersetzt die laufenden Schleifen                                                                                                                                                                                                   | `sfx.loop`, Klangbrett geändert, Gruppe aufgeteilt      |
| `ping { from, sceneId, x, y, focus }`                                  | pulsierendes Signal; `focus` zentriert die Ansicht                                                                                                                                                                                | `map.ping`                                              |
| `ruler { from, sceneId, line }`                                        | geteiltes Lineal setzen/entfernen (`line: null`)                                                                                                                                                                                  | `map.ruler`                                             |
| `pointer { from, sceneId, at }`                                        | Zeigestock setzen/wegnehmen (`at: null`); ohne neue Meldung nach 3 s weg                                                                                                                                                          | `map.pointer`                                           |
| `combat { state }`                                                     | ersetzt den Kampfzustand (für Spieler ohne verdeckte Einträge)                                                                                                                                                                    | jede Kampf-Änderung                                     |
| `macros { state }`                                                     | ersetzt die eigene Makroleiste                                                                                                                                                                                                    | nur an die Person selbst nach `macro.*`                 |
| `soundboard { state }`                                                 | ersetzt das Klangbrett                                                                                                                                                                                                            | nur an die SL nach `soundboard.set`                     |
| `presence { online }`                                                  | Liste der Verbundenen (`'gm'` oder Spieler-ID)                                                                                                                                                                                    | Verbinden/Trennen                                       |
| `dice.ask { msg, parts, name? }`                                       | Echte Würfel: Augen zum eigenen Wurf gesucht. Antwort: `msg` mit `hand` (Augen in Folge von `handDice`, oder `server`); Fehler `handDice` bei falscher Anzahl oder Bereich, `rightDisabled` ohne Recht. SL: nur bei `hand: 'ask'` | nur an den Werfenden mit Recht `ownDice` bzw. die SL    |
| `tableResult { tableId, resultId, index, text, image, steps, hidden }` | Vorschlag aus einer Zufallstabelle                                                                                                                                                                                                | nur an die würfelnde SL nach `table.roll`               |
| `error { message }`                                                    | zeigt einen Fehler an                                                                                                                                                                                                             | Ablehnung einer Aktion                                  |

`kind` in `upsert`/`remove` ist ein `EntityKind`: `adventure`, `player`, `scene`, `token`, `handout`, `note`,
`character`, `asset`, `rollTable`, `drawing`.

## Client → Server

Legende Rechte: **SL** = nur Spielleitung; **SL+S** = auch Spieler (Einschränkung in der Spalte Wirkung).
Spieler, die eine SL-Nachricht senden, bekommen „Dafür fehlt dir die Berechtigung.“

### Szenen und Nebel

| Nachricht        | Richtung | Rechte | Wirkung                                                                                                                                                                         |
| ---------------- | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scene.create`   | C→S      | SL     | neue Szene; ist sie die erste, wird sie aktiv                                                                                                                                   |
| `scene.update`   | C→S      | SL     | Name, Kartenbild (`mapAssetId`, übernimmt Bildgröße), Raster (`gridSize`, `gridVisible`, `gridType`, `gridDistance`, `gridUnit`)                                                |
| `scene.delete`   | C→S      | SL     | löscht Szene samt Figuren; war sie aktiv, wird die erste übrige aktiv                                                                                                           |
| `scene.activate` | C→S      | SL     | macht die Szene für Spieler sichtbar, Snapshot an alle Spieler, startet den Ton der Szene                                                                                       |
| `scene.mood`     | C→S      | SL     | spielt den Ton der Szene (`Scene.mood`, gesetzt per `scene.update`) für alle, ohne Szenenwechsel                                                                                |
| `fog.update`     | C→S      | SL     | `enabled`, `add: { op: reveal\|hide, points }` (Polygon, 3–200 Ecken) oder `reset: reveal\|hide`; max. 500 Bereiche                                                             |
| `walls.update`   | C→S      | SL     | Wandzug `add` (`top`: Höhe in Feldern), `setTop`, `undo`, `clear`; Tür `addDoor` (`doorKind`: door\|secret\|window, `doorLocked`, `doorSettings`: SG und Fenster), `removeDoor` |
| `door.toggle`    | C→S      | SL+S   | Tür öffnen/schließen; Spieler nur mit eigener Figur daneben (`doorTooFar`) und unverschlossen (`doorLocked`)                                                                    |
| `door.try`       | C→S      | S      | verschlossene Tür knacken (`way`: pick) oder aufbrechen (force); eigene Figur daneben, Ergebnis als `check` mit `deed`                                                          |
| `door.search`    | C→S      | S      | mit eigener Figur Geheimtüren, Fallen und Fallgruben suchen; „nichts gefunden“ sagt nicht, ob es etwas gab                                                                      |
| `door.update`    | C→S      | SL     | Art (`kind`), Schloss (`locked`), Höhe (`top`), SG (`pickDc`, `forceDc`, `findDc`) oder Fenster (`opens`) ändern; Geheimtüren bekommen Spieler nur als Wandstück                |

### Spielfiguren

| Nachricht          | Richtung | Rechte | Wirkung                                                                                                           |
| ------------------ | -------- | ------ | ----------------------------------------------------------------------------------------------------------------- |
| `token.create`     | C→S      | SL     | neue Figur (Szene, Bild, Farbe, Position, Größe, `hidden`, Besitzer, `stance`)                                    |
| `token.update`     | C→S      | SL     | Name, Bild, Farbe, Größe, `hidden`, `ownerPlayerId`, `stance`, `hp`, `hpMax`, `hpVisible`, `conditions`, `locked` |
| `token.move`       | C→S      | SL+S   | Spieler nur eigene, nicht versteckte, nicht gesperrte Figur in der aktiven Szene; sonst `deny`                    |
| `token.delete`     | C→S      | SL     | löscht die Figur                                                                                                  |
| `token.deleteMany` | C→S      | SL     | löscht Figuren einer Szene gemeinsam (`ids`), ein Rückgängig-Schritt                                              |

### Zeichnen, Signal, geteiltes Lineal

| Nachricht        | Richtung | Rechte | Wirkung                                                                                                                                                                                  |
| ---------------- | -------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `drawing.create` | C→S      | SL+S   | `kind` (free/line/rect/circle/text), `points`, `color`, `width`, `text`, `gmOnly`; Spieler nur aktive Szene, kein `gmOnly`; Punktzahl je Art geprüft; max. 200 je Spieler, 2000 je Szene |
| `drawing.delete` | C→S      | SL+S   | Spieler nur eigene                                                                                                                                                                       |
| `drawing.clear`  | C→S      | SL     | alle Zeichnungen einer Szene                                                                                                                                                             |
| `map.ping`       | C→S      | SL+S   | flüchtig; Spieler nur aktive Szene; `focus` nur SL; max. alle 400 ms                                                                                                                     |
| `map.ruler`      | C→S      | SL+S   | flüchtig; `line` oder `null`; max. alle 50 ms; kein Echo an Absender                                                                                                                     |
| `map.pointer`    | C→S      | SL+S   | flüchtig; `at` oder `null`; Recht wie `map.ping`; max. alle 40 ms; kein Echo; fremde Szene still verworfen                                                                               |

### Handouts, Notizen

| Nachricht                                | Richtung | Rechte    | Wirkung                                                                                                   |
| ---------------------------------------- | -------- | --------- | --------------------------------------------------------------------------------------------------------- |
| `handout.create`                         | C→S      | SL        | neues Handout (zunächst `visibility: 'none'`)                                                             |
| `handout.update`                         | C→S      | SL        | Titel, Text, Bild, `visibility` (`none`/`all`/`some`), `playerIds`, `folder`                              |
| `handout.delete`                         | C→S      | SL        | löscht das Handout                                                                                        |
| `stage.show`                             | C→S      | SL        | Handout oder Bild zeigen, bei PDFs `page`, `playerIds` (`null` = alle)                                    |
| `stage.page`                             | C→S      | SL        | PDF auf der Bühne blättern; `n` = Nummer der Bühne                                                        |
| `stage.close`                            | C→S      | SL        | Bühne schließen                                                                                           |
| `screen.set`                             | C→S      | SL        | Tisch-Bildschirm: `turn` (0/90/180/270), `hide` (`none`/`players`/`all`)                                  |
| `screen.spot`                            | C→S      | SL        | Ausschnitt je Szene: Mitte, `cells` = Breite in Feldern; `null` = ganze Karte                             |
| `screen.frame`                           | C→S      | Zuschauer | gezeigte Größe in Kartenpixeln, `real` = echte Größe; `null` = aus                                        |
| `tableView`                              | S→C      | –         | an SL und Zuschauer (nur Ausschnitt der eigenen Szene), Spieler: nichts                                   |
| `tableFrames`                            | S→C      | –         | verbundene Tisch-Bildschirme, nur an die SL                                                               |
| `note.create`                            | C→S      | SL        | private Notiz, optional einer Szene zugeordnet                                                            |
| `note.update`                            | C→S      | SL        | Titel, Text, Szene, `folder`                                                                              |
| `note.delete`                            | C→S      | SL        | löscht die Notiz                                                                                          |
| `playerNote.create`                      | C→S      | Spieler   | eigene Notiz, beginnt privat                                                                              |
| `playerNote.update`                      | C→S      | Verfasser | Titel, Text, `shared` (SL liest mit); Fremdes endet wie Unbekanntes: `notFound`                           |
| `playerNote.delete`                      | C→S      | Verfasser | löscht die eigene Notiz                                                                                   |
| `lore.create`                            | C→S      | SL        | Person oder Ort: Bild, Satz, Ort, Spieltag, SL-Teil, `shown` (alle) oder `playerIds` (einzelne), `folder` |
| `lore.update`                            | C→S      | SL        | einzelne Felder; `placeId` muss ein Ort desselben Abenteuers sein                                         |
| `houseRule.create`, `.update`, `.delete` | C→S      | SL        | Hausregel in der Regelhilfe: Titel, Text, `shown` (für alle, sonst nur SL-Schirm)                         |
| `lore.delete`                            | C→S      | SL        | löscht den Eintrag und löst Verknüpfungen auf ihn                                                         |
| `lore.remark`                            | C→S      | alle      | Anmerkung (Recht `journal`), mit `remarkId` die eigene ändern; Verdecktes: `notFound`                     |
| `lore.unremark`                          | C→S      | Verfasser | löscht die eigene Anmerkung, die SL jede                                                                  |
| `folder.rename`                          | C→S      | SL        | Ordner umbenennen/zusammenlegen; `to: ''` löst ihn auf                                                    |
| `folder.place`                           | C→S      | SL        | Szene/Bogen in Ordner legen, `before`: ID, `null` = Ende, fehlt = nur Ordner                              |
| `pin.save`                               | C→S      | SL        | Kartennotiz anlegen/ersetzen; `handoutId` muss zum Abenteuer gehören                                      |
| `pin.remove`                             | C→S      | SL        | löscht die Kartennotiz                                                                                    |
| `pin.reveal`                             | C→S      | SL        | alle Notizen der Szene auf-/zudecken (`visible`), auf Wunsch nur ein `icon`                               |

### Charaktere und Teilnehmer

| Nachricht                                  | Richtung | Rechte  | Wirkung                                                                                                                                                       |
| ------------------------------------------ | -------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `character.create`                         | C→S      | SL+S    | Spieler legen nur für sich an (Besitzer wird serverseitig gesetzt); `templateId` muss existieren                                                              |
| `npc.create`                               | C→S      | SL      | NSC-Bogen mit Notiz (`note`) anlegen, mit `place` gleich samt Figur (`hidden`)                                                                                |
| `character.update`                         | C→S      | SL+S    | Spieler nur eigene und ohne `ownerPlayerId` zu ändern; `values` werden gemergt (max. 300 Felder); `quickRolls` müssen gültige Würfelausdrücke sein            |
| `character.delete`                         | C→S      | SL      | löscht den Charakter                                                                                                                                          |
| `character.rest`                           | C→S      | SL+S    | Rast `short`/`long` (Spieler nur eigene)                                                                                                                      |
| `character.hitDie`                         | C→S      | SL+S    | Trefferwürfel `die` (6/8/10/12) ausgeben, Server würfelt + KO, heilt; Fehler `noHitDice`/`hpFull`                                                             |
| `party.rest`                               | C→S      | SL      | Rast für alle Spielercharaktere                                                                                                                               |
| `prop.add`                                 | C→S      | SL      | Bild als Objekt unter die Figuren legen (Größe nach Seitenverhältnis)                                                                                         |
| `prop.update`                              | C→S      | SL      | Lage, Größe, Drehung, Bilder, `swapped`, `visible`, `locked`, Name ändern (`patch`)                                                                           |
| `prop.copy` / `prop.order` / `prop.remove` | C→S      | SL      | Objekt duplizieren, nach vorn/hinten (`to`), löschen                                                                                                          |
| `light.add`                                | C→S      | SL      | festes Licht setzen (`look`: Art, Radius, Farbe, Flackern)                                                                                                    |
| `light.update` / `light.remove`            | C→S      | SL      | Ort, Aussehen, `on` ändern (`patch`) bzw. löschen                                                                                                             |
| `loot.save`                                | C→S      | SL      | Beute anlegen/ersetzen; `rev` muss zum Stand passen, sonst `lootChanged`                                                                                      |
| `loot.set`                                 | C→S      | SL      | Beute verschieben oder freigeben (`state`: `hidden`/`closed`/`open`)                                                                                          |
| `loot.remove`                              | C→S      | SL      | Beute löschen                                                                                                                                                 |
| `loot.take`                                | C→S      | SL+S    | aus offener Beute nehmen (`all`/`coins`/`item`), Ziel: eigener Charakter oder `party`; Spieler nur auf ihrer Szene                                            |
| `chest.try`                                | C→S      | S       | verschlossene Beute knacken (`way`: pick) oder aufbrechen (force); eigene Figur daneben (`thingTooFar`), Ergebnis als `check` mit `deed`                      |
| `trap.disarm`                              | C→S      | S       | gefundene Falle (Region oder Beute) mit eigener Figur daneben entschärfen; Fehlschlag löst sie aus                                                            |
| `prop.use`                                 | C→S      | beide   | Objekt bzw. Hebel bedienen (zweites Bild, `lever`); Spieler nur `usable`, gesehen, Figur daneben                                                              |
| `light.use`                                | C→S      | beide   | festes Licht löschen/anzünden (`on`); Spieler wie bei `prop.use`                                                                                              |
| `item.give`                                | C→S      | SL+S    | Gegenstand (`index`+`name`, `qty`) an `party` oder Charakter; fremder Spieler: Angebot, sonst sofort; Fehler `itemGone`                                       |
| `item.accept` / `item.decline`             | C→S      | S       | Angebot annehmen (Empfänger) bzw. ablehnen/zurückziehen (Geber); Fehler `offerGone`                                                                           |
| `offers`                                   | S→C      | –       | offene Angebote, je Spieler nur eigene                                                                                                                        |
| `shop.create`                              | C→S      | SL      | Laden anlegen (`name`, bis 25 `wares`), geschlossen                                                                                                           |
| `shop.set` / `shop.remove`                 | C→S      | SL      | Name, `open`, `buyPct`, `sellPct` ändern bzw. Laden löschen                                                                                                   |
| `shop.ware.add` / `.set` / `.remove`       | C→S      | SL      | Waren hinzufügen, `price`/`stock` ändern (nur genannte Felder), entfernen                                                                                     |
| `shop.buy`                                 | C→S      | SL+S    | `qty` Stück für Charakter oder `party`; `total` = gesehener Preis; Fehler `shopClosed`, `shopSoldOut`, `shopNoPrice`, `shopPriceChanged`                      |
| `shop.sell`                                | C→S      | SL+S    | aus Bogen (`characterId`+`index`, `name`/`note`/`stats` wie gesehen) oder Gruppeninventar (`partyItemId`); füllt den Bestand                                  |
| `shops`                                    | S→C      | –       | alle Läden (SL) bzw. nur offene (Spieler)                                                                                                                     |
| `plan.add` / `.set` / `.move` / `.remove`  | C→S      | SL      | Schritt mit `target` (`kind`+`id`, null = Merkzettel) und `text` anlegen, ändern/abhaken (`done`), um einen Platz verschieben (`by`), entfernen               |
| `plan.clearDone`                           | C→S      | SL      | erledigte Schritte entfernen                                                                                                                                  |
| `plan.run`                                 | C→S      | SL      | Schritt starten (löst die gewöhnliche Aktion aus) und abhaken; schon erledigt: nichts, außer mit `again`; ein Fehler lässt ihn offen                          |
| `quest.add` / `.set` / `.remove`           | C→S      | SL      | Aufgabe (`title`, `text`, `status` = `open`/`done`/`failed`, `shown`)                                                                                         |
| `safety.card`                              | C→S      | Spieler | X-Karte zeigen (`pause` = Spiel dabei anhalten); Antwort `safety.sent`                                                                                        |
| `safety.add`                               | C→S      | alle    | Linie oder Schleier ergänzen (`kind` = `line`/`veil`, `text`), ohne Verfasser                                                                                 |
| `safety.set` / `.remove` / `.clear`        | C→S      | SL      | Eintrag ändern, löschen; X-Karte wegräumen                                                                                                                    |
| `effect.add` / `.remove`                   | C→S      | SL      | eigener Effekt mit Folgen (`mods`) an Figuren (`tokenIds`), einzeln entfernen                                                                                 |
| `effect.template.save` / `.remove`         | C→S      | SL      | Vorlage anlegen (gleicher Name ersetzt), löschen                                                                                                              |
| `effectTemplates`                          | S→C      | –       | Vorlagen für Effekte, nur an die SL                                                                                                                           |
| `plan`                                     | S→C      | –       | Ablaufplan, nur an die SL                                                                                                                                     |
| `quests`                                   | S→C      | –       | alle Aufgaben (SL) bzw. nur freigegebene (Spieler, nur bei Änderung)                                                                                          |
| `boundaries`                               | S→C      | –       | alle Linien und Schleier                                                                                                                                      |
| `safety.card`                              | S→C      | –       | offene X-Karte (`at`, `pause`) oder `null`, nur an die SL, auch in ihrer Spieleransicht                                                                       |
| `schedule.set`                             | C→S      | SL      | Nächste Sitzung setzen/ändern; neuer Beginn setzt Antworten zurück; `repeat` = Serie, `once` = nur diesen Termin verschieben                                  |
| `schedule.clear`                           | C→S      | SL      | Termin streichen                                                                                                                                              |
| `schedule.answer`                          | C→S      | Spieler | Eigene Antwort (`yes`/`maybe`/`no`), `at` = gesehener Termin                                                                                                  |
| `schedule.skip`                            | C→S      | SL      | Diesen Termin der Serie ausfallen lassen, `at` = gesehener Termin                                                                                             |
| `schedule.poll.set`                        | C→S      | SL      | Terminabstimmung starten/ändern (2–5 Zeitpunkte); Stimmen gebliebener Vorschläge bleiben                                                                      |
| `schedule.poll.vote`                       | C→S      | Spieler | Eigene Stimme zu Vorschlag `at`                                                                                                                               |
| `schedule.poll.pick`                       | C→S      | SL      | Vorschlag als nächste Sitzung übernehmen, Stimmen werden Antworten                                                                                            |
| `schedule.poll.clear`                      | C→S      | SL      | Abstimmung verwerfen                                                                                                                                          |
| `schedule`                                 | S→C      | alle    | Termin samt Antworten (`null` = keiner)                                                                                                                       |
| `schedule.poll`                            | S→C      | alle    | Abstimmung samt Stimmen (`null` = keine)                                                                                                                      |
| `calendar.set`                             | C→S      | SL      | Kalender der Spielwelt einrichten (`null` = nur Tage zählen, Einträge bleiben)                                                                                |
| `calendar.saveEvent`                       | C→S      | SL      | Eintrag anlegen (ohne `id`) oder ändern                                                                                                                       |
| `calendar.deleteEvent`                     | C→S      | SL      | Eintrag löschen                                                                                                                                               |
| `below`                                    | S→C      | S       | Blick durch Öffnungen im Boden (`null` = nichts); Bild über `GET /api/scenes/:id/below`                                                                       |
| `calendar`                                 | S→C      | alle    | Kalender samt Einträgen; Spieler `null` ohne eingeblendete Spielzeit, sonst nur freigegebene Einträge                                                         |
| `macro.set`                                | C→S      | alle    | Platz der eigenen Makroleiste belegen oder leeren (Tabelle/Gruppenprobe nur SL)                                                                               |
| `macro.swap`                               | C→S      | alle    | zwei Plätze tauschen                                                                                                                                          |
| `player.update`                            | C→S      | SL      | Name, Farbe, `spectator` (Zuschauer) eines Spielers                                                                                                           |
| `rights.update`                            | C→S      | SL      | Rechte der Spieler (`draw`, `ruler`, `ping`, `journal`, `dice`, `ownDice`); fehlende bleiben. Verstoß: Fehler `rightDisabled`, Zuschauer: `spectatorReadOnly` |
| `rights.player`                            | C→S      | SL      | Ausnahmen für einen Spieler (`id`, `rights`): `true`/`false`, `null` = wie Gruppe; fehlende bleiben. `player.rights` sehen nur SL und der Spieler selbst      |
| `edition.set`                              | C→S      | SL      | Regelstand D&D 5e umstellen (`edition`: `2014` oder `2024`); neuer Stand kommt mit dem Abenteuer                                                              |
| `autoHp.set`                               | C→S      | SL      | Schaden und Heilung von selbst buchen (`mode`: `off`, `foes`, `all`; Logik `apps/server/src/booking.ts`)                                                      |
| `game.pause`                               | C→S      | SL      | Spiel anhalten/fortsetzen (`paused`); Züge, Türen, Wegstoßen `area.move`, `torch.light` der Spieler scheitern dann mit `gamePaused`                           |
| `food.eat`                                 | C→S      | SL+S    | Hungernder (`characterId`) isst eine Ration aus Bogen oder Gruppeninventar (SL auch ohne); Fehler `notHungry`, `noRations`                                    |
| `time.meals`                               | C→S      | SL      | Tageswechsel kostet Rationen (`on`)                                                                                                                           |
| `torch.light`                              | C→S      | SL+S    | Lichtquelle (`torch`/`lantern`/`candle`) der Figur anzünden; verbraucht Vorrat aus dem Bogen (SL auch ohne), Rest brennt weiter                               |
| `torch.out`                                | C→S      | SL+S    | Lichtquelle löschen; Restzeit bleibt in `token.burn`                                                                                                          |
| `player.absence`                           | C→S      | SL+S    | `absence`: `out` (nicht dabei), `gm`, Vertreter-ID, `null` (da); Spieler nur beenden: Besitzer `null`, Vertreter `out`; Fehler `standInUnfit`                 |
| `player.remove`                            | C→S      | SL      | entfernt Spieler, löst Besitz an Figuren/Charakteren/Handouts, schließt dessen Verbindung (`4403`)                                                            |

### Protokoll und Würfel

| Nachricht          | Richtung | Rechte | Wirkung                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------ | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `chat.send`        | C→S      | SL+S   | Chatnachricht; `as` = Charakter als Sprecher, Spieler nur eigene (`speakerName`); `big` (nur SL) zeigt es groß mit Porträt                                                                                                                                                                                                                                                                                                                                   |
| `dice.roll`        | C→S      | SL+S   | Server würfelt `expression`; `hidden` (nur Werfer + SL sehen es), `as`, `label`, `target` (Prozentwurf ≤ Ziel); mit `as` + `field` eines Prozentfelds rechnet der Server Ausdruck und Ziel, `tens` = Bonus-/Strafwürfel; `heal.targetIds` = Ziele eines heilenden Wurfs (leer = sich selbst), Ergebnis in `Message.heal`                                                                                                                                     |
| `heal.apply`       | C→S      | SL+S   | Gewürfelte Heilung aus `messageId` auf `tokenIds` anwenden, je Ziel einmal; Spieler nur eigene Figuren oder (eigener Wurf) verbündete; Fehler `healDone`/`healDead` (`apps/server/src/heal.ts`)                                                                                                                                                                                                                                                              |
| `heal.share`       | C→S      | SL+S   | Vorrat (`Message.heal.pool`) verteilen: `shares` = Punkte je Figur; nur Wirkender und SL, je Ziel einmal, höchstens der Rest (`healPool`)                                                                                                                                                                                                                                                                                                                    |
| `reaction.pass`    | C→S      | SL+S   | Auf Reaktionen von `tokenId` verzichten, die den Schaden von `messageId` noch ändern könnten (Gruppenangriff: an allen Angriffen); Spieler nur eigene Figuren                                                                                                                                                                                                                                                                                                |
| `percent.push`     | C→S      | SL+S   | Misslungenen Prozentwurf `messageId` von `characterId` (Spieler nur eigene) einmal neu würfeln (CoC, Logik `apps/server/src/percent.ts`)                                                                                                                                                                                                                                                                                                                     |
| `percent.luck`     | C→S      | SL+S   | Glück ausgeben, bis der Wurf `level` erreicht (`regular`, `hard`, `extreme`)                                                                                                                                                                                                                                                                                                                                                                                 |
| `percent.attack`   | C→S      | SL+S   | Prozentangriff `label` des Bogens `as` (Spieler nur eigene) auf `targetId`; `tens` = Umstände, `cover`, `hidden`. `fire` = Feuerart. Nahkampf wartet auf die Verteidigung, im Kampf auch Fernkampf (Logik `apps/server/src/percentCombat.ts`)                                                                                                                                                                                                                |
| `percent.defend`   | C→S      | SL+S   | Verteidigung gegen die Ansage `messageId`: `choice` = `dodge`, `fight` (mit `label`), `dive` (nur Fernkampf) oder `none`; nur Besitzer des Ziels und SL                                                                                                                                                                                                                                                                                                      |
| `percent.maneuver` | C→S      | SL+S   | Manöver der Figur am Zug (Spieler nur eigene): `prone`, `disarm`, `hold` gegen `targetId`, `escape` ohne Ziel (Logik `apps/server/src/percentManeuver.ts`)                                                                                                                                                                                                                                                                                                   |
| `percent.improve`  | C→S      | SL     | Steigerungsphase für alle Spielercharaktere (CoC, Delta Green)                                                                                                                                                                                                                                                                                                                                                                                               |
| `luck.spend`       | C→S      | SL+S   | Inspiration bzw. Glücksmarke von `characterId` (Spieler nur eigene) am Wurf `messageId` einsetzen, mit `bardic` stattdessen den Würfel der Bardischen Inspiration addieren, mit `ease` DR −4 statt eines neuen Wurfs, mit `gift` gelingt die Probe durch diese Gabe (Mörk Borg); Angebot steht in `Message.reroll` (Logik `apps/server/src/reroll.ts`)                                                                                                       |
| `bardic.give`      | C→S      | SL+S   | Bardische Inspiration von Bogen `as` (Spieler nur eigene Barden) an Bogen `targetId` geben (Logik `apps/server/src/bardic.ts`)                                                                                                                                                                                                                                                                                                                               |
| `feature.use`      | C→S      | SL+S   | Klassenmerkmal von Bogen `as` (Spieler nur eigene) einsetzen: `rage`, `rageEnd`, `reckless`, `secondWind`, `actionSurge`, `layOnHands` (`amount`), `cure`; `targetId` = Figur beim Handauflegen (Logik `apps/server/src/classFeatures.ts`)                                                                                                                                                                                                                   |
| `feature.strike`   | C→S      | SL+S   | Treffer `messageId` verstärken: `sneak` oder `smite` (`slot` = Zauberplatz; 2024 auch `free` = ohne Platz, `cunning` = Wirkungen des Raffinierten Schlags). Möglichkeiten stehen in `attack.features` (nur Angreifer und SL), Ergebnis in `attack.extras`                                                                                                                                                                                                    |
| `caster.use`       | C→S      | SL+S   | Merkmal der Zauberwirkenden von `as`: `flurry` (`targetIds`, 1–2), `patientDefense`, `stepDash`, `stepDisengage`, `turnUndead`, `turnUnholy`, `slotToPoints`/`pointsToSlot` (`slots[0]` = Grad), `recovery`/`natural` (`slots` = alle Grade), `sacredWeapon` (`weapon`), `preserveLife`, 2024 `divineSpark` (`spark`), `abjureFoes` und `divineSense` (Ergebnis geflüstert, Verborgenes nur an die SL); Logik `apps/server/src/casterFeatures.ts`            |
| `feature.mastery`  | C→S      | SL+S   | Folge am Treffer `messageId` (2024): `effect` = `topple`, `push`, `cleave` (`targetId` = zweites Ziel) oder `forceful`; offene stehen in `attack.features.effects` (nur Angreifer und SL)                                                                                                                                                                                                                                                                    |
| `caster.boost`     | C→S      | SL+S   | An Eintrag `messageId`: `stun` (Treffer, `attack.features.stun`) oder `empower` (Schaden, `attack.features.empower` bzw. `save.empower`), `seek` (Fehlschlag, `attack.features.seek`; `seekNote` bleibt auf dem Server), `savage` (Treffer, einmal je Zug); Angebote sehen nur Wirker und SL. Metamagie beim Wirken: Feld `meta` (bei `transmuted` dazu `metaType`) an `dice.roll`, `spell.cast`, `spell.buff`, `area.cast` (`apps/server/src/metamagic.ts`) |
| `combat.swap`      | C→S      | SL+S   | Initiative von `id` mit `withId` tauschen (Talent „Wachsam“, 2024), nur vor Kampfbeginn; Logik `apps/server/src/swapInitiative.ts`                                                                                                                                                                                                                                                                                                                           |
| `mb.attack`        | C→S      | SL+S   | Angriff in Mörk Borg: Waffe `label` des Bogens `as` (Spieler nur eigene) auf `targetId`; `cover`, `hidden`. Gegner gegen Spielercharakter wartet auf die Abwehr, alles andere wird sofort gewürfelt (Logik `apps/server/src/mbCombat.ts`)                                                                                                                                                                                                                    |
| `mb.defend`        | C→S      | SL+S   | Abwehrwurf gegen die Ansage `messageId`; nur Besitzer des Ziels und SL                                                                                                                                                                                                                                                                                                                                                                                       |
| `mb.shield`        | C→S      | SL+S   | Schild gegen den Treffer `messageId` opfern, solange sein Schaden nicht angewendet ist                                                                                                                                                                                                                                                                                                                                                                       |
| `mb.omen`          | C→S      | SL+S   | Omen von `characterId` (Spieler nur eigene) am letzten Angriff `messageId`: `use` = `max`, `reroll`, `less`, `calm`, `ease`                                                                                                                                                                                                                                                                                                                                  |
| `mb.strike`        | C→S      | SL+S   | Gabe `item` von `characterId` (Spieler nur eigene) am Treffer `messageId`: Zusatzschaden bzw. nur 1 Schaden (Regeln `packages/shared/src/mb-gifts.ts`)                                                                                                                                                                                                                                                                                                       |
| `mb.use`           | C→S      | SL+S   | Heilmittel oder Predigt `item` des Bogens `as` (Spieler nur eigene) anwenden, Heilmittel auch auf `targetId` direkt daneben (Logik `apps/server/src/mbGifts.ts`)                                                                                                                                                                                                                                                                                             |
| `mb.improve`       | C→S      | SL     | Verbessern nach dem Abenteuer: `characterId` oder alle lebenden Spielercharaktere (Mörk Borg); `lang` für den Namen einer gefundenen Schriftrolle                                                                                                                                                                                                                                                                                                            |
| `mb.morale`        | C→S      | SL     | Moral prüfen: `characterId` oder alle stehenden Gegner im Kampf; Ergebnis nur für die SL (Logik `apps/server/src/mbBroken.ts`)                                                                                                                                                                                                                                                                                                                               |
| `spell.cure`       | C→S      | SL+S   | Schwache/Vollständige Genesung (`label`) von `as` auf Figur `targetId`: `pick` = `blinded`, `paralyzed`, `poisoned`, `charmed` oder `exhaustion`; Spieler nur mit dem Zauber im eigenen Bogen. Regeln `packages/shared/src/cures.ts`, Logik `apps/server/src/cure.ts`                                                                                                                                                                                        |
| `condition.shake`  | C→S      | SL+S   | `as` rüttelt Figur `targetId` wach (Aktion, Spieler nur direkt daneben): beendet Effekte bzw. `Token.breaks` mit `shake` (Logik `apps/server/src/wake.ts`). Schlaf nach TP: Feld `sleep.targetIds` an `dice.roll` (`apps/server/src/sleep.ts`). `cause` geht nie an Spieler                                                                                                                                                                                  |
| `spell.check`      | C→S      | SL+S   | Zauberprobe (Shadowdark) bzw. Kraft (Mörk Borg, `apps/server/src/mbPower.ts`): Eintrag `item` des Bogens `as` (Spieler nur eigene); Ergebnis in `Message.check.spell` bzw. `check.power` (Logik `apps/server/src/sdMagic.ts`)                                                                                                                                                                                                                                |
| `scroll.read`      | C→S      | SL+S   | Schriftrolle zu hohen Grades lesen (D&D 5e): Zauber `spell` der Rolle `item` am Bogen `as` (Spieler nur eigene), `hand` wie bei jedem Wurf; Ergebnis in `Message.check.scroll`, gelungen steht `read` am Gegenstand, sonst kommt beim Wirken `scrollCheck` (Logik `apps/server/src/scroll.ts`)                                                                                                                                                               |
| `death.stabilize`  | C→S      | SL+S   | Sterbende Figur `targetId` stabilisieren (Shadowdark), Spieler nur mit eigenem Bogen und direkt daneben (Logik `apps/server/src/sdDying.ts`)                                                                                                                                                                                                                                                                                                                 |
| `aid.treat`        | C→S      | SL+S   | Bogen `as` (Spieler nur eigene) hilft Bogen `targetId`: `kind` = `firstAid`, `medicine`, `stabilize`, `kit`; Spieler nur Spielercharakteren und direkt daneben (Logik `apps/server/src/treat.ts`)                                                                                                                                                                                                                                                            |
| `madness.reality`  | C→S      | SL+S   | Realitätsprüfung für `characterId` (Spieler nur eigene, CoC; Logik `apps/server/src/madness.ts`)                                                                                                                                                                                                                                                                                                                                                             |
| `madness.care`     | C→S      | SL     | Einen Monat behandeln: `place` = `analysis` (mit `skill`), `private`, `asylum` (CoC)                                                                                                                                                                                                                                                                                                                                                                         |

### Musik und Geräusche (nur SL)

| Nachricht                                     | Richtung | Rechte | Wirkung                                                          |
| --------------------------------------------- | -------- | ------ | ---------------------------------------------------------------- |
| `audio.play`                                  | C→S      | SL     | Einzeltitel auf Kanal `music` oder `ambience`                    |
| `audio.playlist`                              | C→S      | SL     | Playlist (max. 100 Titel)                                        |
| `audio.next`                                  | C→S      | SL     | nächster Titel; `from` verhindert doppeltes Weiterschalten       |
| `audio.pause` / `audio.resume` / `audio.stop` | C→S      | SL     | Kanal steuern                                                    |
| `audio.loop`                                  | C→S      | SL     | Wiederholen an/aus                                               |
| `audio.volume`                                | C→S      | SL     | Lautstärke 0–1                                                   |
| `audio.follow`                                | C→S      | SL     | Spur einer Teilgruppe (`sceneId`) folgt wieder der Gruppe        |
| `soundboard.set`                              | C→S      | SL     | ganzes Klangbrett speichern (max. 40 Kacheln, Tasten eindeutig)  |
| `sfx.play`                                    | C→S      | SL     | einmaliges Geräusch; mit `sceneId` nur an Spieler dort           |
| `sfx.loop`                                    | C→S      | SL     | Schleife einer Kachel an/aus; mit `sceneId` für diese Teilgruppe |
| `sfx.stop`                                    | C→S      | SL     | Geräusch abbrechen; `id: null` = alle samt Schleifen             |

### Kampf (`packages/shared/src/combat.ts`, Logik `apps/server/src/combat.ts`)

| Nachricht              | Richtung | Rechte | Wirkung                                                                                                                    |
| ---------------------- | -------- | ------ | -------------------------------------------------------------------------------------------------------------------------- |
| `combat.start`         | C→S      | SL     | Kampf beginnt, Runde 1, erster Eintrag am Zug                                                                              |
| `combat.end`           | C→S      | SL     | Kampf zurücksetzen                                                                                                         |
| `combat.add`           | C→S      | SL     | Teilnehmer (max. 100) mit optionalem Token/Charakter, optional verdeckt                                                    |
| `combat.update`        | C→S      | SL     | Name, Initiative, `hidden`; Liste wird neu sortiert                                                                        |
| `combat.remove`        | C→S      | SL     | Teilnehmer entfernen                                                                                                       |
| `combat.roll`          | C→S      | SL+S   | Initiative würfeln (Ausdruck aus Feld `init` des Bogens, sonst `d20`); Spieler nur eigene, nicht verdeckte, noch ohne Wert |
| `combat.next`          | C→S      | SL+S   | Zug weitergeben; Effekte des neuen Zugs zählen herunter; Spieler nur wenn ihr Eintrag dran ist                             |
| `combat.prev`          | C→S      | SL     | ein Zug zurück                                                                                                             |
| `combat.stand`         | C→S      | SL+S   | „liegend“ der Figur am Zug aufheben, zählt die halbe Bewegungsrate; Fehler `notProne`, `standNoMove`                       |
| `combat.effect.add`    | C→S      | SL     | Effekt mit Rundenzahl (max. 20 je Teilnehmer)                                                                              |
| `combat.effect.remove` | C→S      | SL     | Effekt entfernen                                                                                                           |

### Zufallstabellen (`packages/shared/src/tables.ts`, Regeln `tableRows.ts`, Einfügen `tableImport.ts`, Logik `apps/server/src/tables.ts`)

| Nachricht      | Richtung | Rechte | Wirkung                                                                                                                                       |
| -------------- | -------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `table.create` | C→S      | SL     | Tabelle mit Zeilen (max. 200), wahlweise `dice`                                                                                               |
| `table.update` | C→S      | SL     | Name, Zeilen, `dice` (leer = automatisch); Bilder folgen ihrer Zeile                                                                          |
| `table.image`  | C→S      | SL     | Bild der Zeile `index` setzen oder entfernen                                                                                                  |
| `table.delete` | C→S      | SL     | löscht die Tabelle                                                                                                                            |
| `table.roll`   | C→S      | SL     | würfelt eine Zeile (mit `index`: genau diese) und löst Würfel und Untertabellen auf; Antwort `tableResult` nur an die SL, nichts im Protokoll |
| `table.accept` | C→S      | SL     | übernimmt den Vorschlag `resultId` als Ereigniskarte (`kind: 'event'`, wahlweise `image`), `hidden` möglich                                   |

### Kompendium (`packages/shared/src/compendium.ts`, Logik `apps/server/src/compendium.ts`)

| Nachricht           | Richtung | Rechte | Wirkung                                                                                                |
| ------------------- | -------- | ------ | ------------------------------------------------------------------------------------------------------ |
| `compendium.create` | C→S      | SL     | eigener Eintrag (Monster/Gegenstand/Zauber), max. 1000 je Abenteuer                                    |
| `compendium.update` | C→S      | SL     | Eintrag ersetzen                                                                                       |
| `compendium.delete` | C→S      | SL     | Eintrag löschen                                                                                        |
| `compendium.spawn`  | C→S      | SL     | Monster (SRD-ID `srd-m-…` oder eigene ID) als NSC-Bogen + verknüpfte Figur auf eine Szene setzen       |
| `compendium.spells` | C→S      | SL     | Zauber aus dem Bogentext eines Monsters (`characterId`) als Knöpfe übernehmen; nur Bögen ohne Besitzer |

Porträt vorher per HTTP: `POST /api/adventures/:id/portraits/:kind` (nur SL) legt das im Code gemalte Bild an
oder liefert das vorhandene. Eingebaute Einträge (`srd.ts`) liegen im Code und werden nicht übertragen.

## Nicht über WebSocket

Konten, Abenteuer anlegen/umbenennen/löschen, Einladungslink erneuern, Beitritt, Datei-Upload, Bibliothek,
Export/Import, das eigene Porträt (`POST`/`DELETE /api/adventures/:id/characters/:characterId/portrait`, Besitzer und
SL, `portrait.ts`) und die Charakterdatei (`GET …/characters/:characterId/export` für Besitzer und SL, `POST …/characters/import`
nur SL, `characterFile.ts`), dazu eigenes Material (`GET`/`POST …/library-compendium` nur Besitzer, `GET …/compendium/export` und
`POST …/compendium/import` nur SL, `material.ts`) und das Einlesen von Texten (`POST …/texts`, nur SL, `textImport.ts`; der Client liest und
wandelt um, der Server legt alles verdeckt an) laufen über HTTP (`apps/server/src/app.ts`). Änderungen daran erreichen die Clients trotzdem als
`upsert`/`remove`/`snapshot` (z. B. neues `asset`, umbenanntes `adventure`).

## Neue Nachricht ergänzen

Beispiel: `scene.rename` (hypothetisch). Reihenfolge, die sich bewährt hat (erst Test, dann Code):

1. **Test schreiben** in `apps/server/test/` (siehe [Sichtbarkeit](Sichtbarkeit.md#testmuster)): Spieler sendet → `error`,
   Spielleitung sendet → Spieler bekommt (oder bekommt nicht) das Update.
2. **Schema** in `packages/shared/src/protocol.ts` zur Union hinzufügen. Grenzen setzen (`max`, `min`, `shortText`,
   `coord`, …); alles, was Nutzer liefern, bekommt eine Obergrenze.

   ```ts
   z.object({ type: z.literal('scene.rename'), id, name: shortText.min(1) }),
   ```

   Gruppen mit gemeinsamem Präfix können wie `combat.ts`/`tables.ts` in einer eigenen Datei als `as const`-Array
   liegen und per `...spread` in die Union kommen (Export in `packages/shared/src/index.ts` nicht vergessen).

3. **Rechte:** Soll ein Spieler es senden dürfen, den Typ in `PLAYER_ACTIONS` aufnehmen **und** in `handleAction`
   feiner prüfen (Besitz, Szene, Sichtbarkeit). Sonst nichts tun: Spieler werden automatisch abgewiesen.
4. **Handler** in `apps/server/src/actions.ts` als `case` im `switch` (der Compiler meldet fehlende Fälle nicht
   zuverlässig, also den `switch` prüfen):
   - Entität laden mit den Helfern (`scene(id)`, `token(id)` … werfen `ActionError` bei „nicht gefunden“ und
     prüfen die Abenteuer-Zugehörigkeit).
   - Verweise prüfen (`requireAsset`, `requirePlayer`).
   - Schreiben mit parametrisierten Statements bzw. `update(db, table, id, fields)`.
   - Verteilen mit `rooms.broadcastEntity` / `broadcastRemove` / `broadcastMessage`, nie mit eigenem Senden an alle.
   - Bei einer Präfix-Gruppe (`combat.`, `table.`) steht oben in `handleAction` eine Weiterleitung an das Modul.
5. **Neue Entitätsart?** Dann zusätzlich: `EntityMap`/`Snapshot` in `types.ts`, Tabelle + `migrate()` in `db.ts`,
   Mapper und `loadAdventureData` in `repo.ts`, Regel in `visibleEntity`, `buildSnapshot`, `keyOf` und `empty` im
   Client-Store, Export/Import in `exporter.ts`. Details in der Checkliste unter [Sichtbarkeit](Sichtbarkeit.md#checkliste-neue-nachricht-oder-entität).
6. **Client:** Aufruf per `send({ type: 'scene.rename', … })` (`apps/client/src/lib/socket.ts`); Texte in `de.ts` **und** `en.ts`.
7. `npm run check`, bei Nutzerfluss-Änderung zusätzlich `npm run e2e`.

← [Startseite](Home.md)
