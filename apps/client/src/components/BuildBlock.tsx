import type { Build } from '@vtt/shared';
import { buildFacts, usesText } from '../lib/buildFacts';
import { diceExpr, t } from '../i18n';

/** Eigene Klasse, Unterklasse, Volk oder Hintergrund im Kompendium: Eckdaten und Merkmale je Stufe. */
export function BuildBlock({ build }: { build: Build }) {
  const features = [...build.features].sort((a, b) => a.level - b.level);
  return (
    <div className="stack comp-stats" data-testid="build-block">
      {buildFacts(build).map((fact, i) => (
        <p key={i} className="small">
          {fact}
        </p>
      ))}
      {features.length > 0 && <h4>{t('buildFeatures')}</h4>}
      {features.map((f, i) => {
        const more = [usesText(f), f.roll && diceExpr(f.roll), f.spells.join(', ')].filter(Boolean);
        return (
          <p key={i} className="small">
            <span className="muted">
              {t('buildLevel')} {f.level}
            </span>{' '}
            <b>{f.name}</b>
            {more.length > 0 && ` (${more.join(' · ')})`}
            {f.text && `: ${f.text}`}
          </p>
        );
      })}
    </div>
  );
}
