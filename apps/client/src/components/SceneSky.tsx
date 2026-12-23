import {
  WEATHERS,
  daylightAt,
  moonLight,
  suggestWeather,
  timeParts,
  type Scene,
  type Weather,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';

/** Stufen der Dunkelheit in Prozent. */
const DARKNESS = [0, 40, 75, 100] as const;
/** Auswahlwert: Dunkelheit aus der Spielzeit. */
const DAYLIGHT = 'daylight';

function nearestDarkness(d: number): number {
  return DARKNESS.reduce(
    (best, x) => (Math.abs(x - d * 100) < Math.abs(best - d * 100) ? x : best),
    0,
  );
}

const weatherText = (w: Weather): string => t(`weather_${w}` as TextKey);

/** Außenszene: Tageszeit, Jahreszeit und Mond von jetzt, dazu der Wettervorschlag für heute. */
function DaylightInfo({ scene }: { scene: Scene }) {
  const time = useGame((s) => s.time);
  const calendar = useGame((s) => s.calendar?.calendar ?? null);
  if (!time) return null;
  const now = daylightAt(time.seconds, calendar);
  const moon = now.phase === 'day' ? null : moonLight(calendar, time.seconds);
  const parts = [
    t(`timePhase_${now.phase}`),
    ...(now.season ? [t(`season_${now.season}`)] : []),
    ...(moon === null ? [] : [t('daylightMoon', { n: Math.round(moon * 100) })]),
  ].join(' · ');
  const weather = suggestWeather(calendar, timeParts(time.seconds).day);
  return (
    <div className="stack" data-testid="daylight">
      <span className="muted small">{t('daylightNow', { parts })}</span>
      {weather !== scene.weather && (
        <div className="row">
          <span className="muted small grow">
            {t('weatherSuggested', { weather: weatherText(weather) })}
          </span>
          <button
            type="button"
            className="secondary small"
            onClick={() => send({ type: 'scene.update', id: scene.id, weather })}
          >
            {t('weatherTake')}
          </button>
        </div>
      )}
    </div>
  );
}

/** Dunkelheit (fest oder nach der Spielzeit) und Wetter der Szene. */
export function SceneSky({ scene }: { scene: Scene }) {
  const setDarkness = (value: string) =>
    send(
      value === DAYLIGHT
        ? { type: 'scene.update', id: scene.id, daylight: true }
        : { type: 'scene.update', id: scene.id, darkness: Number(value) / 100 },
    );
  return (
    <>
      <label className="inline" title={t('darknessHint')}>
        {t('darkness')}
        <select
          value={scene.daylight ? DAYLIGHT : nearestDarkness(scene.darkness)}
          onChange={(e) => setDarkness(e.target.value)}
        >
          {DARKNESS.map((d) => (
            <option key={d} value={d}>
              {t(`darkness_${d}` as TextKey)}
            </option>
          ))}
          <option value={DAYLIGHT}>{t('darknessDaylight')}</option>
        </select>
      </label>
      <label className="inline">
        {t('weather')}
        <select
          value={scene.weather}
          onChange={(e) =>
            send({
              type: 'scene.update',
              id: scene.id,
              weather: WEATHERS.find((w) => w === e.target.value) ?? 'none',
            })
          }
        >
          {WEATHERS.map((w) => (
            <option key={w} value={w}>
              {weatherText(w)}
            </option>
          ))}
        </select>
      </label>
      {scene.daylight && <DaylightInfo scene={scene} />}
    </>
  );
}
