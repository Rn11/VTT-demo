import { fromTemplate, type Legend, type MapLayout } from '@vtt/shared/mapgen';
import { withDoor } from '../maps';

/** Karten zu „Die Glocke unter dem Watt“: Gasthof, Kapelle am Deich und die Gruft darunter. */

const INN_SEED = 31;
const CHAPEL_SEED = 47;
const CRYPT_SEED = 13;

/** Gemeinsame Zeichen; jede Karte ergänzt ihren Boden. */
const HOUSE: Legend = {
  D: ['wood', 'door'],
  S: ['wood', 'shelf'],
  Q: ['wood', 'torch'],
  B: ['wood', 'barrel'],
  F: ['stone', 'campfire'],
  t: ['wood', 'table'],
  h: ['wood', 'chair'],
  b: ['wood', 'bed'],
  X: ['wood', 'chest'],
  R: ['wood', 'rug'],
  e: ['grass', 'tree'],
  u: ['grass', 'bush'],
};

const INN: readonly string[] = [
  'gggggggggggggggggggggg',
  'g####################g',
  'g#SwBwwFwwwwQ#bwwwSt#g',
  'g#wwwwwwwwwwwDwwRwwh#g',
  'g#ttttwwwhtww#wwwwwQ#g',
  'g#wwwwwwwwwww#Xwwwww#g',
  'g#wwwwwwwwwww########g',
  'g#whtwwwwhtww#bwwwwb#g',
  'g#wwwwwwwwwwwDwwRwww#g',
  'g#whtwwwwwwwQ#wwwwwQ#g',
  'g#wwwwwwwwwww#bwwwwt#g',
  'g######D#############g',
  'gggggggdgggguggggggggg',
  'dddddddddddddddddddddd',
  'gggugggggggggegggggugg',
];

const CHAPEL: readonly string[] = [
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~ssss~~~~~~~~~~ssssss~~~~',
  'sssssggggssssssssssggggssss~',
  'sggggggggggggggggggggggggss~',
  'sgggggg###########gggggggss~',
  'sgOgOgg#qfrAfq#KP#gggggggss~',
  'sgggggg#ffrffY#ff#gguggggss~',
  'sgOgZgg#HHrHHf#Cf#gg######s~',
  'sgggggg#ffrfffEff#gg#bwwS#s~',
  'sgOgOgg#HHrHHf#qf#gg#wtwQ#s~',
  'sgggggg###E#######gg#hwwX#s~',
  'sggOgOggggdggggggggg##D###s~',
  'sggggggggudddddddddddddggss~',
  'sggOgOggggdgggggggggegggggs~',
  'gggggggggGdgggeggggggggggss~',
  'dddddddddddddddddddddddddss~',
  'gggugggggggggegggggggggggss~',
  'ssssggggssssssssssssssssss~~',
];

const CHAPEL_LEGEND: Legend = {
  ...HOUSE,
  q: ['stone', 'torch'],
  A: ['carpet', 'altar'],
  Y: ['stone', 'statue'],
  H: ['stone', 'chair'],
  O: ['grass', 'boulder'],
  Z: ['dirt', 'rubble'],
  E: ['stone', 'door'],
  C: ['stone', 'crate'],
  K: ['stone', 'shelf'],
  P: ['stone', 'stairs'],
  G: ['grass', 'bush'],
};

const CRYPT: readonly string[] = [
  'xxxxxxxxxxxxxxxxxxxxxxxxxx',
  'xxxxxxxxxxxxxxxxkkkkkkxxxx',
  'xqfOfqxxxxxxxxxkk~~~~kkxxx',
  'xfPfffxxxxxxxxxk~~~~~~kkxx',
  'xffffZEffff~~~Ek~~~~~~~kxx',
  'xfOfOfxxxfxxxxxkk~~~~~kkxx',
  'xqfffqxxxfxxxxxxkkk~~kkkxx',
  'xxxxxxxxxfxxxxxxxkkkkkkxxx',
  'xxxxxxxxxExxxxxxxxxkkkxxxx',
  'xxxxxxxqfffqxxxxxxxxxxxxxx',
  'xxxxxxxfBffCxxxxxxxxxxxxxx',
  'xxxxxxxBfffZxxxxxxxxxxxxxx',
  'xxxxxxxxxxxxxxxxxxxxxxxxxx',
];

const CRYPT_LEGEND: Legend = {
  q: ['stone', 'torch'],
  O: ['stone', 'coffin'],
  Z: ['stone', 'bones'],
  E: ['stone', 'door'],
  P: ['stone', 'stairs'],
  B: ['stone', 'barrel'],
  C: ['stone', 'crate'],
};

/** Die SG zählen nur für Bögen mit W20; Ermittler würfeln auf ihre Geschicklichkeit bzw. Stärke. */
const LOCK = { locked: true, pickDc: 13, forceDc: 14 } as const;

export type BellScene = 'inn' | 'chapel' | 'crypt';

export const bellMaps = (): Record<BellScene, MapLayout> => ({
  inn: withDoor(fromTemplate(INN, HOUSE, INN_SEED).toLayout(), 13, 3, LOCK),
  chapel: withDoor(fromTemplate(CHAPEL, CHAPEL_LEGEND, CHAPEL_SEED).toLayout(), 10, 10, LOCK),
  crypt: withDoor(fromTemplate(CRYPT, CRYPT_LEGEND, CRYPT_SEED).toLayout(), 9, 8, LOCK),
});
