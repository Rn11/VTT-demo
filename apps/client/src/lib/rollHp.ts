import { deviceSwitch } from './deviceSetting';

/** Neue Monster bekommen TP aus ihren Trefferwürfeln statt des Durchschnitts. */
export const useRollHp = deviceSwitch('vtt.rollHp', () => false);

/** Angabe für alle Nachrichten, die Monster setzen. */
export const rollHpOption = (): { rollHp?: true } =>
  useRollHp.getState().on ? { rollHp: true } : {};
