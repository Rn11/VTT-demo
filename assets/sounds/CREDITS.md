# Sounds – Herkunft und Lizenz

Das Repository ist öffentlich. Hier steht jede mitgelieferte Audiodatei mit Quelle und Lizenz.
Erlaubt sind nur **CC0 / Public Domain** oder eigene Aufnahmen, die unter CC0 freigegeben werden.
Nicht erlaubt: CC-BY-NC, „royalty-free, keine Weitergabe“ (z. B. Rohdateien aus Sonniss-GDC-Paketen),
alles ohne klare Lizenz.

## Aktueller Stand

Keine Audiodateien. Alle Soundeffekte (Würfel, Krit/Patzer, Zug, Ping, Treffer/Heilung, Nebel, Klicks)
werden zur Laufzeit per Web-Audio-API erzeugt: `apps/client/src/lib/sfxSynth.ts`.
Sie stehen unter der Lizenz des Projekts.

## Neue Datei hinzufügen

| Datei | Quelle (URL) | Urheber | Lizenz | Bearbeitung |
| ----- | ------------ | ------- | ------ | ----------- |
|       |              |         |        |             |

Format: `.ogg` (Opus/Vorbis) oder `.webm`, mono, ≤ 50 KB pro Effekt, erst bei Bedarf laden.
Gute CC0-Quellen: kenney.nl (Audio-Pakete), opengameart.org (Filter „CC0“), freesound.org (Filter „Creative Commons 0“).
