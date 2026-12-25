import {
  MACRO_COMMAND_MAX,
  WHISPER_GM,
  addDice,
  actionArea,
  characterQuickRolls,
  isSecondWind,
  OTHER_SKILLS,
  checkField,
  checkFields,
  findSkillLine,
  hasCheck,
  parseSkillLines,
  sharedSkillLines,
  isGmMacro,
  isOnTurn,
  isSanityCheck,
  isSkillLineKey,
  getTemplate,
  macroLabel,
  magicValues,
  rechargeSpent,
  saveEffectOf,
  sheetRollKind,
  type Character,
  type Macro,
} from '@vtt/shared';
import { editionOf } from './edition';
import { fieldRollExpression, fieldRollTarget } from '@vtt/shared/sheets';
import { slotChoice, upcastAttack } from '../components/QuickRollButtons';
import { sheetText, t, type TextKey } from '../i18n';
import { attackTargets, quickAttack } from './attack';
import { rollPercentAttack } from './percentAttack';
import { rollMbAttack } from './mbAttack';
import { sleepTargets } from './endings';
import { rollHeal } from './heal';
import { castSpellCheck, readScroll } from './spellCheck';
import { isPlainChat, isRollCommand } from './chatCommands';
import { sendChatInput } from './chatSend';
import { checkSheets, requestCheck, usualTargets } from './check';
import { castSpell, quickSave, saveTargets } from './save';
import { sendRoll } from './rollMode';
import { send } from './socket';
import { currentSpeaker, speakableCharacters } from './speaker';
import { allowed } from './rights';
import { useGame, type GameState } from './store';
import { slotLabel } from './uses';

/** Bogen eines Makros, wenn ich für ihn würfeln darf. */
function ownSheet(s: GameState, id: string): Character | undefined {
  const c = s.characters[id];
  if (!c) return undefined;
  return s.me?.role === 'gm' || (c.ownerPlayerId !== null && c.ownerPlayerId === s.me?.playerId)
    ? c
    : undefined;
}

/** Bogen eines verborgenen Monsters (SL)? Dann würfelt ein Makro verdeckt, wie im Monsterzug. */
export function isSecretSheet(s: GameState, c: Character): boolean {
  if (s.me?.role !== 'gm' || c.ownerPlayerId) return false;
  return (
    s.combat.combatants.some((x) => x.characterId === c.id && x.hidden) ||
    Object.values(s.tokens).some((tok) => tok.characterId === c.id && tok.hidden)
  );
}

/** Kampfteilnehmer zum Bogen, bevorzugt der am Zug (für verbrauchte Aufladungen). */
function combatantOf(s: GameState, c: Character) {
  const own = s.combat.combatants.filter((x) => x.characterId === c.id);
  return own.find((x) => isOnTurn(s.combat, x)) ?? own[0];
}

/** Bögen, von denen eine Gruppenprobe verlangt wird (ohne Auswahl: alle Spielercharaktere). */
function requestTargets(s: GameState, m: Extract<Macro, { kind: 'request' }>): string[] {
  const ofTemplate = Object.values(s.characters).filter(
    (c) => c.templateId === m.templateId && hasCheck(c, m.field),
  );
  const chosen = m.characterIds
    ? ofTemplate.filter((c) => m.characterIds!.includes(c.id))
    : usualTargets(s, ofTemplate, m.field);
  return chosen.map((c) => c.id);
}

/** Löst das Makro einen freien Wurf aus (auch als Befehl `/r …`)? */
const rollsDice = (m: Macro): boolean =>
  m.kind === 'quick' || m.kind === 'check' || (m.kind === 'command' && isRollCommand(m.text));

/** Älteres Makro auf den losen Wurf „Durchatmen“: löst jetzt das Merkmal aus. */
const windMacro = (c: Character, roll: string): boolean => isSecondWind(c, { name: roll });

/** Warum das Makro gerade nichts auslösen kann (Quelle gelöscht, umbenannt …), sonst null. */
export function macroProblem(s: GameState, m: Macro): TextKey | null {
  if (rollsDice(m) && !allowed(s, 'dice')) return 'diceOff';
  switch (m.kind) {
    case 'command':
      // Empfänger weg: nie ersatzweise an alle schicken.
      return !m.to || m.to === WHISPER_GM || s.players[m.to] ? null : 'macroGone';
    case 'table':
      return s.rollTables[m.tableId]?.rows.length ? null : 'macroGone';
    case 'request':
      if (requestTargets(s, m).length) return null;
      return !m.characterIds &&
        Object.values(s.characters).some((c) => c.templateId === m.templateId)
        ? 'checkNoPlayers'
        : 'checkNoSheets';
    case 'check': {
      const c = ownSheet(s, m.characterId);
      return c && hasCheck(c, m.field) ? null : 'macroGone';
    }
    case 'quick': {
      const c = ownSheet(s, m.characterId);
      return c && (windMacro(c, m.roll) || characterQuickRolls(c).some((q) => q.label === m.roll))
        ? null
        : 'macroGone';
    }
  }
}

/** Schnellwurf wie per Knopf: Ziele = ausgewählte Figuren, niedrigster freier Zauberplatz. */
function runQuick(s: GameState, c: Character, roll: string, wantHidden: boolean): boolean {
  if (windMacro(c, roll)) return send({ type: 'feature.use', as: c.id, feature: 'secondWind' });
  const rolls = characterQuickRolls(c, editionOf(s));
  const i = rolls.findIndex((q) => q.label === roll);
  const q = rolls[i]!;
  const slot = slotChoice(q, c.values);
  const hidden = wantHidden || isSecretSheet(s, c);
  if (rechargeSpent(combatantOf(s, c), q.label)) {
    s.pushError(t('rechargeWait'));
    return false;
  }
  if (q.usable === false || (slot && slot.free.length === 0)) {
    s.pushError(
      t(
        slot && !q.casts
          ? 'noSlotLeft'
          : q.power
            ? 'mbPowerBlocked'
            : q.spellDc
              ? 'sdLostHint'
              : 'useEmpty',
      ),
    );
    return false;
  }
  if (q.mb) return rollMbAttack(q, c.id, hidden);
  if (q.percent) return rollPercentAttack(q, c.id, hidden);
  if (q.scroll) return readScroll(c.id, q.scroll, { hidden });
  if (q.spellDc) return castSpellCheck(c.id, q.label, { hidden });
  const level = slot?.level || undefined;
  const use = q.use && { ...q.use, ...(level ? { slot: level } : {}) };
  const label = slotLabel(q.label, level);
  const expression =
    level && q.use?.slot ? addDice(q.expression, q.scale, level - q.use.slot) : q.expression;
  const save = quickSave(q);
  if (save?.dc) {
    const targetIds = saveTargets(s, c.id);
    // Flächenangriff ohne Ziele: erst Schablone aufziehen (wählt die Figuren darin).
    const area = targetIds.length ? null : actionArea(c.values, q.label);
    if (area) {
      s.setMapTool(area === 'cone' ? 'draw-cone' : 'draw-burst');
      return true;
    }
    return castSpell({
      label,
      as: c.id,
      ability: save.ability,
      dc: save.dc,
      half: save.half,
      ...saveEffectOf(save),
      damage: expression,
      damageType: q.damageType,
      targetIds,
      hidden,
      use,
      concentration: q.concentration,
      cost: q.cost,
    });
  }
  if (q.heal)
    return rollHeal(s, {
      expression,
      label,
      as: c.id,
      hidden,
      use,
      concentration: q.concentration,
      cost: q.cost,
    });
  const targets = attackTargets(s, c.id);
  const attack = upcastAttack(quickAttack(rolls, i, targets, s.attackCover), rolls[i + 1], slot, q);
  return sendRoll({
    type: 'dice.roll',
    expression,
    label,
    hidden,
    as: c.id,
    attack,
    use,
    concentration: q.concentration,
    cost: q.cost ?? (attack ? 'attack' : undefined),
    ...(q.sleep ? sleepTargets(s, c.id) : {}),
  });
}

/** Probe wie der Würfelknopf im Bogen (mit magischen Werten; Nachteile baut der Server ein). */
function runCheck(s: GameState, c: Character, key: string): boolean {
  const line = isSkillLineKey(key) ? findSkillLine(c, key) : undefined;
  if (line)
    return sendRoll({
      type: 'dice.roll',
      expression: 'd100',
      label: line.name,
      hidden: isSecretSheet(s, c),
      as: c.id,
      target: line.value,
      field: key,
    });
  const field = checkField(c.templateId, key);
  if (!field) return false;
  const values = magicValues(c);
  const expression = fieldRollExpression(field, values[key], values);
  if (!expression) {
    s.pushError(t('macroNoValue', { name: sheetText(field.label) }));
    return false;
  }
  const target = fieldRollTarget(field, values[key]);
  const rollKind = sheetRollKind(field);
  return sendRoll({
    type: 'dice.roll',
    expression,
    label: sheetText(field.label),
    hidden: isSecretSheet(s, c),
    as: c.id,
    ...(target !== null ? { target } : {}),
    ...(rollKind ? { rollKind } : {}),
    ...(rollKind || target !== null ? { field: key } : {}),
  });
}

/** Makro auslösen; Rückgabe: Aktion ging raus. */
export function runMacro(m: Macro): boolean {
  const s = useGame.getState();
  const problem = macroProblem(s, m);
  if (problem) {
    s.pushError(t(problem));
    return false;
  }
  switch (m.kind) {
    case 'command':
      return sendChatInput(m.text, currentSpeaker(), m.to, true);
    case 'table':
      // Vorschlag erscheint im Reiter „Tabellen“ (dort übernehmen oder neu würfeln).
      s.setSidebarTab('tables');
      return send({ type: 'table.roll', id: m.tableId, hidden: m.hidden });
    case 'request': {
      const { kind: _k, label: _l, templateId: _t, ...options } = m;
      return requestCheck({ ...options, characterIds: requestTargets(s, m) });
    }
    case 'check':
      return runCheck(s, s.characters[m.characterId]!, m.field);
    case 'quick':
      return runQuick(s, s.characters[m.characterId]!, m.roll, m.hidden === true);
  }
}

export const quickMacro = (characterId: string, roll: string): Macro => ({
  kind: 'quick',
  label: macroLabel(roll),
  characterId,
  roll,
});

export const checkMacro = (characterId: string, field: string, name: string): Macro => ({
  kind: 'check',
  label: macroLabel(name),
  characterId,
  field,
});

export const tableMacro = (tableId: string, name: string, hidden: boolean): Macro => ({
  kind: 'table',
  label: macroLabel(name),
  tableId,
  hidden,
});

/** Chat-Eingabe als Makro; bei `/r W20+5 Angriff` heißt es „Angriff“, sonst wie die Eingabe. */
export function commandMacro(text: string, to?: string): Macro | null {
  const input = text.trim();
  if (!input || input.length > MACRO_COMMAND_MAX) return null;
  const named = /^\/(?:r|roll|gr|gmroll)\s+\S+\s+([^\d+\-\s].*)$/i.exec(input);
  return {
    kind: 'command',
    label: macroLabel(named?.[1] ?? input),
    text: input,
    ...(to && isPlainChat(input) ? { to } : {}),
  };
}

/** Würfelbare Zeilen aus „Weitere Fertigkeiten“ (nur Systeme, die sie kennen). */
const skillLines = (c: Character) =>
  parseSkillLines(c.values[OTHER_SKILLS]).filter((x) => hasCheck(c, x.key));

export interface MacroGroup {
  title: string;
  macros: Macro[];
}

/** Alles, was ohne Ziehen auf einen Platz gelegt werden kann (Auswahl im Dialog). */
export function macroSources(s: GameState): MacroGroup[] {
  const isGm = s.me?.role === 'gm';
  const groups = speakableCharacters(s.characters, s.me?.role, s.me?.playerId).flatMap((c) => [
    {
      title: `${c.name}: ${t('quickRolls')}`,
      macros: characterQuickRolls(c).map((q) => quickMacro(c.id, q.label)),
    },
    {
      title: `${c.name}: ${t('macroChecks')}`,
      macros: [
        ...checkFields(c.templateId).map((f) => checkMacro(c.id, f.key, sheetText(f.label))),
        ...skillLines(c).map((x) => checkMacro(c.id, x.key, x.name)),
      ],
    },
  ]);
  const tables = Object.values(s.rollTables)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((x) => tableMacro(x.id, x.name, true));
  // Ohne SG und für alle Spielercharaktere; Genaueres per Ziehen aus „Probe anfordern“.
  const requests = [...new Set(checkSheets(s).map((c) => c.templateId))].map((templateId) => ({
    title: `${t('checkRequest')}: ${sheetText(getTemplate(templateId).name)}`,
    macros: [
      ...checkFields(templateId).map(({ key, label }) => ({ key, name: sheetText(label) })),
      ...sharedSkillLines(
        checkSheets(s).filter((c) => c.templateId === templateId && c.ownerPlayerId),
      ),
    ].map((f): Macro => ({
      kind: 'request',
      label: macroLabel(f.name),
      templateId,
      field: f.key,
      ...(isSanityCheck(templateId, f.key) ? { sanity: { success: '0', fail: '1W6' } } : {}),
    })),
  }));
  const gmGroups = isGm ? [{ title: t('tabTables'), macros: tables }, ...requests] : [];
  return [...gmGroups, ...groups].filter((g) => g.macros.length > 0);
}

/** Kurzbeschreibung für den Tooltip: was das Makro tut. */
export function macroHint(s: GameState, m: Macro): string {
  const problem = macroProblem(s, m);
  if (problem) return t(problem);
  switch (m.kind) {
    case 'command': {
      const name = m.to === WHISPER_GM ? t('asGm') : m.to && s.players[m.to]?.name;
      return name ? `${t('whisperToName', { name })}: ${m.text}` : m.text;
    }
    case 'table':
      return `${t('tabTables')}: ${s.rollTables[m.tableId]!.name}`;
    case 'request':
      return `${t('checkRequest')}${m.dc ? ` (${t('checkDcLabel')} ${m.dc})` : ''}`;
    case 'check':
    case 'quick':
      return s.characters[m.characterId]!.name;
  }
}

/** Darf diese Person das Makro ablegen? (Server prüft ebenso.) */
export const canPlace = (s: GameState, m: Macro): boolean => s.me?.role === 'gm' || !isGmMacro(m);
