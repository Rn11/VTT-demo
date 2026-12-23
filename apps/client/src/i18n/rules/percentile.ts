import { COMMON_CONDITIONS } from './common';
import type { RuleBook } from './types';

/** Call of Cthulhu und Delta Green: Kurzfassungen, komplett selbst geschrieben. */

export const COC7: RuleBook = {
  conditions: COMMON_CONDITIONS,
  entries: [
    {
      key: 'levels',
      group: 'checks',
      title: ['Erfolgsgrade', 'Levels of success'],
      text: [
        '| Ergebnis | W100 |\n| --- | --- |\n| Kritisch | 01 |\n| Extrem | bis ein Fünftel des Werts |\n| Schwierig | bis zur Hälfte |\n| Normal | bis zum Wert |\n| Patzer | 100, bei Zielwert unter 50 schon ab 96 |\n\nDie SL verlangt bei harten Aufgaben einen schwierigen oder extremen Erfolg.',
        '| Result | d100 |\n| --- | --- |\n| Critical | 01 |\n| Extreme | up to a fifth of the value |\n| Hard | up to half |\n| Regular | up to the value |\n| Fumble | 100, or 96 and up if the target is below 50 |\n\nFor tough tasks the GM asks for a hard or extreme success.',
      ],
    },
    {
      key: 'bonus',
      group: 'checks',
      title: ['Bonus- und Strafwürfel', 'Bonus and penalty dice'],
      text: [
        'Einen zusätzlichen Zehnerwürfel werfen. Bonus: der niedrigere Zehner zählt. Strafe: der höhere. Beides hebt sich eins zu eins auf.',
        'Roll an extra tens die. Bonus: the lower tens counts. Penalty: the higher. They cancel one for one.',
      ],
    },
    {
      key: 'push',
      group: 'checks',
      title: ['Forcierter Wurf', 'Pushed roll'],
      text: [
        'Eine misslungene Fertigkeitsprobe darf man einmal wiederholen, wenn man beschreibt, was man anders macht oder riskiert. Misslingt sie wieder, kommt es schlimmer. Nicht im Kampf und nicht bei Stabilität oder Glück.',
        'A failed skill roll may be tried once more if you describe what you do differently or risk. If it fails again, things get worse. Not in combat and not for Sanity or Luck.',
      ],
    },
    {
      key: 'luck',
      group: 'checks',
      title: ['Glück ausgeben', 'Spending Luck'],
      text: [
        'Nach einer Probe 1:1 Glück ausgeben, um das Ergebnis zu senken. Nicht bei Stabilität, Glück, Patzern und forcierten Würfen. Gibt keinen Steigerungshaken.',
        'After a roll spend Luck 1:1 to lower the result. Not for Sanity, Luck, fumbles and pushed rolls. Earns no improvement tick.',
      ],
    },
    {
      key: 'improve',
      group: 'checks',
      title: ['Steigerungsphase', 'Improvement phase'],
      text: [
        '- Haken: Fertigkeit gelungen, ohne Bonuswürfel und ohne Glück.\n- Nach der Sitzung W100 je Haken: über dem Wert oder über 95 gibt es 1W10 dazu.\n- Erreicht eine Fertigkeit 90: 2W6 Stabilität zurück.\n- Glück: W100 über dem Glückswert gibt 1W10.',
        '- Tick: skill succeeded without a bonus die and without Luck.\n- After the session d100 per tick: above the value or above 95 adds 1d10.\n- A skill reaching 90 restores 2d6 Sanity.\n- Luck: d100 above current Luck adds 1d10.',
      ],
    },
    {
      key: 'opposed',
      group: 'checks',
      title: ['Vergleichende Probe', 'Opposed roll'],
      text: [
        'Beide würfeln, der bessere Erfolgsgrad gewinnt. Bei gleichem Grad entscheidet der höhere Wert.',
        'Both roll, the better level of success wins. On equal levels the higher value decides.',
      ],
    },
    {
      key: 'sanity',
      group: 'checks',
      title: ['Stabilität verlieren', 'Losing Sanity'],
      text: [
        '- W100 gegen die aktuelle Stabilität. „1/1W6“ heißt: 1 bei Erfolg, 1W6 bei Misserfolg.\n- 5 oder mehr auf einmal: Intelligenzprobe. Gelingt sie, versteht man das Grauen und verfällt vorübergehend dem Wahnsinn.\n- Ein Fünftel der Stabilität an einem Tag verloren: Wahnsinn auf unbestimmte Zeit.\n- 0: dauerhaft wahnsinnig.',
        '- d100 against current Sanity. “1/1d6” means 1 on a success, 1d6 on a failure.\n- 5 or more at once: Intelligence roll. On a success you grasp the horror and go temporarily insane.\n- A fifth of your Sanity lost within a day: indefinite insanity.\n- 0: permanently insane.',
      ],
    },
    {
      key: 'round',
      group: 'actions',
      title: ['Kampfrunde', 'Combat round'],
      text: [
        '- Reihenfolge nach Geschicklichkeit; wer eine Waffe schussbereit hat, kommt früher dran.\n- Je Runde eine Handlung: angreifen, Manöver, fliehen, zaubern oder etwas anderes tun.\n- Wer im Nahkampf angegriffen wird, weicht aus oder schlägt zurück.',
        '- Order by Dexterity; whoever has a firearm at the ready goes earlier.\n- One action per round: attack, maneuver, flee, cast or do something else.\n- Whoever is attacked in melee dodges or fights back.',
      ],
    },
    {
      key: 'melee',
      group: 'actions',
      title: ['Ausweichen oder zurückschlagen', 'Dodge or fight back'],
      text: [
        '- **Ausweichen:** bei gleichem Erfolgsgrad gewinnt, wer ausweicht.\n- **Zurückschlagen:** bei gleichem Erfolgsgrad gewinnt der Angreifer; sonst trifft der Bessere.\n- In der Unterzahl: Hat man sich in der Runde schon gewehrt, bekommen weitere Nahkampfangriffe einen Bonuswürfel.',
        '- **Dodge:** on equal levels the dodger wins.\n- **Fight back:** on equal levels the attacker wins; otherwise the better one hits.\n- Outnumbered: once you have defended this round, further melee attacks get a bonus die.',
      ],
    },
    {
      key: 'firearms',
      group: 'combat',
      title: ['Schusswaffen und Deckung', 'Firearms and cover'],
      text: [
        '- Grundreichweite: normaler Erfolg; bis doppelt: schwierig; bis vierfach: extrem.\n- Bonuswürfel: gezielt, aus nächster Nähe, sehr großes Ziel.\n- Strafwürfel: Ziel in Deckung, schnell bewegt, mehrere Schüsse in einer Runde.\n- In Deckung werfen: Ausweichen; bei Erfolg bekommt der Schütze einen Strafwürfel. Kostet in jedem Fall den nächsten Angriff.',
        '- Base range: regular success; up to double: hard; up to four times: extreme.\n- Bonus die: aimed, point-blank, very large target.\n- Penalty die: target in cover, moving fast, several shots in a round.\n- Dive for cover: Dodge; on a success the shooter takes a penalty die. Either way you forfeit your next attack.',
      ],
    },
    {
      key: 'wounds',
      group: 'combat',
      title: ['Wunden und Heilung', 'Wounds and healing'],
      text: [
        '- **Schwere Wunde:** mindestens die Hälfte der maximalen TP durch einen Angriff. Man geht zu Boden und bleibt nur mit einer Konstitutionsprobe wach.\n- **0 TP mit schwerer Wunde:** im Sterben, jede Runde Konstitutionsprobe oder tot. Erste Hilfe verschafft Zeit.\n- **0 TP ohne schwere Wunde:** bewusstlos.\n- Erste Hilfe heilt 1 TP, Medizin 1W3; ohne schwere Wunde kommt 1 TP je Tag zurück.',
        '- **Major wound:** at least half of maximum HP from one attack. You fall and stay awake only with a Constitution roll.\n- **0 HP with a major wound:** dying, Constitution roll every round or dead. First Aid buys time.\n- **0 HP without a major wound:** unconscious.\n- First Aid heals 1 HP, Medicine 1d3; without a major wound 1 HP returns per day.',
      ],
    },
    {
      key: 'difficulty',
      group: 'checks',
      gm: true,
      title: ['Schwierigkeit festlegen', 'Setting the difficulty'],
      text: [
        '- **Normal:** eine Herausforderung für Durchschnittsmenschen.\n- **Schwierig:** fordert auch Fachleute; bei Gegenspielern ab Wert 50.\n- **Extrem:** an der Grenze des Möglichen; bei Gegenspielern ab Wert 90.\n- Hinweise, ohne die es nicht weitergeht, besser ohne Wurf geben: Der Wurf entscheidet dann, wie lange es dauert oder wer es bemerkt.',
        '- **Regular:** a challenge for ordinary people.\n- **Hard:** tests even professionals; against opponents with 50 or more.\n- **Extreme:** at the edge of the possible; against opponents with 90 or more.\n- Give away clues the story depends on without a roll: let the roll decide how long it takes or who notices.',
      ],
    },
  ],
};

export const DELTA_GREEN: RuleBook = {
  conditions: COMMON_CONDITIONS,
  entries: [
    {
      key: 'tests',
      group: 'checks',
      title: ['Proben', 'Tests'],
      text: [
        '- W100 höchstens so hoch wie der Wert: Erfolg.\n- Kritischer Erfolg: 01 oder ein gelungener Pasch (11, 22, 33 …).\n- Patzer: 100 oder ein misslungener Pasch.\n- Nur unter Druck würfeln. Mit Ruhe und Werkzeug reicht ein ausreichend hoher Wert.',
        '- d100 no higher than the value: success.\n- Critical success: 01 or a successful double (11, 22, 33 …).\n- Fumble: 100 or a failed double.\n- Roll only under pressure. With time and tools a high enough skill is sufficient.',
      ],
    },
    {
      key: 'modifiers',
      group: 'checks',
      title: ['Modifikatoren', 'Modifiers'],
      text: [
        '| Umstände | Wert |\n| --- | --- |\n| Sehr günstig | +40 % |\n| Günstig | +20 % |\n| Ungünstig | −20 % |\n| Sehr ungünstig | −40 % |',
        '| Circumstances | Value |\n| --- | --- |\n| Very favorable | +40% |\n| Favorable | +20% |\n| Unfavorable | −20% |\n| Very unfavorable | −40% |',
      ],
    },
    {
      key: 'improve',
      group: 'checks',
      title: ['Steigerungsphase', 'Improvement phase'],
      text: [
        'Misslungene Fertigkeiten bekommen einen Haken. Nach der Sitzung steigt jede davon um 1W4.',
        'Failed skills get a tick. After the session each of them rises by 1d4.',
      ],
    },
    {
      key: 'opposed',
      group: 'checks',
      title: ['Vergleichende Probe', 'Opposed test'],
      text: [
        'Beide würfeln. Ein kritischer Erfolg schlägt einen normalen; bei gleicher Art gewinnt der höhere gelungene Wurf.',
        'Both roll. A critical beats a regular success; within the same kind the higher successful roll wins.',
      ],
    },
    {
      key: 'sanity',
      group: 'checks',
      title: ['Geistige Gesundheit', 'Sanity'],
      text: [
        '- W100 gegen die aktuelle geistige Gesundheit. „1/1W6“ heißt: 1 bei Erfolg, 1W6 bei Misserfolg.\n- 5 oder mehr auf einmal: vorübergehender Wahnsinn, also fliehen, kämpfen oder erstarren.\n- Bruchpunkt erreicht: neue Störung, der neue Bruchpunkt ist aktuelle Gesundheit − Willenskraft.\n- Auf eine Bindung abwälzen: 1W4 Willenskraftpunkte zahlen, Verlust und Bindung sinken um so viel.',
        '- d100 against current Sanity. “1/1d6” means 1 on a success, 1d6 on a failure.\n- 5 or more at once: temporary insanity, so flee, fight or freeze.\n- Breaking point reached: a new disorder, the new breaking point is current Sanity − Power.\n- Project onto a bond: pay 1d4 willpower points, loss and bond both drop by that much.',
      ],
    },
    {
      key: 'turn',
      group: 'actions',
      title: ['Handlungen im Kampf', 'Actions in combat'],
      text: [
        'Reihenfolge nach Geschicklichkeit, eine Handlung je Runde:\n\n- **Angreifen**, auch gezielt auf eine Stelle (erschwert).\n- **Zielen:** +20 % auf den nächsten Angriff, solange man nicht getroffen wird.\n- **Ausweichen** oder **zurückschlagen:** gilt gegen alle Nahkampfangriffe der Runde und kostet die Handlung.\n- **Entwaffnen**, **festhalten**, **losreißen**.\n- **Bewegen**, **abwarten** oder etwas anderes tun.',
        'Order by Dexterity, one action per turn:\n\n- **Attack**, also a called shot (harder).\n- **Aim:** +20% on the next attack unless you are hit.\n- **Dodge** or **fight back:** counts against all melee attacks this turn and costs the action.\n- **Disarm**, **pin**, **escape**.\n- **Move**, **wait** or do something else.',
      ],
    },
    {
      key: 'lethality',
      group: 'combat',
      title: ['Tödlichkeit', 'Lethality'],
      text: [
        'Schwere Waffen haben einen Tödlichkeitswert in Prozent. Nach dem Treffer W100: höchstens so hoch wie der Wert, und ein Mensch ist sofort tot. Sonst beide Zehnseiter addieren (0 zählt als 10), das ist der Schaden.',
        'Heavy weapons have a lethality rating in percent. After a hit roll d100: no higher than the rating and a human dies at once. Otherwise add both ten-sided dice (0 counts as 10) as damage.',
      ],
    },
    {
      key: 'cover',
      group: 'combat',
      title: ['Deckung und Schutz', 'Cover and armor'],
      text: [
        'Deckung und Schutzkleidung ziehen Punkte vom Schaden ab. Je dicker das Material, desto mehr: eine Autotür wenig, eine Betonmauer viel. Panzerbrechende Munition ignoriert einen Teil. Die SL legt den Wert fest.',
        'Cover and body armor subtract points from damage. The thicker the material the more: a car door little, a concrete wall a lot. Armor-piercing rounds ignore part of it. The GM sets the value.',
      ],
    },
    {
      key: 'wounds',
      group: 'combat',
      title: ['Wunden und Willenskraft', 'Wounds and willpower'],
      text: [
        '- Betäubt, etwa durch Elektroschocker oder Blendgranate: keine Handlung, bis eine Konstitutionsprobe (×5) gelingt.\n- 1 oder 2 TP: bewusstlos. 0 TP: tot.\n- Erste Hilfe heilt 1W4 TP, einmal je Verletzung.\n- 1 oder 2 Willenskraftpunkte: Zusammenbruch, alles −20 %. 0: bewusstlos.',
        '- Stunned, for example by a stun gun or flash grenade: no action until a Constitution test (×5) succeeds.\n- 1 or 2 HP: unconscious. 0 HP: dead.\n- First Aid heals 1d4 HP, once per injury.\n- 1 or 2 willpower points: breakdown, everything at −20%. 0: unconscious.',
      ],
    },
    {
      key: 'no-roll',
      group: 'checks',
      gm: true,
      title: ['Wann ohne Wurf?', 'When not to roll'],
      text: [
        '- Ohne Zeitdruck und Gefahr: gelingt, wenn der Wert zur Aufgabe passt.\n- Hinweise, ohne die es nicht weitergeht, immer geben. Der Wurf entscheidet über Zeit, Lärm und Spuren.\n- Stabilitätsverlust nach Schwere: Gewalt gesehen 0/1, Leiche eines Freundes 1/1W4, Unnatürliches je nach Wesen von 0/1 bis weit über 1/1W6.',
        '- No time pressure or danger: succeeds if the skill fits the task.\n- Always hand out clues the story depends on. Let the roll decide time, noise and traces.\n- Sanity loss by severity: witnessed violence 0/1, a friend’s body 1/1d4, the unnatural anywhere from 0/1 to far beyond 1/1d6.',
      ],
    },
  ],
};
