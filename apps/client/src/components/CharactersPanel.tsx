import { Fragment, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  compareSheets,
  DAMAGE_TYPE_TEMPLATE,
  germanExpression,
  hasD20,
  sheetRollKind,
  magicEffects,
  magicValues,
  type Character,
  allowsTens,
  hasImprovement,
  holdsLuck,
  isMb,
  isImprovable,
  tickKey,
  OTHER_SKILLS,
  luckOf,
} from '@vtt/shared';
import {
  SHEET_TEMPLATES,
  fieldBonus,
  fieldRollExpression,
  fieldRollTarget,
  fillRoll,
  usesOwnValue,
  getTemplate,
  signed,
  type SheetField,
} from '@vtt/shared/sheets';
import { send } from '../lib/socket';
import { actorId, useAllowed, watching } from '../lib/rights';
import { editionOf, editionText } from '../lib/edition';
import { useGame } from '../lib/store';
import { macroDragProps } from '../lib/macroDrag';
import { checkMacro } from '../lib/macros';
import { formulaText, selectOptions } from '../lib/templateRefs';
import { useReveal } from '../lib/reveal';
import { sheetText, t } from '../i18n';
import { Modal, Section, confirmDelete } from './ui';
import { FolderField, FolderList } from './Folders';
import { SortHandle } from './SortHandle';
import { sortRow } from '../lib/sortDrag';
import { Icon } from './Icon';
import { PopoutButton } from './PopoutButton';
import { PortraitThumb, SheetPortrait } from './SheetPortrait';
import { CharacterLoad, SheetTransfer } from './SheetTransfer';
import { ImproveButton, TensSelect, TickBox } from './PercentRoll';
import { SheetItems } from './SheetItems';
import { SheetCompanions } from './SheetCompanions';
import { SheetBar } from './SheetBar';
import { SheetForm } from './SheetForm';
import { SheetSpeedShape } from './SheetSpeedShape';
import { TemplateDialog } from './templates/TemplateDialog';
import { SheetLentSpells } from './SheetLentSpells';
import { SheetPrepare } from './SheetPrepare';
import { MbImprove, MbStatus } from './MbSheet';
import { SheetClassFeatures } from './ClassFeatures';
import { SheetResources } from './SheetResources';
import { LevelUpPanel } from './LevelUpPanel';
import { GuidedDnd } from './chargen/GuidedDnd';
import { EditionNote } from './EditionNote';
import { MbWizard } from './chargen/MbWizard';
import { SdWizard } from './chargen/SdWizard';
import { CocWizard } from './chargen/CocWizard';
import { DgWizard } from './chargen/DgWizard';
import { SkillLines } from './SkillLines';
import { SheetMind } from './SheetMind';
import { DowntimeButton } from './Downtime';
import { QuickRange } from './QuickRange';
import { SheetHitEffect, SheetRider } from './SheetRider';
import { DamageTypeSelect } from './DamageType';
import { SheetConditions } from './SheetConditions';
import { mapCenter } from './MapView';
import { freeTokenSpot } from '../lib/tokenPlacement';
import { realOwner } from '../lib/standIn';
import { MonsterRefresh } from './MonsterRefresh';
import { StandInNote } from './StandIn';

type Value = string | number | boolean;

function Field({
  characterId,
  field,
  value,
  values,
  editable,
  formula,
  onSave,
  onRoll,
  boost = 0,
  boostFrom = '',
  tick,
}: {
  characterId: string;
  field: SheetField;
  value: Value | undefined;
  values: Character['values'];
  /** Magischer Zuschlag auf den Bonus (Schutzring, Gürtel …) und seine Quellen. */
  boost?: number;
  boostFrom?: string;
  /** Steigerungshaken neben dem Wert. */
  tick?: ReactNode;
  editable: boolean;
  /** Hinweis bei berechneten Feldern: nur ansehen. */
  formula: string | undefined;
  onSave: (v: Value) => void;
  onRoll: (expr: string, target: number | null) => void;
}) {
  const [local, setLocal] = useState<Value>(value ?? (field.type === 'check' ? false : ''));
  useEffect(() => setLocal(value ?? (field.type === 'check' ? false : '')), [value, field.type]);

  const commit = () => {
    if (local === (value ?? (field.type === 'check' ? false : ''))) return;
    if (field.type === 'number') {
      const n = String(local).trim() === '' ? '' : Number(String(local).replace(',', '.'));
      onSave(typeof n === 'number' && !Number.isFinite(n) ? '' : n);
    } else onSave(local);
  };

  const raw = fieldBonus(field, local, values);
  const bonus = raw === null ? null : raw + boost;
  const expr =
    boost && bonus !== null && field.roll
      ? fillRoll(field.roll, bonus, values)
      : fieldRollExpression(field, local, values);
  const target = fieldRollTarget(field, local);
  const magic = boost !== 0 && bonus !== null;
  // Modifikator (Attribut) bzw. Prozentziel (Wert × n) als Hinweis neben dem Wert.
  const hint = magic
    ? `${field.mod ? '' : '→ '}${signed(bonus)} ✨`
    : field.mod && bonus !== null
      ? signed(bonus)
      : target !== null && field.underMul
        ? `${target}%`
        : null;
  const id = `f-${field.key}`;
  const mayRoll = useAllowed('dice');

  let input;
  if (field.type === 'textarea') {
    input = (
      <textarea
        id={id}
        rows={3}
        value={String(local)}
        disabled={!editable}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={commit}
      />
    );
  } else if (field.type === 'check') {
    input = (
      <input
        id={id}
        type="checkbox"
        checked={Boolean(local)}
        disabled={!editable}
        onChange={(e) => {
          setLocal(e.target.checked);
          onSave(e.target.checked);
        }}
      />
    );
  } else if (field.type === 'select') {
    input = (
      <select
        id={id}
        value={String(local)}
        disabled={!editable}
        onChange={(e) => {
          setLocal(e.target.value);
          onSave(e.target.value);
        }}
      >
        <option value="">–</option>
        {selectOptions(field, String(local)).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  } else {
    input = (
      <input
        id={id}
        type="text"
        inputMode={field.type === 'number' ? 'numeric' : undefined}
        value={String(local)}
        disabled={!editable || formula !== undefined}
        title={formula}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={commit}
        placeholder={field.base && raw !== null ? signed(raw) : undefined}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
    );
  }

  return (
    <div className={`field field-${field.type}`}>
      <label htmlFor={id}>{sheetText(field.label)}</label>
      <div className="field-input">
        {input}
        {tick}
        {hint && (
          <span
            className={`field-hint${magic ? ' magic' : ''}`}
            data-testid={`hint-${field.key}`}
            title={magic ? t('magicBoost', { sources: boostFrom }) : undefined}
          >
            {hint}
          </span>
        )}
        {expr && editable && mayRoll && (
          <button
            type="button"
            className="die-btn small"
            title={`${t('rollField')}: ${sheetText(field.label)} (${germanExpression(expr)})`}
            aria-label={`${t('rollField')}: ${sheetText(field.label)}`}
            onClick={() => onRoll(expr, target)}
            {...macroDragProps(() => checkMacro(characterId, field.key, sheetText(field.label)))}
          >
            <Icon name="dice" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Magischer Zuschlag eines Feldes: wirksamer minus gespeicherter Bonus, mit Quellen. */
function magicBoost(c: Character, f: SheetField): { boost?: number; boostFrom?: string } {
  const eff = magicValues(c);
  if (eff === c.values || !usesOwnValue(f.roll)) return {};
  const boost =
    (fieldBonus(f, eff[f.key], eff) ?? 0) - (fieldBonus(f, c.values[f.key], c.values) ?? 0);
  if (!boost) return {};
  const fx = magicEffects(c.items);
  const sets = Object.entries(fx.set)
    .filter(([ab]) => ab === f.key || ab === f.base)
    .map(([, s]) => s.name);
  const adds = fx.add.filter((s) => s.ability === f.key || s.ability === f.base).map((s) => s.name);
  const saves = f.key.startsWith('save') ? fx.saves.map((s) => s.name) : [];
  return { boost, boostFrom: [...new Set([...sets, ...adds, ...saves])].join(', ') };
}

export function Sheet({ c }: { c: Character }) {
  const me = useGame((s) => s.me);
  const players = useGame((s) => s.players);
  const tokens = useGame((s) => s.tokens);
  const activeSceneId = useGame((s) => s.adventure?.activeSceneId ?? null);
  const isGm = me?.role === 'gm';
  const editable = isGm || (c.ownerPlayerId !== null && c.ownerPlayerId === actorId(me));
  // Die Vorlage selbst, nicht nur „gibt es“: Änderungen zeichnen auch das eigene Fenster neu.
  const custom = useGame((s) => s.sheetTemplates.find((x) => x.id === c.templateId));
  const [editingTemplate, setEditingTemplate] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const template = getTemplate(c.templateId);
  const [name, setName] = useState(c.name);
  const [tens, setTens] = useState(0);
  const mayRoll = useAllowed('dice');
  useEffect(() => setName(c.name), [c.name]);

  const save = (key: string, v: Value) =>
    send({ type: 'character.update', id: c.id, values: { [key]: v } });
  const formulaHint = (field: SheetField) =>
    field.formula && t('formulaHint', { formula: formulaText(c.templateId, field.formula) });
  const roll = (field: SheetField) => (expr: string, target: number | null) => {
    const usesTens = tens !== 0 && allowsTens(c.templateId, field.key);
    send({
      type: 'dice.roll',
      expression: expr,
      label: sheetText(field.label),
      as: c.id,
      ...(target !== null ? { target } : {}),
      ...(sheetRollKind(field) ? { rollKind: sheetRollKind(field) } : {}),
      ...(sheetRollKind(field) || target !== null ? { field: field.key } : {}),
      ...(usesTens ? { tens } : {}),
    });
    if (usesTens) setTens(0);
  };

  const place = () => {
    const st = useGame.getState();
    const scene = st.adventure?.activeSceneId ? st.scenes[st.adventure.activeSceneId] : undefined;
    if (!scene) return;
    const center = mapCenter() ?? { x: scene.mapWidth / 2, y: scene.mapHeight / 2 };
    const occupied = Object.values(st.tokens).filter((tk) => tk.sceneId === scene.id);
    const { x, y } = freeTokenSpot(center, occupied, scene);
    send({ type: 'character.place', id: c.id, x: Math.round(x), y: Math.round(y) });
  };
  // Spieler sehen keine Bogen-Verknüpfung: eigene Figur gleichen Namens zählt als gesetzt.
  const placed = Object.values(tokens).some(
    (tk) =>
      tk.sceneId === activeSceneId &&
      (isGm ? tk.characterId === c.id : tk.ownerPlayerId === c.ownerPlayerId && tk.name === c.name),
  );

  const setCustom = (custom: Character['custom']) =>
    send({ type: 'character.update', id: c.id, custom });
  const setQuick = (quickRolls: Character['quickRolls']) =>
    send({ type: 'character.update', id: c.id, quickRolls });

  return (
    <div className="sheet">
      {!editable && (
        <p className="muted">
          {t('readOnly', {
            name: c.ownerPlayerId ? (players[c.ownerPlayerId]?.name ?? '?') : t('gm'),
          })}
        </p>
      )}
      <div className="sheet-head">
        <SheetPortrait c={c} editable={editable} />
        <label>
          {t('name')}
          <input
            value={name}
            disabled={!editable}
            onChange={(e) => setName(e.target.value)}
            onBlur={() =>
              name.trim() &&
              name !== c.name &&
              send({ type: 'character.update', id: c.id, name: name.trim() })
            }
          />
        </label>
        {isGm && (
          <label>
            {t('owner')}
            <select
              value={c.ownerPlayerId ?? ''}
              onChange={(e) =>
                send({ type: 'character.update', id: c.id, ownerPlayerId: e.target.value || null })
              }
            >
              <option value="">{t('npc')}</option>
              {Object.values(players).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {isGm && (
          <FolderField
            kind="character"
            value={c.folder ?? ''}
            onChange={(folder) =>
              send({ type: 'folder.place', kind: 'character', id: c.id, folder })
            }
            commitOnBlur
          />
        )}
        <span className="muted">{sheetText(template.name)}</span>
        {isGm && custom && (
          <button type="button" className="secondary" onClick={() => setEditingTemplate(true)}>
            {t('templateEdit')}
          </button>
        )}
        {editable && activeSceneId && !placed && (
          <button type="button" className="secondary" onClick={place}>
            {t('placeOnMap')}
          </button>
        )}
        {isGm && !c.ownerPlayerId && !c.form && !custom && c.templateId !== 'free' && (
          <button type="button" className="secondary" onClick={() => setRefreshing(true)}>
            {t('refreshSheet')}
          </button>
        )}
      </div>
      {refreshing && <MonsterRefresh characterId={c.id} onClose={() => setRefreshing(false)} />}
      {editingTemplate && (
        <TemplateDialog templateId={c.templateId} onClose={() => setEditingTemplate(false)} />
      )}
      <StandInNote c={c} />
      <SheetTransfer c={c} editable={editable} />
      <SheetForm key={c.id} c={c} editable={editable} />
      <SheetSpeedShape c={c} editable={editable} />
      <EditionNote c={c} editable={editable} />
      {!c.form && <LevelUpPanel c={c} editable={editable} />}
      {editable && mayRoll && allowsTens(c.templateId, '') && (
        <TensSelect value={tens} onChange={setTens} />
      )}
      {template.sections.map((sec, i) => (
        <fieldset key={`${i}|${sec.title}`}>
          <legend>{sheetText(sec.title)}</legend>
          <div
            className={`fields${sec.fields.every((f) => f.type !== 'textarea') ? ' compact' : ''}`}
          >
            {sec.fields.map((f) =>
              f.type === 'bar' ? (
                <SheetBar
                  key={f.key}
                  field={f}
                  values={c.values}
                  editable={editable}
                  formula={formulaHint(f)}
                  onSave={save}
                />
              ) : (
                <Field
                  key={f.key}
                  characterId={c.id}
                  field={f}
                  value={c.values[f.key]}
                  values={c.values}
                  // Marken vergibt nur die SL; ablegen darf der Spieler.
                  editable={
                    editable &&
                    (isGm || f.key !== luckOf(c.templateId) || f.key === 'omens' || holdsLuck(c))
                  }
                  formula={formulaHint(f)}
                  onSave={(v) => save(f.key, v)}
                  onRoll={roll(f)}
                  {...magicBoost(c, f)}
                  tick={
                    isImprovable(c.templateId, f.key) ? (
                      <TickBox
                        name={sheetText(f.label)}
                        checked={c.values[tickKey(f.key)] === true}
                        editable={editable}
                        onChange={(v) => save(tickKey(f.key), v)}
                      />
                    ) : null
                  }
                />
              ),
            )}
          </div>
          {editable && sec.fields.some((f) => f.key === OTHER_SKILLS) && (
            <SkillLines
              c={c}
              tens={tens}
              onRolled={() => setTens(0)}
              mayRoll={mayRoll}
              onTick={(key, ticked) => save(tickKey(key), ticked)}
            />
          )}
        </fieldset>
      ))}
      <MbStatus c={c} />
      <SheetConditions c={c} editable={editable} />
      <SheetMind c={c} editable={editable} isGm={isGm} />
      <SheetClassFeatures c={c} editable={editable} />
      <SheetResources c={c} editable={editable} />
      {!c.form && <SheetLentSpells c={c} editable={editable} isGm={isGm} />}
      {!c.form && <SheetPrepare c={c} editable={editable} isGm={isGm} />}
      <SheetItems c={c} kind="item" editable={editable} />
      <SheetItems c={c} kind="ability" editable={editable} />
      <SheetCompanions c={c} editable={editable} />
      <fieldset>
        <legend>{t('customFields')}</legend>
        {c.custom.map((cf, i) => (
          <div key={`${i}|${cf.label}|${cf.value}`} className="row custom-field">
            <input
              aria-label={t('fieldLabel')}
              defaultValue={cf.label}
              disabled={!editable}
              onBlur={(e) =>
                e.target.value !== cf.label &&
                setCustom(c.custom.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
              }
            />
            <input
              aria-label={t('fieldValue')}
              defaultValue={cf.value}
              disabled={!editable}
              onBlur={(e) =>
                e.target.value !== cf.value &&
                setCustom(c.custom.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))
              }
            />
            {editable && (
              <button
                type="button"
                className="icon"
                aria-label={t('delete')}
                onClick={() => setCustom(c.custom.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            )}
          </div>
        ))}
        {editable && (
          <button
            type="button"
            className="link"
            onClick={() => setCustom([...c.custom, { label: t('fieldLabel'), value: '' }])}
          >
            + {t('addField')}
          </button>
        )}
      </fieldset>
      <fieldset>
        <legend>{t('quickRolls')}</legend>
        {c.quickRolls.map((q, i) => (
          <Fragment key={`${i}|${q.label}|${q.expression}`}>
            <div className="row custom-field">
              <input
                aria-label={t('quickRollLabel')}
                defaultValue={q.label}
                disabled={!editable}
                maxLength={40}
                onBlur={(e) =>
                  e.target.value.trim() &&
                  e.target.value !== q.label &&
                  setQuick(
                    c.quickRolls.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                  )
                }
              />
              <input
                aria-label={t('quickRollExpression')}
                defaultValue={q.expression}
                disabled={!editable}
                maxLength={200}
                onBlur={(e) =>
                  e.target.value.trim() &&
                  e.target.value !== q.expression &&
                  setQuick(
                    c.quickRolls.map((x, j) =>
                      j === i ? { ...x, expression: e.target.value } : x,
                    ),
                  )
                }
              />
              {editable && (
                <button
                  type="button"
                  className="icon"
                  aria-label={`${t('delete')}: ${q.label}`}
                  onClick={() => setQuick(c.quickRolls.filter((_, j) => j !== i))}
                >
                  ✕
                </button>
              )}
            </div>
            {c.templateId === DAMAGE_TYPE_TEMPLATE &&
              (!hasD20(q.expression) || q.label.endsWith('⚔')) &&
              (editable || q.damageType) && (
                <DamageTypeSelect
                  value={q.damageType}
                  label={q.label}
                  disabled={!editable}
                  onChange={(damageType) =>
                    setQuick(c.quickRolls.map((x, j) => (j === i ? { ...x, damageType } : x)))
                  }
                />
              )}
            {hasD20(q.expression) && !q.label.endsWith('⚔') && (
              <QuickRange
                range={q.range}
                label={q.label}
                editable={editable}
                onChange={(range) =>
                  setQuick(c.quickRolls.map((x, j) => (j === i ? { ...x, range } : x)))
                }
              />
            )}
            {hasD20(q.expression) && !q.label.endsWith('⚔') && (
              <SheetHitEffect
                effect={q.hitEffect}
                editable={editable}
                name={q.label}
                onRemove={() =>
                  setQuick(
                    c.quickRolls.map((x, j) => (j === i ? { ...x, hitEffect: undefined } : x)),
                  )
                }
              />
            )}
            {hasD20(q.expression) && !q.label.endsWith('⚔') && (
              <SheetRider
                rider={q.onHit}
                editable={editable}
                name={q.label}
                onChange={(onHit) =>
                  setQuick(c.quickRolls.map((x, j) => (j === i ? { ...x, onHit } : x)))
                }
              />
            )}
          </Fragment>
        ))}
        {editable && c.quickRolls.length < 30 && (
          <button
            type="button"
            className="link"
            onClick={() =>
              setQuick([...c.quickRolls, { label: t('quickRollNew'), expression: 'd20' }])
            }
          >
            + {t('quickRollAdd')}
          </button>
        )}
      </fieldset>
    </div>
  );
}

type Guided = 'guided' | 'guidedSd' | 'guidedCoc' | 'guidedDg' | 'guidedMb';

function NewCharacter({
  onDone,
  onLoaded,
  onGuided,
  onTemplates,
}: {
  onDone: () => void;
  onLoaded: (id: string) => void;
  onGuided: (kind: Guided) => void;
  onTemplates: () => void;
}) {
  const own = useGame((s) => s.sheetTemplates);
  const me = useGame((s) => s.me);
  const players = useGame((s) => s.players);
  const [name, setName] = useState(me?.role === 'player' ? me.name : '');
  const [templateId, setTemplateId] = useState('free');
  const [owner, setOwner] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    send({ type: 'character.create', name: name.trim(), templateId, ownerPlayerId: owner || null });
    onDone();
  };
  return (
    <form className="stack" onSubmit={submit}>
      <label>
        {t('name')}
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={120}
          autoFocus
        />
      </label>
      <label>
        {t('template')}
        <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
          {SHEET_TEMPLATES.map((tpl) => (
            <option key={tpl.id} value={tpl.id}>
              {sheetText(tpl.name)}
            </option>
          ))}
          {own.length > 0 && (
            <optgroup label={t('templatesOwn')}>
              {own.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {me?.role === 'gm' && (
        <div className="row">
          <button type="button" className="secondary" onClick={onTemplates}>
            {t('templatesOwn')} …
          </button>
        </div>
      )}
      {me?.role === 'gm' && (
        <label>
          {t('owner')}
          <select value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">{t('npc')}</option>
            {Object.values(players).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {me?.role === 'gm' && <CharacterLoad onLoaded={onLoaded} />}
      <div className="row end">
        <button
          type="button"
          className="secondary"
          onClick={() => onGuided('guided')}
          data-testid="chargen-open"
        >
          {t('chargenOpen')}
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => onGuided('guidedSd')}
          data-testid="chargen-open-sd"
        >
          {t('chargenSdOpen')}
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => onGuided('guidedCoc')}
          data-testid="chargen-open-coc"
        >
          {t('chargenCocOpen')}
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => onGuided('guidedDg')}
          data-testid="chargen-open-dg"
        >
          {t('chargenDgOpen')}
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => onGuided('guidedMb')}
          data-testid="chargen-open-mb"
        >
          {t('chargenMbOpen')}
        </button>
      </div>
      <div className="row end">
        <button type="button" className="secondary" onClick={onDone}>
          {t('cancel')}
        </button>
        <button type="submit">{t('create')}</button>
      </div>
    </form>
  );
}

export function CharactersPanel() {
  const edition = useGame(editionOf);
  const characters = Object.values(useGame((s) => s.characters));
  // Namen eigener Vorlagen in der Liste: neu zeichnen, wenn sie sich ändern.
  useGame((s) => s.sheetTemplates);
  const players = useGame((s) => s.players);
  const me = useGame((s) => s.me);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState<false | 'simple' | 'templates' | Guided>(false);
  // Zauberfläche setzen: Bogen schließen, damit die Karte frei ist.
  const placingArea = useGame((s) => s.areaDraft !== null || s.areaMoveId !== null);
  useEffect(() => {
    if (placingArea) setOpenId(null);
  }, [placingArea]);
  useReveal('characters', setOpenId);
  const open = openId ? characters.find((c) => c.id === openId) : undefined;
  const isGm = me?.role === 'gm';

  const mine = (c: Character) => c.ownerPlayerId !== null && c.ownerPlayerId === me?.playerId;
  const sorted = [...characters].sort(
    (a, b) => Number(mine(b)) - Number(mine(a)) || compareSheets(a, b),
  );

  return (
    <div className="panel">
      <Section
        title={t('tabCharacters')}
        actions={
          <>
            {isGm && characters.some((c) => c.ownerPlayerId !== null) && (
              <span className="row party-rest" role="group" aria-label={t('partyRest')}>
                <button
                  type="button"
                  className="secondary small"
                  data-testid="party-rest-short"
                  title={`${t('partyRestHint')} ${t('restShortHint')}`}
                  onClick={() => send({ type: 'party.rest', kind: 'short' })}
                >
                  ☕ {t('partyRestShort')}
                </button>
                <button
                  type="button"
                  className="secondary small"
                  data-testid="party-rest-long"
                  title={`${t('partyRestHint')} ${t(editionText('restLongHint', edition))}`}
                  onClick={() => send({ type: 'party.rest', kind: 'long' })}
                >
                  🌙 {t('partyRestLong')}
                </button>
              </span>
            )}
            {isGm &&
              characters.some((c) => c.ownerPlayerId !== null && hasImprovement(c.templateId)) && (
                <ImproveButton />
              )}
            {isGm && characters.some((c) => c.ownerPlayerId !== null && isMb(c)) && <MbImprove />}
            {isGm &&
              characters.some((c) => c.ownerPlayerId !== null && c.templateId === 'deltagreen') && (
                <DowntimeButton />
              )}
            {!watching(me) && (
              <button type="button" onClick={() => setCreating('simple')}>
                + {t('newCharacter')}
              </button>
            )}
          </>
        }
      >
        {characters.length === 0 && <p className="empty">{t('noCharacters')}</p>}
        <FolderList kind="character" items={sorted}>
          {(c) => (
            <li
              key={c.id}
              className="card clickable"
              onClick={() => setOpenId(c.id)}
              data-testid="character"
              {...sortRow('character', c)}
            >
              {isGm && characters.length > 1 && <SortHandle kind="character" item={c} />}
              <PortraitThumb c={c} />
              <div className="grow">
                <strong>{c.name}</strong>
                <div className="muted small">
                  {sheetText(getTemplate(c.templateId).name)} ·{' '}
                  {c.ownerPlayerId ? (players[realOwner(c)!]?.name ?? '?') : t('npc')}
                  {c.standInFor && ` · ${t('standInCovered')}`}
                </div>
              </div>
              {isGm && (
                <button
                  type="button"
                  className="link danger"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirmDelete(c.name)) send({ type: 'character.delete', id: c.id });
                  }}
                >
                  {t('delete')}
                </button>
              )}
            </li>
          )}
        </FolderList>
      </Section>
      {creating === 'simple' && (
        <Modal title={t('newCharacter')} onClose={() => setCreating(false)}>
          <NewCharacter
            onDone={() => setCreating(false)}
            onLoaded={(id) => {
              setCreating(false);
              setOpenId(id);
            }}
            onGuided={setCreating}
            onTemplates={() => setCreating('templates')}
          />
        </Modal>
      )}
      {creating === 'templates' && <TemplateDialog onClose={() => setCreating('simple')} />}
      {creating === 'guided' && (
        <Modal title={t('chargenTitle')} onClose={() => setCreating(false)}>
          <GuidedDnd onDone={() => setCreating(false)} />
        </Modal>
      )}
      {creating === 'guidedSd' && (
        <Modal title={t('chargenSdTitle')} onClose={() => setCreating(false)}>
          <SdWizard onDone={() => setCreating(false)} />
        </Modal>
      )}
      {creating === 'guidedCoc' && (
        <Modal title={t('chargenCocTitle')} onClose={() => setCreating(false)}>
          <CocWizard onDone={() => setCreating(false)} />
        </Modal>
      )}
      {creating === 'guidedDg' && (
        <Modal title={t('chargenDgTitle')} onClose={() => setCreating(false)}>
          <DgWizard onDone={() => setCreating(false)} />
        </Modal>
      )}
      {creating === 'guidedMb' && (
        <Modal title={t('chargenMbTitle')} onClose={() => setCreating(false)}>
          <MbWizard onDone={() => setCreating(false)} />
        </Modal>
      )}
      {open && (
        <Modal
          title={open.name}
          onClose={() => setOpenId(null)}
          actions={
            <PopoutButton
              target={{ kind: 'character', id: open.id }}
              onOpened={() => setOpenId(null)}
            />
          }
        >
          <Sheet c={open} />
        </Modal>
      )}
    </div>
  );
}
