import type { ConditionTexts } from './types';

/** Zustände für alle Systeme außer D&D 5e: allgemein gehalten, eigene Texte. */
export const COMMON_CONDITIONS: ConditionTexts = {
  poisoned: [
    'Gift im Körper. Körperliche und geistige Proben sind erschwert; je nach Gift kommt Schaden hinzu, bis ein Gegenmittel wirkt.',
    'Poison in the body. Physical and mental tests are harder; depending on the poison there is damage until an antidote works.',
  ],
  unconscious: [
    'Bekommt nichts mit, kann nichts tun und sich nicht wehren. Angriffe aus der Nähe treffen in der Regel.',
    'Notices nothing, can do nothing and cannot defend itself. Attacks from up close usually hit.',
  ],
  prone: [
    'Liegt am Boden. Im Nahkampf unterlegen, gegen Schüsse ein kleineres Ziel. Aufstehen kostet Bewegung.',
    'On the ground. At a disadvantage in melee, a smaller target for shots. Standing up costs movement.',
  ],
  blinded: [
    'Sieht nichts. Was Sicht braucht, misslingt oder ist stark erschwert; Angriffe gehen ins Ungewisse.',
    'Cannot see. Anything that needs sight fails or is much harder; attacks are made blindly.',
  ],
  stunned: [
    'Benommen. Verliert die nächste Handlung und wehrt sich kaum, bis die SL etwas anderes sagt.',
    'Dazed. Loses the next action and can barely defend itself until the GM says otherwise.',
  ],
  restrained: [
    'Gefesselt oder verheddert. Kommt nicht von der Stelle, Angriff und Abwehr sind erschwert.',
    'Bound or entangled. Cannot leave the spot, attacking and defending are harder.',
  ],
  frightened: [
    'Hat Angst vor einer Quelle, hält Abstand und handelt in ihrer Nähe schlechter.',
    'Afraid of a source, keeps away from it and acts worse close to it.',
  ],
  charmed: [
    'Hält jemanden für einen Freund oder steht unter dessen Einfluss und greift ihn nicht an.',
    'Takes someone for a friend or is under their influence, and will not attack them.',
  ],
  invisible: [
    'Nicht zu sehen, aber zu hören. Angriffe gegen das Ziel sind stark erschwert, es selbst überrascht leicht.',
    'Cannot be seen but can be heard. Attacks against it are much harder, and it surprises others easily.',
  ],
  bleeding: [
    'Offene Wunde. Die SL legt fest, wie viel Schaden sie je Runde anrichtet, bis jemand sie versorgt.',
    'Open wound. The GM decides how much damage it deals each round until someone tends to it.',
  ],
  concentrating: [
    'Hält einen Zauber oder eine Handlung aufrecht. Schaden oder Ablenkung kann sie beenden.',
    'Keeps a spell or an action going. Damage or distraction can end it.',
  ],
  dead: ['Diese Figur ist tot.', 'This character is dead.'],
  burning: [
    'Steht in Flammen: Schaden jede Runde, bis das Feuer gelöscht ist. Löschen kostet eine Handlung.',
    'On fire: damage every round until the flames are out. Putting them out takes an action.',
  ],
  blessed: [
    'Steht unter einem guten Stern. Die SL legt den Bonus fest.',
    'Watched over by something kind. The GM decides the bonus.',
  ],
  paralyzed: [
    'Bei Bewusstsein, aber unfähig, sich zu bewegen oder zu sprechen. Angriffe aus der Nähe treffen in der Regel.',
    'Awake but unable to move or speak. Attacks from up close usually hit.',
  ],
  grappled: [
    'Wird festgehalten und kommt nicht weg, bis sie sich losreißt oder losgelassen wird.',
    'Held fast and cannot get away until it breaks free or is let go.',
  ],
  hidden: [
    'Ungesehen und ungehört. Der erste Angriff kommt überraschend und verrät das Versteck.',
    'Unseen and unheard. The first attack comes as a surprise and gives the position away.',
  ],
  flying: [
    'In der Luft und im Nahkampf nur schwer zu erreichen. Wer die Kontrolle verliert, stürzt ab.',
    'Airborne and hard to reach in melee. Losing control means falling.',
  ],
  turned: [
    'Flieht vor einer heiligen Macht: hält so viel Abstand wie möglich, bis die Wirkung endet oder Schaden sie bricht.',
    'Flees from a holy power: keeps as far away as possible until the effect ends or damage breaks it.',
  ],
  dying: [
    'Bei 0 TP und ohne Hilfe bald tot. Andere können die Figur stabilisieren oder heilen.',
    'At 0 HP and soon dead without help. Others can stabilize or heal this character.',
  ],
};
