import type { StarterTexts } from './texts';

/** Einstiegsabenteuer, englische Fassung von `text-de.ts` mit denselben Schlüsseln. */
export const STARTER_EN: StarterTexts = {
  name: 'The Silent Millwheel',
  scenes: {
    inn: 'The Alder Inn',
    mill: 'The Mill by the Brook',
    shrine: 'Shrine of the Brook Mother',
  },
  images: { sketch: 'Jorun’s sketch' },
  npcs: { host: 'Marta Krug', merchant: 'Vester Krahl', miller: 'Jorun Halm' },
  heroes: {
    fighter: {
      name: 'Hadrik Greywacke',
      background: 'Caravan guard',
      why: 'Jorun fed you for a whole week last winter. You owe him.',
    },
    cleric: {
      name: 'Selma Ahrens',
      background: 'Wandering preacher',
      why: 'Old folk in the village still leave milk by the brook. You want to know for whom.',
    },
    rogue: {
      name: 'Pip Oatfield',
      background: 'Messenger',
      why: 'You have carried letters to Vester Krahl for months. The seal on the last one was badly stuck.',
    },
    wizard: {
      name: 'Ilvaine',
      background: 'Mapmaker',
      why: 'An old map marks the site of the mill with a sign you do not recognise.',
    },
  },
  whyLabel: 'Why you are here',
  heroFolder: 'Heroes',
  handouts: {
    welcome: {
      title: 'Welcome to Alderbrook',
      body: `> Three roads, one brook, one inn. The first thing anyone hears in Alderbrook is the millwheel. Today you hear nothing.

It is late afternoon. Rain is coming, and you sit in the Alder Inn, which smells of onions and wet dog.

**How to start**

- Your hero is in the *Characters* tab. The bottom of the sheet tells you why they are here.
- Drag your token on the map to move.
- Click a value on the sheet to roll it. The server rolls for everyone to see.`,
    },
    slip: {
      title: 'Note from the mill',
      body: `*Written in haste, smeared with flour:*

> Marta, in case I am not back: I took something that is not mine. The wheel has stood still ever since. I am bringing it back. The steps are under the sacks. **Do not let Krahl go down there.**
>
> J. H.`,
    },
    debt: {
      title: 'Krahl’s promissory note',
      body: `The miller Jorun Halm owes the grain merchant Vester Krahl **40 gp**, due by the new moon.

If he does not pay, the mill, the wheel and *everything that lies beneath* pass to the creditor.

The last words were added in a different ink.`,
    },
    sketch: {
      title: 'Jorun’s sketch',
      body: 'A charcoal drawing of the rooms beneath the mill. The round squiggle in the middle is probably water. Someone drew a question mark on the wall below it.',
    },
  },
  notes: {
    start: {
      title: 'First steps',
      body: `A short evening for **four level 1 heroes** (D&D 5e), about three hours. Change whatever you like.

**Before the game**

1. *Players* tab: copy the invite link and send it out.
2. Once everyone is here: *Characters* tab, open a sheet and pick the player under *Owner* at the top. The token on the map becomes theirs too.
3. Fewer than four? Delete the spare tokens and drop one zombie from **The Drowned**.

**During the game**

- The **session plan** is at the top of this tab. One click shows the scene, reveals the handout or starts the fight.
- Icons on the map are your map notes. Players do not see them.
- To change scenes, a player drags their token onto the exit: everyone comes along.

**What is going on**

The miller [[Jorun Halm]] found the shrine of the Brook Mother beneath his mill and took a silver bowl to pay his debts to [[Vester Krahl]]. Ever since, the Brook Mother has held the wheel still and the dead in the shrine are waking. Jorun went back to return the bowl and is now trapped.

Continue with [[At the inn]].`,
    },
    inn: {
      title: 'At the inn',
      body: `> Behind the bar a broad woman keeps wiping the same spot. “Three nights”, she says without looking up. “Three nights without the wheel. And the brook is bursting its banks.”

- **Marta Krug**, innkeeper, pays each of them 10 gp if Jorun comes home. She sells torches and healing potions: open the shop *Marta’s stores* in the *Party* tab.
- **Vester Krahl**, grain merchant, sits alone in the corner and listens. He claims Jorun ran from his debts. [[1d20+2|Krahl lies (Deception)]] against Insight.
- Anyone asking around picks up a rumour: [[Rumours at the inn]].

Krahl has sent three thugs to the mill. If the group presses him, he turns pale and leaves.

Continue with [[At the mill]].`,
    },
    mill: {
      title: 'At the mill',
      body: `> The brook is up to the top of its banks, but at the wheel the water parts as if someone were standing there. Something crashes inside the mill.

- Inside, three thugs are tearing through the sacks: **Krahl’s thugs**. They are here for money and run as soon as two of them are down. Talk to them and they give up who sent them.
- On the grinding table lies the [[Note from the mill]].
- The chamber is locked (pick DC 12, force DC 14). The chest inside holds [[Krahl’s promissory note]].
- Steps lead down from under the sacks. A player drags their token onto them and the group stands in the shrine.

Continue with [[In the shrine]].`,
    },
    shrine: {
      title: 'In the shrine',
      body: `> The steps are wet and older than the mill. Torches burn below that nobody can have lit. Somewhere water drips, too slowly.

It is dark here: players only see what their tokens see. Without darkvision or a torch they stumble.

- **Tomb:** Two skeletons rise: **Guardians of the tomb**.
- **Passage:** A spear trap halfway along (find and disarm DC 12). It goes off by itself.
- **Well room:** Water is difficult terrain. A secret door in the south wall (DC 12); [[Jorun’s sketch]] gives it away. Behind it are Jorun and the *Offering box*: reveal both when it opens.
- **Hideout:** [[Jorun Halm]] sits here with the bowl and the key to the altar chamber. Make his token visible.
- **Altar chamber:** locked (pick DC 13, force DC 15).

**If the group dawdles**, fill a segment of the clock *The water rises* or use exploration rounds; the scene then rolls on [[Unrest in the shrine]]. For anyone digging through the debris: [[Find in the debris]].

Continue with [[The ending]].`,
    },
    ending: {
      title: 'The ending',
      body: `> The altar is a single smooth stone. In its centre is a ring in the dust, exactly the size of a bowl.

**Putting the bowl back** is the solution. Whoever places it on the altar ends it all: the dead lie down and the wheel groans above.

Before that, **The Drowned** stand in the way. Two zombies at once, joined by a skeleton from round 3. Anyone who uses an action to set down the bowl during the fight wins at once.

**Afterwards**

- On the altar lies a *Gift of the Brook Mother*: reveal the loot.
- Tick off the quests in the *Journal* tab and hand out the rewards after the fight.
- And Krahl? He now knows there is silver beneath the mill. A good start for the next evening.`,
    },
  },
  tables: {
    rumours: {
      name: 'Rumours at the inn',
      rows: [
        '“Jorun suddenly had silver. Him, who usually pays in flour.” (true)',
        '“My grandmother poured milk into the brook every new moon. For the Mother, she said.” (true)',
        '“Krahl hired strangers. Three fellows, not one says hello.” (true)',
        '“The mill has been haunted since the fire.” (false, there never was a fire)',
        '“At night you can hear knocking under the mill.” (true: that is Jorun)',
        '“The miller ran off with the smith.” (false, she is sitting at the next table)',
      ],
    },
    unrest: {
      name: 'Unrest in the shrine',
      rows: [
        '1–2: A wave washes through the rooms. Every torch in hand flickers, the water rises.',
        '3: [Find in the debris]',
        '4: Something knocks behind the wall, three times, then silence.',
        '5: 1d4 giant rats flee the water. They only bite when cornered.',
        '6: A coffin lid slides open. A skeleton sits up and listens.',
      ],
    },
    debris: {
      name: 'Find in the debris',
      rows: [
        '2d6 gp',
        'Clay figure of a woman with a fish tail (old, worth 5 gp)',
        '2× Candle',
        'Rusty key (fits nothing)',
        '–',
        'Potion of Healing (2d4+2 HP)',
      ],
    },
  },
  encounters: {
    thugs: 'Krahl’s thugs',
    guards: 'Guardians of the tomb',
    drowned: 'The Drowned',
  },
  quests: {
    miller: {
      title: 'Find the miller',
      body: 'Jorun Halm has been gone for three nights. Marta pays each of you 10 gp if he comes home.',
    },
    bowl: {
      title: 'Return the bowl',
      body: 'The silver bowl belongs on the altar beneath the mill.',
    },
  },
  clock: 'The water rises',
  shop: 'Marta’s stores',
  pins: {
    host: {
      title: 'Marta Krug',
      body: 'Innkeeper. Friendly but tired. Offers 10 gp per hero. Knows Jorun was in debt. See [[At the inn]].',
    },
    merchant: {
      title: 'Vester Krahl',
      body: 'Grain merchant. Fine gloves, filthy boots: he has already been to the mill today.',
    },
    wheel: {
      title: 'Millwheel',
      body: 'Nothing is jammed, nothing broken. *Detect Magic* shows conjuration. A hand in the water feels a grip, not cruel, just firm.',
    },
    grinding: {
      title: 'Grinding room',
      body: 'On the grinding table: [[Note from the mill]]. The steps to the shrine are under toppled sacks.',
    },
    chamber: {
      title: 'Jorun’s chamber',
      body: 'Locked: pick DC 12, force DC 14. The chest holds Jorun’s diary with [[Krahl’s promissory note]] and [[Jorun’s sketch]] inside.',
    },
    tomb: {
      title: 'Tomb',
      body: 'Two coffins, their lids askew. At the first loud step: **Guardians of the tomb**.',
    },
    well: {
      title: 'Well room',
      body: 'The water stands still although it ought to flow. The secret door is in the south wall (DC 12). Knock and something knocks back.',
    },
    hideout: {
      title: 'Jorun Halm',
      body: 'The miller, frozen through, the bowl in his arms. He gladly hands over both bowl and key. Then reveal the quest *Return the bowl*.',
    },
    altar: {
      title: 'Altar',
      body: 'Setting down the bowl ends the haunting. See [[The ending]].',
    },
  },
  regions: {
    leaveInn: 'To the mill',
    toInn: 'To the inn',
    toShrine: 'Steps down',
    toMill: 'Steps up',
    trap: 'Spear trap',
    brook: 'Raging brook',
    pool: 'Knee-deep water',
  },
  loot: {
    chest: {
      title: 'Jorun’s chest',
      diary: 'Jorun’s diary',
      diaryNote: 'A promissory note and a sketch are tucked between the pages.',
    },
    niche: {
      title: 'Offering box',
      brooch: 'Silver fish brooch',
      broochNote: 'Old offering, worth 15 gp.',
    },
    gift: 'Gift of the Brook Mother',
  },
  plan: {
    assign: 'Assign the sheets to the players (Characters → Owner)',
    inn: 'The evening starts here',
    welcome: 'Read aloud and let the heroes introduce themselves',
    rumours: 'One rumour per hero who asks around',
    leave: 'The group leaves: drag a token onto the path outside the door, all come along',
    mill: 'Show to everyone once the group is there',
    thugs: 'When the door opens',
    slip: 'Lies on the grinding table',
    debt: 'From the chest in the chamber',
    shrine: 'Show to everyone once the group is below',
    guards: 'On entering the tomb',
    sketch: 'If nobody finds the secret door',
    drowned: 'In front of the altar',
    ending: 'Bowl, reward, what comes next',
  },
};
