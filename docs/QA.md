# QA-Liste

Laufende Liste aus Testdurchläufen (SL + 2 Spieler, headless, Desktop 1400×900 und Tablet 820×1180).
Status: ✅ behoben · 🔧 in Arbeit · 📝 offen · 💡 Idee

## 2026-12-02

| #   | Bereich         | Fund                                                                                                                           | Status |
| --- | --------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------ |
| 1   | Seitenleiste    | SL hat 9 Reiter in einer Zeile → Beschriftungen abgeschnitten („Proto…“, „Hand…“, „Chara…“, „Tabell…“). Jetzt Raster (5 + 4).  | ✅     |
| 2   | Kartenwerkzeuge | Häkchen „Nebel“ (und andere Werkzeug-Häkchen) standen über statt neben der Beschriftung (globale `label`-Spalte schlug durch). | ✅     |
| 3   | Spieler         | Gleiche Namen möglich (z. B. dreimal „Alex“) → in Flüstern, „Gehört“ und Figur zuweisen nicht unterscheidbar.                  | 📝     |
| 4   | Start           | Spieler, der `/` öffnet, sieht nur die SL-Anmeldung, kein Weg zurück an seinen Tisch.                                          | 📝     |
