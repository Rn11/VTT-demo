import {
  CAST_METAMAGICS,
  knownMetamagic,
  poolLeft,
  spellByLabel,
  type CastMetamagic,
  type Character,
  type ClientMessage,
  type Edition,
  type TransmuteType,
} from '@vtt/shared';
import { create } from 'zustand';
import { editionOf } from './edition';
import { useGame, type GameState } from './store';

/**
 * Für den nächsten Zauber gewählte Metamagie. Sie gilt, solange der Bogen gleich viele
 * Zauberpunkte hat: Ist der Zauber bezahlt, fällt die Wahl weg; lehnt der Server ab, bleibt sie.
 */
interface Armed {
  sheetId: string;
  meta: CastMetamagic;
  left: number;
}

const useArmed = create<{ armed: Armed | null; into: TransmuteType }>(() => ({
  armed: null,
  into: 'fire',
}));

/** Verwandelter Zauber: gewählte Schadensart. */
export const useTransmute = (): TransmuteType => useArmed((s) => s.into);
export const pickTransmute = (into: TransmuteType): void => useArmed.setState({ into });

/** Metamagie, die der Bogen beim Wirken wählen kann. */
export const castMetamagics = (edition: Edition, c: Character): CastMetamagic[] => {
  const known = knownMetamagic(edition, c);
  return CAST_METAMAGICS.filter((m) => known.includes(m));
};

function armedFor(c: Character, armed: Armed | null): CastMetamagic | null {
  const valid =
    armed?.sheetId === c.id &&
    armed.left === poolLeft(c, 'sorcery') &&
    castMetamagics(editionOf(useGame.getState()), c).includes(armed.meta);
  return valid ? armed.meta : null;
}

export const useArmedMeta = (c: Character): CastMetamagic | null =>
  armedFor(
    c,
    useArmed((s) => s.armed),
  );

/** Bezahlt oder aufgefüllt: Die Wahl ist weg, auch wenn der Vorrat später wieder gleich steht. */
useGame.subscribe((s, before) => {
  const { armed } = useArmed.getState();
  if (!armed || s.characters === before.characters) return;
  const c = s.characters[armed.sheetId];
  if (!c || poolLeft(c, 'sorcery') !== armed.left) useArmed.setState({ armed: null });
});

/** Wählen; dieselbe noch einmal nimmt die Wahl zurück. */
export function toggleMeta(c: Character, meta: CastMetamagic): void {
  const off = armedFor(c, useArmed.getState().armed) === meta;
  const armed = off ? null : { sheetId: c.id, meta, left: poolLeft(c, 'sorcery') };
  useArmed.setState({ armed });
}

type Cast = Extract<
  ClientMessage,
  { type: 'dice.roll' | 'spell.cast' | 'spell.buff' | 'area.cast' }
>;
type Castable = Pick<Cast, 'label' | 'as'> & { readied?: boolean | undefined };

const sheetOf = (s: GameState, as: string): Character | undefined =>
  s.characters[as] ?? s.characters[s.tokens[as]?.characterId ?? ''];

/** Gewählte Metamagie anhängen, wenn dieser Bogen gerade einen Zauber wirkt. */
export function withMeta<T extends Castable>(
  msg: T,
): T & { meta?: CastMetamagic; metaType?: TransmuteType } {
  const c = msg.as ? sheetOf(useGame.getState(), msg.as) : undefined;
  // „⚔“ ist nur der Schaden zu einem schon gewirkten Zauber.
  if (!c || msg.readied || msg.label?.endsWith(' ⚔') || !spellByLabel(c, msg.label)) return msg;
  const { armed, into } = useArmed.getState();
  const meta = armedFor(c, armed);
  if (!meta) return msg;
  return { ...msg, meta, ...(meta === 'transmuted' ? { metaType: into } : {}) };
}
