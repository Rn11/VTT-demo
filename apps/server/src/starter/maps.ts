import { fromTemplate, sampleMap, type Legend, type MapLayout } from '@vtt/shared/mapgen';

/** Karten des Einstiegsabenteuers: Gasthaus aus den Beispielkarten, Mühle und Schrein gezeichnet. */

const INN_SEED = 11;
const MILL_SEED = 23;
const SHRINE_SEED = 5;

const MILL: readonly string[] = [
  'TTTTTTTTTTTTTTTTTTT~~TTTTT',
  'TTgegggggggguggggeg~~ggeTT',
  'TTggggggggggggggggg~~ggggT',
  'Tgggguggggggggggggg~~ggugT',
  'Tggggg############g~~ggegT',
  'Tgeggg#SwwwwQ#bwX#g~~ggggT',
  'Tggggg#BwttwC#www#g~~gugTT',
  'Tguggg#CwttwwDwRw#g~~ggggT',
  'Tggggg#wwwwwP#Qwh#g~~ggggT',
  'Tggggg#BCwwwB#wtw#g~~gegTT',
  'Tggugg####D#######g~~ggggT',
  'Tgggggggggdgggguggg~~ggggT',
  'ddddddddddddddddddwwwwdddd',
  'ddddddddddddddddddwwwwdddd',
  'Tgggegggggggugggggg~~gugTT',
  'TgugggggLggggggggeg~~ggggT',
  'TTggggggggegggggggg~~geTTT',
  'TTTTTTTTTTTTTTTTTTT~~TTTTT',
];

const MILL_LEGEND: Legend = {
  e: ['grass', 'tree'],
  u: ['grass', 'bush'],
  L: ['grass', 'log'],
  D: ['wood', 'door'],
  S: ['wood', 'shelf'],
  Q: ['wood', 'torch'],
  B: ['wood', 'barrel'],
  C: ['wood', 'crate'],
  t: ['wood', 'table'],
  h: ['wood', 'chair'],
  b: ['wood', 'bed'],
  X: ['wood', 'chest'],
  R: ['wood', 'rug'],
  P: ['wood', 'stairs'],
};

const SHRINE: readonly string[] = [
  'xxxxxxxxxxxxxxxxxxxxxxxx',
  'xxxxxxxxxxxxxxxxxxxxxxxx',
  'xxxxxxxxxxxxxxxxxxxxxxxx',
  'xxxxxxxxxxxqf~fqxYfAfYxx',
  'xqfOffqxxxxff~ffxffrffxx',
  'xffffffxxxxf~~~fxIfrfIxx',
  'xfOffffEfffff~ffEffrffxx',
  'xffffffxxxxfffffxIfrfIxx',
  'xqffZfqxxxxZffffxffrffxx',
  'xxxfxxxxxxxqfffqxqfffqxx',
  'xxxfxxxxxxxxxExxxxxxxxxx',
  'xxxfxxxxxxfffffxxxxxxxxx',
  'xxxExxxxxxfBfffxxxxxxxxx',
  'xqfffqxxxxCffffxxxxxxxxx',
  'xffffBxxxxqfffXxxxxxxxxx',
  'xfffffxxxxxxxxxxxxxxxxxx',
  'xffPffxxxxxxxxxxxxxxxxxx',
  'xxxxxxxxxxxxxxxxxxxxxxxx',
];

const SHRINE_LEGEND: Legend = {
  q: ['stone', 'torch'],
  Y: ['stone', 'statue'],
  A: ['carpet', 'altar'],
  I: ['stone', 'pillar'],
  O: ['stone', 'coffin'],
  Z: ['stone', 'bones'],
  E: ['stone', 'door'],
  B: ['stone', 'barrel'],
  C: ['stone', 'crate'],
  X: ['stone', 'chest'],
  P: ['stone', 'stairs'],
};

type DoorTraits = Omit<MapLayout['doors'][number], 'x' | 'y' | 'd'>;

/** Schloss und Verborgenes an der Tür in Feld (x, y). */
export function withDoor(l: MapLayout, x: number, y: number, traits: DoorTraits): MapLayout {
  if (!l.doors.some((d) => d.x === x && d.y === y)) throw new Error(`Keine Tür bei ${x},${y}`);
  return { ...l, doors: l.doors.map((d) => (d.x === x && d.y === y ? { ...d, ...traits } : d)) };
}

export function innMap(): MapLayout {
  const l = sampleMap('tavern', INN_SEED);
  if (!l) throw new Error('Beispielkarte „tavern“ fehlt');
  return l;
}

export const millMap = (): MapLayout =>
  withDoor(fromTemplate(MILL, MILL_LEGEND, MILL_SEED).toLayout(), 13, 7, {
    ...{ locked: true, pickDc: 12, forceDc: 14 },
  });

export function shrineMap(): MapLayout {
  const plain = fromTemplate(SHRINE, SHRINE_LEGEND, SHRINE_SEED).toLayout();
  const hidden = withDoor(plain, 13, 10, { secret: true, findDc: 12 });
  return withDoor(hidden, 16, 6, { locked: true, pickDc: 13, forceDc: 15 });
}
