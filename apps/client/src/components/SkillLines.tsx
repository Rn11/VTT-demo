import {
  OTHER_SKILLS,
  allowsTens,
  isImprovable,
  parseSkillLines,
  withTens,
  type Character,
  type SkillLine,
} from '@vtt/shared';
import { macroDragProps } from '../lib/macroDrag';
import { checkMacro } from '../lib/macros';
import { send } from '../lib/socket';
import { t } from '../i18n';
import { Icon } from './Icon';
import { TickBox } from './PercentRoll';

/** Würfelknöpfe und Steigerungshaken für Zeilen „Name 40 %“ aus „Weitere Fertigkeiten“. */
export function SkillLines({
  c,
  tens,
  onRolled,
  mayRoll,
  onTick,
}: {
  c: Character;
  tens: number;
  onRolled: () => void;
  mayRoll: boolean;
  onTick: (key: string, ticked: boolean) => void;
}) {
  const lines = parseSkillLines(c.values[OTHER_SKILLS]);
  if (!lines.length) return null;
  const roll = ({ key, name, value }: SkillLine) => {
    const extra = allowsTens(c.templateId, key) ? tens : 0;
    send({
      type: 'dice.roll',
      expression: withTens('d100', extra),
      label: name,
      as: c.id,
      target: value,
      field: key,
      ...(extra ? { tens: extra } : {}),
    });
    if (extra) onRolled();
  };
  return (
    <div className="row wrap" role="group" aria-label={t('skillLinesRoll')}>
      {lines.map((line) => (
        <span key={line.key} className="skill-line">
          {mayRoll ? (
            <button
              type="button"
              className="secondary small"
              aria-label={`${t('rollField')}: ${line.name}`}
              onClick={() => roll(line)}
              {...macroDragProps(() => checkMacro(c.id, line.key, line.name))}
            >
              <Icon name="dice" /> {line.name} {line.value}
            </button>
          ) : (
            <span className="small">
              {line.name} {line.value}
            </span>
          )}
          {isImprovable(c.templateId, line.key) && (
            <TickBox
              name={line.name}
              checked={line.ticked}
              editable
              onChange={(ticked) => onTick(line.key, ticked)}
            />
          )}
        </span>
      ))}
    </div>
  );
}
