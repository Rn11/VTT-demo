import { HEIGHT_MAX, WALL_TOP_MIN, heightInUnits, type Scene } from '@vtt/shared';
import { useEffect } from 'react';
import { t } from '../../i18n';
import { useWallTool } from '../../lib/wallTool';
import { NumField } from '../NumField';

/** Höhe einer Wand oder Tür in Szeneneinheiten; leer = bis zur Decke. */
export function TopField(props: {
  scene: Scene;
  top: number | null;
  onChange(top: number | null): void;
}) {
  const { scene, top, onChange } = props;
  const shown = top === null ? null : heightInUnits(top, scene);
  const commit = (v: number | null) => {
    // Unverändert verlassen: gerundete Anzeige nicht als neue Höhe zurückschreiben.
    if (v === shown) return;
    const cells = v === null ? null : v / scene.gridDistance;
    onChange(cells === null ? null : Math.min(HEIGHT_MAX, Math.max(WALL_TOP_MIN, cells)));
  };
  return (
    <label className="flyout-check" title={t('wallTopHint')}>
      {t('wallTop')}
      <NumField
        className="num-small"
        aria-label={`${t('wallTop')} (${scene.gridUnit})`}
        data-testid="wall-top"
        placeholder={t('wallTopFull')}
        value={shown}
        decimal
        nullable
        min={0}
        max={heightInUnits(HEIGHT_MAX, scene)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onCommit={commit}
      />
      <span className="muted">{scene.gridUnit}</span>
    </label>
  );
}

/** Wand-Werkzeug: Höhe neuer Wände und Umschalter, um vorhandene anzuklicken. */
export function WallTopTools({ scene }: { scene: Scene }) {
  const { top, edit, set } = useWallTool();
  // Werkzeug weggelegt: beim nächsten Mal wieder zeichnen.
  useEffect(() => () => useWallTool.getState().set({ edit: false }), []);
  // Keine Wand mehr da: Klicks zeichnen wieder.
  const none = scene.walls.length === 0;
  useEffect(() => {
    if (none) useWallTool.getState().set({ edit: false });
  }, [none]);
  return (
    <>
      <TopField scene={scene} top={top} onChange={(next) => set({ top: next })} />
      {!none && (
        <label className="flyout-check">
          <input type="checkbox" checked={edit} onChange={(e) => set({ edit: e.target.checked })} />
          {t('wallTopEdit')}
        </label>
      )}
      <p className="flyout-note">{t(edit ? 'wallTopEditNote' : 'wallTopNote')}</p>
    </>
  );
}
