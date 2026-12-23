import { allowsTens, parseSkillLines, withTens, type Character } from '@vtt/shared';
import { send } from '../lib/socket';
import { t } from '../i18n';
import { Icon } from './Icon';

/** Bogenfeld „Weitere Fertigkeiten“ (Call of Cthulhu, Delta Green). */
export const OTHER_SKILLS = 'otherSkills';

/** Würfelknöpfe für Zeilen „Name 40 %“ aus „Weitere Fertigkeiten“. */
export function SkillLines({
  c,
  tens,
  onRolled,
}: {
  c: Character;
  tens: number;
  onRolled: () => void;
}) {
  const lines = parseSkillLines(c.values[OTHER_SKILLS]);
  if (!lines.length) return null;
  const roll = (name: string, target: number) => {
    const extra = allowsTens(c.templateId, OTHER_SKILLS) ? tens : 0;
    send({
      type: 'dice.roll',
      expression: withTens('d100', extra),
      label: name,
      as: c.id,
      target,
    });
    if (extra) onRolled();
  };
  return (
    <div className="row wrap" role="group" aria-label={t('skillLinesRoll')}>
      {lines.map(({ name, value }, i) => (
        <button
          key={`${i}-${name}`}
          type="button"
          className="secondary small"
          aria-label={`${t('rollField')}: ${name}`}
          onClick={() => roll(name, value)}
        >
          <Icon name="dice" /> {name} {value}
        </button>
      ))}
    </div>
  );
}
