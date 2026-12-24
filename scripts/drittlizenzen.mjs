// Erzeugt NOTICE aus package-lock.json (Laufzeit-Abhängigkeiten, ohne devDependencies).
// `node scripts/drittlizenzen.mjs` schreibt die Datei, `--check` prüft nur (CI).
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));

const HEADER = `Spieltisch (VTT-demo)
Copyright (c) 2026 Max (Rn11)
Lizenz des Projekts: MIT (siehe LICENSE).

Diese Datei nennt Inhalte und Software Dritter, die mitgeliefert oder ins
Docker-Abbild bzw. den Client eingebaut werden. Sie gelten unter ihren eigenen
Lizenzen.

------------------------------------------------------------------------------
1. System Reference Document 5.1 (Kompendium)
------------------------------------------------------------------------------
packages/shared/src/srd.ts, packages/shared/src/srd-en.ts und
apps/client/src/i18n/rules/dnd5e.ts enthalten Material
aus dem System Reference Document 5.1 ("SRD 5.1") von Wizards of the Coast LLC,
verfügbar unter https://dnd.wizards.com/resources/systems-reference-document.
Das SRD 5.1 ist lizenziert unter der Creative Commons Attribution 4.0
International License: https://creativecommons.org/licenses/by/4.0/legalcode
Änderungen: ins Deutsche übersetzt, gekürzt und in Datenstrukturen übertragen.
Diese Nennung muss bei Weitergabe erhalten bleiben. Für dieses Material gilt
CC BY 4.0, nicht die MIT-Lizenz des Projekts.

Systemreferenzdokument 5.2.1 (Regelstand 2024)
packages/shared/src/edition.ts, srd-2024.ts, spell-classes-2024.ts, srd-spells-2024/,
srd-items-2024/ und srd-monsters-2024/ sowie apps/client/src/i18n/rules/dnd5e-2024.ts:
Dieses Werk enthält Material aus dem Systemreferenzdokument 5.2.1 („SRD 5.2.1“)
von Wizards of the Coast LLC, verfügbar unter https://www.dndbeyond.com/srd. Das
SRD 5.2.1 ist lizenziert gemäß Creative Commons Namensnennung 4.0 International
Public License (verfügbar unter
https://creativecommons.org/licenses/by/4.0/legalcode.de).
Änderungen: gekürzt, umformuliert, teils neu übersetzt und in Regeln des Programms übertragen.

Einträge für Call of Cthulhu, Delta Green und Shadowdark
(packages/shared/src/compendium-systems.ts) sind eigene Inhalte des Projekts.

------------------------------------------------------------------------------
2. Schriften
------------------------------------------------------------------------------
Inter (Rasmus Andersson) und Barlow Semi Condensed (Jeremy Tribby), eingebunden
über @fontsource, stehen unter der SIL Open Font License 1.1
(https://openfontlicense.org).

Ersatzschriften des PDF-Betrachters (aus pdfjs-dist, im Client unter pdfjs/):
Foxit-Schriften (PDFium Authors, BSD-3-Clause) und Liberation Sans (Red Hat,
siehe LICENSE_LIBERATION). Lizenztexte liegen jeweils daneben, ebenso die der
Bild-Dekoder OpenJPEG (BSD-2-Clause) und JBIG2 (PDFium).

------------------------------------------------------------------------------
3. Klänge und Bilder
------------------------------------------------------------------------------
Keine fremden Dateien. Soundeffekte entstehen zur Laufzeit
(apps/client/src/lib/sfxSynth.ts), Beispielkarten und -figuren im Code.
Neue Audiodateien: assets/sounds/CREDITS.md.

------------------------------------------------------------------------------
4. npm-Pakete (Laufzeit)
------------------------------------------------------------------------------
sharp nutzt libvips (@img/sharp-libvips-*, LGPL-3.0-or-later), dynamisch
gelinkt; Quelltext: https://github.com/libvips/libvips. Die Lizenztexte der
Pakete liegen jeweils in node_modules/<paket>/.

Liste erzeugt mit: node scripts/drittlizenzen.mjs (nicht von Hand bearbeiten)
`;

const prefix = 'node_modules/';
const rows = Object.entries(lock.packages)
  .filter(([key, pkg]) => key.includes(prefix) && !pkg.dev && !pkg.link)
  .map(([key, pkg]) => {
    const name = key.slice(key.lastIndexOf(prefix) + prefix.length);
    return `${name}@${pkg.version}  ${pkg.license ?? 'UNBEKANNT'}`;
  });
const unique = [...new Set(rows)].sort((a, b) => a.localeCompare(b));
const text = `${HEADER}\n${unique.join('\n')}\n`;
const target = path.join(root, 'NOTICE');

if (!process.argv.includes('--check')) {
  fs.writeFileSync(target, text);
  console.log(`NOTICE geschrieben (${unique.length} Pakete).`);
  process.exit(0);
}
const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
if (current !== text) {
  console.error('NOTICE veraltet: node scripts/drittlizenzen.mjs ausführen.');
  process.exit(1);
}
const unknown = unique.filter((row) => row.endsWith('UNBEKANNT'));
if (unknown.length > 0) {
  console.error(`Pakete ohne Lizenzangabe:\n${unknown.join('\n')}`);
  process.exit(1);
}
