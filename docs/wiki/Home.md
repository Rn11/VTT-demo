# Spieltisch – Wiki

![Spieltisch aus Sicht der Spielleitung: Karte mit Figuren, rechts Protokoll und Würfel](bilder/tisch-sl.webp)

Kostenloser, selbst betreibbarer virtueller Spieltisch für Pen-&-Paper-Runden (D&D 5e, Call of Cthulhu,
Delta Green, Shadowdark, Mörk Borg oder frei). Spieler brauchen kein Konto, nur einen Einladungslink.

## Spielen

| Seite                                          | Inhalt                                                                     |
| ---------------------------------------------- | -------------------------------------------------------------------------- |
| [Spielleitung](Spielleitung.md)                | Abenteuer, Szenen, Figuren, Nebel, Licht, Wände, Reisen, Handouts, Spieler |
| [Spieler](Spieler.md)                          | Beitreten, Karte bedienen, eigener Charakter                               |
| [Charakterbögen](Charakterboegen.md)           | Geführte Erstellung, Regeln je System, eigene Vorlagen                     |
| [Würfeln](Wuerfeln.md)                         | Syntax, Vorteil/Nachteil, Schnellwürfe, 3D-Würfel                          |
| [Kampf](Kampf.md)                              | Initiative-Leiste, Effekte, Runden, Begegnungen                            |
| [Zufallstabellen](Zufallstabellen.md)          | Tabellen anlegen und würfeln                                               |
| [Kompendium](Kompendium.md)                    | Monster, Gegenstände, Zauber für fünf Systeme, eigene Einträge             |
| [Musik und Geräusche](Musik-und-Geraeusche.md) | Playlists, Ambiente, Lautstärke                                            |
| [Bibliothek](Bibliothek.md)                    | Bilder und Töne über Abenteuer hinweg                                      |
| [Tablet und Sprache](Tablet-und-Sprache.md)    | Touch-Bedienung, Handy-App, Lesbarkeit, Deutsch/Englisch                   |
| [Export und Import](Export-und-Import.md)      | Abenteuer als ZIP sichern und teilen                                       |

## Betreiben

| Seite                                               | Inhalt                                                                |
| --------------------------------------------------- | --------------------------------------------------------------------- |
| [Installation](Installation.md)                     | Lokal, Windows, Docker                                                |
| [Hosting](Hosting.md)                               | Server, Caddy, nginx, Cloudflare                                      |
| [Sicherheit und Backups](Sicherheit-und-Backups.md) | Absicherung, tägliche Sicherung, Wiederherstellen, Umgebungsvariablen |
| [Fehlersuche](Fehlersuche.md)                       | Häufige Probleme                                                      |

## Entwickeln

| Seite                           | Inhalt                                     |
| ------------------------------- | ------------------------------------------ |
| [Architektur](Architektur.md)   | Aufbau, Datenfluss, Persistenz             |
| [Protokoll](Protokoll.md)       | WebSocket-Nachrichten                      |
| [Sichtbarkeit](Sichtbarkeit.md) | Geheimnisse der Spielleitung, Filterregeln |
| [Entwicklung](Entwicklung.md)   | Befehle, Tests, CI, Konventionen           |

Aktuelle Version: **1.3.0**, siehe [Änderungsliste](https://github.com/Rn11/VTT-demo/blob/main/CHANGELOG.md).

Lizenz: MIT (`LICENSE`), Kompendium-Inhalte aus dem SRD 5.1 und Regeln aus dem SRD 5.2.1 unter CC BY 4.0, Drittpakete in `NOTICE`.

Gliederung der Wiki-Seiten: Markdown unter `docs/wiki/`. Stand: siehe `git log`; neue Funktionen
werden hier ergänzt, sobald sie auf `main` sind.
