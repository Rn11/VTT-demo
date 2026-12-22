import { heightInUnits, heightOf, type Scene, type Token } from '@vtt/shared';
import { t } from '../i18n';

/** Kurzname eines Stockwerks: „EG“, „2. OG“, „1. UG“. */
export function floorLabel(floor: number): string {
  if (floor === 0) return t('floorGround');
  return t(floor > 0 ? 'floorUp' : 'floorDown', { n: String(Math.abs(floor)) });
}

const number = (n: number): string => String(n).replace('.', t('decimalMark'));

/** Höhe einer Figur für die Anzeige („▲ 9 m“, „▼ 3 m“); leer am Boden. */
export function heightLabel(
  token: Pick<Token, 'elevation'>,
  scene: Pick<Scene, 'gridDistance' | 'gridUnit'>,
): string {
  const cells = heightOf(token);
  if (cells === 0) return '';
  const units = Math.abs(heightInUnits(cells, scene));
  return `${cells > 0 ? '▲' : '▼'} ${number(units)} ${scene.gridUnit}`;
}
