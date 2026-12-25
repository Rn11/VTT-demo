import {
  HIT_DIE_SIZES,
  hdSpentKey,
  optionName,
  type SheetChange,
  type SheetItemBit,
  type SheetLogEntry,
  type SheetLogValue,
} from '@vtt/shared';
import { barMaxKey, getTemplate, type SheetField } from '@vtt/shared/sheets';
import { sheetText, t, type TextKey } from '../i18n';

/** Verlauf des Bogens in Worten (Felder heißen wie in der Vorlage). */

const NONE = '–';

function fieldOf(templateId: string, key: string): { field?: SheetField; label: string } {
  const fields = getTemplate(templateId).sections.flatMap((s) => s.fields);
  const field = fields.find((f) => f.key === key);
  if (field) return { field, label: sheetText(field.label) };
  const bar = fields.find((f) => f.type === 'bar' && barMaxKey(f.key) === key);
  if (bar) return { label: t('sheetLogMax', { name: sheetText(bar.label) }) };
  const slot = /^slot(Max)?(\d)$/.exec(key);
  if (slot) return { label: t(slot[1] ? 'slotMax' : 'slotLeft', { level: slot[2]! }) };
  const die = HIT_DIE_SIZES.find((d) => hdSpentKey(d) === key);
  // Feld einer inzwischen geänderten Vorlage: Der Schlüssel ist besser als nichts.
  return { label: die ? t('sheetLogHitDice', { die: `${t('diceLetter')}${die}` }) : key };
}

function valueText(v: SheetLogValue, field?: SheetField): string {
  if (v === null || v === false) return NONE;
  if (v === true) return '✓';
  return field?.type === 'select' ? optionName(String(v)) : String(v);
}

const step = (label: string, from: string, to: string): string => `${label}: ${from} → ${to}`;

const FLAGS = {
  equipped: ['sheetLogEquipped', 'sheetLogUnequipped'],
  attuned: ['sheetLogAttuned', 'sheetLogUnattuned'],
  prepared: ['sheetLogPrepared', 'sheetLogUnprepared'],
} as const satisfies Record<string, readonly [TextKey, TextKey]>;

function bitText(bit: SheetItemBit): string {
  switch (bit.prop) {
    case 'name':
      return t('sheetLogRenamed', { name: bit.from || NONE });
    case 'qty':
      return step(t('itemQty'), bit.from, bit.to);
    case 'uses':
      return step(t('sheetLogUses'), bit.from || NONE, bit.to || NONE);
    case 'note':
      return t('sheetLogNote');
    case 'stats':
      return t('sheetLogStats');
    default:
      return t(FLAGS[bit.prop][bit.on ? 0 : 1]);
  }
}

export function changeText(templateId: string, c: SheetChange): string {
  switch (c.t) {
    case 'field': {
      const { field, label } = fieldOf(templateId, c.key);
      return step(label, valueText(c.from, field), valueText(c.to, field));
    }
    case 'name':
      return step(t('name'), c.from, c.to);
    case 'custom':
      return step(c.label || NONE, c.from || NONE, c.to || NONE);
    case 'gain':
    case 'loss':
      return `${c.t === 'gain' ? '+' : '−'} ${c.qty === 1 ? '' : `${c.qty}× `}${c.name || NONE}`;
    case 'item':
      return `${c.name || NONE}: ${c.bits.map(bitText).join(', ')}`;
    case 'condition':
      return `${c.on ? '+' : '−'} ${t(`cond_${c.condition}` as TextKey)}`;
    case 'form':
      return step(t('sheetLogForm'), c.from ?? t('sheetLogOwnForm'), c.to ?? t('sheetLogOwnForm'));
    case 'quickRolls':
      return t('sheetLogQuickRolls');
    case 'more':
      return t('sheetLogMore', { count: c.count });
  }
}

export const causeText = ({ cause }: Pick<SheetLogEntry, 'cause'>): string =>
  t(`sheetCause_${cause}`);

/** Uhrzeit, an anderen Tagen mit Datum. */
export function logTime(at: number, now = Date.now()): string {
  const day = (ms: number) => new Date(ms).toDateString();
  const time = { hour: '2-digit', minute: '2-digit' } as const;
  return new Date(at).toLocaleString(
    t('timeLocale'),
    day(at) === day(now) ? time : { day: '2-digit', month: '2-digit', ...time },
  );
}
