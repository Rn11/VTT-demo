import { DEFAULT_EDITION, type Edition } from '@vtt/shared';
import type { TextKey } from '../i18n';

/** Regelstand des offenen Abenteuers (D&D 5e). */
export const editionOf = (s: { adventure: { edition?: Edition } | null }): Edition =>
  s.adventure?.edition ?? DEFAULT_EDITION;

/** Texte, die im Regelstand 2024 anders lauten. */
const TEXT_2024: Partial<Record<TextKey, TextKey>> = {
  manGrappleHint: 'manGrappleHint2024',
  manShoveHint: 'manShoveHint2024',
  manPushHint: 'manPushHint2024',
  manEscapeHint: 'manEscapeHint2024',
  stdHideHint: 'stdHideHint2024',
  restLongHint: 'restLongHint2024',
  inspiration: 'inspiration2024',
  inspirationHint: 'inspirationHint2024',
  exhaustionHint: 'exhaustionHint2024',
  surprisedHint: 'surprisedHint2024',
  featureRageHint: 'featureRageHint2024',
  featureRecklessHint: 'featureRecklessHint2024',
  featureLayHint: 'featureLayHint2024',
  featureCureHint: 'featureCureHint2024',
  strikeSmite: 'strikeSmite2024',
  strikeSmiteHint: 'strikeSmiteHint2024',
  boostStunHint: 'boostStunHint2024',
  casterKi: 'casterKi2024',
  caster_flurryHint: 'caster_flurryHint2024',
  caster_patientDefenseHint: 'caster_patientDefenseHint2024',
  caster_stepDashHint: 'caster_stepDashHint2024',
  casterConvertHint: 'casterConvertHint2024',
  caster_stepDash: 'caster_stepDash2024',
  caster_turnUndeadHint: 'caster_turnUndeadHint2024',
  metaHint_careful: 'metaHint_careful2024',
  metaHint_quickened: 'metaHint_quickened2024',
  metaHint_twinned: 'metaHint_twinned2024',
  encounterThresholds: 'encounterThresholds2024',
  encounterXp: 'encounterXp2024',
  difficulty_easy: 'difficulty_easy2024',
  difficulty_medium: 'difficulty_medium2024',
  difficulty_hard: 'difficulty_hard2024',
  difficulty_deadly: 'difficulty_deadly2024',
  shapeHint_wild: 'shapeHint_wild2024',
  shapeHint_polymorph: 'shapeHint_polymorph2024',
  shapeEndHint: 'shapeEndHint2024',
};

/** Textschlüssel passend zum Regelstand. */
export const editionText = (key: TextKey, edition: Edition): TextKey =>
  (edition === '2024' && TEXT_2024[key]) || key;
