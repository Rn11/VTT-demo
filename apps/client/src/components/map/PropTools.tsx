import { useEffect, useRef } from 'react';
import {
  PROP_ANGLE_STEP,
  PROP_MAX_PX,
  PROP_MIN_PX,
  PROP_NAME_MAX,
  hasUse,
  liveTargets,
  normalizeAngle,
  type PropPatch,
  type Scene,
  type SceneProp,
} from '@vtt/shared';
import { targetLabel, toggleTarget, useSlimLinking } from '../../lib/levers';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { t } from '../../i18n';
import { Icon } from '../Icon';
import { NumField } from '../NumField';
import { ImagePicker } from '../ui';

interface Props {
  scene: Scene;
  /** Bild in die Mitte des Kartenausschnitts legen. */
  onAdd: (assetId: string) => void;
}

/** Ausklappfeld „Objekte“ (nur SL): Bild ablegen, Objekt wählen und einstellen. */
export function PropTools({ scene, onAdd }: Props) {
  const propId = useGame((s) => s.propId);
  const snap = useGame((s) => s.propSnap);
  const { selectProp, setPropSnap } = useGame.getState();
  const { props } = scene;
  // Neues Objekt (abgelegt oder dupliziert) gleich auswählen, sobald der Server es schickt.
  const known = useRef<{ sceneId: string; ids: ReadonlySet<string> } | null>(null);
  const expectNew = () => {
    known.current = { sceneId: scene.id, ids: new Set(props.map((p) => p.id)) };
  };
  useEffect(() => {
    const before = known.current;
    if (!before) return;
    // Nur die nächste Änderung derselben Szene zählt, sonst wurde das Ablegen abgelehnt.
    known.current = null;
    if (before.sceneId !== scene.id) return;
    const added = props.findLast((p) => !before.ids.has(p.id));
    if (added) useGame.getState().selectProp(added.id);
  }, [props, scene.id]);
  const prop = props.find((p) => p.id === propId);
  const slim = useSlimLinking() && !!prop;
  return (
    <div className="prop-tools" data-testid="prop-tools">
      {!slim && props.length > 0 && (
        <select
          value={prop?.id ?? ''}
          aria-label={t('propPick')}
          onChange={(e) => selectProp(e.target.value || null)}
        >
          <option value="">{t('propPick')} …</option>
          {props.map((p, i) => (
            <option key={p.id} value={p.id}>
              {p.name || t('propNumbered', { n: i + 1 })}
            </option>
          ))}
        </select>
      )}
      {prop && <PropForm key={prop.id} scene={scene} prop={prop} onCopy={expectNew} />}
      {!slim && (
        <>
          <div className="prop-field">
            <span>{t('propAdd')}</span>
            <ImagePicker
              value={null}
              label={t('propAdd')}
              onChange={(id) => {
                if (!id) return;
                expectNew();
                onAdd(id);
              }}
            />
          </div>
          {props.length === 0 && <p className="flyout-note">{t('propAddHint')}</p>}
          <label className="flyout-check">
            <input type="checkbox" checked={snap} onChange={(e) => setPropSnap(e.target.checked)} />
            {t('propSnap')}
          </label>
        </>
      )}
    </div>
  );
}

/** Bedienen: Freigabe für Spieler und was ein Klick umlegt. */
function LeverFields({ scene, prop }: { scene: Scene; prop: SceneProp }) {
  const slim = useSlimLinking();
  const linking = useGame((s) => s.propLink);
  const { setPropLink } = useGame.getState();
  const targets = liveTargets(scene, prop.lever ?? []);
  return (
    <>
      {!slim && (
        <label className="flyout-check" title={t('propUsableHint')}>
          <input
            type="checkbox"
            checked={prop.usable ?? false}
            onChange={(e) =>
              send({
                type: 'prop.update',
                ...{ sceneId: scene.id, id: prop.id },
                patch: { usable: e.target.checked },
              })
            }
          />
          {t('propUsable')}
        </label>
      )}
      {prop.usable && !hasUse({ ...prop, lever: targets }) && (
        <p className="flyout-note">{t('propUsableIdle')}</p>
      )}
      <div className="prop-field" data-testid="prop-lever">
        <span>{t('leverTitle')}</span>
        {targets.map((x) => {
          const label = targetLabel(scene, x);
          return (
            <div key={`${x.kind}:${x.id}`} className="flyout-row">
              <span className="grow">{label}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('leverRemove', { name: label })}
                title={t('leverRemove', { name: label })}
                onClick={() => toggleTarget(scene, prop, x)}
              >
                ×
              </button>
            </div>
          );
        })}
        <button
          type="button"
          className="secondary"
          aria-pressed={linking}
          onClick={() => setPropLink(!linking)}
        >
          {t(linking ? 'leverDone' : 'leverLink')}
        </button>
      </div>
      <p className="flyout-note">{t(linking ? 'leverLinking' : 'leverHint')}</p>
    </>
  );
}

function PropForm({ scene, prop, onCopy }: { scene: Scene; prop: SceneProp; onCopy: () => void }) {
  const slim = useSlimLinking();
  const at = { sceneId: scene.id, id: prop.id };
  const update = (patch: PropPatch) => send({ type: 'prop.update', ...at, patch });
  const g = scene.gridSize;
  const cells = (px: number) => Math.round((px / g) * 100) / 100;
  const edge = (key: 'w' | 'h', label: string) => (
    <label className="prop-field">
      <span>{label}</span>
      <NumField
        value={cells(prop[key])}
        min={PROP_MIN_PX / g}
        max={PROP_MAX_PX / g}
        decimal
        onCommit={(v) => {
          // Unverändertes Feld verlassen: gerundete Anzeige nicht zurückschreiben.
          if (v !== null && v !== cells(prop[key]))
            update({ [key]: Math.min(PROP_MAX_PX, Math.max(PROP_MIN_PX, Math.round(v * g))) });
        }}
      />
    </label>
  );
  const turn = (by: number) => update({ angle: normalizeAngle(prop.angle + by) });
  // LeverFields bleibt eingehängt, sonst verlöre der Knopf „verbinden“ den Fokus.
  return (
    <>
      {!slim && (
        <>
          <input
            key={prop.name}
            defaultValue={prop.name}
            maxLength={PROP_NAME_MAX}
            placeholder={t('propName')}
            aria-label={t('propName')}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name !== prop.name) update({ name });
            }}
          />
          <label className="flyout-check">
            <input
              type="checkbox"
              checked={prop.visible}
              onChange={(e) => update({ visible: e.target.checked })}
            />
            {t('propVisible')}
          </label>
          <label className="flyout-check">
            <input
              type="checkbox"
              checked={prop.locked}
              onChange={(e) => update({ locked: e.target.checked })}
            />
            {t('propLocked')}
          </label>
          <div className="prop-pair">
            {edge('w', t('propWidth'))}
            {edge('h', t('propHeight'))}
          </div>
          <div className="prop-field">
            <span>{t('propAngle')}</span>
            <div className="flyout-row prop-turn">
              <button
                type="button"
                className="secondary"
                aria-label={`−${PROP_ANGLE_STEP}°`}
                onClick={() => turn(-PROP_ANGLE_STEP)}
              >
                ↺
              </button>
              <NumField
                value={prop.angle}
                min={-359}
                max={359}
                aria-label={t('propAngle')}
                onCommit={(v) => {
                  if (v !== null && normalizeAngle(v) !== prop.angle)
                    update({ angle: normalizeAngle(v) });
                }}
              />
              <button
                type="button"
                className="secondary"
                aria-label={`+${PROP_ANGLE_STEP}°`}
                onClick={() => turn(PROP_ANGLE_STEP)}
              >
                ↻
              </button>
            </div>
          </div>
          <div className="prop-field">
            <span>{t('propImage')}</span>
            <ImagePicker
              value={prop.assetId}
              label={t('propImage')}
              onChange={(assetId) => assetId && update({ assetId })}
            />
          </div>
          <div className="prop-field">
            <span>{t('propAlt')}</span>
            <ImagePicker
              value={prop.altId}
              label={t('propAlt')}
              onChange={(altId) => update({ altId })}
            />
          </div>
          {prop.altId ? (
            <button
              type="button"
              className="secondary"
              aria-pressed={prop.swapped}
              onClick={() => update({ swapped: !prop.swapped })}
            >
              <Icon name="shuffle" /> {t('propSwap')}
            </button>
          ) : (
            <p className="flyout-note">{t('propAltHint')}</p>
          )}
        </>
      )}
      <LeverFields scene={scene} prop={prop} />
      {!slim && (
        <div className="flyout-row">
          <button
            type="button"
            className="secondary"
            onClick={() => send({ type: 'prop.order', ...at, to: 'front' })}
          >
            {t('propFront')}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => send({ type: 'prop.order', ...at, to: 'back' })}
          >
            {t('propBack')}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              onCopy();
              send({ type: 'prop.copy', ...at });
            }}
          >
            <Icon name="copy" /> {t('propCopy')}
          </button>
          <button
            type="button"
            className="secondary danger-soft"
            onClick={() => {
              send({ type: 'prop.remove', ...at });
              useGame.getState().selectProp(null);
            }}
          >
            <Icon name="trash" /> {t('delete')}
          </button>
        </div>
      )}
    </>
  );
}
