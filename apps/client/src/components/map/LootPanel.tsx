import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DEFAULT_TRAP,
  LOOT_ICONS,
  LOOT_ITEMS_MAX,
  LOOT_NOTE_MAX,
  LOOT_STATES,
  LOOT_TITLE_MAX,
  PARTY_COINS_MAX,
  PARTY_ITEM_NAME_MAX,
  PARTY_QTY_MAX,
  PARTY_TARGET,
  lootIsEmpty,
  parseDice,
  partyMembers,
  revealGoods,
  type LootIcon,
  type LootInput,
  type LootPile,
  type LootState,
  type Scene,
} from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { actorId, useSpectator } from '../../lib/rights';
import { nearestTaker } from '../../lib/lootTaker';
import { currentSpeaker } from '../../lib/speaker';
import { t, type TextKey } from '../../i18n';
import { confirmDelete } from '../ui';
import { Icon } from '../Icon';
import { RollButtons } from '../RollButtons';
import { DcField } from './DcField';
import { TrapFields } from './TrapFields';
import { useOwnToken, usePercent, wayLabel } from './DoorPanel';
import { GmUnidentified } from '../Unidentified';
import { maskDraft } from '../../lib/unidentified';
import { statsText } from '../../lib/itemText';
import { LootFromTable } from './LootFromTable';

const ICON_KEY: Record<LootIcon, TextKey> = {
  chest: 'lootIconChest',
  sack: 'lootIconSack',
  body: 'lootIconBody',
};
const STATE_KEY: Record<LootState, TextKey> = {
  hidden: 'lootStateHidden',
  closed: 'lootStateClosed',
  open: 'lootStateOpen',
};
const NOTE_KEY: Record<LootState, TextKey> = {
  hidden: 'lootNoteHidden',
  closed: 'lootNoteClosed',
  open: 'lootNoteOpen',
};

const close = () => useGame.getState().openLoot(null);
/** Lässt sich der Ausdruck würfeln? Der Server lehnte die Beute sonst nach dem Schließen ab. */
function isDice(expression: string): boolean {
  try {
    parseDice(expression);
    return true;
  } catch {
    return false;
  }
}

const clamp = (raw: string, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.trunc(Number(raw) || 0)));

/** Geöffnete Beute: Spieler nehmen heraus, die SL füllt, gibt frei, verteilt oder löscht. */
export function LootPanel({ scene, isGm }: { scene: Scene; isGm: boolean }) {
  const open = useGame((s) => s.lootOpen);
  const seq = useGame((s) => s.lootSeq);
  // Szenenwechsel schließt die Beute (neue gehört zur alten Karte).
  useEffect(() => close, [scene.id]);
  if (!open) return null;
  if ('draft' in open)
    return isGm ? (
      <Frame title={t('lootTool')}>
        <LootEditor key={seq} sceneId={scene.id} pile={open.draft} />
      </Frame>
    ) : null;
  const pile = scene.loot.find((p) => p.id === open.id);
  if (!pile) return null;
  return (
    <Frame title={pile.title || t('lootDefaultName')}>
      {isGm && <LiveEditor key={pile.id} sceneId={scene.id} pile={pile} />}
      {!isGm && pile.state === 'closed' && <LockedLoot sceneId={scene.id} pile={pile} />}
      {pile.state === 'open' && (
        <LootTaker key={`take-${pile.id}`} sceneId={scene.id} pile={pile} isGm={isGm} />
      )}
    </Frame>
  );
}

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pin-panel loot-panel" aria-label={title} data-testid="loot-panel">
      <header className="row">
        <Icon name="chest" size={16} />
        <strong className="grow">{title}</strong>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('close')}
          title={t('close')}
          onClick={close}
        >
          ×
        </button>
      </header>
      {children}
    </section>
  );
}

/** Verschlossene Beute: Lässt die SL einen Versuch zu, würfeln Spieler, um sie zu öffnen. */
function LockedLoot({ sceneId, pile }: { sceneId: string; pile: LootPile }) {
  const spectator = useSpectator();
  const tokenId = useOwnToken(sceneId);
  const percent = usePercent(tokenId, 'force');
  const disarmPercent = usePercent(tokenId, 'disarm');
  return (
    <>
      <p className="flyout-note">{t('lootLocked')}</p>
      {pile.trapped && (
        <p className="flyout-note" role="status" data-testid="loot-trapped">
          {t('lootTrapped')}
        </p>
      )}
      {!spectator && pile.disarm && tokenId && (
        <RollButtons
          label={t('deedDisarm')}
          plain={disarmPercent}
          testId="loot-disarm"
          onRoll={(advantage) =>
            send({
              type: 'trap.disarm',
              ...{ sceneId, id: pile.id, tokenId },
              ...(advantage ? { advantage } : {}),
            })
          }
        />
      )}
      {!spectator &&
        pile.ways?.map((way) => (
          <RollButtons
            key={way}
            label={t(wayLabel({}, way))}
            plain={percent}
            testId={`loot-${way}`}
            onRoll={(advantage) =>
              send({
                type: 'chest.try',
                sceneId,
                id: pile.id,
                way,
                ...(tokenId ? { tokenId } : {}),
                ...(advantage ? { advantage } : {}),
              })
            }
          />
        ))}
      {!spectator && (!!pile.ways?.length || pile.disarm) && (
        <p className="flyout-note">{t('doorTryNote')}</p>
      )}
    </>
  );
}

/** Inhalt offener Beute mit Ziel (Charakter oder Gruppe) und Knöpfen zum Nehmen. */
function LootTaker({ sceneId, pile, isGm }: { sceneId: string; pile: LootPile; isGm: boolean }) {
  const characters = useGame((s) => s.characters);
  const me = useGame((s) => s.me);
  const spectator = useSpectator();
  const movers = useMemo(() => {
    const members = partyMembers(Object.values(characters));
    return isGm ? members : members.filter((c) => c.ownerPlayerId === actorId(me));
  }, [characters, me, isGm]);
  const [chosen, setChosen] = useState(() => {
    const speaker = currentSpeaker();
    if (speaker && movers.some((c) => c.id === speaker)) return speaker;
    const tokens = Object.values(useGame.getState().tokens);
    return nearestTaker(movers, tokens, { ...pile, sceneId }) ?? '';
  });
  const valid = chosen === PARTY_TARGET || movers.some((c) => c.id === chosen);
  const to = valid ? chosen : (movers[0]?.id ?? PARTY_TARGET);
  if (lootIsEmpty(pile)) return <p className="flyout-note">{t('lootEmpty')}</p>;
  const take = (what: Extract<Parameters<typeof send>[0], { type: 'loot.take' }>['what']) =>
    send({ type: 'loot.take', sceneId, id: pile.id, to, what });
  return (
    <div className="loot-take">
      {!spectator && (
        <div className="row">
          <label className="grow row">
            {t('lootFor')}
            <select className="grow" value={to} onChange={(e) => setChosen(e.target.value)}>
              {movers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value={PARTY_TARGET}>{t('lootParty')}</option>
            </select>
          </label>
          <button type="button" className="small" onClick={() => take({ kind: 'all' })}>
            {t('lootTakeAll')}
          </button>
        </div>
      )}
      <ul>
        {pile.coins > 0 && (
          <li className="row">
            <span className="grow">
              <span aria-hidden="true">🪙</span> <strong>{pile.coins}</strong> {t('partyCoinsUnit')}
            </span>
            {!spectator && (
              <button
                type="button"
                className="secondary small"
                aria-label={`${t('partyCoinsUnit')}: ${t('lootTake')}`}
                onClick={() => take({ kind: 'coins', n: pile.coins })}
              >
                {t('lootTake')}
              </button>
            )}
          </li>
        )}
        {pile.items.map((it) => (
          <li key={it.id} className="row">
            <span className="grow">
              {it.qty > 1 && `${it.qty}× `}
              <strong>{it.name}</strong>
              {it.stats?.secret && <span className="muted small"> {statsText(it)}</span>}
              {it.note && <span className="muted small"> – {it.note}</span>}
            </span>
            {!spectator && it.qty > 1 && (
              <button
                type="button"
                className="secondary small"
                aria-label={`${it.name}: ${t('partyTakeOne')}`}
                onClick={() => take({ kind: 'item', id: it.id, qty: 1 })}
              >
                {t('partyTakeOne')}
              </button>
            )}
            {!spectator && (
              <button
                type="button"
                className="secondary small"
                aria-label={`${it.name}: ${t('lootTake')}`}
                onClick={() => take({ kind: 'item', id: it.id })}
              >
                {t('lootTake')}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Bearbeitung vorhandener Beute: Nimmt jemand etwas heraus, lädt das Formular neu; angefangene
 * Eingaben bleiben stehen, bis die SL sie verwirft (Speichern würde Genommenes zurückholen).
 */
function LiveEditor({ sceneId, pile }: { sceneId: string; pile: LootPile }) {
  const [base, setBase] = useState(pile);
  const [dirty, setDirty] = useState(false);
  const stale = pile.rev !== base.rev;
  if (stale && !dirty) setBase(pile);
  return (
    <>
      {stale && dirty && (
        <div className="row" role="status">
          <p className="flyout-note grow">{t('lootStale')}</p>
          <button type="button" className="secondary small" onClick={() => setDirty(false)}>
            {t('lootReload')}
          </button>
        </div>
      )}
      <LootEditor
        key={base.rev}
        sceneId={sceneId}
        pile={base}
        stale={stale}
        onEdit={() => setDirty(true)}
      />
    </>
  );
}

/** Eingebaute Falle der verschlossenen Beute. */
function LootTrap({ draft, set }: { draft: LootInput; set: (patch: Partial<LootInput>) => void }) {
  const { trap } = draft;
  return (
    <>
      <label className="flyout-check" title={t('lootTrapHint')}>
        <input
          type="checkbox"
          data-testid="loot-trap"
          checked={!!trap}
          onChange={(e) =>
            set({ trap: e.target.checked ? DEFAULT_TRAP : undefined, found: undefined })
          }
        />
        {t('lootTrap')}
      </label>
      {trap && (
        <>
          <p className="flyout-note">{t('lootTrapHint')}</p>
          <TrapFields chest trap={trap} onChange={(next) => set({ trap: next })} />
          <label className="flyout-check">
            <input
              type="checkbox"
              checked={draft.found ?? false}
              onChange={(e) => set({ found: e.target.checked })}
            />
            {t('lootTrapFound')}
          </label>
        </>
      )}
    </>
  );
}

type Row = LootInput['items'][number] & { key: number };

interface EditorProps {
  sceneId: string;
  pile: LootInput;
  /** Inhalt hat sich seit Beginn geändert: nicht speichern. */
  stale?: boolean;
  onEdit?: () => void;
}

function LootEditor({ sceneId, pile, stale = false, onEdit }: EditorProps) {
  const [draft, setDraft] = useState(pile);
  const [rows, storeRows] = useState<Row[]>(() => pile.items.map((it, key) => ({ ...it, key })));
  const nextKey = useRef(pile.items.length);
  const set = (patch: Partial<LootInput>) => {
    onEdit?.();
    setDraft((d) => ({ ...d, ...patch }));
  };
  const setRows = (change: (list: Row[]) => Row[]) => {
    onEdit?.();
    storeRows(change);
  };
  const addRolled = ({ coins, items }: Pick<LootInput, 'coins' | 'items'>) => {
    set({ coins: Math.min(PARTY_COINS_MAX, draft.coins + coins) });
    setRows((list) => [
      ...list,
      ...items
        .slice(0, LOOT_ITEMS_MAX - list.length)
        .map((it) => ({ ...it, key: nextKey.current++ })),
    ]);
  };
  const patchRow = (key: number, patch: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const badDamage = !!draft.trap?.damage && !isDice(draft.trap.damage);
  const save = () => {
    // Stelle vom aktuellen Stand (SL kann die Beute bei offenem Feld verschoben haben).
    const now = pile.id
      ? useGame.getState().scenes[sceneId]?.loot.find((p) => p.id === pile.id)
      : undefined;
    const items = rows
      .map(({ key: _key, ...it }) => ({ ...it, name: it.name.trim(), note: it.note.trim() }))
      .filter((it) => it.name);
    send({
      type: 'loot.save',
      sceneId,
      pile: {
        ...draft,
        ...(now ? { x: now.x, y: now.y } : {}),
        title: draft.title.trim() || t('lootDefaultName'),
        items,
      },
    });
    close();
  };
  const remove = () => {
    if (!pile.id || !confirmDelete(pile.title || t('lootDefaultName'))) return;
    send({ type: 'loot.remove', sceneId, id: pile.id });
    close();
  };
  return (
    <>
      <div className="row">
        <input
          className="grow"
          aria-label={t('lootTitle')}
          placeholder={t('lootTitle')}
          maxLength={LOOT_TITLE_MAX}
          value={draft.title}
          autoFocus={!pile.id}
          onChange={(e) => set({ title: e.target.value })}
        />
        <select
          aria-label={t('pinIcon')}
          value={draft.icon}
          onChange={(e) => set({ icon: e.target.value as LootIcon })}
        >
          {LOOT_ICONS.map((i) => (
            <option key={i} value={i}>
              {t(ICON_KEY[i])}
            </option>
          ))}
        </select>
      </div>
      <LootFromTable onRolled={addRolled} />
      <label className="row">
        <span className="grow">{t('partyCoinsUnit')}</span>
        <input
          type="number"
          className="narrow"
          min={0}
          max={PARTY_COINS_MAX}
          value={draft.coins}
          onFocus={(e) => e.target.select()}
          onChange={(e) => set({ coins: clamp(e.target.value, 0, PARTY_COINS_MAX) })}
        />
      </label>
      {rows.map((r) => (
        <div key={r.key} className="loot-row" data-testid="loot-row">
          <input
            aria-label={t('partyItemName')}
            placeholder={t('partyItemName')}
            maxLength={PARTY_ITEM_NAME_MAX}
            value={r.name}
            onChange={(e) => patchRow(r.key, { name: e.target.value })}
          />
          <input
            type="number"
            aria-label={t('partyQty')}
            min={1}
            max={PARTY_QTY_MAX}
            value={r.qty}
            onFocus={(e) => e.target.select()}
            onChange={(e) => patchRow(r.key, { qty: clamp(e.target.value, 1, PARTY_QTY_MAX) })}
          />
          <button
            type="button"
            className="icon-btn"
            aria-label={`${t('rewardRemoveItem')}: ${r.name}`}
            title={t('rewardRemoveItem')}
            onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}
          >
            ×
          </button>
          <input
            className="note"
            aria-label={t('partyItemNote')}
            placeholder={t('partyItemNote')}
            maxLength={LOOT_NOTE_MAX}
            value={r.note}
            onChange={(e) => patchRow(r.key, { note: e.target.value })}
          />
          <GmUnidentified
            goods={r}
            onMask={(cover) => patchRow(r.key, maskDraft(r, cover))}
            onReveal={() => patchRow(r.key, { stats: undefined, ...revealGoods(r) })}
          />
        </div>
      ))}
      {rows.length < LOOT_ITEMS_MAX && (
        <button
          type="button"
          className="secondary small"
          onClick={() =>
            setRows((list) => [...list, { key: nextKey.current++, name: '', qty: 1, note: '' }])
          }
        >
          + {t('partyItemName')}
        </button>
      )}
      <label className="row">
        <span className="grow">{t('lootState')}</span>
        <select value={draft.state} onChange={(e) => set({ state: e.target.value as LootState })}>
          {LOOT_STATES.map((s) => (
            <option key={s} value={s}>
              {t(STATE_KEY[s])}
            </option>
          ))}
        </select>
      </label>
      <p className="flyout-note">{t(NOTE_KEY[draft.state])}</p>
      {draft.state !== 'open' && (
        <>
          <DcField
            label={t('doorPickDc')}
            hint={t('lootDcHint')}
            value={draft.pickDc ?? null}
            onCommit={(v) => set({ pickDc: v ?? undefined })}
          />
          <DcField
            label={t('doorForceDc')}
            hint={t('lootDcHint')}
            value={draft.forceDc ?? null}
            onCommit={(v) => set({ forceDc: v ?? undefined })}
          />
          <LootTrap draft={draft} set={set} />
        </>
      )}
      {badDamage && (
        <p className="flyout-note" role="alert">
          {t('lootTrapDamageBad')}
        </p>
      )}
      <div className="row">
        <button type="button" className="primary" disabled={stale || badDamage} onClick={save}>
          {t('save')}
        </button>
        {pile.id && (
          <button type="button" className="secondary danger" onClick={remove}>
            <Icon name="trash" size={14} /> {t('delete')}
          </button>
        )}
      </div>
    </>
  );
}
