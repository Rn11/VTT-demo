import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  DEATH_STABILIZE_DC,
  aidChoices,
  needsAid,
  percentSystem,
  type AidKind,
  type Character,
} from '@vtt/shared';
import { inCombat } from '../lib/inCombat';
import { send } from '../lib/socket';
import { useGame, type GameState } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { RollButtons } from './RollButtons';

const LABEL: Record<AidKind, TextKey> = {
  firstAid: 'aidFirstAid',
  medicine: 'aidMedicine',
  stabilize: 'aidStabilize',
  kit: 'aidKit',
};

function hintOf(kind: AidKind, target: Character): string {
  if (kind === 'stabilize') return t('aidStabilizeHint', { dc: DEATH_STABILIZE_DC });
  if (kind === 'kit') return t('aidKitHint');
  const dg = target.templateId === 'deltagreen';
  if (kind === 'medicine') return t(dg ? 'aidMedicineHintDg' : 'aidMedicineHintCoc');
  return t(dg ? 'aidFirstAidHintDg' : 'aidFirstAidHintCoc');
}

/** Medizin braucht Ruhe: nicht, solange einer von beiden kämpft (Server prüft ebenso). */
const choicesFor = (s: GameState, helper: Character, target: Character): AidKind[] =>
  aidChoices(helper, target).filter(
    (k) => k !== 'medicine' || !(inCombat(s, helper) || inCombat(s, target)),
  );

function Choices({ helper, target }: { helper: Character; target: Character }) {
  const kinds = useGame(useShallow((s) => choicesFor(s, helper, target)));
  return (
    <span className="row wrap" role="group" aria-label={t('aidGroup', { name: target.name })}>
      {kinds.map((kind) => (
        <span key={kind} title={hintOf(kind, target)}>
          {kind === 'kit' ? (
            <button
              type="button"
              className="small"
              data-testid="aid-kit"
              onClick={() => send({ type: 'aid.treat', as: helper.id, targetId: target.id, kind })}
            >
              🧰 {t(LABEL[kind])}
            </button>
          ) : (
            <RollButtons
              label={t(LABEL[kind])}
              plain={percentSystem(target.templateId) !== null}
              testId={`aid-${kind}`}
              onRoll={(advantage) =>
                send({
                  type: 'aid.treat',
                  as: helper.id,
                  targetId: target.id,
                  kind,
                  ...(advantage ? { advantage } : {}),
                })
              }
            />
          )}
        </span>
      ))}
    </span>
  );
}

/** Am Verletzten in der Gruppenübersicht: Wer hilft womit? */
export function AidFor({ target, helpers }: { target: Character; helpers: Character[] }) {
  const able = useGame(
    useShallow((s) => helpers.filter((h) => choicesFor(s, h, target).length > 0)),
  );
  const [chosen, setChosen] = useState('');
  const helper =
    able.find((h) => h.id === chosen) ?? able.find((h) => h.id !== target.id) ?? able[0];
  if (!helper) return null;
  return (
    <div className="party-conds" data-testid="party-aid">
      <span aria-hidden="true">🩹</span>
      {able.length > 1 ? (
        <select
          className="small"
          aria-label={t('aidWho', { name: target.name })}
          value={helper.id}
          onChange={(e) => setChosen(e.target.value)}
        >
          {able.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
      ) : (
        helper.id !== target.id && <span className="small muted">{helper.name}</span>
      )}
      <Choices helper={helper} target={target} />
    </div>
  );
}

/** Sterbende Spielercharaktere, für die SL dazu die ausgewählten Figuren. */
function patients(s: GameState, sheet: Character): Character[] {
  const picked =
    s.me?.role === 'gm' ? s.selectedTokenIds.map((id) => s.tokens[id]?.characterId) : [];
  return Object.values(s.characters).filter(
    (c) =>
      ((c.id !== sheet.id && c.ownerPlayerId !== null && needsAid(c)) || picked.includes(c.id)) &&
      choicesFor(s, sheet, c).length > 0,
  );
}

/** Protokoll und Kampf-Reiter: Hilfe durch diesen Charakter. */
export function AidButtons({ sheet }: { sheet: Character }) {
  const list = useGame(useShallow((s) => patients(s, sheet)));
  return list.map((c) => (
    <div key={c.id} className="death-save row wrap" data-testid="aid">
      <span>🩹 {c.name}</span>
      <Choices helper={sheet} target={c} />
    </div>
  ));
}
