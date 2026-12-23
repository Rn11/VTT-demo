import {
  DEATH_FAIL_KEY,
  deathSavesFromValues,
  deathState,
  getTemplate,
  mbDown,
  sdDying,
  type Character,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { t } from '../i18n';
import { DeathClock } from './DeathClock';
import { BrokenClock } from './MbSheet';

/** Spielercharakter bei 0 TP mit offenen Todesrettungswürfen (Server prüft ebenso)? */
export function isDying(sheet: Character): boolean {
  if (sdDying(sheet) || mbDown(sheet)) return true;
  if (sheet.ownerPlayerId === null) return false;
  const tracked =
    DEATH_FAIL_KEY in sheet.values ||
    getTemplate(sheet.templateId).sections.some((s) =>
      s.fields.some((f) => f.key === DEATH_FAIL_KEY),
    );
  if (!tracked) return false;
  const hp = Number(sheet.values['hp']);
  const hpSet = sheet.values['hp'] !== '' && sheet.values['hp'] !== undefined;
  return hpSet && hp <= 0 && deathState(deathSavesFromValues(sheet.values)) === 'dying';
}

/** Knopf „Todesrettungswurf“ samt Zählern; nur sichtbar, solange die Figur stirbt. */
export function DeathSaveButton({ sheet }: { sheet: Character }) {
  if (sdDying(sheet)) return <DeathClock sheet={sheet} />;
  if (mbDown(sheet)) return <BrokenClock sheet={sheet} />;
  if (!isDying(sheet)) return null;
  const { success, fail } = deathSavesFromValues(sheet.values);
  return (
    <div className="death-save" data-testid="death-save">
      <button
        type="button"
        className="small danger"
        title={t('deathSaveHint')}
        onClick={() => send({ type: 'death.save', as: sheet.id })}
      >
        ☠ {t('deathSave')}
      </button>{' '}
      <span className="muted" data-testid="death-save-count">
        {t('deathSaveCount', { success, fail })}
      </span>
    </div>
  );
}
