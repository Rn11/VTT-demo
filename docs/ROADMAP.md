# Fahrplan

Stand: 2026-12-25, Version 1.5 (Phasen 1–14 umgesetzt, Phase 15 geplant). Max hat alle vier großen Punkte freigegeben (Hosting, Nebel, Initiative + Lineal, Zeichnen)
und weitere Features nach Ermessen. three.js erlaubt für Effekte/Animationen, aber sparsam. Reihenfolge = Umsetzung, je Block ein PR.

Legende: **[F]** von Max freigegeben · **[+]** eigene Ergänzung

## Phase 1: Online spielen

1. **[F] Hosting mit HTTPS:** Caddy als Reverse Proxy mit automatischem Let's-Encrypt-Zertifikat in `docker-compose`,
   `.env` für Domain, Anleitung für VPS und Heimserver.
2. **[+] Absicherung fürs Internet:** Rate-Limit für Login/Beitritt/Uploads, Sicherheits-Header (CSP, HSTS,
   frame-ancestors), Sperre nach Fehlversuchen, Healthcheck-Endpoint.
3. **[+] Automatische Sicherung:** tägliche SQLite-Sicherung (`VACUUM INTO`) mit Aufbewahrung (7 täglich, 4 wöchentlich),
   Wiederherstellen per Anleitung.
4. **[+] Verbindungsanzeige:** Hinweis bei Verbindungsabbruch, automatisches Neuverbinden, „wer ist online“ in der Spielerliste.

## Phase 2: Karte

5. **[F] Nebel des Krieges:** SL deckt Bereiche auf/zu (Rechteck, Polygon, Pinsel), „alles aufdecken/zudecken“,
   SL sieht Nebel halbtransparent. Server filtert verdeckte Figuren auch unter Nebel.
6. **[F] Messwerkzeug:** Lineal in Feldern und Metern/Fuß (pro Szene einstellbar), Distanzanzeige beim Ziehen einer Figur,
   optional für alle sichtbar.
7. **[F] Zeichnen und Markieren:** Freihand, Linie, Kreis, Rechteck, Text; Farbe/Stärke; eigene Zeichnungen löschen,
   SL löscht alle; SL-only-Ebene.
8. **[+] Ping:** Doppelklick/Alt-Klick erzeugt kurzes Signal für alle, SL kann alle Ansichten dorthin ziehen.
9. **[+] Figuren-Extras:** Lebenspunkte-Balken (optional mit Bogen verknüpft), Zustandsmarker (z. B. vergiftet,
   bewusstlos, liegend), Figur sperren, Hex-Raster als Alternative.

## Phase 3: Kampf und Regeln

10. **[F] Initiative-Leiste:** Reihenfolge, Würfeln aus dem Bogen oder manuell, aktueller Zug hervorgehoben,
    Runden-Zähler, verdeckte Gegner, Zug weitergeben.
11. **[+] Effekte mit Dauer:** Zustände mit Rundenzahl, laufen automatisch ab.
12. **[+] Würfel-Komfort:** Vorteil/Nachteil-Knöpfe, gespeicherte Schnellwürfe pro Charakter, Würfe erneut würfeln aus dem Protokoll.
13. **[+] 3D-Würfel (three.js, dezent):** kurze Würfelanimation beim Wurf, Ergebnis kommt weiter vom Server,
    pro Spieler abschaltbar, nur nachgeladen wenn an. Sonst bleibt alles 2D in PixiJS.
14. **[+] Zufallstabellen:** SL legt Tabellen an (z. B. Begegnungen), würfelt offen oder verdeckt.

## Phase 4: Komfort

15. **[+] Bedienung auf Tablet/Handy:** Touch-Zoom, Ziehen, größere Bedienelemente.
16. **[+] Englische Oberfläche** (Sprache umschaltbar, `i18n/en.ts`).
17. **[+] Musik-Playlisten** und mehrere Hintergrund-Spuren gleichzeitig (Ambiente + Musik).
18. **[+] Bild-Bibliothek:** hochgeladene Karten/Figuren über Abenteuer hinweg wiederverwenden.

## Phase 5: Am Tisch (eigene Vorschläge, autonom umgesetzt)

19. ✓ **[+] Vollständig Englisch:** Server-Fehler mit Code (`packages/shared/src/errors.ts`), Bogenfelder,
    Systemmeldungen im Protokoll übersetzbar. (#19, #21)
20. ✓ **[+] Flüstern:** private Nachricht an einen Spieler oder die Spielleitung; SL sieht alles Geflüsterte. (#21)
21. ✓ **[+] Fortschrittsuhren:** Segment-Uhren/Countdowns (2–12 Felder) für alle sichtbar oder nur SL,
    SL füllt Segmente, optional Spieler. (#22)
22. ✓ **[+] Tastaturkürzel + a11y-Durchgang:** Kürzel für Reiter (`1`–`9`), Chat (`/`), Hilfe-Dialog (`?`),
    Reiterleiste nach WAI-ARIA, Dialoge mit Fokusführung. (#26)
23. ✓ **[+] Protokoll exportieren:** Sitzungsprotokoll als Markdown herunterladen (nur Sichtbares des Betrachters). (#32)
24. ✓ **[+] Kartenstapel:** Spielkarten (52/54) oder eigene Karten; Server mischt, Spieler sehen nur Anzahlen;
    offen oder verdeckt ziehen, SL gibt Ziehen frei.
25. ✓ **[+] Nebel im Kartenbild:** Spieler bekommen das Kartenbild mit eingebranntem Nebel (sharp), verdeckte
    Bereiche lassen sich nicht über die Bilddatei ansehen. (#24)
26. ✓ **[+] Lebenspunkte mit Bogen verknüpft:** SL verknüpft Figur und Charakterbogen, LP fließen in beide Richtungen. (#30)
27. ✓ **[+] Nebel-Pinsel:** Aufdecken/Zudecken mit Pinsel (1–8 Felder breit), exakt gleich in Bild, Textur und
    Figuren-Sichtbarkeit. (#33)
28. ✓ **[+] Chat-Befehle:** `/w Name Text` flüstern, `/r 2W6+3` würfeln, `/gm` an die SL – schneller ohne Maus. (#40)
29. ✓ **[+] Gemeinsames Tagebuch:** Notizen, die alle Spieler gemeinsam bearbeiten (SL liest mit), z. B. Questlog. (#40)
30. ✓ **[+] Wände:** SL zeichnet Wände, das Licht der Figuren endet daran (Schatten bei Dunkelheit). (#50)
31. ✓ **[+] Türen:** SL setzt Türen in Wände, alle öffnen/schließen per Griff; geschlossene halten Licht auf. (#51)
32. ✓ **[+] Sichtlinien:** Spieler sehen im Dunkeln nur, was ihre eigenen Figuren sehen (Wände und geschlossene Türen verdecken).

33. ✓ **[+] Karten-Baukasten + Beispielkarten:** Karten aus Kacheln malen (Räume, Türen, Objekte), 9 Vorlagen
    (Gewölbe, Höhle, Taverne, Wald, Dorf, Krypta, Lager, Küste, Turm), Wände/Türen fürs Sichtsystem automatisch.
34. ✓ **[+] Baukasten verfeinert:** weiche, natürliche Ränder für Wald/Wasser/Höhle/Fels/Gras/Sand/Erde, 13 neue
    Objekte (Brücke, Boot, Zelt, Baumstamm, Stumpf, Pilze, Schilf, Geröll, Sarg, Thron, Kessel, Spinnennetz, Kristalle).
35. ✓ **[+] Kompendium:** Monster, Gegenstände, Zauber aus dem SRD 5.1 (CC BY 4.0) plus eigene Einträge; Monster per
    Ziehen auf die Karte (Bogen + Figur + Porträt), Gegenstände/Zauber in Bögen.
36. ✓ **[+] Kompendium erweitert:** englische SRD-Texte, eigene Einträge für CoC/Delta Green/Shadowdark mit
    Systemfilter und Bögen im jeweiligen Format, 6 neue Porträts (Tier, Drache, Schleim, Wiedergänger, Grauen, Agent).
37. ✓ **[+] Schaden und Heilung:** SL wählt mehrere Figuren (Umschalt+Klick), wendet Betrag oder Wurfsumme aus dem
    Protokoll als Schaden, halben Schaden oder Heilung an; endet bei 0 bzw. Maximum, Bögen ziehen mit.
38. ✓ **[+] Angriffe mit Ziel:** Ziel anklicken, Angriffs-Schnellwurf (Bogen oder Monster-Zug-Box) prüft der Server
    gegen die RK des verknüpften Bogens (nat. 20 = Krit, nat. 1 = daneben); bei Treffer würfelt er den Schaden
    (Krit: doppelte Würfel), SL wendet ihn per Klick an. RK bleibt SL-Wissen. Spieler ändern LP eigener Figuren selbst.
39. ✓ **[+] Waffenangriffe und temporäre LP:** Waffen im Inventar (D&D 5e, Shadowdark) liefern Angriff (W20,
    Attribut und Übung) und Schaden (Würfel und Attribut) als ⚔-Paar; Kompendium-Waffen bringen ihre Art mit
    (Nah/Fern/Finesse). Temporäre LP an Figur und Bogen (synchron), Schaden zieht sie zuerst ab, blauer Zusatzbogen.
40. ✓ **[+] Zauber mit Rettungswurf:** Kegel/Explosion wählt die Figuren in der Fläche; Wirken (Bogen, Schnellwurf,
    Monster-Zug-Box) würfelt den Schaden einmal, jedes Ziel würfelt Rettung (Spieler eigene, SL per „NSC würfeln“)
    gegen den SG; voller/halber Schaden je Ziel per Klick. SG aus Feld „Zauber-SG“ oder 8 + Übung + Modifikator.
41. ✓ **[+] Zustände aus Zaubern:** „Rettung oder Zustand“ (z. B. Person festhalten, Blindheit, Verstricken) setzt bei
    Misserfolg den Zustand an Figur und Bogen; im Kampf als Effekt mit Rundendauer. Am Zugende würfelt der Server
    die Rettung neu (Erfolg beendet), Ablauf, Entfernen oder Kampfende nimmt den Zustand ab. Kompendium liest Zustand, Dauer und
    Wiederholung aus dem Text; im Bogen einstellbar. Neuer Zustand „gelähmt“.
42. ✓ **[+] Angriffe mit Zusatzwirkung:** Treffer löst Rettungswurf der getroffenen Ziele aus (eigene Protokollzeile),
    NSC würfelt der Server bei SL-Angriffen sofort, Spieler selbst; Misserfolg setzt Zustand mit Dauer bzw. Zusatzschaden (halb bei Erfolg).
    Kompendium-Monster ausgezeichnet (Ghul lähmt, Wolf wirft um, Riesenspinne Gift), im Bogen je Waffe/Schnellwurf einstellbar (✦).
43. ✓ **[+] Dunkelheit dicht:** Spieler bekommen fremde Figuren in tiefer Dunkelheit nur, wenn ihre Figuren sie sehen
    (Licht, Dunkelsicht, Sichtlinie; Lichtquellen in Sichtlinie auch von weitem). Wände (nur bekannte Teilstücke)/Türen nur am Sichtbereich, unter aufgedecktem
    Nebel oder ertastet (3 Felder um eigene Figuren) – der Grundriss (z. B. Baukasten-Karten) bleibt geheim.
44. ✓ **[+] Kampf am Spieltisch:** Initiative-Leiste und Protokoll zeigen Spielern nur Gegner, die sie sehen (Dunkelheit,
    Nebel; Leiste zieht beim Auftauchen nach). „Ausgewählte hinzufügen“ für den Kampf; volle Namen beim Überfahren/Auswählen. (#97, #98)
45. ✓ **Lizenz MIT** + einsatzbereites Hosting (Sicherung/Wiederherstellung). (#96)
46. ✓ **[+] Gefallene NSC überspringen:** „Nächster Zug“ überspringt NSC-Figuren auf 0 LP (Spielerfiguren nicht). (#99)
47. ✓ **[+] Mehrere Ziele für Spieler:** Umschalt+Klick wählt mehrere Angriffs-/Zauberziele; Server lehnt unsichtbare
    Ziele ab (Nebel, Dunkelheit, verborgen).
48. ✓ **[+] Kompendium nach System des Abenteuers:** Einträge des häufigsten Systems der
    Spielerbögen stehen in der Liste oben (nichts ausgeblendet).
49. ✓ **[+] Kreaturen-Editor für alle Systeme:** eigene Monster für D&D 5e, CoC, Delta Green, Shadowdark und Mörk Borg
    (nur eigene Einträge): Werte im Bogenformat, Angriffe als ⚔-Paare, ✦ Zusatzwirkung (D&D), Porträt-Bildauswahl,
    Größe, Live-Vorschau; Systemwechsel behält Angriffe.
50. ✓ **[+] Kompendium per Ziehen verteilen:** Gegenstände/Zauber am Griff ⠿ auf eine Figur (→ verknüpfter Bogen)
    oder einen Bogen in der Ablageleiste ziehen; Monster (SL) auf die Karte. Maus, Stift und Finger (Tablet).
    Spieler nur in eigene Bögen, Server prüft (`compendium.give`).
51. ✓ **[+] Bogen-Angriffe direkt im Kampf:** Waffen, Zauber (🛡, SG vom Bogen) und Inventarwürfe erscheinen ohne
    Nachtragen als Knöpfe in Monster-Zug-Box, Protokoll und Kampf-Reiter („Würfe von …“ für die Figur am Zug).
52. ✓ **[+] Verbrauch beim Würfeln und Rast:** Wirken kostet einen Zauberplatz (D&D 5e: Plätze je Grad im Bogen,
    niedrigster freier oder per Auswahl höher), Ladungen/Nutzungen −1, Tränke & Co. Anzahl −1, Fernkampfwaffen
    Munition aus dem Inventar (Pfeile, Bolzen …). Leer = Knopf gesperrt, Server lehnt ab. Kurze/lange Rast füllt auf
    (lang: alle Nutzungen, Plätze, in D&D/Shadowdark TP), Protokoll meldet sie.
53. ✓ **[+] Zauber skalieren:** Feld „+/Grad“ (Kompendium-Zauber bringen es mit, z. B. Feuerball +1W6): höherer
    Zauberplatz addiert die Würfel je Grad über dem Zaubergrad (Feuerball Grad 5 = 10W6), Zaubertricks je
    Charakterstufe 5/11/17 (Stufe aus „Klasse & Stufe“, Mehrklassen addiert). Gilt für Bogen, Schnellwürfe, Kampf.
54. ✓ **[+] Konzentration (D&D 5e):** Konzentrationszauber (◎, Kompendium geflaggt) machen den Wirkenden
    „konzentriert“; ein neuer beendet den alten samt seiner Zustände/Kampfeffekte. Schaden → Server würfelt
    KO-Rettung gegen SG max(10, Schaden/2), Misslingen oder 0 LP beendet die Konzentration.
55. ✓ **[+] Vorteil/Nachteil aus Zuständen (D&D 5e):** Server liest Zustände von Angreifer und (einzigem) Ziel
    (vergiftet, blind, liegend, unsichtbar, gelähmt …), baut den W20 um, Gründe im Protokoll; heben sich auf.
    Treffer direkt daneben gegen gelähmt/bewusstlos = kritisch.
56. ✓ **[+] Todesrettungswürfe (D&D 5e):** Spielercharakter bei 0 TP bewusstlos, Knopf ☠ im Protokoll/Kampf-Reiter,
    Server würfelt (10+, nat. 1 doppelt, nat. 20 = 1 TP), 3 Erfolge stabil, 3 Misserfolge tot, Schaden bei 0 TP =
    Misserfolg, Heilung setzt zurück.
57. ✓ **[+] Schadensarten und Resistenzen (D&D 5e):** Waffen, Zauber, Monsterangriffe und Zusatzschaden tragen
    eine Schadensart (aus dem Kompendium gelesen, im Bogen/Schnellwurf wählbar). Bogenfelder Resistenzen,
    Immunitäten, Verwundbarkeiten (SRD-Monster bringen sie mit); beim Anwenden rechnet der Server je Ziel halb/0/doppelt
    (vor temp. TP, Konzentration/Todesrettung mit echtem Schaden). Protokoll zeigt Art und (SL) 🛡 resistent → Betrag.
58. ✓ **[+] Nah-, Fernkampf und Deckung (D&D 5e):** Angriffe tragen Reichweiten (Monstertext, Waffen-Kurzinfo,
    Zauberangriffe als W20-Paar, Feld im Schnellwurf). Server misst den Abstand: Nah-/Fernkampf, lange Reichweite =
    Nachteil, darüber abgelehnt; Fernkampf mit Feind daneben = Nachteil; liegendes Ziel nach Kampfart. Deckung aus
    Wänden (halb +2, drei Viertel +5, voll gesperrt) oder von Hand (🧱).
59. ✓ **[+] Bewegung im Kampf (D&D 5e):** Server zählt die Strecke der Figur am Zug (Bewegungsrate aus Bogen/Monster),
    👣 Restbewegung in Initiative-Leiste und Kampf-Reiter, 🏃 Spurt doppelt, liegend halb, gepackt/festgesetzt 0,
    Reset bei Zugwechsel; Spieler gestoppt, SL darf überschreiten. Neuer Zustand „gepackt“. Verlässt die Figur die
    Nahkampfreichweite eines Feindes: Hinweis „Gelegenheitsangriff möglich“ mit Knopf (NSC-Angriffe nur für die SL).
60. ✓ **[+] Aktionen pro Zug (D&D 5e):** Aktion, Bonusaktion, Reaktion je Figur als drei Punkte in Leiste und
    Kampf-Reiter. Angriffe verbrauchen die Aktion (Mehrfachangriff/Zusätzlicher Angriff = mehrere Würfe), Zauber
    nach Wirkzeit, Spurt die Aktion, Gelegenheitsangriff die Reaktion (neu zu Beginn des eigenen Zugs). Spieler
    gesperrt, SL darf drüber; Punkte per Klick setzen.
61. ✓ **[+] Standardaktionen (D&D 5e):** Knöpfe an der Figur am Zug: ↩ Rückzug (keine Gelegenheitsangriffe bis
    Zugende), 🛡 Ausweichen (Angriffe dagegen mit Nachteil, GE-Rettung mit Vorteil bis zum nächsten Zug), 🤝 Helfen
    (nächster Angriff eines Verbündeten aufs ausgewählte Ziel mit Vorteil), 🫥 Verstecken (Heimlichkeitswurf, Zustand
    „versteckt“ = Vorteil, Angriff beendet ihn), ⏳ Bereithalten (Auslöser im Protokoll). Verbrauchen die Aktion;
    Raffinierte Aktion (Schurke) erlaubt Rückzug/Verstecken als Bonusaktion. Wirkungen als Symbole in Leiste/Reiter.
62. ✓ **[+] Bereithalten und Verstecken automatisch (D&D 5e):** Bereithalten merkt sich einen Angriff/Zauber aus den
    Schnellwürfen; Knopf „⏳ Auslösen“ würfelt ihn per Reaktion gegen die ausgewählten Ziele. Zauber verbrauchen den
    Platz sofort und halten ihn per Konzentration (bricht sie, ist er weg; nicht ausgelöst: verfällt zum eigenen Zug).
    Verstecken würfelt Heimlichkeit gegen die passive Wahrnehmung sichtbarer Feinde im Kampf (Wände/Türen schützen);
    Spieler sehen nur „versteckt“/„bemerkt“, Werte der Feinde nur die SL. Bereithalten eines NSC bleibt SL-Wissen.
63. ✓ **[+] Reaktionszauber (D&D 5e):** 🛡 Schild wird dem getroffenen Ziel angeboten, wenn +5 RK den Treffer abwenden;
    Annehmen bewertet den Treffer neu, +5 RK bis zum eigenen Zug. ✋ Gegenzauber wird Gegnern in 18 m angeboten, die den
    Wirker sehen; Platz ≥ Grad gelingt sofort, sonst Probe gegen SG 10 + Grad. Kostet Reaktion + Platz; Angebote nur an
    den Besitzer, Zaubergrad bleibt SL-Wissen.
64. ✓ **[+] Licht und Dunkelheit in den Regeln (D&D 5e):** Server wertet Lichtstufen (hell/dämmrig/dunkel) je Feld aus
    (Szenen-Dunkelheit + Figurenlicht, Wände halten Licht auf) samt Dunkelsicht (Bogenfeld „Dunkelsicht (m)“, Monster
    aus dem Kompendium automatisch). Verstecken misslingt, wenn ein Feind klar sieht; dämmrig = passive Wahrnehmung −5.
    Angriff auf ungesehenes Ziel = Nachteil, ungesehener Angreifer = Vorteil. Fremde Dunkelsicht bleibt SL-Wissen.
65. ✓ **[+] Blindsicht, Erschütterungssinn, Wahre Sicht (D&D 5e):** Bogenfelder + Figurenmenü, Monster aus dem Kompendium
    automatisch. Blindsicht/Erschütterungssinn ignorieren Dunkelheit, blind, unsichtbar; Wahre Sicht sieht Unsichtbares und
    im Dunkeln. Hebt Vorteil/Nachteil aus „blind“/„unsichtbar“ auf, gilt beim Verstecken. Unsichtbare SL-Figuren erreichen
    Spieler nur, wenn eine eigene Figur sie wahrnimmt; Blindsicht/Wahre Sicht zeigen im Dunkeln ihren Umkreis.
66. ✓ **[+] Magische Dunkelheit und Fliegen (D&D 5e):** Werkzeug „Magische Dunkelheit“ (Zeichnen; Klick = Zauber
    „Dunkelheit“, 4,5 m) für SL und Spieler, hängt an der Konzentration des Sprechers und endet mit ihr. Darin kein Licht,
    Dunkelsicht hilft nicht (auch nicht hindurch); Blindsicht, Erschütterungssinn, Wahre Sicht schon. Figuren darin erreichen
    Spieler nur bei Wahrnehmung. Zustand „fliegend“: Erschütterungssinn spürt sie nicht, Flugbewegung (Bogenfeld
    „Fliegen (m)“, Kompendium) zählt im Kampf; liegend im Flug zeigt einen Sturz-Hinweis. Zauber „Dunkelheit“ im Kompendium.
67. ✓ **[+] Begegnungen vorbereiten:** SL stellt je Szene Begegnungen aus dem Kompendium zusammen (Gruppen mit Anzahl,
    Aufstellung Haufen/Reihe/Kreis, Position per Kartenklick, verdeckt). Schwierigkeit nach D&D-5e-EP-Budget gegen die
    Spielergruppe (andere Systeme ohne). „Starten“ setzt Figuren, würfelt Initiative und beginnt den Kampf (oder stößt
    dazu). Nur SL sieht Begegnungen; Export/Import inklusive.
68. ✓ **[+] EP und Beute nach dem Kampf:** „Kampf beenden“ öffnet für die SL den Dialog „Belohnung verteilen“ (auch
    jederzeit per Knopf). EP-Vorschlag aus den Monstern (D&D 5e), EP und Münzen gleichmäßig auf gewählte
    Spielercharaktere, Beute einzeln an Bögen (gleichnamige stocken auf). Neue Bogenfelder EP (D&D, Shadowdark) und
    Gold (D&D); ohne Münzfeld landen Münzen im Inventar. Protokoll meldet Belohnung und möglichen Stufenaufstieg.
69. ✓ **[+] Geführter Stufenaufstieg:** Knopf im Bogen (D&D 5e, Shadowdark), leuchtet bei genug EP. D&D 5e nach SRD:
    Klasse/Mehrfachklasse, TP per Serverwurf, Durchschnitt oder festem Wert, Übungsbonus samt geübter Würfe,
    Zauberplätze (Voll/Halb/Pakt/Mehrfach), Trefferwürfel, neue Klassenmerkmale. Shadowdark: Stufe + TP.
70. ✓ **[+] Unterklassen und Attributswerterhöhungen beim Aufstieg:** SRD-Unterklasse (mit Merkmalen je Stufe),
    eigene oder später; ASI +2 / +1+1 (max. 20) mit Nachführen von Rettungswürfen, Fertigkeiten, Zauber-SG und
    rückwirkenden KO-TP, oder Talent als Freitext.
71. ✓ **[+] Geführte Charaktererstellung (D&D 5e):** Assistent Volk → Klasse → Hintergrund → Attribute (Standardreihe,
    Punktekauf, 4W6 auf dem Server) → Fertigkeiten (Expertise) → Startpaket → Zauber → fertiger Bogen Stufe 1 mit
    angelegter Rüstung, RK, Zauberplätzen und Klassenfähigkeiten. Server prüft die Wahl (`character.build`).
72. ✓ **[+] Monster-Spezialfähigkeiten (D&D 5e):** Mehrfachangriff als ein Knopf, Aufladung (W6 zu Zugbeginn, nur SL),
    Flächenangriffe schalten ohne Ziele auf Kegel/Explosion, legendäre Aktionen (Vorrat, nur fremde Züge, frisch zu
    Zugbeginn) und legendäre Resistenz (automatisch). SRD: Ausgewachsener Roter Drache.
73. ✓ **[+] Packen und Stoßen (D&D 5e):** 🤼 Packen, ⤵ Umstoßen, ⇥ Wegstoßen ersetzen je einen Angriff
    (vergleichende Probe Athletik gegen Athletik/Akrobatik auf dem Server, höchstens eine Größe größer). Gepackte
    ziehen mit, Bewegung halb; ✋ Loslassen, 🔓 Befreien (Aktion), Kampfende löst alle Griffe.
74. ✓ **[+] Proben anfordern:** SL fordert per 🎯 eine Probe (jedes Würfelfeld des Bogens, alle Systeme) von
    mehreren Charakteren an, optional mit SG, geheimem SG, verdeckt (Spieler sehen nur „gewürfelt“) oder als
    Gruppenprobe (Hälfte reicht). Spieler würfeln im Protokoll (▲/▼ Vorteil/Nachteil), Server rechnet vom Bogen;
    Prozentwürfe gegen den Wert. NSC-Bögen nur für die SL.
75. ✓ **[+] Stabilitätswürfe (Call of Cthulhu, Delta Green):** Probe „Stabilität“ mit Verlust Erfolg/Misserfolg
    (z. B. 0/1W6); Server würfelt den Verlust, zieht ihn vom Bogen ab. CoC: Patzer = höchster Verlust, ab 5 Hinweis auf
    vorübergehenden Wahnsinn. Delta Green: Bruchpunkt erreicht → neuer Bruchpunkt = STA − WIL. 0 STA = wahnsinnig.
76. ✓ **[+] Spielzeit:** Uhr der Spielwelt je Abenteuer (Tag + Uhrzeit in der Kopfleiste, Symbol je Tageszeit). SL stellt vor
    (+10 Min. … +1 Tag) oder setzt sie, blendet sie für Spieler ein. Gruppenrast 1 bzw. 8 Std., Kampfende Runden × 6 s.
    Vorstellen lässt Zauber und Beschwörungen mit Dauer ablaufen (Konzentration endet). Export/Import inklusive.
77. ✓ **[+] Aufladen bei Morgendämmerung (D&D 5e):** Gegenstände mit Ladungen und Tagesangabe („Erhält täglich 1W6+1
    Ladungen zurück“, „1×/Tag“) laden auf, wenn die Spielzeit 06:00 überschreitet (Server würfelt, je Morgen ein Wurf).
    Lange Rast füllt sie nicht mehr. 🌅 im Bogen, Protokoll nur Besitzer + SL.

78. ✓ **[+] Neue Zauber beim Stufenaufstieg (D&D 5e):** Aufstiegsdialog bietet Zaubertricks und bekannte Zauber nach
    SRD-Tabellen (Magier +2 ins Zauberbuch) aus der Klassenliste bis zum höchsten Platzgrad an; Server prüft Anzahl,
    Liste und Grad, Zauber landen im Bogen. Vorbereitende Klassen sehen die Anzahl vorbereitbarer Zauber.
79. ✓ **[+] Zauber vorbereiten (D&D 5e):** Kleriker, Druide, Paladin, Magier markieren nach langer Rast vorbereitete
    Zauber; nur diese erscheinen als Schnellwurf und lassen sich wirken, Grenze = Modifikator + Stufe. SL jederzeit.
80. ✓ **[+] Shadowdark-Charaktererstellung:** Assistent mit Attributswurf 3W6 der Reihe nach, Abstammung, Klasse,
    Talentwurf (eigene Tabellen), Startausrüstung; Server würfelt TP, Talente und Gold beim Anlegen.
81. ✓ **[+] Zauber tauschen beim Aufstieg:** Bekannte Zauber (Barde, Hexenmeister, Zauberer, Waldläufer) je Stufe einen
    alten gegen einen neuen tauschen. Dazu Domänen-/Eidzauber (Domäne des Lebens, Eid der Hingabe) immer vorbereitet,
    zählen nicht zur Grenze; 12 SRD-Zauber ergänzt.
82. ✓ **[+] Rüstungsregeln automatisch (D&D 5e):** Rüstung mit Heimlichkeits-Nachteil würfelt Heimlichkeit (Bogen,
    angeforderte Probe, Verstecken) mit Nachteil; schwere Rüstung ohne genug Stärke kostet 3 m Bewegung im Kampf
    (Zwerge ausgenommen). 🔮 Magierrüstung aus dem Bogen wirken: Zauberplatz, RK 13 + GE, endet mit Rüstung/langer Rast.
83. ✓ **[+] Rüstung in Shadowdark:** 🛡 Anlegen auch im Shadowdark-Bogen, RK aus Lederrüstung/Kettenhemd/Plattenpanzer,
    Schild und Talent-Bonus (neues Feld „RK-Bonus (Talente)“). Neue Proben Heimlichkeit/Schwimmen würfeln in Rüstung
    automatisch mit Nachteil, Mithril ohne Nachteile. Geführte Erstellung legt Startrüstung an.
84. ✓ **[+] Arkane Haut und Ausrüstungsplätze (Shadowdark):** Schalter „Arkane Haut wirkt“ im Bogen bzw. Knopf am
    Zauber: RK 14 + GE ohne Rüstung, endet beim Anlegen. Inventar zählt Plätze gegen Stärke (min. 10): Rüstung 1–3,
    Schild 1, Pfeile zu 20, Rationen zu 3, Münzen über 100; Überladen-Hinweis.

## Phase 6: Was andere VTTs können (Recherche 2026-12-04)

Abgeglichen mit Owlbear Rodeo 2.x, Foundry VTT v13/v14, Roll20 (Jumpgate), Fantasy Grounds, Alchemy, Shard Tabletop,
TaleSpire. Nur Lücken; Reihenfolge = Priorität (Nutzen am Tisch zuerst). Effekte dezent. In Klammern: Vorbild.

84. ✓ **[+] Universal-VTT-Import (.dd2vtt/.uvtt):** Karte samt Raster, Wänden, Türen und Lichtern aus Dungeondraft,
    Dungeon Alchemist u. a. in eine Szene übernehmen; Sichtsystem sofort fertig. (Foundry, Roll20, Owlbear-Erweiterung)
85. **[+] Erkundeter Nebel:** Was die eigenen Figuren einmal gesehen haben, bleibt für den Spieler gedimmt sichtbar
    (nur Grundriss/Kartenbild, keine Figuren). Speichern je Spieler und Szene, SL setzt zurück. Server brennt es ins
    Kartenbild wie #25. (Foundry Fog Exploration, Owlbear automatische Nebelerkennung)
    Umgesetzt: wirkt bei Dunkelheit > 0 (Licht/Dunkelsicht in Sichtlinie), Viertel-Feld-Zellen, Knopf
    „Erkundetes vergessen“ in den Nebel-Werkzeugen.
86. **[+] Wegpunkte und Bewegungspfad:** Figur mit Wegpunkten ziehen (Leertaste/Klick), Pfad und Kosten in Feldern
    sichtbar, Figur gleitet die Strecke ab, Wände blocken den Pfad für Spieler. Letzte Bewegung zurücknehmen (eigener
    Zug, SL immer). (Foundry v13 Token Ruler, Roll20)
    Umgesetzt: Leertaste/Rechtsklick beim Ziehen, automatisch an Wandecken; Zurücknehmen per Knopf oder Strg+Z
    (bis 10 Schritte, nur im Speicher). Andere sehen die Figur erst nach dem Loslassen (kein Live-Ziehen mehr).
87. ✓ **[+] Regionen mit Wirkung:** SL zeichnet Flächen: schwieriges Gelände (Bewegung doppelt, #59), Falle (Auslöser beim
    Betreten, verdeckt: Probe/Rettung/Schaden), Übergang (Treppe/Teleport zu Punkt oder anderer Szene), Ton-Zone
    (Ambiente nur in Reichweite). Regionen bleiben SL-Wissen. (Foundry Scene Regions)
    Umgesetzt: Rechteck/Polygon, Teleport innerhalb der Szene (Ziel-Region), Ton-Zone lokal je Gerät. Offen: Übergang
    in andere Szene, Fallen mit Zustand.
88. ✓ **[+] Auren und bleibende Flächen:** Ring um eine Figur, der mitwandert (Paladin-Aura, Geistige Wächter), und
    stehenbleibende Zauberflächen (Wolke des Todes, Netz). Wirkung zu Zugbeginn/beim Betreten automatisch
    (Rettung, Schaden, Zustand), endet mit Konzentration/Dauer. (Owlbear Auras, Foundry Templates/Regions)
    Umgesetzt: Kreise aus dem Bogen (Geistige Wächter, Wolke des Todes, Netz, Mondstrahl, Aura des Schutzes; sonst jede
    Fähigkeit mit Rettungswurf), Schaden zieht der Server ab, schwieriges Gelände, verdeckt möglich. Offen: andere
    Formen, Fläche verschieben (Mondstrahl, Wolke), Wirkung am Zugende.
89. ✓ **[+] Kartennotizen (Pins):** Symbol auf der Karte, verknüpft mit Notiz oder Handout; SL-only oder aufgedeckt,
    Klick öffnet den Text. Ideal für Raumbeschreibungen. (Foundry Map Notes, Fantasy Grounds Story-Pins)
    Umgesetzt: Pin mit eigenem Titel/Text und Symbol, verborgen oder aufgedeckt, SL verschiebt per Ziehen,
    Rückgängig, Export/Import. Offen: Verknüpfung mit Handout.
90. ✓ **[+] Rückgängig/Wiederholen (Strg+Z/Strg+Y) für die SL:** Figuren bewegen/löschen/anlegen, Zeichnungen, Nebel,
    Wände/Türen, Regionen; Verlauf je Szene im Server. (Owlbear Rodeo)
    Umgesetzt: Server merkt sich je Abenteuer 50 Schritte (geänderte Zeilen von Szene, Figuren, Zeichnungen), Knöpfe
    in der Werkzeugleiste. Bewusst ohne LP/Zustände (Bogen, Kampf) und ohne beschworene Figuren.
91. ✓ **[+] Gruppenübersicht:** Alle Spielercharaktere auf einen Blick: TP, RK, passive Wahrnehmung, Zustände,
    Zauberplätze, Trefferwürfel; dazu Gruppenkasse und geteiltes Gruppeninventar. Spieler sehen nur, was #44 erlaubt.
    (Roll20 Party Tools, Fantasy Grounds Party Sheet)
    Umgesetzt: Reiter „Gruppe“ mit Karte je Spielercharakter (TP-Balken, RK, PW, Zustände, Erschöpfung, Plätze, TW,
    Münzen), Gruppenkasse (ein-/auszahlen, auch von/zum eigenen Bogen; SL verteilt gleichmäßig) und Gruppeninventar
    (alle pflegen, „1 nehmen“ in den eigenen Bogen), Protokollzeilen, Export/Import. Offen: Kampfbeute (Belohnung) direkt in die Kasse.
92. ✓ **[+] Bild zeigen (Bühne):** SL zeigt ein Handout/Bild bildschirmfüllend allen oder ausgewählten Spielern
    (sanfte Überblendung, Schließen per Klick). Dazu „Ansicht aller auf meinen Ausschnitt“. (Roll20 Show to Players,
    Foundry Show Players, Alchemy)
    Umgesetzt: „Zeigen“ am Handout bzw. „Bild zeigen“ (Bibliothek) an alle/ausgewählte; flüchtig im Serverspeicher,
    Nachzügler bekommen sie nach dem Snapshot; Handout bleibt verdeckt. SL-Hinweis „Für alle schließen“. Knopf
    „Ansicht aller auf meinen Ausschnitt“ (Fokus-Ping mit Zoom).
93. ✓ **[+] Gruppe aufteilen:** SL schickt einzelne Spieler in eine andere Szene (Spielerleiste mit Szene je Spieler);
    Server filtert Szenen-Inhalte pro Spieler. (Roll20 Player Ribbon, Foundry Pull to Scene)
    Umgesetzt: Spalte `players.scene_id` (NULL = mit der Gruppe), Aktion `player.scene` (nur SL), Sichtbarkeit je
    Spieler-Szene (`splitVisibilityContext`). Szene aktivieren holt alle zurück. SL-Aktionen „als Figur“ gelten
    auf deren Szene; Kampfleiste bleibt eine für alle. Protokoll je Szene getrennt
    (Empfängerkreis je Eintrag, `audience.ts`); Gespräch und freie Würfe erreichen alle.
94. ✓ **[+] Szenen-Stimmung:** Szene bringt Musik, Ambiente, Wetter und Lichtstufe mit; Aktivieren blendet Ton und Bild
    weich über. (Alchemy Moods, Foundry Szenen-Playlist)
    Umgesetzt: `scenes.mood` je Spur „weiterlaufen lassen“, Stille oder Titel/Playlist mit Lautstärke (nur SL sieht es),
    „Laufenden Ton übernehmen“, „Jetzt für alle abspielen“. Titel, Wetter, Teilchen und Lichtstufe blenden weich.
    Offen: Ton bleibt bei aufgeteilter Gruppe für alle gleich.
95. ✓ **[+] Makroleiste:** Leiste unten für Schnellwürfe, Chat-Befehle, Zufallstabellen und Proben per Ziehen,
    Tasten Umschalt+1–0, je Spieler gespeichert. (Foundry Hotbar, Roll20 Macro Bar)
    Umgesetzt: zehn Plätze je Person (`macro_bars`, nur für sie selbst sichtbar), belegen per Ziehen oder Dialog, tauschen
    per Ziehen; Makros merken sich nur die Quelle, Werte bleiben aktuell. Tabellen und „Probe anfordern“ nur SL.
    Offen: Vorteil/Nachteil-Wahl gilt nicht für Makros, Leiste wird nicht exportiert.
96. ✓ **[+] Lasso und Gruppenbewegung:** Mehrere Figuren per Rahmen wählen und gemeinsam ziehen (Formation bleibt),
    Figuren kopieren/einfügen (SL). (Owlbear Rodeo, Roll20)
    Umgesetzt: Werkzeug „Figuren auswählen“ oder Umschalt+Ziehen, `token.moveMany` (alle oder keine, ein
    Rückgängig-Schritt), Strg+C/Strg+V am Mauszeiger (`token.paste`): NSC mit eigenem Bogen und neuer Nummer,
    Spielercharaktere nur als Abbild bzw. in neuer Szene verknüpft. Offen: Einfügen per Touch.
97. ✓ **[+] Figuren-Ringe:** Porträt hochladen → Zuschnitt-Dialog → runde Figur mit Rahmenfarbe nach Besitzer/Freund/Feind,
    dezenter Ring-Puls am Zug. (Foundry Dynamic Token Rings, Tokenizer)
    Umgesetzt: Zuschnitt im Browser (auch für vorhandene Bilder, max. 512 px), Feld `stance` je Figur (Ring:
    Besitzer > Haltung > eigene Farbe), Begegnungen setzen „Feind“, Farblinie im Zug-Ring. Offen: Spieler laden
    selbst ein Porträt hoch.
98. ✓ **[+] Höhe und Ebenen:** Figurenhöhe (Fliegen, #66) als Zahl an der Figur, zählt bei Reichweite und Sicht;
    Szenen mit Stockwerken, obere Ebene blendet aus. (Foundry v14 Scene Levels, TaleSpire)
    Umgesetzt: Höhe je Figur (zählt bei Reichweite, Nahkampf, Licht, Sinnen; Steigen kostet im Kampf Bewegung),
    Stockwerke als gestapelte Szenen mit Umschalter, Treppen per Teleport-Region, Spieler folgt seiner Figur. Offen:
    Wände haben keine Höhe (Drüberfliegen), kein Blick von oben auf das Stockwerk darunter für Spieler.
99. ✓ **[+] Rechte feinsteuern + Zuschauer:** SL erlaubt Spielern Zeichnen, Lineal, Ping, Notizen, Würfel einzeln;
    Rolle „Zuschauer“ (nur sehen, z. B. für Stream/Bildschirm am Tisch). (Owlbear Rodeo, Foundry Benutzerrechte)
    Umgesetzt: Schalter im Reiter „Spieler“ (für alle Spieler, `adventures.player_rights`); Zuschauer per Haken beim
    Beitritt oder durch die SL (`players.spectator`), sieht, was die Gruppe zusammen sieht, Knopf „Nur Karte“.
    Offen: Rechte je einzelnem Spieler.
100.  ✓ **[+] Würfelstatistik und Sitzungsrückblick:** Statistik je Spieler (Schnitt, Krits, Patzer); am Sitzungsende
      Zusammenfassung (Kämpfe, Beute, EP, Stufenaufstiege) als Tagebuch-Eintrag. (Roll20, Shard Tabletop)
      Umgesetzt: „Statistik“ im Protokoll (letzte Sitzung/gesamt, W20 und W100, je Betrachter gefiltert), „Sitzung
      zusammenfassen“ im Tagebuch nur aus öffentlichen Einträgen; Sitzung = Protokoll bis zur letzten Pause über 6 Std.
101.  ✓ **[+] Animierte Karten und Figuren:** WebM/animiertes WebP als Karte oder Figur (z. B. Wasser, Feuer), dezent,
      Standbild für Nebel-Einbrennen und schwache Geräte. (Roll20, Foundry)
      Umgesetzt: WebM, MP4, animiertes WebP/GIF (Videos bis 60 MB, ohne Ton), höchstens 20 Bilder/s. Standbild bei
      „Weniger Bewegung“, Grafik „Niedrig“ und für Spieler unter Nebel/tiefer Dunkelheit. WebP/GIF bewegen sich nur
      über HTTPS oder localhost (WebCodecs). Offen: Handouts und Bühne zeigen das Standbild.
102.  ✓ **[+] Terminplanung:** Nächste Sitzung mit Zu-/Absage der Spieler im Abenteuer, Kalenderdatei (.ics) zum
      Herunterladen, kein externer Dienst. (Roll20 Scheduler, Shard Tabletop)
      Umgesetzt: ein Termin je Abenteuer im Reiter „Gruppe“ (Beginn, Dauer, Titel, Hinweis), Zusage/Vielleicht/Absage,
      Markierung am Reiter bei offener Antwort; Verschieben setzt Antworten zurück, .ics entsteht im Browser. Offen:
      Serientermine, Abstimmung über mehrere Vorschläge.

Bewusst nicht übernommen: Marktplatz/Bezahlinhalte, Video-/Sprachchat, 3D-Tisch (TaleSpire), Fremd-Erweiterungen
zur Laufzeit (kein externer Server).

## Phase 7: Zweite Runde Abgleich mit anderen VTTs (Recherche 2026-12-21)

Abgeglichen mit Foundry VTT v14, Roll20 (Änderungen 2026), Owlbear Rodeo 2.4 samt Erweiterungen und D&D Beyond Maps,
dazu die offenen Punkte aus Phase 6. Reihenfolge = Nutzen am Tisch. Je Punkt ein kurzer Thread und eine PR.
In Klammern: Vorbild bzw. Herkunft. Am Ende jeder Zeile die Bereiche (Kürzel siehe „Parallel bauen“).

103. ✓ **[+] Karte am Raster ausrichten:** Rasterversatz (x/y) je Szene; Assistent: ein Feld auf dem Kartenbild aufziehen,
     Größe und Versatz werden berechnet, danach fein nachstellen. Einrasten, Nebel, Messen und Bewegung rechnen mit
     Versatz; Migration mit Versatz 0. (Roll20 Align to Grid, Owlbear Map Alignment) `KA` `SZ`
     Umgesetzt: „Raster ausrichten“ im Reiter „Szene“ (1–10 Felder je Seite umranden, Hex eine Zeile), Nachstellen mit
     −/+, krumme Feldgrößen (69,8). Offen: automatische Rastererkennung.
104. ✓ **[+] Spieleransicht für die SL:** „Ansicht von …“ zeigt der SL Karte, Protokoll und Handouts genau so, wie der Server
     sie für diesen Spieler filtert; nur lesen, deutlicher Rahmen, Ende per Klick. (Roll20 Player View) `SI`
     Umgesetzt: Knopf „Ansicht“ je Spieler im Reiter „Spieler“, auch wenn er nicht da ist; eigene Verbindung mit
     Spieler-Filter (`/ws?…&as=`, nur SL), Kartenbild und Protokoll-Export ebenso (`?as=`).
105. ✓ **[+] Spiel anhalten:** SL hält die Bewegung der Spielerfiguren an (Knopf, `/pause`), alle sehen „Pause“; Würfeln und
     Chat gehen weiter, Server lehnt Züge ab. (Roll20 Pause Movement, Foundry, Owlbear Short Rest!) `SP` `FI`
     Umgesetzt: Knopf in der Kopfzeile der SL, `adventures.paused`; auch Türen, Flughöhe und Wegstoßen ruhen. Charaktere
     platzieren und Beschwören bleibt möglich.
106. ✓ **[+] Weitere Flächenformen:** bleibende Zauberflächen auch als Kegel, Linie und Würfel (Feuerwand, Windwand), Treffer
     je Feld wie bei Kegel/Explosion. (offen aus #88, Foundry Template Regions) `RE` `KA`
     Umgesetzt: Form im Bogen wählbar, Kegel und Linie mit Richtung (ziehen oder zwei Klicks), Linie und Würfel rasten
     ein; Feuerwand, Windwand, Klingenbarriere voreingestellt, Netz ist ein Würfel. Offen: Ringwand, Hitzeseite,
     gedrehte Würfel, Wände als Sichtsperre.
107. ✓ **[+] Szene kopieren:** Szene samt Raster, Wänden, Türen, Regionen, Pins und auf Wunsch NSC duplizieren; dazu ganzes
     Abenteuer als Vorlage kopieren (ohne Spieler und Protokoll). (Foundry, Roll20) `SZ` `EX`
     Umgesetzt: Kopiersymbol in der Szenenliste (NSC mit eigenem Bogen und Begegnungen wahlweise), Knopf „Kopieren“ in
     der Übersicht (Umfang wie Export). Kopie eines Stockwerks steht für sich. Offen: ganzes Gebäude kopieren.
108. ✓ **[+] Geheimtüren, Schlösser, Fenster:** Geheimtür ist für Spieler eine Wand, bis die SL sie aufdeckt (Server schickt sie
     als Wand); verschlossene Tür öffnet nur die SL; Fenster lässt Sicht und Licht durch, Bewegung nicht. (Foundry) `KA` `SI`
     Umgesetzt: Art und Schloss im Tür-Werkzeug (Griff anklicken), Klick deckt auf, zweiter Klick öffnet; Öffnen schließt
     auf. Türen zeigt die Karte jetzt auch in hellen Szenen. Offen: Schlösser knacken per Probe, Fenster öffnen.
109. ✓ **[+] Gruppeninitiative und Überraschung:** gleichartige NSC mit einem Wurf und gemeinsamem Zug, Schalter
     „überrascht“ (D&D 5e: keine Bewegung/Aktion im ersten Zug, Reaktion erst danach), optional Zug-Timer als Anzeige.
     (Fantasy Grounds, Owlbear Ticker!) `KF`
     Umgesetzt: gleicher Name und gleiche Haltung = Gruppe (abschaltbar, Standard aus), SL wählt das handelnde Mitglied;
     Überraschung je Figur, Gruppe oder Seite, endet mit dem ersten Zug; Timer 0:30–5:00 nur als Anzeige.
110. ✓ **[+] Suche und Ordner:** ein Suchfeld (Strg+K) über Szenen, Bögen, Handouts, Notizen, Tabellen und Kompendium, springt
     zum Treffer; Ordner für Handouts und Notizen. Spieler finden nur, was ihr Client ohnehin kennt. (Foundry) `LI`
     Umgesetzt: Strg+K oder Lupe, auch Kartennotizen, Tagebuch und Texte; Suche läuft im Browser. Ordner als Feld
     `folder` (eine Ebene, umbenennen/auflösen), Spieler sehen Ordnernamen nie. Offen: Ordner für Szenen und Bögen.
111. ✓ **[+] Flächen verschieben, Wirkung am Zugende:** Mondstrahl per Aktion versetzen, Wolke des Todes wandert zu Zugbeginn,
     Auslöser „Zugende“ je Fläche wählbar. Nach #106. (offen aus #88) `RE` `KF`
     Umgesetzt: Auslöser und Bewegung (liegt, per Aktion, wandert) samt Weite im Bogen; Mondstrahl 12 Felder, Wolke
     2 Felder vom Wirker weg, Feuerwand am Zugende; SL versetzt jede Fläche frei. Offen: Wände halten Wolken nicht auf.
112. ✓ **[+] Rechte je Spieler:** Schalter aus #99 zusätzlich je Person: wie Gruppe / erlaubt / gesperrt. (offen aus #99,
     Owlbear Rodeo) `SP`
     Umgesetzt: „Eigene Rechte“ auf der Karte des Spielers (`players.rights`), Ausnahme geht vor; andere Spieler sehen sie
     nicht.
113. ✓ **[+] Kontextmenü und Einfügen per Touch:** langes Drücken auf Figur oder Karte öffnet das Menü: Kopieren, Einfügen
     hier, Auswahl erweitern, Ping. (offen aus #96) `KA`
     Umgesetzt: auch per Rechtsklick; Einträge nach Rolle und Recht (Kopieren/Einfügen nur SL), die Auswahl vor dem
     Drücken bleibt erhalten. Offen: Bearbeiten, Verstecken und Löschen im Menü.
114. ✓ **[+] Texte formatieren:** Handouts, Notizen, Pins und Tagebuch zeigen Überschriften, Listen, fett/kursiv, Tabellen
     (Markdown, kein rohes HTML) und SL-Vorlesekästen. (Foundry-Editor) `LI`
     Umgesetzt: eigener kleiner Parser (`lib/markdown.ts`), Knöpfe über dem Textfeld, `>` = Vorlesekasten, auch auf der
     Bühne. Links und Bilder im Text bewusst nicht.
115. ✓ **[+] Beute auf der Karte:** Truhe oder besiegter NSC als Beutehaufen, SL gibt frei, Spieler nehmen in den Bogen; Kampfbeute
     und Münzen wahlweise direkt in die Gruppenkasse. (Owlbear Loot!, offen aus #91) `GR` `FI`
     Umgesetzt: Truhe, Sack oder Besiegter (`scenes.loot`), verborgen/verschlossen/freigegeben; nehmen in den Bogen oder zur
     Gruppe. NSC-Beute kommt aus dem Bogen. Offen: Waffenwerte wandern nicht mit, Beutetabellen, Beute in der Suche.
116. ✓ **[+] Fackeln brennen ab:** Lichtquelle mit Dauer nach Spielzeit, in Shadowdark nach Echtzeit (1 Std., hält bei Pause),
     Restzeit an der Figur, Verbrauch aus dem Inventar, Hinweis kurz vor Ende. Nach #105. (Owlbear Shadow Crawler) `FI`
     Umgesetzt: Fackel, Laterne (Öl) und Kerze (`tokens.burn`), löschen hebt den Rest auf, Licht geht auf neue Szenen mit.
     Echte Zeit läuft nur mit SL und Spieler am Tisch. Offen: Licht-Zauber mit Dauer.
117. ✓ **[+] Würfel für mehr Systeme:** explodierende Würfel (`3W6!`), Erfolge zählen (`6W10>=8`), Wiederwurf (`2W6r1`), Klammern
     samt 3D-Würfel, Statistik und Hilfe im Würfelfeld. (Foundry, Roll20, Dice+) `WÜ`
     Umgesetzt: überall, wo Ausdrücke stehen (Bogen, Makros, Regionen); dazu Malnehmen mit fester Zahl. Offen: bester
     Wurf aus mehreren Gruppen (Savage Worlds).
118. ✓ **[+] Makros und Export vervollständigen:** Makros beachten Vorteil/Nachteil; Export/Import nimmt die Makroleiste der SL und
     laufende Flächen mit (Spielerleisten nicht, Spieler sind nicht Teil der ZIP). (offen aus #88, #95) `MA` `EX`
     Umgesetzt: ▲/▼ an der Makroleiste, dieselbe Wahl wie im Würfelfeld (gilt für einen Wurf). Export, Import und Kopie nehmen
     Flächen und Auren samt Konzentration mit; Flächen von Spielern gehören danach der SL.
119. ✓ **[+] Pins mit Handout:** Pin öffnet ein Handout; aufgedeckter Pin verrät das Handout nur, wenn der Spieler es sehen
     darf. Dazu Pins gesammelt auf-/zudecken. (offen aus #89, Roll20 Map Pins) `KA` `LI`
     Umgesetzt: Handout je Notiz wählbar, Server entfernt die Verknüpfung für Spieler ohne Freigabe; Freigeben direkt aus
     der Notiz; Notiz ohne Text öffnet das Handout sofort. Auf-/Zudecken je Karte, auf Wunsch nur ein Symbol.
120. ✓ **[+] Regionen erweitern:** Übergang zu einer Region in anderer Szene (baut auf den Treppen aus #98 auf), Falle setzt
     Zustand mit Dauer, Falle einmalig oder wiederkehrend. (offen aus #87) `RE`
     Umgesetzt: Ziel in jeder Szene des Abenteuers, Spieler folgt seiner Figur, Ankommende verteilen sich auf freie Felder;
     Zustand samt Runden und Wiederholung am Zugende; wiederkehrend = Betreten und Zugbeginn. Offen: Schaden der Falle
     automatisch abziehen, ganze Gruppe auf einmal mitnehmen.
121. ✓ **[+] Zufallstabellen ausbauen:** Bereiche (`1–3`, `4–6`), Untertabellen, eingebettete Würfel („2W6 Goblins“), Einfügen aus
     Text/CSV, Ergebnis mit Bild. (Roll20, Foundry) `TA` `EX`
     Umgesetzt: gewichtet nach Bereich oder mit eigenem Würfel („2W6“), `[Name]` = Untertabelle, Bild je Eintrag auch auf
     der Ereigniskarte, Einfügen aus Tabellenkalkulation, CSV und nummeriertem Text. Offen: Einträge abhaken (ohne Zurücklegen).
122. ✓ **[+] Klangbrett und Ton je Teilgruppe:** Kacheln für Geräusche mit Lautstärke, Farbe und Taste; bei aufgeteilter Gruppe
     hört jeder den Ton seiner Szene. Nach #94. (Owlbear DJinni, offen aus #94) `AU`
     Umgesetzt: bis zu 40 Kacheln im Reiter „Musik“, Umschalt+Buchstabe; Teilgruppe startet mit der Stimmung ihrer Szene,
     jede Spur eigen oder „wie die Gruppe“. SL hört und steuert die Szene, die sie ansieht. Offen: Kacheln in Schleife,
     Geräusch abbrechen.
123. ✓ **[+] Eigenes Porträt:** Spieler laden für ihren Charakter ein Bild hoch und schneiden es zu; Grenzen für Größe und
     Anzahl, SL kann es entfernen. Mit `security-reviewer`. (offen aus #97) `FI` `BO`
     Umgesetzt: Feld `portrait` am Charakter, ein Bild je Bogen (2 MB, 512 px, ohne Metadaten), gilt auch für verknüpfte
     Figuren ohne eigenes SL-Bild; Besitzer und SL ändern oder entfernen es.
124. ✓ **[+] Gestalt wechseln:** Tiergestalt/Verwandlung tauscht Bild, Größe und Werte gegen einen Kompendium-Eintrag, eigene TP;
     bei 0 TP oder per Knopf zurück mit Restschaden. (Owlbear Changr, Foundry Active Effects v14) `FI` `BO`
     Umgesetzt (D&D 5e): Abschnitt „Gestalt wechseln“ im Bogen. Tiergestalt behält Geist, Übungen und Merkmale (HG nach
     Druidenstufe), Verwandlung ersetzt alles; SL jedes Monster. Offen: Dauer und Ende mit der Konzentration des Wirkers.
125. ✓ **[+] Dezente Zaubereffekte:** kurze Effekte je Schadensart bei Treffer und Fläche (Feuer, Kälte, Blitz, Heilung), im Code
     gezeichnet, unter 1 s, abschaltbar, aus bei „Weniger Bewegung“. (Owlbear Embers, Foundry Sequencer) `KA`
     Umgesetzt: zehn Schadensarten und Heilung auf Figuren (Treffer, Rettungswurf, gestiegene TP), dazu frisch gewirkte
     Flächen und Auren in ihrer Form; Schalter je Gerät. Waffenschaden bewusst ohne Effekt. Offen: Geschoss vom Wirker zum Ziel.
126. ✓ **[+] PDF als Handout:** PDF hochladen, seitenweise zeigen (auch auf der Bühne), Betrachter lokal mitgeliefert und nur bei
     Bedarf geladen. Mit `security-reviewer`. (Owlbear PDF!, Foundry) `LI`
     Umgesetzt: pdf.js lokal, bis 60 MB. Freigegebenes Handout = ganze PDF; auf der Bühne bekommen Spieler nur die gezeigte
     Seite als Bild (zeichnet der Browser der SL). Offen: Textsuche, Seitenbereich je Handout.
127. ✓ **[+] Niedrige Wände und Blick hinab:** Wand mit Höhe, Fliegende sehen und ziehen darüber; durch Öffnungen im Boden sieht
     man das Stockwerk darunter. Nach #98. (offen aus #98, Foundry Wall Height) `KA` `SI`
     Umgesetzt: Höhe je Wand und Tür (leer = bis zur Decke), gilt für Bewegung, Sicht, Licht und Deckung; Region „Öffnung im
     Boden“ zeigt Karte und Figuren darunter, vom Server zugeschnitten. Offen: Hineinfallen, Blick über zwei Stockwerke.
128. ✓ **[+] Kalender der Spielwelt:** eigene Monate, Wochentage und Mondphasen zur Spielzeit, Einträge mit Datum, für Spieler
     freigebbar. (Owlbear Calendar!) `ZT` `EX`
     Umgesetzt: Vorlagen Erde und Fantasy, Schaltjahre, bis zu vier Monde, jährliche Einträge; Vorstellen meldet erreichte
     Einträge. Spieler sehen ihn nur mit eingeblendeter Spielzeit. Offen: Mondlicht und Jahreszeiten auf die Szene wirken lassen.
129. ✓ **[+] Bausteine:** Auswahl aus Figuren, Lichtern, Zeichnungen und Regionen als Vorlage speichern und in jede Szene setzen.
     (Owlbear Prefabs) `KA` `EX`
     Umgesetzt: Rahmen im Reiter „Szene“, eigene Kopie samt Bögen und Licht der Figuren, passt sich der Rastergröße an, geht mit
     Export und Kopie mit. Offen: Wände, Türen, Beute und Kartennotizen im Baustein, Drehen, Übernahme in andere Abenteuer.
130. ✓ **[+] Zweite Spielleitung:** SL lädt eine Mit-SL per Einmal-Link ein; sieht und darf alles im Abenteuer außer Löschen,
     Export und Einladen, jederzeit entziehbar. Mit `security-reviewer`, nach #112. (Roll20 Invite as GM) `SP` `SI`
     Umgesetzt: „Weitere Spielleitung“ im Reiter „Spieler“ (`co_gms`), ohne Konto, Link gilt 7 Tage, höchstens fünf, eigene
     Makroleiste. Auch Umbenennen, Kopieren und Bibliothek bleiben beim Besitzer. Offen: Zugang auf ein zweites Gerät mitnehmen.
131. ✓ **[+] Terminserie und Abstimmung:** wiederkehrender Termin (jede/jede zweite Woche), bis zu fünf Vorschläge zur Abstimmung,
     SL übernimmt den besten. (offen aus #102) `GR`
     Umgesetzt: Serie rückt nach jeder Sitzung von selbst weiter (Ortszeit der SL, auch nach der Zeitumstellung), einzelne
     Termine verschieben oder ausfallen lassen; Stimmen je Vorschlag werden beim Übernehmen zu Antworten. Offen:
     Kalenderdatei enthält nur den nächsten Termin, nicht die ganze Serie.
132. ✓ **[+] Bewegte Handouts:** animierte Bilder und Videos auch im Handout und auf der Bühne. Nach #101. (offen aus #101) `LI`
     Umgesetzt: laufen stumm in Schleife, mit Pause und bei Videos mit Tonspur „Videoton an“ (jeder für sich). „Weniger
     Bewegung“ und Grafik „Niedrig“ starten mit dem Standbild. Offen: Video für alle gleichzeitig starten.

### Parallel bauen

Gleiches Kürzel = gleiche Dateien, nicht gleichzeitig bauen.

- `KA` Karte (`MapView.tsx`, `components/map/`) · `SZ` Szenen (`ScenePanel.tsx`) · `SI` Sichtbarkeit (`visibility.ts`, `sight.ts`,
  `rooms.ts`) · `FI` Figuren (`token.*` in `actions.ts`, `movement.ts`) · `RE` Flächen und Regionen (`areas.ts`, `regions.ts`)
- `KF` Kampf (`combat.ts`, `CombatPanel.tsx`) · `SP` Spieler und Rechte (`rights.ts`, `PlayersPanel.tsx`) · `LI` Handouts, Notizen,
  Tagebuch · `GR` Gruppe (`party.ts`, `rewards.ts`, `schedule.ts`) · `BO` Bogen (`SheetArea.tsx`) · `EX` Export (`exporter.ts`)
- `WÜ` Würfel (`dice.ts`) · `MA` Makros (`macros.ts`) · `TA` Tabellen (`tables.ts`) · `AU` Ton (`audio.ts`) · `ZT` Spielzeit
  (`gametime.ts`)

Vorschlag in Wellen (höchstens fünf Threads, innerhalb einer Welle kein Kürzel doppelt):

1. #103, #104, #105, #109, #110
2. #106, #107, #112, #114, #117
3. #108, #111, #115, #118, #122
4. #113, #116, #120, #121, #126
5. #119, #123, #128, #130, #131
6. #124, #125, #132
7. #127, danach #129

Fast jeder Punkt ergänzt `protocol.ts`, `db.ts` (Migration) und `i18n/de.ts` + `en.ts`: beim Zusammenführen beide Seiten behalten.
Fahrplan: jeder Thread ändert nur seinen eigenen Punkt.

Weiter bewusst nicht: Marktplatz, Sprach-/Videochat, 3D-Tisch, Fremd-Erweiterungen, Bluetooth-Würfel, Import von fremden
Bogen-Diensten (externer Server).

## Phase 8: Dritte Runde Abgleich mit anderen VTTs (Recherche 2026-12-22)

Abgeglichen mit Roll20 (Änderungen bis Dezember 2026), Foundry VTT v14 samt verbreiteter Module, den Owlbear-Rodeo-Erweiterungen
und D&D Beyond Maps, dazu die offenen Reste aus Phase 6 und 7. Reihenfolge = Nutzen am Tisch. Funktion vor Leistung, Effekte
dezent. Je Punkt ein kurzer Thread und eine PR. In Klammern: Vorbild bzw. Herkunft, am Ende die Bereiche (Kürzel).

133. ✓ **[+] Schaden zurücknehmen:** angewendeter Schaden und Heilung im Protokoll mit einem Klick zurück (LP, temporäre LP,
     Zustände, Konzentration, Todesrettung wie vorher); Fallenschaden auf Wunsch automatisch abziehen. (offen aus #90, #120,
     Foundry Chat-Karten) `AN`
     Umgesetzt: jede LP-Änderung steht im Protokoll, „Zurücknehmen“ nimmt nur sie zurück (auch Gestalt und Beschwörungen), späterer
     Schaden bleibt; Haken „Schaden automatisch abziehen“ an der Falle. Offen: von Hand eingetippte LP (Bogen, Figur) stehen nicht im Protokoll.
134. ✓ **[+] Mehr Zauber im Kompendium:** alle 237 SRD-5.1-Zauber der Grade 0–5 (163 neu), mit Wurf, Rettung, Zustand,
     Dauer, deutsch und englisch; vollständige SRD-Klassenlisten, Erstellung, Aufstieg und Tausch bieten sie an, mit
     Suchfeld. Offen: Grade 6–9. (Roll20, D&D Beyond) `KO`
135. ✓ **[+] Objekte auf der Karte:** Bilder unter den Figuren ablegen (Möbel, Wagen, eingestürzte Decke): drehen, skalieren,
     sperren, verborgen oder sichtbar, per Klick zwischen zwei Bildern wechseln. Nach #129. (Owlbear Props, Foundry Tiles,
     Roll20 Karten-Ebene) `KA` `SZ`
     Umgesetzt: Werkzeug „Objekte“ der SL, auch in Bausteinen, Kopien und Export. Offen: Spieler können nicht selbst wechseln,
     Objekte des unteren Stockwerks scheinen nicht durch Öffnungen, Mehrfachauswahl.
136. ✓ **[+] Inspiration und Wiederwurf:** Inspiration (D&D 5e) und Glücksmarke (Shadowdark) am Wurf im Protokoll einsetzen, Server
     würfelt neu und bewertet Angriff, Probe oder Rettung neu; SL vergibt die Marken. Offen: Todesrettungswürfe,
     Konzentration. (Foundry, D&D Beyond) `WÜ`
137. ✓ **[+] Charakter mitnehmen:** einzelnen Bogen samt Porträt als Datei sichern und in ein anderes Abenteuer oder auf einen anderen
     Server laden, dazu Druckansicht. Einlesen erlaubt die SL. Mit `security-reviewer`. (Roll20 Characters) `BO` `EX`
     Umgesetzt: „Als Datei sichern“ (Besitzer und SL) und „Drucken“ im Bogen; die SL lädt die Datei unter „+ Neuer Charakter“
     als NSC und weist den Besitzer zu. Offen: Begleiter gehen nicht mit.
138. ✓ **[+] Mehr Monster im Kompendium:** 303 SRD-5.1-Monster (265 neu): alle bis HG 10 und die häufigsten darüber, mit
     Angriffen, Zusatzwirkungen, Mehrfachangriff, Odem, legendären Aktionen, Sinnen und Abwehr, deutsch und englisch;
     Filter nach Art und HG; Porträts aus den vorhandenen Motiven. (Roll20, Foundry) `KO`
139. ✓ **[+] Feste Lichtquellen:** Licht ohne Figur auf der Karte (Kerze, Wandfackel, Kamin, Mondstrahl): Radius, Farbe, an/aus,
     dezentes Flackern; zählt für Sicht und Lichtregeln. Ersetzt die Lichtfiguren
     des Universal-VTT-Imports, Fackeln aus dem Baukasten leuchten. Nach #129. (Foundry, Roll20 Lighting) `KA` `SI`
     Umgesetzt: Werkzeug „Lichter“ der SL, auch in Bausteinen, Kopien und Export. Offen: Höhe je Licht, Lichtkegel, Spieler
     löschen oder entzünden selbst.
140. ✓ **[+] Was Spieler über Gegner wissen:** statt LP-Zahlen auf Wunsch nur „unverletzt / angeschlagen / schwer verletzt“; SL gibt
     Bild, Name, RK oder Abwehr eines Monsters einzeln frei, bis dahin „Unbekannt“. (D&D Beyond Monster Reveals, Owlbear Token
     Anonymizer, Foundry Health Estimate) `FI` `SI`
     Umgesetzt: „Spieler kennen“ je Figur, auf Gleichnamige übertragbar, Voreinstellung für neue Gegner. Offen: eigener
     Deckname je Figur, SL-Texte im Chat werden nicht geprüft.
141. ✓ **[+] Zug verzögern, Hort und Verstärkung:** Zug nach hinten schieben (einfache Hausregel, SL schaltet frei), Hortaktion bei
     Initiative 20, Begegnung in Wellen (Verstärkung ab Runde X). (Fantasy Grounds, Foundry) `KF`
     Umgesetzt: Verzögern hinter den Nächsten (Schalter der SL), „Hort“ als eigener Platz bei 20 mit Aktionen aus dem Bogen,
     Begegnungsgruppen „ab Runde X“ treffen von selbst ein.
142. ✓ **[+] Als App auf dem Handy:** auf den Startbildschirm legen, Vollbild, Bildschirm bleibt an, Hinweis „Du bist am Zug“ und
     „Probe offen“ mit Ton/Vibration oder Browser-Meldung, solange der Tisch offen ist. Kein Push-Dienst. (Roll20 Companion) `OB`
     Umgesetzt: Manifest und Symbole, Schalter je Gerät im Menü „Mehr“; Hinweise auch bei offenem Rettungswurf. Bildschirm und
     Meldungen brauchen https. Offen: legt das Handy den Tisch schlafen, kommt der Hinweis erst beim Zurückkehren.
143. ✓ **[+] Gegenstände weitergeben:** aus dem eigenen Bogen an einen anderen Charakter oder die Gruppe geben, Empfänger nimmt an;
     Waffen-, Rüstungs- und Zauberwerte wandern mit, auch bei Beute. (offen aus #115, Foundry Item Piles) `GR` `BO`
     Umgesetzt: 🎁 am Gegenstand; an Gruppe und eigene Charaktere sofort, sonst als Angebot. Die SL gibt direkt. Offen: Tausch
     gegen Münzen, Kompendium-Einträge direkt in die Beute.
144. ✓ **[+] Regelhilfe und SL-Schirm:** Zustände, Aktionen, Deckung, SG-Richtwerte je System zum Nachschlagen, in Strg+K auffindbar;
     Tipp auf einen Zustand erklärt ihn. Eigene Texte bzw. SRD. (Owlbear DM Screen) `LI`
     Umgesetzt: „Mehr“ → Regelhilfe bzw. SL-Schirm für alle fünf Systeme, Treffer in Strg+K, Zustände an Bogen, Gruppe, Kampf
     und im Kartenmenü antippbar. Offen: eigene Einträge der SL.
145. ✓ **[+] Verweise in Texten:** `[[Name]]` springt zu Szene, Handout, Bogen, Tabelle oder Kompendium, `[[2W6+3]]` wird zum
     Würfelknopf. Server schickt Ziele nur, wenn der Leser sie sehen darf. (Foundry-Verknüpfungen, D&D Beyond) `LI`
     Umgesetzt: auch Notizen und Tagebuch, `[[Name|Text]]`, Vorschläge beim Tippen; in Handout, Notiz, Kartennotiz, Kalender,
     Tagebuch und Bühne. Offen: Umbenennen zieht Verweise nicht mit, Chat, Regelhilfe und Kartennotizen als Ziel.
146. ✓ **[+] Cthulhu-Regeln:** Bonus- und Strafwürfel (`W100b1`, `W100p1`, am Bogen und bei Proben), forcierter Wurf, Glück
     ausgeben, Steigerungsphase nach der Sitzung (Haken setzt der Erfolg); Delta Green: Steigerung nach Fehlschlag.
     (Foundry CoC7) `WÜ` `BO`
147. ✓ **[+] Zauber enden vollständig:** Verwandlung endet mit Dauer oder Konzentration des Wirkers, der Betroffene bekommt seine Werte
     zurück; Licht-Zauber leuchten und erlöschen nach Dauer. (offen aus #124, #116) `FI` `BO`
     Umgesetzt: Restdauer im Bogen, Wirker wählt die SL; „Leuchten lassen“ für Licht, Tageslicht, Dauerhafte Flamme, Flamme
     erzeugen, Feuerschild. Offen: Spieler verwandeln andere selbst, Tanzende Lichter, Flammenklinge, Tageslicht hebt magische
     Dunkelheit nicht auf.
148. ✓ **[+] Tageslicht:** Außenszenen folgen der Spielzeit (Morgen, Tag, Dämmerung, Nacht), Mondphase und Jahreszeit wirken auf
     Helligkeit und Wettervorschlag; je Szene abschaltbar. (offen aus #128, Foundry-Kalendermodule) `ZT` `SZ`
     Umgesetzt: Dunkelheit „Folgt der Spielzeit“ je Szene; Neumondnacht schwarz, Vollmond dämmrig, längere Sommertage,
     Wettervorschlag je Tag zum Übernehmen. Offen: Farbton des Lichts, Jahresbeginn außerhalb des Winters.
149. ✓ **[+] Händler:** Laden mit Sortiment, Bestand und Preisen; SL öffnet ihn für die Gruppe, Kauf und Verkauf buchen Münzen und
     Inventar auf dem Server, Aufschlag/Rabatt je Laden. Nach #143. (Foundry Item Piles) `GR`
     Umgesetzt: Abschnitt „Händler“ im Reiter Gruppe, vier fertige D&D-Sortimente mit SRD-Preisen, Waren aus dem Kompendium,
     Kauf und Verkauf für Charakter oder Gruppe. Offen: begrenzte Kasse des Händlers, Preislisten für andere Systeme, Feilschen
     per Probe.
150. ✓ **[+] Schlösser knacken:** verschlossene Tür mit SG für Diebeswerkzeug und Kraft, Spieler würfelt an der Tür, Erfolg öffnet;
     Geheimtür per Suchen-Probe finden; Fenster öffnen oder einschlagen. (offen aus #108) `KA`
     Umgesetzt: SG je Tür im Tür-Werkzeug (leer = nur die SL), Knöpfe an der Tür und „Suchen“ an der eigenen Figur; Aufgebrochenes
     bleibt offen, im Kampf kostet der Versuch die Aktion. Offen: Truhen knacken, Fallen entschärfen, Diebeswerkzeug wird nicht verlangt.
151. ✓ **[+] Gemeinsam über die Treppe:** Übergang nimmt auf Wunsch die ganze Gruppe mit; Sturz durch eine Öffnung im Boden landet im
     Stockwerk darunter samt Sturzschaden. Nach #127. (offen aus #120, #127) `RE` `FI`
     Umgesetzt: Schalter „Nimmt die ganze Gruppe mit“ am Übergang (nur außerhalb des Kampfes), „Figuren stürzen hinein“ mit
     Fallhöhe an der Öffnung, 1W6 je 3 m und liegend, auch durch mehrere Stockwerke. Offen: verborgene Fallgrube, Rettungswurf am
     Rand, Sturz beim Öffnen der Falltür unter der Figur, Federfall.
152. ✓ **[+] Fertige Tabellen:** mitgelieferte, selbst geschriebene Tabellen (Namen, Tavernen, Gerüchte, Wetter, Fundstücke, NSC auf
     einen Klick) und Beutetabellen; Einträge abhaken = Ziehen ohne Zurücklegen. (offen aus #115, #121, Owlbear Tables+) `TA`
     Umgesetzt: „Fertige Tabellen“ und Knopf „NSC“ im Reiter Tabellen, Schalter „ohne Zurücklegen“, „Aus Tabelle würfeln“ im
     Beutefenster. Offen: NSC als Bogen anlegen, Waffen- und Zauberwerte in Beutetabellen.
153. ✓ **[+] Sitzung vorbereiten:** Ablaufplan der SL aus Schritten (Szene, Begegnung, Handout, Tabelle, Notiz), jeder Schritt mit einem
     Klick startbar und abhakbar; Aufgabenliste (Quests) für die Spieler. Nach #145. (D&D Beyond DM Prep) `LI`
     Umgesetzt: „Ablaufplan“ im Reiter Notizen (auch Merkzettel ohne Ziel), „Aufgaben“ im Reiter Tagebuch, je Aufgabe freigebbar;
     beides in Export und Kopie. Offen: mehrere Pläne, Zwischenschritte je Aufgabe, Aufgaben in Strg+K und als Verweisziel.
154. ✓ **[+] Speicherübersicht:** Größe je Abenteuer, unbenutzte Dateien finden und löschen, Bilder umbenennen, Schlagworte in der
     Bibliothek. (Owlbear Storage Saver) `BI`
     Umgesetzt: „Dateien und Speicher“ in den Reitern Szene und Musik, Größe je Abenteuer auf der Startseite, Suche nach Name und
     Schlagwort auch in „Aus anderen Abenteuern“. Offen: Schlagworte für mehrere Dateien auf einmal, Suche in der Bildauswahl.
155. ✓ **[+] Zufallsverlies mit Inhalt:** Größe, Raumzahl und Stufe wählen; Baukasten legt Räume, Türen, Geheimtüren, Fallen, Beute und
     Begegnungen an, SL überarbeitet vor dem Speichern. (Roll20 Generate Random, Owlbear Crawl!) `KB` `KF`
     Umgesetzt: „Zufallsverlies mit Inhalt“ im Karten-Baukasten, neues Werkzeug „Inhalt“, Türarten (verschlossen, geheim) beim
     Malen, Endgegner im entferntesten Raum. Inhalt von Hand und Höhlen: #251.
156. ✓ **[+] Reiten, Tragen, Fahrzeuge:** Figur an eine andere hängen, sie bewegt sich mit (Reittier, Boot, getragener Verletzter);
     Absteigen setzt sie daneben, im Kampf zählt die Bewegung des Trägers. (Owlbear Flip!, Foundry Rideable) `FI` `KA`
     Umgesetzt: Kartenmenü „Aufsteigen“, „Auswahl aufsitzen lassen“, „Aufheben und tragen“, „Absteigen“; Schalter „Reittier/Fahrzeug“
     gibt NSC-Figuren zum Lenken frei. Offen: Sturz beim Absteigen in der Luft, Rate des SL-Reittiers beim Spieler anzeigen,
     Reiter in Bausteinen.
157. ✓ **[+] Lesbarkeit:** Schriftgröße, hoher Kontrast, farbenblind-taugliche Ringe und Balken (zusätzlich Muster oder Zeichen), je
     Gerät. (Foundry v13 Barrierefreiheit) `OB`
     Umgesetzt: Menü „Mehr“ → Lesbarkeit, drei Schriftgrößen (auch Namensschilder), Kontrast folgt dem Betriebssystem, Ringe mit
     Punkten, Strichen, Zacken. Offen: Besitzerfarben der Spieler ohne Muster, Lineal- und Flächenbeschriftung wächst nicht mit.
158. ✓ **[+] Eigenes Fenster:** Bogen, Protokoll oder Handout in ein zweites Browserfenster ziehen, z. B. auf den zweiten Bildschirm.
     (Foundry v14 Pop-out) `OB`
     Umgesetzt: Knopf im Protokoll, Bogen und Handout; eigene Adresse und Verbindung je Fenster, Auswahl und gezeigte Szene
     folgen dem Spieltisch, Kartenwerkzeuge und Verweise gehen dorthin zurück. Offen: Herausziehen mit der Maus, Fensterplatz merken,
     „Auf die Karte“ aus dem Fenster setzt in die Szenenmitte statt in den Kartenausschnitt.
159. ✓ **[+] Ordner für Szenen und Bögen:** wie bei Handouts (#110), dazu Sortieren per Ziehen; ganzes Gebäude mit allen Stockwerken
     kopieren. (offen aus #107, #110) `SZ` `BO`
     Umgesetzt: Feld „Ordner“ an Szene und Bogen, Griff ⠿ zum Ziehen (auch am Handy) oder Pfeiltasten; „Ganzes Gebäude kopieren“
     mit Treppen zwischen den Kopien. Offen: Handouts und Notizen von Hand sortieren, Unterordner, mehrere Einträge auf einmal.
160. ✓ **[+] Zeigestock und volles Kartenmenü:** Taste oder Finger halten zeigt den eigenen Zeiger live in Spielerfarbe; Kontextmenü
     bekommt Bearbeiten, Verstecken, Löschen. (Roll20 Pointer Tool, offen aus #113) `KA`
     Umgesetzt: Z halten, Werkzeug „Zeigestock“ oder am Handy lange drücken und weiterziehen; Recht wie Signal. Menüeinträge
     gelten für die Auswahl. Offen: Gruppe löschen ist je Figur ein Rückgängig-Schritt, Menü für Objekte, Lichter und Türen.
161. ✓ **[+] Reisen auf der Überlandkarte:** Hexfelder einzeln aufdecken, Reisetempo und Gelände stellen die Spielzeit vor, Tabelle für
     Begegnungen je Gelände. Nach #148. (Foundry-Hexcrawl-Module) `SZ` `ZT`
     Umgesetzt: Kartenwerkzeug „Reisen“ (Hex und Quadrat): Gelände malen, Ziel anklicken, losziehen. Eine Begegnung hält die
     Gruppe im betreffenden Feld an. Nebel kennt einzelne Felder auch ohne Reise. Offen: Weg mit Zwischenzielen, Verirren,
     Tagesmarsch und Vorräte; Rückgängig stellt die Uhr nicht zurück.
162. ✓ **[+] Zauberflächen fertigstellen:** Ringwand, gedrehte Würfel, Hitzeseite der Feuerwand, Nebelwolke als Sichtsperre; Wände
     halten Wolken auf. Nach #127. (offen aus #106, #111) `RE` `SI`
     Umgesetzt: dazu Sichtsperre für jede Fläche per Haken, neu voreingestellt Nebelwolke, Stinkende Wolke, Schneesturm. Offen:
     Wolken ziehen nicht um Ecken, Wind löst Nebel nicht auf.
163. ✓ **[+] Geführte Erstellung für Call of Cthulhu und Delta Green:** Attribute würfeln oder verteilen, Beruf, Fertigkeitspunkte,
     Ausrüstung; nur selbst geschriebene Texte und Berufe. Nach #146. (Foundry CoC7) `CH`
     Umgesetzt: zwei Assistenten (würfeln, feste Werte, Punkte), elf bzw. acht Berufe und ein eigener, Glück würfelt der Server;
     Zeilen „Name 40 %“ in „Weitere Fertigkeiten“ sind würfelbar. Offen: Altersfolgen außer Bewegung, Haken für weitere Fertigkeiten.
164. ✓ **[+] Sicherheitswerkzeuge:** X-Karte für alle Spieler (anonym an die SL, hält auf Wunsch das Spiel an), Liste „Linien und
     Schleier“ je Abenteuer. (Owlbear Rumble!) `SP`
     Umgesetzt: X-Knopf in der Kopfzeile der Spieler, Leiste bei der SL; Absender steht nirgends, auch nicht im Serverprotokoll.
     Liste ergänzen alle ohne Namen, ändern nur die SL. Offen: fertige Vorschläge zum Ankreuzen.
165. ✓ **[+] Sprachen:** in einer Sprache sprechen (`/sprache Elfisch …`); Text erreicht nur, wer sie laut Bogen kann, andere bekommen
     vom Server nur „spricht Elfisch“. (Foundry Polyglot) `PR`
     Umgesetzt: Feld „Sprachen“ in allen Bögen (ältere mit „Sprachen: …“ gelten weiter), Auswahl im Protokoll und `/sprache`;
     deutsche und englische Namen gelten gleich, wer die Sprache später lernt, liest Altes nicht nach. Offen: Handouts und Notizen
     in einer Sprache, Zauber „Sprachen verstehen“.
166. ✓ **[+] Klangbrett abrunden:** Kacheln in Schleife, einzelne Geräusche abbrechen, Ausblenden. (offen aus #122, Owlbear
     DJinni) `AU`
     Umgesetzt: Häkchen „In Schleife“ je Kachel, Leiste der laufenden Geräusche mit „Alle stoppen“, weiches Ein- und Ausblenden,
     Schleifen je Teilgruppe. Offen: Dauer der Blende einstellen, Schleifen überstehen keinen Neustart des Servers.

### Parallel bauen (Phase 8)

Kürzel wie in Phase 7, dazu: `AN` Schaden, Angriff, Rettung (`damage.ts`, `attack.ts`, `save.ts`) · `KO` Kompendium (`srd.ts`,
`srd-en.ts`) · `CH` Erstellung (`chargen/`) · `OB` Oberfläche (Rahmen, `styles.css`) · `BI` Bibliothek (`assets.ts`) ·
`KB` Baukasten (`mapgen/`) · `PR` Protokoll und Chat (`LogPanel.tsx`, `audience.ts`).

Erst die Reste aus Phase 7 (#125, #127, #129, #132), dann in Wellen (höchstens fünf Threads, kein Kürzel doppelt):

1. #133, #134, #135, #136, #137
2. #138, #139, #141, #142, #143
3. #140, #144, #146, #148, #150
4. #145, #147, #149, #152, #157
5. #151, #153, #154, #155, #160
6. #156, #158, #159, #162, #164
7. #161, #163, #165, #166

Weiter bewusst nicht: Marktplatz, Sprach-/Videochat, 3D-Tisch, Fremd-Erweiterungen, Push-Dienste, Regelwechsel auf SRD 5.2 (die
Automatik rechnet nach 5.1).

## Phase 9: Vierte Runde, Lücken schließen bis 1.0 (Recherche 2026-12-23)

Abgeglichen mit Owlbear Rodeo 2.4 samt Erweiterungen, Roll20 (Änderungen bis Dezember 2026), der Foundry-Abstimmung zu v15 und dem
Shadowdark-Modul Crawl Helper, dazu die offenen Reste aus Phase 7 und 8. Schwerpunkt: Die Automatik deckt D&D 5e weit ab, die anderen vier
Systeme kaum; das wiegt am Tisch schwerer als weitere Kartenfunktionen. Reihenfolge = Nutzen am Tisch. Funktion vor Leistung,
Effekte dezent. Je Punkt ein kurzer Thread und eine PR. In Klammern: Vorbild bzw. Herkunft, am Ende die Bereiche (Kürzel).

167. ✓ **[+] Kampf in Call of Cthulhu und Delta Green:** Angriff würfelt gegen die eigene Fertigkeit statt gegen eine RK; das Ziel wählt
     Ausweichen oder Zurückschlagen (vergleichende Probe auf dem Server), Schaden samt Schadensbonus, Rüstung und Extremerfolg; schwere
     Wunde, Bewusstlosigkeit, Tödlichkeitswürfe; Zugfolge nach Geschicklichkeit. (Foundry CoC7) `AN` `WÜ`
     Umgesetzt: Nahkampf wird angesagt, das Ziel wählt vor dem Wurf; Entfernung, Deckung, nächste Nähe und Überzahl rechnet der
     Server; Wunden und Sterben laufen automatisch, Schaden wendet die SL an. Offen: Manöver, Zielen, mehrere Schüsse, in
     Deckung werfen, Erste Hilfe für Sterbende per Knopf.
168. ✓ **[+] Eigene Bogen-Vorlagen:** SL baut für jedes andere Regelwerk einen Bogen aus Abschnitten und Feldern (Text, Zahl, Haken, Wurf
     mit `@`, Balken); LP-, RK- und Initiative-Feld lassen sich mit der Figur verknüpfen, Proben und Makros kennen die Felder, Export
     nimmt die Vorlage mit. Bisher hat „Frei“ nur Konzept und Notizen. (Owlbear Chronicle!, DummySheet) `BO` `EX`
169. ✓ **[+] Shadowdark-Regeln:** Zauberprobe gegen SG 10 + Zauberstufe auf dem Server; Fehlschlag sperrt den Zauber bis zur Rast,
     natürliche 1 zieht aus einer eigenen Tabelle für Missgeschicke; Sterbeuhr bei 0 TP mit Stabilisieren; selbst geschriebene Zauber
     ab Stufe 2. (Foundry Shadowdark, Crawl Helper) `AN` `BO`
     Umgesetzt: Probe samt Wirkungswurf, Buße für Priester, Glücksmarke auf Probe und Stabilisieren, Uhr läuft am Zugende oder
     per Knopf, 23 eigene Zauber der Stufen 2–5. Offen: Konzentrationsprobe je Zug, Missgeschicke wirken nur als Text.
170. ✓ **[+] Mörk-Borg-Regeln:** Spieler würfeln Angriff und Verteidigung, Rüstung zieht einen Würfel vom Schaden ab, Omen am Wurf
     einsetzen, Zusammenbruch bei 0 TP, Kräfte je Tag, Rast, Moral der Gegner; nur selbst geschriebene Texte. Nach #167.
     (Foundry und Alchemy, Mörk Borg) `AN` `BO`
     Umgesetzt: Angriffe der SL werden angesagt, der Spieler wehrt ab; fünf Omen-Wirkungen und Schildopfer vor dem Schaden, den die
     SL anwendet; Zerbrochen-Tabelle, Verbluten nach Spielzeit, Moral automatisch und per Knopf. Offen: Waffenbruch, Zweihänder
     sperrt Kräfte nicht, Tragkraft, Hunger und Durst, Verbessern; Erstellung und Gegner folgen in #181.
171. ✓ **[+] Wände aus dem Kartenbild:** Knopf schlägt Wände und Rasterweite aus dem hochgeladenen Bild vor (Rechnung im Browser, kein
     fremder Dienst); SL sieht den Vorschlag, stellt die Empfindlichkeit ein, löscht Falsches und übernimmt. (Owlbear Forecast, Roll20
     Align to Grid, offen aus #103) `KA`
172. ✓ **[+] Rückgängig vollständig:** Reise zurücknehmen stellt auch die Uhr zurück samt abgelaufener Zauber und Fackeln; Gruppe löschen
     ist ein Schritt; von Hand eingetippte LP stehen im Protokoll und lassen sich zurücknehmen. (offen aus #133, #160, #161) `FI` `ZT`
173. ✓ **[+] Kompendium vervollständigen:** SRD-5.1-Zauber der Grade 6–9 und die magischen Gegenstände des SRD mit Einstimmung, Boni,
     Ladungen; Beutetabellen legen sie mit Werten in den Bogen. (offen aus #134, #152) `KO`
174. ✓ **[+] Truhen, Fallen und Fallgruben:** Truhe mit Schloss und SG knacken, gefundene Falle entschärfen (Fehlschlag löst aus),
     verborgene Fallgrube mit Rettungswurf am Rand. (offen aus #150, #151) `RE` `KA`
     Umgesetzt: SG an verschlossener Beute (knacken, aufbrechen) und an Fallen (finden, entschärfen), „Suchen“ findet auch Fallen und
     Fallgruben, Haken „Verborgene Fallgrube“ an der Öffnung, Sturz auch ohne Stockwerk darunter. Offen: Truhe mit eingebauter Falle,
     Sturz in eine schon offene Grube ohne Stockwerk, Wegstoßen in Fallen und Gruben.
175. ✓ **[+] Karte zum Anfassen:** Schalter und Hebel auf der Karte: Klick wechselt Objektbild, Tür, Licht oder Region; SL gibt je Ding
     frei, ob Spieler es bedienen. Spieler löschen und entzünden freigegebene Lichter selbst. Nach #174. (Foundry v15 Interactable
     Objects, offen aus #135, #139) `KA`
     Umgesetzt: Objekte als Hebel („Auf der Karte verbinden“) für Türen, Lichter und Regionen, Freigabe je Objekt und Licht, Regionen
     abschaltbar, Falltür lässt fallen. Offen: Verzögerung und Klang am Hebel, Druckplatte (Region als Auslöser), Ziele in anderen Szenen.
176. ✓ **[+] Erkundungsrunden:** Zugfolge ohne Kampf: jeder kommt einmal dran, danach rückt die Spielzeit vor (z. B. 10 Minuten), der
     Server prüft auf Zufallsbegegnung aus der Tabelle der Szene; Übergang in den Kampf und zurück. (Shadowdark Crawl Helper,
     Owlbear Shadow Crawler) `KF` `ZT`
     Umgesetzt: Abschnitt im Reiter Kampf, Leiste über der Karte, Spieler beenden ihren Zug selbst; Minuten, Tabelle, Chance und
     Abstand der Proben je Szene; ruht im Kampf und läuft danach weiter; „Zug zurück“ stellt auch die Uhr zurück. Offen:
     Bewegungsweite je Runde, Zug-Anzeige mit Zeit, automatisch Rast nach mehreren Runden.
177. ✓ **[+] Reise fertigstellen:** Weg mit Zwischenzielen, Tagesmarsch mit Erschöpfung bei Gewaltmarsch, Verbrauch von Vorräten,
     Verirren per Probe. Nach #172. (offen aus #161) `ZT` `SZ`
     Umgesetzt: jeder Klick hängt ein Ziel an; Tagesmarsch wahlweise mit Nachtlager oder als Gewaltmarsch (KO-Rettungen, Erschöpfung in
     D&D 5e), Rationen aus dem Bogen je Reisetag, Probe je 8 Stunden Weg für alle Systeme außer „Frei“ und eigenen Vorlagen (dort
     blanker W20); Rückgängig nimmt alles zurück. Offen: Folgen des Hungers, Vorräte aus dem Gruppeninventar, Jagen und Sammeln, Tagesmarsch über mehrere
     Überlandkarten hinweg (zählt je Szene).
178. ✓ **[+] Bausteine fertigstellen:** Wände, Türen, Beute, Kartennotizen und Reiter im Baustein, drehen vor dem Ablegen, in andere
     Abenteuer übernehmen. Nach #175. (offen aus #129, #156, Owlbear Prefabs) `KA` `SZ`
     Umgesetzt: alle genannten Teile, Hebel bleiben mit Türen verbunden, Drehen mit R oder Knopf (Quadrat 90, Hex 60 Grad),
     „Aus anderen Abenteuern“ samt Bildern und Bogen-Vorlagen, Rückgängig nimmt auch die Beute mit. Offen: spiegeln, lange
     Wände am Rahmen abschneiden, Nebel im Baustein.
179. ✓ **[+] Zauberwolken fertigstellen:** Wolken ziehen um Ecken, Wind (Zauber oder Knopf der SL) löst Nebel auf, Reisen durch eine Fläche
     löst sie aus. (offen aus #161, #162) `RE` `SI`
     Umgesetzt: Reichweite zählt entlang des Wegs um Wandenden und durch offene Türen; Windstoß, Windwand oder Kontextmenü der SL beenden
     Wolken samt Konzentration; Reisende trifft jede Fläche am Weg einmal. Offen: Stoß und gebremste Bewegung beim Windstoß, Wind löscht
     Fackeln, Stinkende Wolke hält starkem Wind eine Runde stand.
180. ✓ **[+] Fertiges Einstiegsabenteuer:** selbst geschriebener Kurzabend zum Laden mit Szenen, Wänden, Licht, Begegnung, Handouts,
     Tabelle, Ablaufplan und vier fertigen Helden; zeigt neuen Runden, was der Tisch kann. Nach #174. (Roll20 Quick Start) `EX`
     Umgesetzt: „Das stille Mühlrad“ für D&D 5e, Stufe 1, deutsch und englisch, per Knopf in der Übersicht; drei Szenen, Karten und
     Porträts zeichnet der Server; Figuren wechseln mit dem Bogen den Spieler. Offen: Einstiegsabenteuer für die anderen Systeme,
     Musik und Klänge.
181. ✓ **[+] Geführte Erstellung für Mörk Borg:** Werte, Klasse, Gebrechen, Ausrüstung, auch alles auf einen Klick zufällig; eigene
     Tabellen und eigene Gegner im Kompendium. Nach #170. (Alchemy Mörk Borg) `CH` `KO`
     Umgesetzt: Assistent mit sieben eigenen Klassen, was offen bleibt, würfelt der Server, „Alles auswürfeln“ samt Name; im
     Kompendium 12 Gegner, Waffen, Rüstungen, Ausrüstung und 12 Kräfte, dazu fünf fertige Tabellen. Offen: Gaben wirken nur als
     Text, Verbessern, 4W6 ohne Klasse (hier fester Aufschlag).
182. ✓ **[+] Marken auf alle Würfe:** Inspiration und Glücksmarke auch bei Todesrettung, Konzentration und Initiative; Bardische
     Inspiration als Würfel an andere geben und am Wurf einsetzen. (offen aus #136) `WÜ` `KF`
     Umgesetzt: dazu Sterbeuhr und Zauberprobe zum Halten in Shadowdark; Initiative nur vor Kampfbeginn. Barden geben den Würfel
     im Reiter „Gruppe“ (Bonusaktion, 18 m, 10 Minuten), je Wurf gilt Marke oder Würfel. Offen: Wiederholungen am Zugende,
     beides am selben Wurf, Bardenwürfel für NSC-Figuren.
183. ✓ **[+] Wahnsinn und Bindungen:** Call of Cthulhu: Anfall und Nachwirkung mit eigenen Tabellen, Dauer nach Spielzeit; Delta Green:
     Verlust auf eine Bindung abwälzen, Störungen, Zeit zwischen den Einsätzen. Nach #167. (Foundry CoC7) `BO`
     Umgesetzt: Intelligenzprobe, Anfall und Tagesverlust laufen nach dem Stabilitätswurf von selbst, Abwälzen und Störung per Knopf
     im Protokoll, „Zwischen den Einsätzen“ mit sieben Beschäftigungen. Offen: Realitätsprüfung, Behandlung in Call of Cthulhu,
     Gewöhnung an Gewalt und Hilflosigkeit, Folgen im Ausdruck des Bogens.
184. ✓ **[+] Absturz und Sattel:** Sturzschaden beim Absteigen in der Luft und beim Ende des Fliegens, Federfall, restliche Bewegung des
     Reittiers beim Spieler, Gepackte ziehen beim Reiten mit. (offen aus #151, #156) `FI`
     Umgesetzt: Wer in der Luft den Halt verliert (Absteigen, Fliegen endet, K. o., Reittier fort, Griff gelöst), stürzt mit
     Schaden; Federfall wirkt vorher oder als Reaktion bis 2 Minuten nach dem Sturz. Offen: Sturz von Mauern und Balkonen.
185. ✓ **[+] Verweise und Suche runden:** Umbenennen zieht `[[Name]]` nach; Verweise im Chat; Aufgaben, Kartennotizen und Regelhilfe als Ziel
     und in Strg+K. (offen aus #145, #153) `LI` `PR`
     Umgesetzt: Umbenennen auch über Rückgängig, neue Namen verborgener Ziele bleiben geheim; Vorschläge im Chatfeld. Offen:
     gezeigte Bühne und Bausteine folgen beim Umbenennen nicht, alte Chatzeilen verlinken frisch Aufgedecktes erst nach Neuladen.
186. ✓ **[+] Version 1.0:** Versionsnummer in der Oberfläche, Änderungsliste, Sicherung der Datenbank vor jedem Umbau beim Aktualisieren,
     Wiki auf Stand, Durchgang aller fünf Systeme an Rechner und Handy. Als Letztes. `OB`
     Umgesetzt: „Was ist neu?“ in der Übersicht und unter „⋯“; vor jedem Umbau entsteht eine Kopie der Datenbank, ohne Kopie kein
     Umbau; Durchgang behob sechs Funde (`docs/QA.md`, 60–65). Offen: Abstieg auf eine ältere Version geht nur über die Kopie.

### Parallel bauen (Phase 9)

Kürzel wie in Phase 7 und 8. Erst die Reste aus Phase 8, dann in Wellen (höchstens fünf Threads, kein Kürzel doppelt):

1. #167, #168, #171, #172, #173
2. #169, #174, #176, #185
3. #170, #175, #177, #179, #182
4. #178, #180, #181, #183, #184
5. #186

Weiter bewusst nicht: wie in Phase 8, dazu Schrittgeräusche und animierte Bodenflächen (Effekte bleiben dezent).

## Phase 10: Nach Version 1.0, Reste vom Spieltisch (2026-12-23)

Grundlage sind die offenen Reste aus den Phasen 5 bis 9 und eine Durchsicht der Regel-Automatik im Code; der Abgleich mit anderen VTTs aus
Phase 9 ist vom selben Tag und gilt weiter. Aufgenommen ist nur, was am Tisch fehlt oder Handarbeit macht. Größte Lücke: Klassenmerkmale
in D&D 5e stehen bisher nur als Text oder einfacher Wurf im Bogen. Reihenfolge = Nutzen am Tisch. Funktion vor Leistung, Effekte dezent.
Je Punkt ein kurzer Thread und eine PR. In Klammern: Vorbild bzw. Herkunft, am Ende die Bereiche (Kürzel).

187. ✓ **[+] Klassenmerkmale im Kampf (D&D 5e):** Kampfrausch gibt Schaden, Resistenz und Vorteil und endet von selbst; Hinterhältiger Angriff
     (einmal je Zug, Würfel nach Stufe, Server prüft die Bedingung) und Göttliches Niederstrecken (verbraucht den Zauberplatz) als Knopf am
     Treffer; Handauflegen aus dem Vorrat; Durchatmen, Tatendrang und die Kampfstile wirken. (Foundry Midi-QOL) `AN` `BO`
     Umgesetzt: Klasse und Stufe kommen aus dem Bogen, Kampfstil „Schutz“ als Reaktion, Stufenaufstieg passt Vorrat und Würfel an. Offen:
     Zauberverbot im Kampfrausch, Rücksichtsloser Angriff, Brutaler kritischer Treffer, Verbessertes Niederstrecken.
188. ✓ **[+] Kampf in Call of Cthulhu und Delta Green vervollständigen:** Manöver (Umwerfen, Entwaffnen, Festhalten) als vergleichende Probe,
     Zielen für die nächste Runde, mehrere Schüsse und Feuerstöße mit Munition, in Deckung werfen. (offen aus #167) `AN` `KF`
     Umgesetzt: dazu Losreißen und Nachladen; Entwaffnetes liegt als Beute auf der Karte, Magazin = Ladungen der Waffe. Offen: Sprühfeuer auf
     mehrere Ziele, Zielstellen, Bereithalten von Prozentangriffen.
189. ✓ **[+] Erste Hilfe und Behandlung:** Knopf am Verletzten: Erste Hilfe und Medizin stoppen in Call of Cthulhu das Sterben und heilen, in
     Delta Green heilen sie, in D&D 5e stabilisieren Heilkunde-Probe oder Heilerausrüstung; dazu Behandlung und Realitätsprüfung bei Wahnsinn,
     Gewöhnung in Delta Green. Nach #188. (offen aus #167, #183) `AN` `ZT`
     Umgesetzt: Knöpfe in Gruppe, Protokoll und Kampf-Reiter; Forcieren, Glück und Inspiration gelten auch für die Hilfe. Offen: die Stunde bis
     zur Medizin zählt nicht von selbst; Abwälzen auf eine Bindung ändert die Gewöhnung nicht nachträglich.
190. ✓ **[+] Unerkannte Gegenstände:** SL gibt magische Beute mit Decknamen aus; Name, Text und Werte bleiben auf dem Server, bis sie erkannt ist
     (SL, Zauber „Identifizieren“, kurze Rast); gilt auch in Bogen, Beute, Händler, Weitergabe und Protokoll.
     (Foundry Unidentified Items) `SI` `GR`
     Umgesetzt: „Identifizieren“ auch als Ritual, kurze Rast erkennt einen Gegenstand (D&D 5e), sonst die SL; Unerkanntes stapelt nicht und
     wirkt wie gewöhnliche Ausrüstung. Zusatzwürfel einer verdeckten Waffe nimmt die SL selbst heraus.
191. ✓ **[+] Stäbe mit mehreren Zaubern:** jeder Zauber eines Stabs bekommt eigenen Knopf und eigene Kosten in Ladungen; jeder Zauber aus dem
     Kompendium lässt sich als Schriftrolle in den Bogen legen. Nach #187 und #190. (offen aus #173) `BO` `KO`
     Umgesetzt: elf Stäbe, Zepter und Zauberstäbe des SRD mit Zaubern, wählbarer Grad beim Stab der Heilung, Zauber auch an eigenen
     Gegenständen; Schriftrollen für D&D 5e (fester SG, verbraucht sich) und Shadowdark (Text und Wurf). Offen: Probe beim Lesen zu hoher
     Grade, Zauberprobe für Rollen in Shadowdark, mehr Ladungen für mehr Schaden beim Zauberstab der Feuerbälle.
192. ✓ **[+] Hunger und Vorräte:** Reisen und Tageswechsel nehmen Rationen auch aus dem Gruppeninventar; wer nichts isst, spürt es (Erschöpfung in
     D&D 5e, Folgen je System); Jagen und Sammeln per Probe unterwegs; der Tagesmarsch zählt über mehrere Überlandkarten. Nach #190.
     (offen aus #170, #177) `ZT` `GR`
     Umgesetzt: Schalter 🍞 an der Spielzeit (Vorgabe aus), Hunger steht im Bogen und in der Gruppenübersicht, „Essen“ beendet ihn; ein
     Jagdversuch je Reisetag. Zeitsprünge über 7 Tage zählen als Zwischenzeit. Offen: Mahlzeiten bei Uhr von Hand und Gruppenrast im Verlauf.
193. ✓ **[+] Mörk Borg vervollständigen:** Verbessern nach dem Abenteuer, Zweihänder sperrt Kräfte, Waffenbruch, Tragkraft, leichtere freie Proben
     durch Omen, Gaben der Klassen mit Wirkung, wo sie sich rechnen lässt. (offen aus #170, #181) `BO` `CH`
194. ✓ **[+] Gruben, Mauern und Auslöser:** Wegstoßen in Gruben und Fallen, Sturz in offene Gruben ohne Stockwerk darunter und von Mauern und
     Balkonen, Truhe mit eingebauter Falle, Druckplatte (Region löst Hebelziele aus). (offen aus #174, #175, #184) `RE` `KA` `FI`
     Umgesetzt: Wegstoßen löst Fallen, Platten, Gruben und Kanten aus; Sturz auf den Grund offener Gruben; Region „Erhöhung“ mit Höhe,
     von der stürzt, wer sie verlässt; eingebaute Falle an Beute (suchen, entschärfen, löst beim Öffnen aus); Region „Druckplatte“ mit
     denselben Zielen wie ein Hebel. Offen: Ankunft per Treppe auf einer verborgenen Grube.
195. ✓ **[+] Klassenmerkmale der Zauberwirkenden (D&D 5e):** Metamagie mit Zauberpunkten, Göttliche Macht (Untote vertreiben), Ki-Aktionen des
     Mönchs, Arkane Erholung. Nach #187. (Foundry Midi-QOL) `AN` `KF`
     Umgesetzt: Vorräte zählt der gleichnamige Bogeneintrag, neuer Zustand „vertrieben“, alle acht Metamagie-Arten. Offen: Leben bewahren,
     Geheiligte Waffe, Erholung der Druiden, Merkmale der Stufe 20, Kampfkunst mit Mönchswaffen, Gegenzauber gegen den zweiten Wurf des Zwillings.
196. ✓ **[+] Weitere Fertigkeiten der Ermittler:** Textzeilen „Name 40 %“ bekommen Haken, Steigerung, Forcieren und Glück wie die festen
     Fertigkeiten; Altersfolgen in der Erstellung für Call of Cthulhu. (offen aus #146, #163) `WÜ` `BO` `CH`
     Umgesetzt: Haken steht als „✓“ in der Zeile, auch nach Angriffen mit Gewehr und Wurfwaffen; Alter kostet Werte und gibt Bildungswürfe,
     Jugendliche haben mehr Glück. Offen: Proben auf Textzeilen anfordern und als Makro ablegen.
197. ✓ **[+] Shadowdark-Konzentration:** Probe zu Beginn jedes eigenen Zugs, Fehlschlag beendet den Zauber; von Hand eingetragene Heilung weckt
     sofort. (offen aus #169) `KF`
     Umgesetzt: Probe auch im ersten Zug des Kampfs, Glücksmarke hilft; ein misslungener Zauber bleibt wirkbar. Außerhalb des Kampfs und in
     Erkundungsrunden würfelt niemand je Runde.
198. ✓ **[+] Einstiegsabenteuer für Call of Cthulhu:** selbst geschriebener Kurzabend mit fertigen Ermittlern, Karten, Hinweisen als Handouts,
     Stabilitätswürfen und Ablaufplan. Nach #188, #189 und #196. (offen aus #180) `EX`
     Umgesetzt: „Die Glocke unter dem Watt“, deutsch und englisch, eigener Knopf in der Übersicht; drei Szenen, sechs Handouts, zwei eigene
     Gegner, Kalender von 1926, Stabilitätswürfe fertig in der Makroleiste. Offen: Klänge, Einstiegsabenteuer für die übrigen Systeme.
199. ✓ **[+] Version 1.1:** Durchgang aller fünf Systeme an Rechner und Handy, Funde beheben, Änderungsliste, Wiki. Als Letztes. `OB`
     Umgesetzt: Funde in `docs/QA.md` (70–73), Vorschau neu veröffentlicht.

### Parallel bauen (Phase 10)

Kürzel wie in Phase 7 und 8. In Wellen (höchstens fünf Threads, kein Kürzel doppelt):

1. #187, #190, #194, #197
2. #188, #191, #192
3. #189, #196
4. #193, #195, #198
5. #199

Zurückgestellt, bis es am Tisch jemand vermisst: Bausteine spiegeln, Klang und Verzögerung am Hebel, Ziele in anderen Szenen, Kasse und
Feilschen beim Händler, Handouts in einer Sprache, Verfolgungsjagden, Einstiegsabenteuer für die übrigen Systeme.

Weiter bewusst nicht: wie in Phase 8 und 9.

## Phase 11: Nach dem Probeabend (2026-12-23)

Grundlage ist ein durchgespielter Abend mit Version 1.1 am echten Server: SL am Rechner, Spieler an zwei Laptops und am Handy, „Das stille
Mühlrad“ von der Einladung bis zur langen Rast, mit Serverabsturz, Neuladen und Rückkehr am nächsten Tag; dazu Installation, Update und
Sicherung nach Anleitung. Klare Fehler sind behoben (`docs/QA.md` 74–90). Aufgenommen ist nur, was an diesem Abend wirklich gestört hat und
mehr als eine Korrektur braucht. Reihenfolge = Nutzen am Tisch. Je Punkt ein kurzer Thread und eine PR, am Ende die Bereiche (Kürzel).

200. ✓ **[+] Mit den Augen der Gruppe:** Wer keine Figur auf der Szene hat (zu spät gekommen, Figur noch nicht gesetzt), sieht in dunklen Szenen
     alle beleuchteten Räume samt Geheimraum. Stattdessen gilt die gemeinsame Sicht der Gruppe wie beim Zuschauer; ohne Figuren der Gruppe
     bleibt die Karte dunkel. Server, Client und erkundeter Nebel müssen gleich rechnen. `SI` `KA`
     Umgesetzt: gilt ab tiefer Dunkelheit, auch für versteckte eigene Figuren. Wer so mitgesehen hat, behält die erkundete Karte.
201. ✓ **[+] Zurück an den Tisch:** Wer mit neuem Gerät oder gelöschten Cookies den Einladungslink öffnet und seinen Namen eingibt, wird zu
     „Cem 2“ ohne Charakter. Stattdessen „Bist du Cem?“ wählen, die SL bestätigt mit einem Klick, dann sind Charakter und Rechte wieder da.
     Ohne Bestätigung verrät der Beitritt nichts über den Platz. `SP`
     Umgesetzt: Knopf „Ich war schon dabei“ steht immer da, der Server vergleicht den Namen mit nichts; die SL sieht den passenden Platz
     vorgewählt und eine Nummer, die auch beim Spieler steht. Bestätigen darf nur der Besitzer. Offen: Ein versehentlich angelegter
     „Cem 2“ bleibt, bis die SL ihn entfernt.
202. ✓ **[+] Heilung mit Ziel:** Heilendes Wort oder Wunden heilen auf eine ausgewählte Figur würfelt nur; das Ziel fehlt im Protokoll, und die
     SL trägt die Punkte von Hand ein. Stattdessen merkt sich der Wurf das Ziel und bietet „Anwenden“ an wie beim Schaden, auch für
     Heiltränke; eigene und verbündete Figuren heilt der Spieler selbst. `AN` `PR`
     Umgesetzt: gilt in allen Systemen, erkannt am Namen oder am Text („heilt 1W6“); ohne Auswahl heilt man sich selbst, Massenzauber bis zu
     sechs. „Zurücknehmen“ öffnet den Wurf wieder. Feste
     Heilung ohne Würfel (Heilung, Gute Beeren) läuft über denselben Knopf; zu weit entfernte Ziele meldet ein Hinweis ohne Sperre.
     Offen: Massen-Heilung (700 TP frei verteilen).
203. ✓ **[+] Kampf am Handy:** Der eigene Wurf aus dem Reiter Kampf erscheint kurz über der Karte statt nur im Protokoll; ein Knopf springt zur
     eigenen Figur, beim Betreten einer Szene geschieht das von selbst. `KA` `OB`
     Umgesetzt: Hinweis mit Summe, Ziel, Treffer und Schaden, auch wenn die Karte weggerollt ist; Antippen führt zum Protokoll, und steht der
     Eintrag schon sichtbar da, bleibt er aus. Knopf „Zu meiner Figur“ für Spieler auf jedem Gerät, bei mehreren Figuren reihum (zuerst wer am
     Zug ist); auch „Du bist am Zug!“ führt dorthin. Von selbst nur am Handy und nur, wenn die Karte sonst zu klein wäre.
     Mehrere Schüsse auf einmal, die eigene Abwehr bei Cthulhu und Delta Green und angesagte Angriffe zeigt der Hinweis seit #205.
204. ✓ **[+] Freie Sicht für die SL im Kampf:** Am Laptop verdeckt das Fenster des Gegnerzugs die Gegner und die Zugleiste die Fortschrittsuhr;
     beide lassen sich einklappen oder weichen aus. „⚔“ (nur Schaden) und „🎯“ (Angriff auf das Ziel) sind klar beschriftet. `KF` `OB`
     Umgesetzt: Zugleiste rückt unter die Uhren, Gegnerzug steht rechts am Rand und weicht Notiz und Beute aus; beide klappen ein, je Gerät
     gemerkt. Würfel und freie Eingabe am Laptop hinter „Formel“. Am Handy bleibt die Anordnung für #203.
205. ✓ **[+] Version 1.2:** zweiter Probeabend mit „Die Glocke unter dem Watt“ bis zum Ende, dazu der Schluss im Mühlrad und der Weg über
     Caddy mit HTTPS (beides am ersten Abend nicht erreicht); Funde beheben, Änderungsliste, Wiki. Als Letztes. `OB`
     Umgesetzt: Beide Abenteuer am echten Server über Caddy mit HTTPS gespielt, SL am Laptop, Spieler am Laptop und am Handy; tägliche
     Sicherung von Hand zurückgespielt. 14 Funde behoben (`docs/QA.md`, 91–104), darunter die Reste aus #203. Größeres blieb nicht
     liegen, darum gibt es noch keine Phase 12.

### Parallel bauen (Phase 11)

Kürzel wie in Phase 7 und 8. In Wellen (höchstens fünf Threads, kein Kürzel doppelt):

1. #200, #201, #202, #204
2. #203
3. #205

Weiter zurückgestellt und bewusst nicht: wie in Phase 10.

## Phase 12: Am echten Tisch und mit eigenem Material (Recherche 2026-12-23)

Abgeglichen mit Roll20 (Änderungen bis Dezember 2026), Foundry VTT (Jahresrückblick 2026, Abstimmung zu v15, Module für das Spielen am
gemeinsamen Tisch und zum Einlesen von Werteblöcken), den Owlbear-Rodeo-Erweiterungen und D&D Beyond Maps (Fahrplan 2026), dazu die
offenen Reste aus Phase 8 bis 11. Das meiste davon kann der Tisch schon. Es fehlen vor allem zwei Dinge: das Spielen im selben Raum
mit echten Würfeln und Bildschirm, und eigenes Material ohne Abtippen. Reihenfolge = Nutzen am Tisch. Funktion vor Leistung, Effekte dezent. Je Punkt
ein kurzer Thread und eine PR. In Klammern: Vorbild bzw. Herkunft, am Ende die Bereiche (Kürzel).

206. ✓ **[+] Echte Würfel:** Wer am Tisch selbst würfelt, trägt die Augen ein, statt auf die Automatik zu verzichten (bisher kann die SL das
     Würfeln nur sperren). Schalter der SL für die Gruppe, je Spieler abweichend, Vorgabe aus; dann fragt jeder eigene Wurf nach den Augen
     der einzelnen Würfel, „Server würfelt“ bleibt daneben. Der Server prüft Schalter, Anzahl und Bereich, rechnet Bonus, Treffer und
     Folgen wie sonst; das Protokoll zeigt „von Hand“. Gilt für Probe, Angriff, Schaden, Rettung, Initiative und Todesrettung. Ändert
     die Regel „Würfeln nur auf dem Server“ in `CLAUDE.md`. Mit `security-reviewer`. (Foundry: Eingabe von Hand, Real Dice) `WÜ` `AN`
     Umgesetzt: als Recht „Echte Würfel“ neben den anderen, Vorgabe aus. Angriff fragt Wurf und Schaden zusammen, sonst verriete die
     Nachfrage den Treffer. Verdeckte Proben und Folgewürfe wirft weiter der Server. Auch Zauberproben, Sterbeuhr, Erste Hilfe, Mörk Borg.
     Offen: Kampfvergleiche in Call of Cthulhu und Delta Green, Packen, Verstecken, Schlösser und Fallen, Stabilitätsverlust, Würfe der SL.
207. ✓ **[+] Tisch-Bildschirm:** Fernseher oder Beamer im selben Raum. Baut auf „Zuschauer“ und „Nur Karte“ auf: Ein Feld lässt sich auf echte
     Größe stellen (einmal am Lineal abgleichen, je Gerät gemerkt, z. B. 2,5 cm für Miniaturen), die Ansicht ist gegen Verschieben gesperrt,
     die SL steuert Ausschnitt und Drehung von ihrem Platz aus. Auf Wunsch ohne Spielerfiguren, wenn Miniaturen darauf stehen.
     (Foundry Monk's Common Display, Lock View) `KA` `SP`
     Zuschauer schalten ihn oben am Gerät ein, die SL zieht den Rahmen mit dem Werkzeug „Tisch-Bildschirm“ (erscheint mit dem ersten Zuschauer).
     Seit #215 „Lesbar von“ je Gerät: Figuren, Blasen, Zugleiste, Uhren und gezeigte Bilder stehen für die gewählte Kante richtig herum.
     Offen: Ausschnitt kommt nicht mit in den Export.
208. ✓ **[+] Monster aus Text einfügen:** Werteblock aus dem eigenen Buch oder PDF ins Textfeld kopieren, daraus wird ein ausgefüllter eigener
     Eintrag: RK, TP, Bewegung, Attribute, Rettungen, Sinne, Abwehr, Angriffe mit Zusatzwirkung, Aufladung, Mehrfachangriff,
     legendäre Aktionen. D&D 5e deutsch und englisch, dazu die Kurzform von Shadowdark. Der vorhandene Editor zeigt das Ergebnis vor dem
     Speichern; nicht Erkanntes steht sichtbar als Text da. Rechnet ohne fremden Dienst, liefert keine geschützten Inhalte mit.
     (Foundry 5e Statblock Importer) `KO`
     Umgesetzt: Knopf „Aus Text einfügen“ bei den Monstern. Liest den Aufbau von 2014 und 2024, umgebrochene PDF-Zeilen mit Trennstrichen und
     Text von Webseiten. Der Mehrfachangriff steht als kurze Folge vor dem Wortlaut, Hortaktionen und Zauber-SG kommen mit. Ein Hinweis nennt fehlende
     Werte und übrig gebliebene Zeilen. Neu im Editor: Rettungswürfe und Fertigkeiten als Text.
     Offen: zwei Spalten, die beim Kopieren ineinander laufen; einzelne Zauber eines Zauberwirkers werden nicht mit dem Kompendium verknüpft.
209. ✓ **[+] Vertretung:** Fehlt jemand, übernimmt ein Mitspieler oder die SL den Charakter für den Abend: Bogen, Figur, Würfe und Sicht gelten
     für beide, der Platz bleibt beim Besitzer, ein Klick beendet es. Bisher muss die SL den Bogen umschreiben und später zurückgeben.
     Dazu „heute nicht dabei“: Proben an alle, Gruppeninitiative und Rast übergehen den Charakter, die Belohnung fragt nach. Geflüstertes
     und Handouts des Besitzers bleiben ihm. Mit `security-reviewer`. (eigener Vorschlag) `SP` `SI`
     Gilt je Spieler (alle seine Charaktere und Figuren), Auswahl „Heute“ auf seiner Karte. Kasse aufteilen und Steigerungsphase zählen ihn weiter mit.
     Der Vertreter folgt aufs nächste Stockwerk, sobald alle von ihm geführten Figuren dort sind. Endet seit #215 von selbst mit dem Abend.
210. ✓ **[+] NSC im Gespräch:** Spricht eine Figur, erscheint der Text kurz als Sprechblase über ihr; auf Knopfdruck zeigt die SL ihn stattdessen groß
     mit Porträt und Namen unten im Bild. Schnellwechsel zwischen den NSC der Szene. Der Knopf „NSC“ in den Tabellen legt auf Wunsch gleich
     Bogen und Figur an. Verborgene Figuren, Decknamen, Sprachen und Teilgruppen gelten wie im Protokoll; je Gerät abschaltbar.
     (Owlbear Theatre!, offen aus #152) `PR` `TA` `KA`
     Umgesetzt: NSC-Leiste mit „Groß zeigen“ über dem Chatfeld, Blasen auch für Spielercharaktere, Schalter unter „Dieses Gerät“.
     Auf dem Tisch-Bildschirm folgt das Gesprächsbild seit #215 der Leserichtung.
211. ✓ **[+] Massen-Heilung:** 700 TP frei auf beliebig viele Figuren verteilen: Punkte je Figur mit Restanzeige, „gleichmäßig“ und „bis voll“,
     ein Schritt im Protokoll, der sich zurücknehmen lässt. Dieselbe Verteilung für „Göttliche Macht: Leben bewahren“ (5 × Klerikerstufe,
     höchstens bis zur Hälfte der TP, 9 m); Untote und Konstrukte sind ausgenommen. (offen aus #195, #202) `AN` `PR`
     Umgesetzt: Verbündete in Reichweite stehen von selbst am Wurf, Rest lässt sich in weiteren Schritten vergeben.
     Offen: Massen-Heilung beendet Blindheit, Taubheit und Krankheiten nicht von selbst; höchstens 20 Figuren je Wurf.
212. ✓ **[+] Klassenmerkmale vervollständigen (D&D 5e):** Tollkühner Angriff (Vorteil, dafür Vorteil gegen einen bis zum nächsten Zug), Brutaler
     kritischer Treffer, Verbessertes Göttliches Niederstrecken, keine Zauber und keine Konzentration im Kampfrausch, Geheiligte Waffe,
     Natürliche Erholung der Druiden, Kampfkunst mit Mönchswaffen. Bisher stehen sie nur als Text im Bogen. (offen aus #187, #195) `AN` `BO`
     Offen: Zusatzwürfel beim Schadenswurf ohne Ziel und mit echten Würfeln, Tollkühn für Monster, geheiligte Waffe gilt nicht als magisch.
213. ✓ **[+] Proben und Schriftrollen, letzte Lücken:** Proben auf Zeilen aus „Weitere Fertigkeiten“ (z. B. Latein 40 %) anfordern und in die
     Makroleiste legen; Schriftrolle zu hohen Grades braucht in D&D 5e eine Probe, in Shadowdark jede Rolle die Zauberprobe. Nach #206 und
     #212. (offen aus #191, #196) `WÜ` `BO` `MA`
     Umgesetzt: Probe auf eine Textzeile fragt nur Bögen mit dieser Zeile. Schriftrolle in D&D 5e: Knopf „Lesen“ (Zauberattribut gegen
     SG 10 + Grad), gelungen bleibt sie bis zum Wirken oder zur Rast entziffert, misslungen ist sie verloren; NSC lesen ohne Probe.
     Shadowdark-Rollen zerfallen nach jeder Zauberprobe und sperren nichts.
     Offen: Rollen fremder Klassenlisten; Rollen für Shadowdark, die schon vorher im Bogen lagen, würfeln weiter ohne Probe; Zauberstäbe
     in Shadowdark.
214. ✓ **[+] Mehreres auf einmal bearbeiten:** Rahmen wählt auch Objekte und Lichter; gemeinsam ziehen, kopieren, sperren, zeigen, löschen, ein
     Schritt im Rückgängig. Kontextmenü auch für Objekte, Lichter und Türen. In der Dateiübersicht Schlagworte für mehrere Dateien zugleich.
     Nach #207 und #210. (Foundry v14 Palette, Roll20 Mehrfachauswahl, offen aus #135, #154, #160) `KA` `BI`
     Umgesetzt: Führt eine Figur, rastet sie ein, sonst das gegriffene Objekt. Lichter gehen im Menü an und aus, Verstecken und Sperren lassen
     sie unberührt. Türen reagieren auf den Finger erst beim Loslassen, damit langes Drücken das Menü öffnet.
     Offen: Türen, Wände, Regionen und Kartennotizen in der Auswahl; gemeinsames Drehen und Skalieren.
215. ✓ **[+] Version 1.3:** Probeabend im selben Raum: Tisch-Bildschirm, echte Würfel, ein fehlender Spieler, eingefügtes Monster; dazu
     kurzer Durchgang der übrigen Systeme. Funde beheben, Änderungsliste, Wiki, Vorschau neu veröffentlichen. Als Letztes. `OB`
     Umgesetzt: Kampfabend am echten Server mit SL am Laptop, drei Handys und gedrehtem Tisch-Bildschirm; der Vertreter würfelt mit echten
     Würfeln, rast, schlägt tollkühn zu und verteilt „Leben bewahren“. Fünf Funde behoben (`docs/QA.md`, 105–109).

### Parallel bauen (Phase 12)

Kürzel wie in Phase 7 und 8. In Wellen (höchstens fünf Threads, kein Kürzel doppelt):

1. #206, #207, #208
2. #209, #210, #212
3. #211, #213, #214
4. #215

Geprüft und nicht aufgenommen: Bluetooth-Würfel (nur in manchen Browsern, #206 deckt den Bedarf), bessere Malwerkzeuge und
Effektflächen aus der Foundry-Abstimmung (Effekte bleiben dezent), Einlesen aus D&D Beyond (keine offene Schnittstelle).

Weiter zurückgestellt und bewusst nicht: wie in Phase 10.

## Phase 13: Regelstand 2024 und Vorbereitung ohne Umwege (Recherche 2026-12-24)

Abgeglichen mit Owlbear Rodeo (Blog bis Dezember 2026), Roll20 (Änderungen September bis Dezember 2026), der Foundry-Abstimmung zu v15 und
Wunschlisten von Spielleitungen, dazu die offenen Reste bis Phase 12 und eine Durchsicht von Wiki und Code. Bei Karte und Kampf fehlt
kaum noch etwas. Vier Lücken bleiben: Spieler haben keinen Platz für private Notizen, Monster zaubern nur als Text, jede Karte wird
in mehreren Schritten zur Szene, und D&D-Runden mit den Regeln von 2024 rechnen gegen die Automatik. Reihenfolge = Nutzen am Tisch,
die Punkte zu 2024 stehen zusammen. Funktion vor Leistung, Effekte dezent. Je Punkt ein kurzer Thread und eine PR. In Klammern: Vorbild bzw. Herkunft, am
Ende die Bereiche (Kürzel).

**Entscheidung zu 2024:** Phase 8 schloss einen Wechsel auf SRD 5.2 aus. Das gilt weiter als Wechsel, nicht mehr als Wahl: Ein Abenteuer
stellt „D&D 5e (2014)“ oder „D&D 5e (2024)“ ein, bestehende bleiben unverändert auf 2014. Grundlage ist nur das SRD 5.2.1 (CC BY 4.0,
auch amtlich auf Deutsch), eigene Nennung neben der des SRD 5.1.

216. ✓ **[+] Eigene Notizen der Spieler:** Reiter „Notizen“ auch für Spieler: private Einträge mit Formatierung und Verweisen, die nur der
     Verfasser sieht; je Eintrag „mit der SL teilen“. Bisher gibt es nur das Tagebuch, und auch den Bogen sehen alle. Die SL
     erfährt nicht, dass es private Notizen gibt, auch nicht in Spieleransicht, Suche, Export oder Vertretung. Dem Spieler sagt ein Satz, dass der
     Betreiber des Servers die Datenbank lesen kann. Mit `security-reviewer`. (Wunschlisten, Foundry-Journal) `LI` `SI`
     Umgesetzt: auch der Hinweis, dass ein persönlicher Link der SL an den Platz samt Notizen führt. Offen: Umbenennen einer eigenen
     Notiz zieht Verweise darauf nicht mit, kein Hinweis bei der SL auf neu Geteiltes.
217. ✓ **[+] Monster zaubern:** Das Merkmal „Zauberwirken“ wird zu Knöpfen: jeder genannte Zauber kommt aus dem Kompendium, mit SG,
     Angriffsbonus und Plätzen des Monsters (auch „3/Tag“ und „beliebig oft“); Rettung, Fläche, Konzentration und Gegenzauber laufen wie
     bei Spielern. Gilt für SRD-Monster, eigene und aus Text eingefügte; Unbekanntes bleibt sichtbarer Text. Verdeckt Gewirktes
     bleibt bei der SL. (offen aus #208, Foundry) `KO` `AN`
     Umgesetzt: Zauber werden beim Setzen zu Bogenzeilen (`packages/shared/src/monster-spells.ts`), Knöpfe in der Zugbox und im Bogen;
     ältere Bögen übernehmen sie auf Klick. Auch Spieler wirken Zauber ohne Wurf jetzt per Knopf vom Bogen. Offen: zweites Zaubermerkmal mit
     eigenem Angriffsbonus, Komponenten, Monster-Reaktionen außer Schild und Gegenzauber.
218. ✓ **[+] Von der Karte zur Szene:** Eine oder mehrere Kartendateien auf den Tisch ziehen (am Handy auswählen), jede wird eine Szene: Name aus dem
     Dateinamen, Rastergröße aus Angaben wie „30x20“, sonst aus dem Bild vorgeschlagen; UVTT-Dateien bringen Wände mit. Danach ein
     Fenster mit Raster, Wandvorschlag, Nebel und Dunkelheit statt vier verstreuter Stellen. Neue Szenen bleiben für Spieler verborgen.
     Bild auf eine offene Szene ziehen: Figur, Objekt oder Handout wählen. (Roll20, Owlbear Map Alignment) `SZ` `BI`
     Umgesetzt: Name und Raster aus dem Dateinamen (`30x20`, auch gedreht, oder `[70ppi]`), sonst aus dem Bild. „Szene einrichten“ mit Vorschau,
     auch später aufrufbar. Auch die erste Szene bleibt verborgen, bis die SL sie zeigt. PDFs werden Handouts. Der Knopf „Karten als Szenen
     hinzufügen“ ersetzt den Dungeondraft-Import. Offen: Sechseckraster erkennen, Türen vorschlagen, Ordner ziehen.
219. ✓ **[+] Regelstand 2024, Grundlage:** Auswahl je Abenteuer, Vorgabe 2014. Mit 2024 rechnen anders: Erschöpfung, Überraschung (Nachteil auf
     Initiative statt verlorener Zug), Packen und Stoßen mit Rettungswurf, Heiltrank als Bonusaktion, ein Zauberplatz je Zug, geänderte
     Zustände, Heldenhafte Inspiration. Regelhilfe und SL-Schirm zeigen den passenden Stand; Umstellen nennt vorher die Folgen. Alle
     Unterschiede an einer Stelle in `packages/shared`, nicht verstreut als Abfragen. Jede Regel vor dem Bauen am SRD 5.2.1 prüfen.
     (SRD 5.2.1, Roll20-Bogen 2024) `KF` `AN` `BO`
     Umgesetzt: Unterschiede in `packages/shared/src/edition.ts`, Wahl auf dem SL-Schirm. Dazu Verstecken gegen SG 15, alle Trefferwürfel bei
     langer Rast, Hunger ab dem fünften Tag und Konzentration bis SG 30. Der offizielle deutsche Name ist „Heldische Inspiration“.
     Offen: Heldische Inspiration auf Schadenswürfel und Weitergabe an andere; Nachteil Gepackter nur, wenn der Tisch den Packenden kennt.
220. ✓ **[+] Waffenbeherrschung und Klassenmerkmale 2024:** Beherrschungen der Waffen als Folge am Treffer (z. B. Umstoßen mit Rettung, Schieben,
     Streifen bei Fehlschlag); geänderte Merkmale der Klassen, die der Tisch schon rechnet: Kampfrausch, Niederstrecken, Hinterhältiger
     Angriff, Ki, Metamagie. Nach #219. (SRD 5.2.1) `AN` `BO`
     Umgesetzt: alle acht Eigenschaften, Wahl im Bogen (`weapon-mastery.ts`), kurze Folgen als Marken im Kampf (`combat-marks.ts`), Brutaler Hieb,
     Raffinierter Schlag, Niederstrecken als Zauber, Fokuspunkte, Metamagie 2024. Niederstrecken und Magierrüstung zählen als Zauberplatz des Zugs.
     Offen: Taktischer Meister, weitere Brutale Hiebe ab 13 und zwei zugleich ab 17, Irritieren (Schurke), Zielsuchzauber und
     Verwandelter Zauber, Kampf mit zweihändigen Waffen 2024, Zahl der Göttlichen Macht und Untote vertreiben 2024, waffenloser Schlag
     ohne Mönch; Lahmlegen endet nicht von selbst bei Schaden.
221. ✓ **[+] Kompendium 2024, Zauber und Ausrüstung:** Zauber, Waffen und magische Gegenstände des SRD 5.2.1, wo sie abweichen oder neu sind,
     deutsch und englisch, dazu die Klassenlisten. Suche, Verweise, Schriftrollen und Stäbe nehmen den Stand des Abenteuers; der andere bleibt
     über einen Filter erreichbar. Nach #217 und #219. (SRD 5.2.1) `KO`
     Umgesetzt: 124 geänderte und 22 neue Zauber, 88 geänderte und 19 neue Gegenstände mit eigener ID (`srd24-…`), alle fehlenden Waffen auch
     für 2014. Flächen und Beschwörungen folgen dem Stand (`areaForSpell`, `summonDef`). Offen: helleres Licht von Flamme
     erzeugen; Waffenbeherrschung magischer Waffen mit eigenem Namen (Sonnenklinge,
     Schwurbogen).
222. ✓ **[+] Kompendium 2024, Monster:** Monster des SRD 5.2.1 mit Initiativebonus, Angriffen, Zusatzwirkungen und Zaubern, umbenannte über den
     alten Namen auffindbar; Begegnungen rechnen die Schwierigkeit mit dem EP-Budget von 2024. Mindestens die 303 vorhandenen,
     soweit im SRD 5.2.1 enthalten. Nach #221. (SRD 5.2.1) `KO`
     Umgesetzt: alle 330 Monster deutsch und englisch (`shared/src/srd-monsters-2024/`, ID `srd24-m-…`), die 303 von 2014 bleiben.
     Kompendium, Begegnungen, Zufallsverlies, Gestalten, Vertraute und Begleiter folgen dem Stand; EP-Budget über `rulesOf(edition).encounter`.
     Zustände durch Treffer ohne Rettungswurf und Knöpfe für reine Rettungswurf-Aktionen kamen mit #226, Tempo je Gestalt mit #239.
223. ✓ **[+] Geführte Erstellung und Aufstieg 2024:** Hintergrund mit Attributen und Herkunftstalent, Spezies, zwölf Klassen mit je einer
     Unterklasse des SRD, Waffenbeherrschung, vorbereitete Zauber; Stufenaufstieg mit Talenten. Bögen von 2014 rechnet niemand um, sie
     bekommen einen Hinweis. Nach #220 und #221. (D&D Beyond, SRD 5.2.1) `CH`
     Umgesetzt: eigener Assistent (`chargen-2024.ts`), Merkmale bis Stufe 20 (`levelup-data-2024.ts`), Talente mit Folgen
     (`feats-2024.ts`), Spezies mit Zaubern je Stufe. Die Marke `rulesEdition` am Bogen bestimmt Nutzungen und Kampfstile, das Abenteuer den
     Aufstieg. Offen: Zirkelzauber des Landes, Expertise und Kampfstil-Talente beim Aufstieg, Magische Entdeckungen, Pakt des Buches,
     Wilder Angreifer und Initiativetausch von selbst, Attributsschub auf Stufe 20, Startabenteuer mit Helden von 2024.
224. ✓ **[+] Echte Würfel überall:** Eintragen gilt auch für Kampfvergleiche in Call of Cthulhu und Delta Green, Stabilitätswurf samt Verlust,
     Packen, Verstecken, Schlösser und Fallen. Nachfragen verraten weder SG noch Ergebnis der Gegenseite. Die SL trägt auf Wunsch ihre
     eigenen Würfe ein, je Wurf abwählbar. Mit `security-reviewer`. (offen aus #206) `WÜ` `AN`
     Umgesetzt: Bei angesagten Angriffen trägt der Angreifer Wurf und Schaden gleich ein; sie bleiben bis zur Verteidigung auf dem Server,
     auch vor der SL. Stabilität fragt beide Verluste, es zählt einer. Dazu Hinterhältiger Angriff, Niederstrecken und der zweite Angriff
     durch Spalten. Die SL schaltet es je Gerät im Protokoll ein. Offen: Wiederwürfe, Forcieren, Folgewürfe (Intelligenz,
     Konstitution), Reaktionen und Trefferwürfel.
225. ✓ **[+] Reichweite im Nahkampf:** Gelegenheitsangriffe erkennen 3 m und mehr (Peitsche, Stangenwaffen, große Monster), gemessen ab der
     verlassenen Reichweite des einzelnen Angriffs; die Reichweite zeigt sich dezent beim Ziehen der Figur, für Spieler nur die eigene.
     Bisher zählt nur direkt daneben. `KF`
     Umgesetzt: jede Reichweite eines Bogens zählt für sich (`shared/src/reach.ts`), der Knopf nimmt den passenden Angriff, nichts durch
     Wände; Rahmen beim Ziehen im Kampf, für die SL dazu die Gegner in Reichweite. Neu im Kompendium: Peitsche, Glefe, Hellebarde, Pike,
     Lanze. Offen: Nachteil der Lanze gegen Ziele direkt daneben.
226. ✓ **[+] Version 1.4:** Probeabend mit den Regeln von 2024 am echten Server: die SL bereitet ihn nur aus eigenen Karten vor, Spieler erstellen
     ihre Charaktere geführt, ein zaubernder Gegner, private Notizen; dazu ein Kampf in Call of Cthulhu mit echten Würfeln und ein bestehendes
     Abenteuer mit 2014 als Gegenprobe. Funde beheben, Änderungsliste, Wiki, Vorschau neu veröffentlichen. Als Letztes. `OB`
     Umgesetzt: Zwei hineingezogene Karten, zwei am Tisch erstellte Helden bis Stufe 5, Kampf gegen Schreckenswolf, Magier und Riesenkrokodil,
     Cthulhu mit Würfeln vom Tisch, Datenbank von 1.3 übernommen. Funde: `docs/QA.md`, 110–120. Treffer lösen Zustände
     jetzt selbst aus (`shared/src/hit-effect.ts`, `server/src/hitEffect.ts`).
     Offen: Nur neu gesetzte Monster bringen die Folgen mit; wie viele Ziele ein Monster zugleich hält, zählt niemand; „Jünger des
     Lebens“ rechnet die Heilung nicht hoch.

### Parallel bauen (Phase 13)

Kürzel wie in Phase 7 und 8. In Wellen (höchstens fünf Threads, kein Kürzel doppelt):

1. #216, #218, #219
2. #217, #225
3. #220, #221
4. #222, #223, #224
5. #226

Geprüft und nicht aufgenommen: Türen und Wände in der Mehrfachauswahl, Malwerkzeuge und Effektflächen (selten gebraucht bzw. Effekte
bleiben dezent), Schrittgeräusche, isometrisches Raster, Bögen von 2014 nach 2024 umrechnen (zu viele Entscheidungen des Spielers).

Weiter zurückgestellt und bewusst nicht: wie in Phase 10 und 12.

## Phase 14: Eigenes Material und eigene Regeln (Recherche 2026-12-24)

Abgeglichen mit Roll20 (Änderungen September bis Dezember 2026), der Foundry-Abstimmung zu v15, Owlbear Rodeo (Blog bis Dezember 2026) und
Wunschlisten von Spielleitungen, dazu die offenen Reste aus Phase 13 und eine Suche in Wiki und Code, ob es die Funktion schon gibt. Neues bei
Karte und Licht kann der Tisch bereits. Die Lücken liegen beim Eigenen: Effekte haben nur Name und Dauer, eigene Kompendium-Einträge
hängen an einem Abenteuer, eigene Klassen zählen nur die Stufe hoch, und ein vergessenes Passwort sperrt die Spielleitung aus. Reihenfolge =
Bau-Wellen, darin nach Nutzen. Funktion vor Leistung, Effekte dezent. Je Punkt ein kurzer Thread und eine PR. In Klammern: Vorbild bzw.
Herkunft, am Ende die Bereiche (Kürzel).

227. ✓ **[+] Effekte, die rechnen:** Ein eigener Effekt trägt auf Wunsch Folgen: Bonus oder Würfel auf Angriff, Schaden, Rettung und Proben, RK,
     Bewegung, Vorteil oder Nachteil, Schaden oder Heilung je Runde, dazu ein Symbol an der Figur. Als Vorlage je Abenteuer speicherbar, auch
     außerhalb des Kampfs. Läuft über dieselbe Rechnung wie „Segnen“; in den anderen Systemen gelten nur Felder, die es dort gibt. Verdeckte
     Effekte bleiben bei der SL. Bisher: Name und Runden. (Foundry Active Effects, Wunschlisten: Hausregeln ohne Programmieren) `KF` `AN` `BO`
     Umgesetzt: `shared/src/effects.ts`, `server/src/effects.ts`, Spalten `tokens.effects` und `adventures.effect_templates`; Runden zählen am
     Ende des eigenen Zugs. Offen: Initiative, Schaden von Zaubern mit Rettungswurf, Ausweichen in Prozentsystemen.
228. ✓ **[+] Eigenes Material in jedem Abenteuer:** Eigene Kompendium-Einträge aus den anderen Abenteuern derselben SL übernehmen (wie bei
     den Bausteinen), einzeln oder alle, samt Bild; als Datei sichern und einlesen. Gleichnamige fragen: behalten, ersetzen, beide. Dazu
     Zauber und Gegenstände aus Text einfügen, wie seit #208 bei Monstern. Keine geschützten Texte in Code oder Tests. Mit
     `security-reviewer`. (Foundry-Kompendien, Roll20) `KO` `BI`
     Umgesetzt: „Eigenes Material“ im Kompendium (`server/material.ts`, `CompendiumMaterial.tsx`), Dateien holt `bringFiles.ts` für Bausteine
     und Einträge gleich. Gleichnamig heißt gleiche Art, gleiches System, gleicher Name; Gleiches wird übersprungen. Ersetzen behält die ID.
     Text: `shared/src/entrytext/` für Zauber (D&D 5e, Shadowdark) und magische Gegenstände (D&D 5e).
     Offen: Zauber eines Stabs aus dem Text, Gegenstände für Shadowdark, einzelne Einträge als Datei.
229. ✓ **[+] Passwort ändern und zurücksetzen:** Auf der Übersicht das eigene Passwort ändern (altes nötig) und alle anderen Geräte abmelden.
     Vergessen: ein Befehl auf dem Server setzt es neu, auch in Docker; nichts davon über das Netz. Anleitung in Wiki „Fehlersuche“, wo
     bisher steht, dass es nicht geht. Mit `security-reviewer`. (Durchsicht Wiki) `OB`
     Umgesetzt: Ändern beendet alle Sitzungen und gibt dem eigenen Gerät eine neue, offene Tische fremder Geräte schließen gleich;
     „Andere Geräte abmelden“ geht auch einzeln. `npm run passwort` setzt ein zufälliges Passwort und zeigt es einmal
     (`apps/server/src/passwort.ts`).
230. ✓ **[+] Personen und Orte:** Verzeichnis für alle: Bild, Name, ein Satz, optional Ort und Kalendertag. Die SL deckt Einträge auf, auch
     direkt aus Figur, Gespräch (#210) oder Handout; bis dahin erfahren Spieler nichts, auch nicht über Suche, Verweise oder Vorschläge. Spieler
     ergänzen gemeinsame Anmerkungen. Eigener SL-Teil je Eintrag. Mit Export. Mit `security-reviewer`. (Foundry-Journal, Wunschlisten:
     verknüpfte Notizen) `LI` `SI`
     Umgesetzt: im Reiter Tagebuch; der Ort ist ein anderer Eintrag. „Vorstellen“ im Kartenmenü und Chat, „Ins Verzeichnis“ am Handout, Zähler
     am Reiter für neu Aufgedecktes. Anmerkungen hängen am Recht „Im Tagebuch schreiben“. Offen: Ordner, Aufdecken nur für einzelne Spieler,
     Schritt im Ablaufplan.
231. ✓ **[+] Figur mit mehreren Bildern:** Bis zu acht Bilder je Figur, umschalten im Kartenmenü (Wache schläft, Tür der Kutsche offen, Maske ab);
     Name und Größe wechseln auf Wunsch mit, Werte nicht (das macht „Gestalt wechseln“). Besitzer dürfen bei ihrer Figur umschalten. Spieler
     bekommen nur das gezeigte Bild, nie die Zahl der übrigen. (Roll20: Figuren aus Tabellen) `FI` `KA`
     Umgesetzt: Grundbild plus sieben weitere (`shared/src/looks.ts`, Spalte `tokens.looks`), angelegt im Reiter „Szene“, umgeschaltet dort oder
     im Kartenmenü. Der Besitzer bekommt Bezeichnungen und Bilder seiner Figur, um wählen zu können; alle anderen nur das gezeigte. Der Name
     wechselt auch in der Kampfliste. Offen: einzelne Bilder vor dem Besitzer verbergen, mehrere Figuren zugleich umschalten.
232. ✓ **[+] Monster auffrischen:** Schon gesetzte Monster holen Trefferfolgen, Zauberknöpfe und Rettungswurf-Aktionen aus dem Kompendium nach,
     einzeln, je Szene oder im ganzen Abenteuer. Die Vorschau nennt jede Änderung; laufende TP, Zustände und von Hand Geändertes bleiben. Bearbeitete
     eigene Einträge ziehen so ebenfalls nach. Dazu: gehaltene Ziele zählen, wo der Werteblock eine Höchstzahl nennt. (offen aus #217 und #226,
     Roll20 Compendium Sync) `KO` `KF`
     Umgesetzt: Jeder Monsterbogen merkt sich Eintrag und Stand beim Setzen (`characters.origin`, `apps/server/src/refresh.ts`); nur was
     seither unverändert ist, zieht nach (`packages/shared/src/refresh.ts`). Ältere Bögen finden ihren Eintrag über Name und Werte.
     Unverletzte behalten volle TP, Verletzte ihren Stand. Griffe zählen je Angriff bis zur Höchstzahl im Text (`maxHeld`).
     Offen: Bild und Größe der Figur ziehen nicht nach; umbenannte ältere Bögen ohne Vermerk bleiben außen vor.
233. ✓ **[+] Eigene Klassen, Unterklassen, Völker und Hintergründe:** Die SL legt sie an: Trefferwürfel, geübte Rettungen, Zauberart, Merkmale
     je Stufe mit Nutzungen und Rast. Erstellung und Aufstieg bieten sie an wie die des SRD, für 2014 und 2024. Startpunkt ist eine Kopie des
     SRD-Eintrags. Sie wandern mit dem eigenen Material aus #228. Bisher zählt eine eigene Klasse nur ihre Stufe hoch. Nach #228.
     (D&D Beyond Homebrew, Foundry) `CH`
     Umgesetzt: vier neue Arten im Kompendium mit Feld `build` (`shared/src/builds.ts`), Kopie aus dem SRD je Regelstand (`build-copy.ts`).
     `rulebook.ts` stellt eigene neben eingebaute Einträge; Erstellung, Aufstieg, Vorbereiten und Rast lesen nur noch dort. Der Bogen erkennt
     eigenes Material am Namen, darum darf eine eigene Klasse nicht wie eine des SRD heißen. Material, Datei und Export nehmen es mit.
     Offen: Kampfautomatik der kopierten Merkmale (Kampfrausch, Hinterhältiger Angriff …), Waffenbeherrschung und Kampfstil für eigene Klassen,
     eigene Zauber in den Auswahllisten (bisher nur über Merkmale), Umbenennen zieht Bögen und Unterklassen nicht nach.
234. ✓ **[+] Texte einlesen:** Markdown-Dateien (auch mehrere oder ein ZIP, etwa aus Obsidian) werden Notizen, Handouts oder Personen und Orte;
     Ordner bleiben Ordner, `[[Name]]` wird zum Verweis, unbekannte Verweise bleiben Text. Alles landet zuerst verdeckt. Rückweg: Notizen als
     Markdown sichern. Grenzen für Größe und Zahl, mit `security-reviewer`. Nach #230. (Foundry-Module für Obsidian) `LI`
     Umgesetzt: im Reiter Notizen oder auf den Tisch ziehen, Ziel je Ordner oder Datei wählbar. ZIP und Umwandeln laufen im Browser
     (`textFiles.ts`, `textConvert.ts`), der Server bekommt nur fertige Einträge. Offen: Bilder aus dem ZIP, Ordner für Personen und Orte.
235. ✓ **[+] Berechnete Felder in eigenen Vorlagen:** Eine Zahl ergibt sich aus anderen Feldern (`@{Stärke}/2 + 3`, abrunden, kleinster und größter
     Wert), Würfe nehmen mehrere Felder (`W20 + @{Kampf} + @{Stärke}`), dazu Auswahlfelder. Eigener kleiner Rechner in
     `packages/shared`, kein `eval`; Kreisbezüge meldet der Editor. Bisher kennt ein Wurf nur sein eigenes Feld. (Roll20-Bögen,
     Wunschlisten: Bögen selbst bauen) `BO`
     Umgesetzt: `shared/src/formula.ts` (Rechner), `computed.ts` (Reihenfolge, Kreise). Gerechnet wird beim Lesen des Bogens (`toCharacter`),
     auch das Maximum von Balken; Formeln speichern Schlüssel, der Editor zeigt Bezeichnungen. Auswahl zählt die Zahl am Ende („Geübt = 2“).
     Offen: Bedingungen (wenn … dann), Verweise auf Inventar.
236. ✓ **[+] Echte Würfel, Rest:** Eintragen auch für Wiederwürfe mit Inspiration und Glücksmarke, Forcieren, Folgewürfe in Call of Cthulhu und Delta
     Green, Reaktionen, Trefferwürfel und TP beim Aufstieg. Keine Nachfrage verrät einen Ausgang. Mit `security-reviewer`.
     (offen aus #224) `WÜ` `AN`
     Umgesetzt: Ein Wiederwurf fragt den Schaden gleich mit, wenn er erst jetzt fällig werden könnte. Der Gegenzauber fragt immer nach dem W20,
     auch wenn der Platz reicht, sonst verriete die Frage den Grad. Stabilität fragt ab 5 Punkten Verlust die Intelligenzprobe mit.
     Konstitution (schwere Wunde, Sterben) steht als offene Probe im Protokoll; am nächsten Zugende wirft sie sonst der Server. Dazu
     Realitätsprüfung und Zwischenzeit. Offen: Abwälzen auf Bindungen, Gaben in Mörk Borg, der zweite W20 durch „Schutz“.
237. ✓ **[+] Viele Gegner auf einmal:** Alle gleichen Monster einer Gruppe greifen mit einem Klick an, jedes mit eigenem Wurf, nur wer in Reichweite
     steht und seine Aktion noch hat; das Protokoll fasst zusammen („5 Goblins gegen Ada: 3 Treffer, 14 Schaden“) und klappt auf. Beim
     Setzen TP auf Wunsch aus den Trefferwürfeln statt Durchschnitt. Nach #227 und #232. (Foundry: Mob Attack Tool, HP-Würfeln) `KF` `AN`
     Umgesetzt: Knöpfe „Alle N“ in der Monster-Zug-Box für die Gruppe am Zug (Gruppeninitiative), auch als Mehrfachangriff. Jeder Angriff
     bleibt ein eigener Eintrag (Schild, Trefferfolgen, Rückgängig gelten weiter), die Marke `attack.mob` fasst sie zusammen
     (`packages/shared/src/mob.ts`, `apps/server/src/mob.ts`). „Offene Treffer anwenden“ bucht alle und hält an, sobald ein Ziel fällt.
     Wer nicht angriff und warum, sieht nur die SL. „TP würfeln“ ist ein Haken je Gerät, auch für Begegnungen und Verstärkung.
     Offen: Zauber mit Zauberplatz oder Rettungswurf, Angriffe in Prozentsystemen und Mörk Borg für die ganze Gruppe.
238. ✓ **[+] Erstellung und Aufstieg 2024, Rest:** Expertise und Kampfstil-Talente beim Aufstieg, Zirkelzauber des Landes, Magische Entdeckungen, Pakt des
     Buches, Zauber der Ordnungen Thaumaturg und Magier, Attribute auf Stufe 20; Hügelzwerg 2014 bekommt sein +1 TP je Stufe. „Das stille
     Mühlrad“ auch mit Helden von 2024. Jede Regel am SRD prüfen. Nach #233. (offen aus #223) `CH`
     Umgesetzt: Der Aufstieg fragt alles ab, was die Stufe bringt (`shared/src/levelup-gains.ts`), auch neue Fertigkeiten, geübte Rettungswürfe und
     die Ordnung einer zweiten Klasse; 2014 nach dessen Tabellen. Land und Buch der Schatten stehen im Bogen (`lent-spells.ts`), weil sie nach
     einer Rast wechseln. Der Bonus von Thaumaturg und Magier steckt in den Fertigkeiten (`order-bonus.ts`).
     Offen: Zauber des Hervorrufers im Zauberbuch, freier Zirkelzauber der Natürlichen Erholung und Resistenz nach Land, übrige Anrufungen,
     Magische Geheimnisse 2014 aus allen Listen; vorhandene Hügelzwerge bekommen das +1 TP erst ab dem nächsten Aufstieg.
239. ✓ **[+] Zauber 2024, Rest:** Beschworene Figuren mit Werten je Zaubergrad (Reittier finden, Rieseninsekt, Drachen herbeirufen, belebte
     Gegenstände), wandernde Fläche der Tiergeister, temporäre TP bei Verwandlung, KO-Rettungswurf beim Gegenzauber, Tempo je Gestalt. Jede
     Regel am SRD 5.2.1 prüfen. (offen aus #221 und #222) `KO` `RE`
     Umgesetzt: `shared/src/spirits.ts` baut die Wesen aus bezahltem Platz und Bogen, `shape-speeds.ts` liest das Tempo aus dem Bogentext;
     Unterschiede in `edition.ts` (`forms`, `counterspell`, `areaMoveHits`). Offen: gemischte Größen je Wirken bei belebten Gegenständen,
     Lebensbindung, Heilende Berührung und Feenschritt des Reittiers, Bewegung 0 durch den Netzbolzen, wandernde Wolken und Auren treffen erst
     am Zug, Gegenzauber-Rettungswurf mit echten Würfeln.
240. ✓ **[+] Kampfmerkmale, Rest:** Taktischer Meister, weitere Brutale Hiebe, Irritieren, Zielsuchzauber und Verwandelter Zauber, Göttliche Macht und
     Untote vertreiben 2024, waffenloser Schlag für alle, Wilder Angreifer, Initiativetausch; „Jünger des Lebens“ rechnet in beiden Ständen
     mit, Lahmlegen endet bei Schaden, die Lanze hat ihren Nachteil direkt daneben. Nach #227 und #237. (offen aus #220, #223, #225, #226)
     `AN` `BO`
     Umgesetzt: Was am Treffer hängt, ist ein Knopf am Angriff (Taktischer Meister, Wilder Angreifer, Zielsuchzauber). Neue Marken in
     `combat-marks.ts` (Taumel-, Trümmerhieb, irritiert), Göttlicher Funke und Feinde einschüchtern in `server/src/divinity.ts`, Unterschiede
     in `edition.ts`. Schlaghagel fragt mit echten Würfeln alle Schläge auf einmal. Initiative tauscht man nur vor Kampfbeginn.
     Offen: Göttliches Gespür des Paladins 2024, Schlaf und ähnliche Zauber enden bei Schaden nicht von selbst, Verstärkter Zauber
     würfelt immer der Server.
241. ✓ **[+] Version 1.5:** Probeabend am echten Server mit eigenem Material: Notizen aus Markdown, eigene Unterklasse, Hausregel-Effekt, Monster aus
     einem zweiten Abenteuer, ein Rudel Gegner; dazu eine Runde mit eigener Bogen-Vorlage samt berechneten Feldern, ein altes Abenteuer
     mit aufgefrischten Monstern und das Zurücksetzen des Passworts nach Anleitung. Funde beheben, Änderungsliste, Wiki, Vorschau neu
     veröffentlichen. Als Letztes. `OB`
     Umgesetzt: Update von 1.4 mitten im Kampf, Abenteuer aus 1.3 per Export übernommen und aufgefrischt, Kampf gegen fünf eigene
     Nebelhunde mit eigener Unterklasse und Hausregel-Effekt, Bogen „Raumfahrerin“ am Handy, Passwort nach Anleitung zurückgesetzt.
     Funde: `docs/QA.md`, 121–129. Offen: umbenannte Monster aus der Zeit vor 1.5 nennt „Auffrischen“ nur, zuordnen kann es sie nicht.

### Parallel bauen (Phase 14)

Kürzel wie in Phase 7 und 8. In Wellen (höchstens fünf Threads, kein Kürzel doppelt):

1. #227, #228, #229, #230, #231
2. #232, #233, #234, #235, #236
3. #237, #238, #239
4. #240
5. #241

Geprüft und schon vorhanden: Mehrfachklassen, Blind- und Erschütterungssinn, Schlagworte für Dateien, bedienbare Objekte, Klangstimmung je
Szene, Bewegung anhalten, Raster ausrichten, Protokoll als Datei.

Geprüft und nicht aufgenommen: weitere Aura-Formen (Quadrat, Sechseck), Malwerkzeuge und Effektflächen, Schrittgeräusche, KI-Werkzeuge
(externer Dienst), weitere Regelwerke mit eigener Automatik (#235 deckt den Bedarf besser ab).

Weiter zurückgestellt und bewusst nicht: wie in Phase 10, 12 und 13.

## Phase 15: Weniger Handarbeit im Kampf, Abende ohne Karte (Recherche 2026-12-25)

Abgeglichen mit D&D Beyond (Änderungen September bis Dezember 2026, Fahrplan), Roll20 (Änderungen Oktober bis Dezember 2026), Owlbear Rodeo
(Blog bis Dezember 2026, Liste der Erweiterungen), der Foundry-Abstimmung zu v15 und dem Foundry-Modul Midi-QOL, dazu die offenen Reste bis Phase 14
und eine Suche in Wiki und Code, ob es die Funktion schon gibt. Neue Kartenfunktionen der anderen kann der Tisch bereits. Drei Lücken bleiben:
Merkmale wie Magieresistenz oder Rudeltaktik stehen nur als Text im Bogen und jeden Treffer bucht die SL von Hand; ohne Karte lässt sich kein
Angriff auf ein Ziel würfeln; und bei der Vorbereitung bleiben Wege von Hand (Zufallsbegegnung setzen, höher einsteigen, Bilder in Texten). Reihenfolge =
Bau-Wellen, darin nach Nutzen. Funktion vor Leistung, Effekte dezent. Je Punkt ein kurzer Thread und eine PR. In Klammern: Vorbild bzw.
Herkunft, am Ende die Bereiche (Kürzel).

242. ✓ **[+] Merkmale, die von selbst zählen (D&D 5e):** Magieresistenz, Rudeltaktik, Gefahrengespür, Entrinnen, Vorteil der Völker gegen
     Bezauberung und Gift, Gnomische Gerissenheit, Halblingsglück, Durchhaltevermögen, Untote Zähigkeit, Regeneration (mit der Schadensart, die sie
     aussetzt) und Empfindlichkeit gegen Sonnenlicht wirken auf Rettung, Angriff und TP. Erkannt am Bogentext wie Mehrfachangriff, also auch
     bei eigenen Monstern; der Wurf nennt den Grund, bei Gegnern nur der SL. Beide Regelstände, jede Regel am SRD prüfen.
     (Midi-QOL, Durchsicht Code) `AN`
     Umgesetzt: Erkennung und Regeln in `shared/src/traits.ts`, am Wurf über `traitEdge` (`server/src/traits.ts`), 1 TP statt 0 in `lastStand.ts`,
     Regeneration in `regeneration.ts`, Unterschiede der Regelstände in `edition.ts`. Rettungswürfe wissen jetzt, ob sie gegen Magie gehen
     (`save.magic`). Dazu Tapferkeit, Finstere Hingabe, Duergar, mehrere Köpfe, Trittsicher und Unerbittlich (Eber).
     Offen: Unerbittlicher Kampfrausch, Mächtige Magieresistenz des Rakshasa (besteht immer), Zauberresistenz aus Gegenständen, Haken
     „magisch“ an Fallen, Sonnenlicht aus Zaubern, fließendes Wasser, Durchhaltevermögen beim Fall aus einer Gestalt.
243. **[+] Szene ohne Karte:** Neue Art Szene: Hintergrundbild und Figuren als Karten in Gruppen, Abstand als Stufe (direkt daneben, nah,
     fern) statt Feldern. Die SL schiebt Figuren zwischen Gruppen, Spieler die eigene. Ziele, Angriffe, Reichweite, Zustände und Initiative laufen
     weiter wie auf der Karte, in allen Systemen; was ein Raster braucht (Flächen, Deckung, Bewegung in Metern), wählt man aus der Liste der
     Figuren oder entfällt. Gut lesbar am Handy. Verborgenes bleibt auf dem Server. Mit `security-reviewer`.
     (D&D Beyond: „Non-VTT DM Tools“, Foundry v15 Vignette) `SZ` `KA`
     **Umgesetzt:** Haken „ohne Karte“ beim Anlegen. Bis zu zwölf Gruppen in einer gedachten Reihe, Abstand 1,5 m, 9 m oder 18 m; jede Gruppe hat eine
     feste Stelle, an der alle ihre Figuren stehen (`packages/shared/src/zones.ts`, `apps/server/src/zones.ts`). So gelten Reichweite, Auren,
     Gelegenheitsangriffe, Reiten und Initiative unverändert. Verborgene Gruppen rechnet der Server als Nebel. „Hierher“, Ziehen mit der Maus, „Alle wählen“ für
     Flächenzauber, Menü wie auf der Karte. Entfällt: gesetzte Flächen, Deckung, Wegstoßen, Bewegung in Metern, Wände, Licht, Notizen, Beute und Objekte auf der Karte.
     Offen: Verzweigte Anordnung statt Reihe, Beute und Notizen an einer Gruppe, eine Karte in eine Szene ohne Karte umwandeln.
244. ✓ **[+] Höher einsteigen:** Geführte Erstellung beginnt auf Wunsch auf einer höheren Stufe (D&D 5e 2014 und 2024, Shadowdark): Stufe wählen,
     danach alle Entscheidungen der Aufstiege am Stück, TP nach Durchschnitt oder gewürfelt, Startgeld und Ausrüstung, wo das SRD sie nennt.
     Vorschlag ist die Stufe der Gruppe. Bisher heißt ein Ersatzcharakter auf Stufe 7 sechs Aufstiege nacheinander.
     (D&D Beyond Quickbuilder) `CH`
     Umgesetzt: Die Nachricht der Erstellung trägt je Stufe die Wahl eines Aufstiegs (`start-level.ts`), der Server wendet sie auf einmal an.
     Aufstieg im Bogen und Einstieg teilen sich Regeln (`levelup-apply.ts`) und Oberfläche (`LevelFields.tsx`). Startgold 2024 nach der
     Tabelle im SRD 5.2.1, magische Gegenstände nur als Vorschlag; das SRD 5.1 nennt nichts. Shadowdark bis Stufe 10 mit Talenten und Zaubern.
     Offen: Der Aufstieg im Shadowdark-Bogen bringt weiter nur Stufe und TP.
245. ✓ **[+] Bilder in Texten:** Bilder aus der eigenen Bibliothek in Notizen, Handouts, Tagebuch und „Personen und Orte“ einfügen; beim Einlesen
     von Markdown kommen die Bilder aus dem ZIP mit. Keine fremden Adressen. Ein Spieler lädt ein Bild nur, wenn er den Text sehen darf, in dem es
     steht; Export und Kopie nehmen sie mit, die Speicherübersicht zählt sie als benutzt. Hebt den Ausschluss aus #114 für eigene Bilder auf.
     Mit `security-reviewer`. (D&D Beyond Journals Dezember 2026, offen aus #234) `LI` `BI`
     Umgesetzt: `![Beschreibung](bild:ID)` mit Bild-Knopf in allen formatierten Texten (auch Kartennotizen, Aufgaben, Kalender), eingelesene ZIPs
     bringen ihre Bilder mit, gesicherte Notizen auch. Steht ein Bild in einem Text der SL, prüft der Server bei jedem Abruf, ob der Spieler es
     sieht (`apps/server/src/textImages.ts`). Offen: Breite je Bild, einzelne Bilddateien neben Markdown-Dateien ohne ZIP.
     Für #250: Hausregeln sind ein neuer Textort der SL und gehören in `isTextImage` und `shownImages`; neue Texte der Spieler laufen durch
     `keepImages`. Aufdecken für einzelne Spieler wirkt über `publicLore` von selbst auch auf Bilder. Ordner für Personen und Orte: Beim Einlesen
     bleibt `folder` dort noch leer (`textImport.ts` in Client und Server).
246. ✓ **[+] Sicherung im Browser:** Auf der Übersicht steht, wann zuletzt gesichert wurde und ob es geklappt hat; „Vollsicherung laden“ liefert Datenbank
     samt Bildern und Ton als eine Datei. Nur für das zuerst angelegte Konto und nur mit erneuter Eingabe des Passworts, denn die Datei enthält
     alle Abenteuer und Zugänge. Zurückspielen über einen Befehl auf dem Server, nicht über das Netz, auch in Docker und unter Windows.
     Bisher geht beides nur von Hand oder per Linux-Skript. Mit `security-reviewer`. (Durchsicht Wiki) `OB`
     Umgesetzt: `.tar.gz` im Format von `deploy/sichern.sh`, als Datenstrom gepackt (`fullBackup.ts`, `tar.ts`), ohne laufende SL-Anmeldungen. Das
     Passwort gibt ein Ticket für genau einen Abruf frei. `npm run wiederherstellen` prüft erst alles, legt den alten Stand nach `vorher-<Zeit>/`
     und weigert sich, solange der Spieltisch läuft; CI prüft es in Docker und unter Windows. Offen: Vollsicherung nach Zeitplan ohne Skript.
247. ✓ **[+] Mehr Reaktionen (D&D 5e):** Wie „Schild“ direkt am Treffer angeboten: Unglaubliches Ausweichen, Parieren (auch für Monster), Geschosse abwehren
     bzw. Angriffe umleiten, Schneidende Worte, Höllischer Tadel. Kostet die Reaktion und was das Merkmal verlangt, geht auch mit echten
     Würfeln; dazu der Rettungswurf beim Gegenzauber 2024 von Hand. Angebote verraten nichts über verborgene Gegner. Nach #242.
     (Midi-QOL, offen aus #217, #239) `AN` `KF`
     Umgesetzt: Regeln in `reaction-features.ts` (Schaden nach Reaktionen nur in `targetParts`), Ausführung in `reactionFeatures.ts`, `rebuke.ts`,
     `counterspell.ts`. Spieler erfahren nicht mehr, dass andere reagieren könnten. Offen: Schneidende Worte auf Proben und Zauberschaden,
     „Geschoss umleiten“ und „Felsen fangen“ der Riesen, Höllischer Tadel gegen Zauberflächen, KO-Rettung von SL-Figuren von Hand.
248. ✓ **[+] Vom Würfelergebnis zur Begegnung:** Zeilen wie „2W6 Goblins und 1 Hobgoblin“ in Tabellen erkennt der Tisch über das Kompendium. Knopf
     „Als Begegnung setzen“ am Ergebnis, auch aus Erkundungsrunde und Reise: Figuren verdeckt in der Nähe der Gruppe, auf Wunsch gleich in den Kampf; auf
     der Überlandkarte wählt die SL vorher die Szene. Unbekanntes bleibt sichtbarer Text. (Owlbear Phases, eigener Vorschlag) `TA` `ZT`
     Umgesetzt: Erkennung am Namen (`tableEncounter.ts`: Mehrzahl, Beugung, Zahlwörter, de/en, System und Regelstand der Runde), Anzahl vor
     dem Setzen änderbar; `encounter.place` sucht Plätze rund 9 m von der Gruppe diesseits der Wände (`encounterSpots.ts`), ohne Karte eine andere
     Gruppe. Von der Überlandkarte kommt die Gruppe auf Wunsch mit. Offen: Setzen zurücknehmen in einem Schritt, Rückweg zur Überlandkarte.
249. ✓ **[+] Verlauf des Bogens:** Wer hat wann was geändert (Feld, alt, neu; Gegenstände, Rast, Aufstieg)? Einzelne Schritte zurücknehmen, auch einen
     falschen Aufstieg. Besitzer und SL sehen ihn, Unerkanntes steht für Spieler nur mit Decknamen darin. Begrenzte Länge, nicht im Export. Bisher
     lassen sich nur LP zurücknehmen. Mit `security-reviewer`. (Wunschliste D&D Beyond: Charakterprotokoll) `BO`
     Umgesetzt: Knopf **Verlauf** im Bogen, 100 Einträge je Spielerbogen. Ein Auslöser der Datenbank hält den alten Stand fest, egal welches Modul
     schreibt (`db.ts`, `sheetLog.ts`, `sheetDiff.ts`); gespeichert sind eine Fassung für die SL und eine für Spieler. Zurück geht es wie im
     Protokoll (Drei-Wege-Abgleich). Spieler nur eigene Änderungen und Aufstiege ohne gewürfelte TP, SL alle. Offen: NSC-Bögen, Handel auf beiden Seiten zurücknehmen.
250. ✓ **[+] Nachschlagen und Aufdecken, Rest:** Eigene Einträge der SL in der Regelhilfe (Hausregeln, für alle oder nur auf dem SL-Schirm), auch
     in Strg+K und als Verweisziel. „Personen und Orte“ für einzelne Spieler aufdecken, in Ordner legen, als Schritt im Ablaufplan. Hinweis bei
     der SL, wenn ein Spieler eine Notiz neu teilt. Nach #245. Mit `security-reviewer`. (offen aus #144, #216, #230) `LI`
     Umgesetzt: Hausregeln (`houseRule.*`, Tabelle `house_rules`) stehen oben in Regelhilfe und SL-Schirm. „Personen und Orte“ kennt neben
     `shown` die Auswahl `playerIds`; Ort, Verweise und Bilder folgen je Spieler. Beim Einlesen bleiben die Ordner jetzt auch dort erhalten. Neu
     geteilte Notizen melden sich bei der SL als Hinweis und am Reiter, auch wenn sie zwischen den Sitzungen kamen (gemerkt je Gerät).
     Offen: Hausregeln aus Markdown einlesen und in andere Abenteuer übernehmen.
251. ✓ **[+] Baukasten: Inhalt von Hand und Höhlen:** Fallen, Truhen und Begegnungen in jede selbst gebaute Karte setzen; bisher
     lässt sich nur ändern, was das Zufallsverlies mitbringt. Das Zufallsverlies gibt es auch als Höhle mit Gängen und Kammern. (offen aus #155) `KB`
     Umgesetzt: Werkzeug „Inhalt“ setzt Fallen (Vorlagen nach Stufe), Beute und Begegnungen auf freien Boden, je von Hand, aus dem
     Kompendium oder gewürfelt; auch beim Weiterbearbeiten einer Szene. Höhle (`mapgen/dungeon-cave.ts`): Kammern als ausgefranste Ovale,
     gewundene Gänge, Tümpel, nur Geheimdurchgänge statt Türen. Offen: schon Gespeichertes im Baukasten anzeigen, Tiere als Höhlenbewohner,
     Setzen und Malen per Tastatur.
252. ✓ **[+] Schaden von selbst buchen:** Schalter der SL je Abenteuer, Vorgabe aus: Steht der Treffer fest und ist keine Reaktion mehr offen,
     zieht der Server den Schaden ab, bei Rettungswürfen nach jedem Wurf (halb, Resistenzen, temporäre TP wie bisher); Heilung mit Ziel ebenso.
     Wahlweise nur gegen Gegner, dann entscheidet die SL bei Spielerfiguren weiter selbst. Alles bleibt im Protokoll zurücknehmbar, nichts zählt doppelt.
     Gilt in allen Systemen mit Angriff auf ein Ziel. Nach #247. (Midi-QOL) `AN` `PR`
     Umgesetzt: Schalter im Reiter „Spieler“ (aus, nur an Gegnern, an allen). `booking.ts` geht nach jeder Aktion die geänderten Würfe durch und bucht
     wie ein Klick der SL; wartet auf Reaktionen, bis jemand „Keine Reaktion“ wählt oder der Zug wechselt. Ändert sich der Wurf später
     (Niederstrecken, Wiederwurf, Omen), wird zurückgenommen und neu gebucht. Offen: Vorräte (Massen-Heilung), tödliche Treffer und verdeckte Würfe bleiben von Hand.
253. ✓ **[+] Eigene Klassen, Rest:** Kopierte Merkmale bringen die Kampfautomatik der eingebauten mit (Kampfrausch, Hinterhältiger Angriff,
     Niederstrecken …), dazu Kampfstil und Waffenbeherrschung; eigene Zauber stehen in den Auswahllisten ihrer Klassen; Umbenennen zieht Bögen und
     Unterklassen nach. Nach #244, #247 und #249. (offen aus #233) `CH` `BO`
     Umgesetzt: Merkmale tragen auf Wunsch eine Regel („Zählt wie“, `own-rules.ts`), sonst entscheidet der Name; Kopien bringen sie mit. Der Bogen merkt
     sich „Regel:Stufe“ in `ownRules`, die nur der Server schreibt (`ownRules.ts`), gleiche Regeln stapeln nicht. Zauber nennen ihre Klassen
     (`classes`, `class-spells.ts`). Umbenennen auch an Zaubern (`build-rename.ts`). Offen: TP der Drakonischen Widerstandskraft, umbenannte
     Merkmale in schon erstellten Bögen, eigene Regeln über die eingebauten hinaus.
254. ✓ **[+] Zauber und Zustände enden von selbst (D&D 5e):** Schlaf, Hypnotisches Muster und ähnliche enden bei Schaden oder durch Wachrütteln
     (Aktion direkt daneben); Schwache und Vollständige Genesung, Heilung und Massen-Heilung nehmen weg, was ihr Text nennt; Verstärkter Zauber auch mit
     echten Würfeln, Göttliches Gespür 2024. Jede Regel am SRD prüfen. Nach #252. (offen aus #211, #240) `AN` `KO`
     Umgesetzt: Rettungswürfe kennen „endet bei Schaden“, „Wachrütteln“ und den zweiten Misserfolg (Schlaf 2024), erkannt am Regeltext, auch in
     alten Bögen (`shared/endings.ts`, `save.ts`). Im Kampf hängt das am Effekt, sonst an der Figur (`tokens.breaks`). `condition.shake`,
     `spell.cure`, Schlaf 2014 als Vorrat nach TP, Gegenzauber weckt wieder. Göttliches Gespür flüstert dem Spieler, Verborgenes erfährt nur die SL.
     Offen: taub, versteinert, Krankheiten, Flüche; Wort der Macht: Heilung; neuer Rettungswurf bei Schaden (Beherrschen, Fürchterlicher Lachanfall);
     Person bezaubern endet bei Angriff; Göttliches Gespür 2014 und als Dauerwirkung; Ablauf nach Spielzeit außerhalb des Kampfs.
255. **[+] Version 1.6:** Probeabend am echten Server: ein Abend ohne Karte in Call of Cthulhu; in D&D 5e ein Ersatzcharakter auf Stufe 5, eine
     Zufallsbegegnung direkt aus der Reise und ein Kampf mit Reaktionen, bei dem Schaden von selbst gebucht wird; Vollsicherung laden und auf einem
     zweiten Server zurückspielen, Update von 1.5. Funde beheben, Änderungsliste, Wiki, Vorschau neu veröffentlichen. Als Letztes. `OB`

### Parallel bauen (Phase 15)

Kürzel wie in Phase 7 und 8. In Wellen (höchstens fünf Threads, kein Kürzel doppelt):

1. #242, #243, #244, #245, #246
2. #247, #248, #249, #250, #251
3. #252, #253
4. #254
5. #255

Geprüft und schon vorhanden: Zustände an der Figur, angeschlagen/besiegt für Spieler sichtbar, Dateien hineinziehen, Bewegung anhalten,
Vorbereitung je Szene, Lichtfarben, Bilder in Tabellen.

Geprüft und zurückgestellt, bis es am Tisch jemand vermisst: Bedingungen in berechneten Feldern (#235), Gruppenangriff für Prozentsysteme und
Mörk Borg (#237), umbenannte Monster aus der Zeit vor 1.5 zuordnen (betrifft nur Altbestand, neu setzen hilft), Traglast, Krankheiten und
Herstellen in D&D 5e.

Geprüft und nicht aufgenommen: Pinsel, Effektflächen und Schrittgeräusche aus der Foundry-Abstimmung (Effekte bleiben dezent).

Weiter zurückgestellt und bewusst nicht: wie in Phase 10, 12, 13 und 14.

## Später / offen
