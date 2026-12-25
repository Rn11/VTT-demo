import { useState } from 'react';
import {
  DEFENSES,
  SHEET_TEMPLATES,
  abilityMod,
  canBeScroll,
  creatureAttackRoll,
  entryPortrait,
  parseHitEffect,
  parseRider,
  signed,
  spellScroll,
  srdClassesOf,
  type CompendiumEntry,
  type CompendiumSystem,
  type CreatureStats,
  type MonsterStats,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { actorId, useAllowed } from '../lib/rights';
import { parentName } from '../lib/buildFacts';
import { editionOf } from '../lib/edition';
import { useGame } from '../lib/store';
import {
  SYSTEM_LABEL,
  entryName,
  giveToCharacter,
  portraitUrl,
  spawnMonster,
} from '../lib/compendium';
import { chargeText } from '../lib/uses';
import { assetUrl } from '../lib/api';
import { hitEffectText, riderText } from './SheetRider';
import { diceExpr, lang, sheetText, t } from '../i18n';
import { confirmDelete } from './ui';
import { BuildBlock } from './BuildBlock';
import { Icon } from './Icon';
import { DEFENSE_LABEL, damageTypeName } from './DamageType';
import { mapCenter } from './MapView';
import { RollHpToggle } from './RollHpToggle';

/** Eigener Zauber: Klassen, die ihn wählen können. */
const SpellLists = ({ classes }: { classes: readonly string[] | undefined }) =>
  classes?.length ? (
    <p className="small">
      <b>{t('spellClasses')}</b> {classes.map(parentName).join(', ')}
    </p>
  ) : null;

/** Kopie eines eingebauten Zaubers: steht auf denselben Klassenlisten. */
const listedFor = (e: CompendiumEntry): Partial<CompendiumEntry> => {
  const classes = srdClassesOf(editionOf(useGame.getState()), e);
  return classes.length ? { classes } : {};
};

interface Props {
  entry: CompendiumEntry;
  onEdit: (e: CompendiumEntry) => void;
}

function RollButton({
  label,
  expression,
  hidden,
}: {
  label: string;
  expression: string;
  hidden: boolean;
}) {
  // Ohne Recht „Frei würfeln“ nur der Ausdruck.
  if (!useAllowed('dice')) return <span className="small">{diceExpr(expression)}</span>;
  return (
    <button
      type="button"
      className="small secondary"
      title={`${label} (${diceExpr(expression)})`}
      onClick={() => send({ type: 'dice.roll', expression, label, hidden })}
    >
      <Icon name="dice" /> {diceExpr(expression)}
    </button>
  );
}

/** Resistenzen/Immunitäten/Verwundbarkeiten eines Monsters (nur vorhandene). */
function MonsterDefenses({ m }: { m: MonsterStats }) {
  const rows = DEFENSES.filter((k) => m[k]?.length);
  if (!rows.length) return null;
  return (
    <div className="row wrap comp-core" data-testid="monster-defenses">
      {rows.map((k) => (
        <span key={k}>
          <b>{t(DEFENSE_LABEL[k])}</b> {m[k]!.map(damageTypeName).join(', ')}
        </span>
      ))}
    </div>
  );
}

function StatBlock({ m, name, hidden }: { m: MonsterStats; name: string; hidden: boolean }) {
  const labels = t('compAbilities').split(' ');
  return (
    <div className="stack comp-stats">
      <div className="row wrap comp-core">
        <span>
          <b>{t('compAc')}</b> {m.ac}
        </span>
        <span>
          <b>{t('compHp')}</b> {m.hp}
          {m.hitDice && ` (${diceExpr(m.hitDice)})`}
        </span>
        <span>
          <b>{t('compSpeed')}</b> {String(m.speed).replace('.', ',')} m
          {m.speedNote && `, ${m.speedNote}`}
        </span>
        <span>
          <b>{t('compCr')}</b> {m.cr}
        </span>
      </div>
      <MonsterDefenses m={m} />
      <div className="comp-abilities">
        {m.abilities.map((score, i) => {
          const mod = abilityMod(score);
          return (
            <button
              key={i}
              type="button"
              className="secondary comp-ability"
              title={`${labels[i]}: ${diceExpr(`d20${signed(mod)}`)}`}
              onClick={() =>
                send({
                  type: 'dice.roll',
                  expression: `d20${signed(mod)}`,
                  label: `${name}: ${labels[i]}`,
                  hidden,
                })
              }
            >
              <span className="small muted">{labels[i]}</span>
              <b>{score}</b>
              <span className="small">{signed(mod)}</span>
            </button>
          );
        })}
      </div>
      {m.senses && (
        <p className="small">
          <b>{t('compSenses')}</b> {m.senses}
        </p>
      )}
      {m.languages && (
        <p className="small">
          <b>{t('compLanguages')}</b> {m.languages}
        </p>
      )}
      {m.traits.length > 0 && <h4>{t('compTraits')}</h4>}
      {m.traits.map((tr, i) => (
        <p key={i} className="small">
          <b>{tr.name}.</b> {tr.text}
        </p>
      ))}
      {m.actions.length > 0 && <h4>{t('compActions')}</h4>}
      {m.actions.map((a, i) => {
        const effect = a.hit !== null ? parseHitEffect(a.text) : null;
        const rider = a.hit !== null ? (a.onHit ?? parseRider(a.text)) : null;
        return (
          <div key={i} className="comp-action">
            <p className="small">
              <b>{a.name}.</b> {a.text}
            </p>
            {effect && <p className="small comp-rider">✦ {hitEffectText(effect)}</p>}
            {rider && <p className="small comp-rider">✦ {riderText(rider)}</p>}
            <div className="row wrap">
              {a.hit !== null && (
                <RollButton
                  label={`${name}: ${a.name} (${t('compAttack')})`}
                  expression={`d20${signed(a.hit)}`}
                  hidden={hidden}
                />
              )}
              {a.damage && (
                <RollButton
                  label={`${name}: ${a.name} (${t('compDamage')})`}
                  expression={a.damage}
                  hidden={hidden}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Werte einer Kreatur (CoC, Delta Green, Shadowdark) mit den Feldnamen ihrer Bogenvorlage. */
function CreatureBlock({
  c,
  system,
  name,
  hidden,
}: {
  c: CreatureStats;
  system: CompendiumSystem;
  name: string;
  hidden: boolean;
}) {
  const fields =
    SHEET_TEMPLATES.find((tpl) => tpl.id === system)?.sections.flatMap((x) => x.fields) ?? [];
  const shown = fields.filter((f) => c.values[f.key] !== undefined && c.values[f.key] !== '');
  const numbers = shown.filter((f) => typeof c.values[f.key] === 'number');
  const texts = shown.filter((f) => typeof c.values[f.key] === 'string');
  return (
    <div className="stack comp-stats">
      <div className="row wrap comp-core">
        {numbers.map((f) => (
          <span key={f.key}>
            <b>{sheetText(f.label)}</b> {c.values[f.key]}
          </span>
        ))}
      </div>
      {texts.map((f) => (
        <p key={f.key} className="small">
          <b>{sheetText(f.label)}:</b> {c.values[f.key]}
        </p>
      ))}
      {c.attacks.length > 0 && <h4>{t('compActions')}</h4>}
      {c.attacks.map((a, i) => {
        const roll = a.skill === null ? null : creatureAttackRoll(system, a.skill);
        return (
          <div key={i} className="comp-action">
            <p className="small">
              <b>
                {a.name}
                {roll && ` (${roll.label})`}.
              </b>{' '}
              {a.text}
            </p>
            <div className="row wrap">
              {roll && (
                <RollButton
                  label={`${name}: ${a.name} (${roll.label})`}
                  expression={roll.expression}
                  hidden={hidden}
                />
              )}
              {a.damage && (
                <RollButton
                  label={`${name}: ${a.name} (${t('compDamage')})`}
                  expression={a.damage}
                  hidden={hidden}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Live-Vorschau im Editor: Kopf mit Porträt, Kurzinfo und Werteblock wie im Kompendium. */
export function CompendiumPreview({ entry }: { entry: CompendiumEntry }) {
  const portrait = entryPortrait(entry);
  const src = entry.assetId
    ? assetUrl(entry.assetId, true)
    : portrait
      ? portraitUrl(portrait)
      : null;
  const name = entryName(entry) || '…';
  return (
    <div className="stack comp-detail" data-testid="comp-preview">
      <div className="row comp-preview-head">
        {src && <img className="comp-thumb" src={src} alt="" />}
        <span className="stack tight">
          <b className="comp-name">{name}</b>
          <span className="muted small">
            {entry.system !== 'dnd5e' && `${SYSTEM_LABEL[entry.system]} · `}
            {entry.meta}
          </span>
        </span>
      </div>
      {entry.text && <p className="small">{entry.text}</p>}
      {entry.build && <BuildBlock build={entry.build} meta={entry.meta} />}
      <SpellLists classes={entry.classes} />
      {entry.monster && <StatBlock m={entry.monster} name={name} hidden />}
      {entry.creature && (
        <CreatureBlock c={entry.creature} system={entry.system} name={name} hidden />
      )}
    </div>
  );
}

/** Bogen auswählen und Gegenstand/Zauber hineinlegen. */
function GiveTo({ entry }: { entry: CompendiumEntry }) {
  const me = useGame((s) => s.me);
  const characters = useGame((s) => s.characters);
  const own = Object.values(characters).filter(
    (c) => me?.role === 'gm' || c.ownerPlayerId === actorId(me),
  );
  const [target, setTarget] = useState('');
  const [done, setDone] = useState<string | null>(null);
  if (own.length === 0) return null;
  const chosen = characters[target] ?? (own.length === 1 ? own[0] : undefined);
  const give = (scroll: boolean) => {
    if (!chosen) return;
    giveToCharacter(entry, chosen, scroll);
    const item = scroll ? (spellScroll(entry, lang)?.name ?? '') : entryName(entry);
    setDone(t('compGiven', { item, name: chosen.name }));
  };
  return (
    <div className="row wrap">
      {own.length > 1 && (
        <select
          value={target}
          aria-label={t('compChooseCharacter')}
          onChange={(e) => setTarget(e.target.value)}
        >
          <option value="">{t('compChooseCharacter')}</option>
          {own.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      <button type="button" className="small" disabled={!chosen} onClick={() => give(false)}>
        {t('compGive')}
        {own.length === 1 && chosen ? `: ${chosen.name}` : ''}
      </button>
      {canBeScroll(entry) && (
        <button
          type="button"
          className="small secondary"
          disabled={!chosen}
          title={t('compScrollHint')}
          onClick={() => give(true)}
        >
          📜 {t('compScroll')}
        </button>
      )}
      {done && (
        <span className="muted small" role="status">
          {done}
        </span>
      )}
    </div>
  );
}

/** Aufgeklappter Eintrag: Werte, Würfelknöpfe, Aktionen. */
export function CompendiumDetail({ entry, onEdit }: Props) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const [hidden, setHidden] = useState(true);
  const name = entryName(entry);
  return (
    <div className="stack comp-detail">
      {entry.text && <p className="small">{entry.text}</p>}
      {entry.build && <BuildBlock build={entry.build} meta={entry.meta} />}
      <SpellLists classes={entry.classes} />
      {entry.monster && <StatBlock m={entry.monster} name={name} hidden={isGm && hidden} />}
      {entry.creature && (
        <CreatureBlock
          c={entry.creature}
          system={entry.system}
          name={name}
          hidden={isGm && hidden}
        />
      )}
      {entry.kind === 'item' && !!entry.spells?.length && (
        <p className="small" data-testid="comp-spells">
          <b>{t('compSpells')}:</b>{' '}
          {entry.spells.map((s) => `${s.name} (${chargeText(s.cost)})`).join(', ')}
        </p>
      )}
      {entry.kind !== 'monster' && entry.roll && (
        <div className="row">
          <RollButton label={name} expression={entry.roll} hidden={false} />
          {entry.kind === 'spell' && entry.scale && (
            <span className="muted small" data-testid="comp-scale">
              {t(entry.level === 0 ? 'scaleCantrip' : 'scaleSlot', { dice: diceExpr(entry.scale) })}
            </span>
          )}
        </div>
      )}
      {entry.kind !== 'monster' && !entry.build && <GiveTo entry={entry} />}
      {isGm && (
        <div className="row wrap comp-gm">
          {entryPortrait(entry) && (
            <>
              <button
                type="button"
                className="small"
                onClick={() => void spawnMonster(entry, hidden, mapCenter())}
              >
                {t('compSpawn')}
              </button>
              <label className="check small" title={t('compRollHidden')}>
                <input
                  type="checkbox"
                  checked={hidden}
                  onChange={(e) => setHidden(e.target.checked)}
                />
                {t('compSpawnHidden')}
              </label>
              {entry.monster?.hitDice && <RollHpToggle />}
            </>
          )}
          <span className="grow" />
          {entry.source === 'custom' ? (
            <>
              <button type="button" className="small secondary" onClick={() => onEdit(entry)}>
                {t('edit')}
              </button>
              <button
                type="button"
                className="small secondary"
                onClick={() =>
                  confirmDelete(entry.name) && send({ type: 'compendium.delete', id: entry.id })
                }
              >
                {t('delete')}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="small secondary"
              onClick={() => onEdit({ ...entry, ...listedFor(entry), id: '', source: 'custom' })}
            >
              {t('compCopy')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
