import type { BellTexts } from './texts';

/** English version of “The Bell Beneath the Flats”; same structure as `text-de.ts`. */
export const BELL_EN: BellTexts = {
  name: 'The Bell Beneath the Flats',
  scenes: {
    inn: 'The Gull Inn',
    chapel: 'The chapel by the dyke',
    crypt: 'The crypt beneath the chapel',
  },
  images: { sketch: 'Wiebke’s drawing' },
  npcs: {
    landlady: 'Gesche Ohlsen',
    teacher: 'Wiebke Thomsen',
    sexton: 'Harm Petersen',
    bell: 'The bell',
  },
  investigators: {
    doctor: {
      name: 'Dr Alma Reinke',
      occupation: 'Physician',
      residence: 'Hamburg',
      why: 'Wiebke was your best nurse in the field hospital during the war. She never asked for help. Until now.',
    },
    journalist: {
      name: 'Julius Brandt',
      occupation: 'Newspaper reporter',
      residence: 'Altona',
      why: 'Your cousin Wiebke usually writes about schoolchildren and sheep. Her last letter sounded afraid.',
    },
    mechanic: {
      name: 'Käthe Lorenz',
      occupation: 'Boat mechanic',
      residence: 'Husum',
      why: 'You look after the engine of the Grauhörn ferry. Wiebke asked you to bring tools for “something heavy”.',
    },
    scholar: {
      name: 'Prof Emil Sander',
      occupation: 'Historian',
      residence: 'Kiel',
      why: 'Wiebke sent you a page copied from an old chronicle. It breaks off mid-sentence. The rest, she writes, you must see for yourself.',
    },
  },
  whyLabel: 'Why you are here',
  folder: 'Investigators',
  calendar: {
    months: [
      ...['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August'],
      ...['September', 'October', 'November', 'December'],
    ],
    weekdays: [...['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']],
    moon: 'Moon',
  },
  creatures: {
    drowned: {
      name: 'Drowned one',
      occupation: 'Waterlogged corpse',
      meta: 'Creature · HP 13 · Sanity loss 0/1d6',
      body: 'Risen from the mudflats, hair full of kelp. It is not looking for prey, it is following a sound.',
      notes:
        'Slow and deaf to words. Feels no pain: major wounds do not stop it. Once the bell is silenced for good, it collapses.',
      attacks: [
        { name: 'Cold hands', text: 'Melee. 1d6, chokes and drags towards the water.' },
        { name: 'Gush of seawater', text: 'Melee. 1d4, the victim coughs and gasps for air.' },
      ],
    },
    sexton: {
      name: 'Sexton',
      occupation: 'Sexton',
      meta: 'Creature · HP 12 · Sanity loss 0',
      body: 'An old man who has not slept for twelve nights.',
      notes:
        'Fights only to keep ringing and does not want to kill anyone. Gives up once he understands that the voice is not his son.',
      attacks: [
        { name: 'Boathook', text: 'Melee. 1d8 + damage bonus.' },
        { name: 'Punch', text: 'Melee. 1d3 + damage bonus.' },
      ],
    },
  },
  handouts: {
    welcome: {
      title: 'Arrival on Grauhörn',
      body: `> Friday, 19 November 1926. The last ferry casts off almost before you are ashore. Ahead of you: a dyke, eleven roofs, a chapel. Fog drifts in from the mudflats, and the gulls are sitting on the ground.

You met on the crossing. All four of you received the same letter. Wiebke Thomsen was meant to wait at the jetty, but nobody is there. The next ferry leaves tomorrow morning.

**How to begin**

- Your investigator is in the *Characters* tab. At the bottom of the sheet it says why they are here.
- Drag your token on the map to move.
- Click a value on the sheet to roll it: you roll a d100, and low is good.`,
    },
    letter: {
      title: 'Wiebke’s letter',
      body: `Grauhörn, 14 November

> I know how this sounds, so I will write it only once: a bell rings here at night, and our chapel has none.
>
> I have been counting for a week. Every night at twelve, **one stroke more**. People say it is the wind, and do not look at me when they say it.
>
> Please come on Friday’s ferry. No later. I am staying at the *Gull*, the small room at the back.
>
> Yours, Wiebke`,
    },
    chronicle: {
      title: 'From the island chronicle',
      body: `*A copy, the ink has run at the edges:*

> In the Christmas Flood of 1717 the old church was lost, but not its bell. Pastor Lüders had had it cast from a stone that fell **from the sky into the flats**.
>
> Whoever heard it was answered by their dead. Twelve nights he rang it, and each night more of them came across the mud.
>
> Before the thirteenth the parish took its clapper and walled it up where it hung. *For beneath the flats lies one who listens. Thirteen times he must be called.*`,
    },
    diary: {
      title: 'Wiebke’s diary',
      body: `**7 Nov.** One stroke, at midnight. No echo.

**10 Nov.** Four strokes. Little Ole says his grandpa was at the window. He has been in the churchyard for eight years.

**13 Nov.** Seven. Harm Petersen has mud on his boots and is smiling. I have not seen him smile since his son died.

**16 Nov.** Ten. In the vestry a staircase leads down that is on no plan.

**18 Nov.** Twelve today. Tomorrow is the full moon and a spring tide. *I am not waiting for the others. I am going to fetch the clapper.*`,
    },
    sketch: {
      title: 'Wiebke’s drawing',
      body: 'A pencil drawing on school paper: a bell with strange signs. Below it waves, and beneath the waves an eye. At the top twelve strokes and a question mark.',
    },
    farewell: {
      title: 'Letter to Jan',
      body: `*Never sent. The paper is soft from being folded so often:*

> My boy, in March the sea took you, and my last word to you was an angry one.
>
> Now I hear you every night when I ring. “Father”, you say, “once more.” I will ring until you stand before me.
>
> There is only one thing I cannot make sense of. You never called me Father. Always just **old man**, all your life.`,
    },
  },
  notes: {
    start: {
      title: 'First steps',
      body: `A short evening for **four investigators** (Call of Cthulhu, 1920s), about three to four hours. Change whatever you like. It deals with grief, drowning and dead bodies: talk about that briefly beforehand (*Players* tab, lines and veils).

**Before the game**

1. *Players* tab: copy the invite link and send it out.
2. Once everyone is here: *Characters* tab, open a sheet and pick the player under *Owner* at the top. The token on the map becomes theirs too.
3. Fewer than four? Delete the spare tokens and drop one drowned one from **What the bell called**.

**During the game**

- The **session plan** is at the top of this tab. One click shows the scene, reveals the handout or starts the fight.
- The **macro bar** at the bottom holds ready-made Sanity rolls and checks for the whole group.
- To change scenes, a player drags their token onto the exit: everyone comes along.

**What is going on**

The sexton [[Harm Petersen]] lost his son Jan to the sea in March. In November he found a walled-up bell beneath the chapel, and its clapper. Since he began to ring it he hears Jan’s voice. It is not Jan. It is **the Listener**, something ancient beneath the flats that comes closer every night and sends the drowned ahead. Tonight at midnight the bell strikes thirteen.

The teacher [[Wiebke Thomsen]] tried to steal the clapper. Petersen locked her up and did not hurt her.

Continue with [[At the Gull]]. The rules in brief: [[Rolling dice tonight]].`,
    },
    rules: {
      title: 'Rolling dice tonight',
      body: `**Clues are never lost.** Whatever the group needs to move on, they find without a roll. A successful roll gives more: faster, quieter, with one extra detail.

**Failed?** The player may push the roll if they say what they do differently. If that goes wrong, things get worse: advance the clock *Until the thirteenth stroke* by one segment. More on this: [[Pushed roll]].

**Sanity** (macro bar, the buttons ask all players at once):

- Empty grave: 0/1d3
- A drowned one: 0/1d6, first one only
- The bell strikes: 1/1d4+1
- The Listener: 1d3/1d10

Anyone losing 5 or more at once risks a bout of madness; the tabletop asks for it. See [[Losing Sanity]].

**The wounded** are treated by Dr Reinke: in the *Party* tab or right in the log. See [[Wounds and healing]].`,
    },
    inn: {
      title: 'At the Gull',
      body: `> It smells of peat and grog. Five guests, and nobody talks. The landlady puts down glasses before you have ordered. “Miss Thomsen? She’s not here.” She looks at the clock as she says it, not at you.

- **Gesche Ohlsen**, landlady, is afraid and ashamed of it. Wiebke went to the chapel with a lantern last night and did not come back. *Psychology* reveals: she wanted to go after her and did not dare.
- Anyone who stays kind or manages *Persuade* gets the key to the room. Otherwise: pick the lock (DEX) or force the door (STR).
- Anyone talking to the guests hears a rumour: [[Rumours at the Gull]]. Only two are false: Wiebke’s trunk is still in her room, and the buoy has been in the harbour since October. The bell hangs beneath the chapel.
- **Wiebke’s room**, at the back: on the table lie [[From the island chronicle]] and [[Wiebke’s diary]]. *Library use* shows: in the margin of the chronicle, next to the thirteenth night, someone drew a full moon. Tonight is a full moon.
- If the group tells Gesche the truth, she takes her husband’s shotgun off its hook: reveal the loot *Shotgun above the bar*.

If the group dawdles, advance the clock. At three segments the guests sit silently at the window, looking towards the chapel.

Continue with [[By the dyke]].`,
    },
    chapel: {
      title: 'By the dyke',
      body: `> The moon is round behind the fog. At high tide the water ought to roar. It is quiet, as if someone were holding their breath. Then gravel crunches.

It is night: set the game time (top bar) to about 10 pm and the map turns dark as well.

- **Churchyard:** One grave is open, the earth thrown up *from within*. Sanity roll 0/1d3. *Spot hidden*: wet tracks lead to the chapel. After that a drowned one rises between the stones: **One comes across the mud**. Running is wise, it is slow.
- **Sexton’s cottage:** unlocked, the stove cold. Two plates on the table. Under the pillow the [[Letter to Jan]]. The spare key to the chapel is in the sea chest.
- **Chapel:** locked, Petersen shut it behind him. Spare key, pick (DEX) or force (STR). Petersen hears it being forced. On a pew lies [[Wiebke’s drawing]].
- **Vestry:** Next to a cupboard pushed aside, stairs that are on no plan lead down. A player drags their token onto them and the group stands in the crypt.

Continue with [[Beneath the chapel]].`,
    },
    crypt: {
      title: 'Beneath the chapel',
      body: `> The steps are wet, and it was not human feet that wore them down. Below, a note hangs in the air, too deep to hear. You feel it in your teeth.

Petersen has put torches in the walls of the first rooms, beyond them it is dark. The investigators carry flashlights, their tokens already shed light.

- **Ossuary:** Coffins from the old church. *Occult* or *History*: all the dead lie face down so that they hear nothing.
- **Passage:** knee-deep water, difficult terrain. It is rising.
- **Lock-up:** locked. Inside is [[Wiebke Thomsen]], chilled to the bone, in her right mind. Make her token visible. She knows: *The clapper hangs from a bolt. Without it the bell is mute.*
- **Bell cave:** The bell hangs above black water. In front of it [[Harm Petersen]], the rope in his hand.

Use exploration rounds: the scene then rolls on [[Unrest in the crypt]]. When the bell strikes, it shows everyone something different: [[What the bell shows]], plus a Sanity roll 1/1d4+1.

Continue with [[Thirteen strokes]].`,
    },
    ending: {
      title: 'Thirteen strokes',
      body: `> “Once more”, says the old man, and his voice breaks. “Then he’ll be here.” Behind him the water moves. Not like waves. Like an eyelid.

As soon as the group steps in or hesitates, **What the bell called** arrives: two drowned ones at once, a third from round 3. Petersen keeps ringing, **one stroke per round**; advance the clock for each.

**Three ways to end it**

1. **Reach Petersen.** *Persuade* against him. Anyone who knows the [[Letter to Jan]] and asks what Jan used to call him gets a bonus die or succeeds without a roll. He lets go of the rope and helps.
2. **Remove the clapper.** Through the water to the bell, then *Mechanical repair* or a Strength roll. Käthe’s tools give a bonus die.
3. **Overpower Petersen.** The bell then keeps swinging for two rounds until someone holds the rope.

Once the bell is silent the drowned fall over and the water drains away.

**If the clock is full**, it strikes thirteen. The Listener opens its eye: Sanity roll 1d3/1d10. The cave floods, and the group has three rounds to reach the stairs. Anyone who still removes the clapper now closes the eye again. If not, Grauhörn is empty in the morning.

**Afterwards**

- Wiebke lives: 1d6 Sanity for everyone. The bell is silent: another 1d6. Petersen lives: 1d3. Enter it all at once under *Combat → Hand out rewards*, for example 2d6+1d3.
- Tick off the quests in the *Journal* tab. Ticks next to skills may improve them: [[Improvement phase]].
- What to do with the clapper? It is warm, and it hums when held to the ear. A good start for the next evening.`,
    },
  },
  tables: {
    rumours: {
      name: 'Rumours at the Gull',
      rows: [
        '“The sexton buys lamp oil for three. And he’s lived alone since Jan’s been gone.”',
        '“My grandmother put wax in our ears at night. Only at spring tide.”',
        '“The young lady ran off with some fellow from the mainland.”',
        '“There never was a bell in the chapel. It hasn’t even got a tower.”',
        '“That’s the buoy off the sandbank, it rings like that.”',
        '“Yesterday someone stood on the dyke. Dripping wet. I recognised him, and I ran.”',
      ],
    },
    unrest: {
      name: 'Unrest in the crypt',
      rows: [
        '1–2: The water rises by a hand’s breadth. Advance the clock by one segment.',
        '3: A single stroke of the bell, very close. A flashlight flickers and only comes back after a slap.',
        '4: Someone whispers an investigator’s name. The voice belongs to a dead person they knew.',
        '5: Scratching inside a coffin. It stops as soon as anyone listens.',
        '6: A wet hand leaves its print on the wall. Nobody is standing there.',
      ],
    },
    visions: {
      name: 'What the bell shows',
      rows: [
        'You are standing on the seabed and can breathe. It feels entirely right.',
        'Someone you lost is sitting beside you, keeping your seat free.',
        'The sky above the flats, before there were people. Something falls, and it falls on purpose.',
        'You see yourself from below, through black water. You are very small.',
        'All the guests of the Gull stand on the dyke and wave. They are wet.',
        'Nothing. Only silence, and the certain knowledge that someone is listening.',
      ],
    },
  },
  encounters: { grave: 'One comes across the mud', finale: 'What the bell called' },
  quests: {
    teacher: {
      title: 'Find Wiebke',
      body: 'Wiebke Thomsen called for you and has been missing since last night. She was last seen walking to the chapel.',
    },
    bell: {
      title: 'Silence the bell',
      body: 'Tonight at midnight it must not strike thirteen times.',
    },
  },
  clock: 'Until the thirteenth stroke',
  pins: {
    landlady: {
      title: 'Gesche Ohlsen',
      body: 'Landlady, mid-sixties. Rough manner, bad conscience. See [[At the Gull]].',
    },
    room: {
      title: 'Wiebke’s room',
      body: 'Locked: key from Gesche, pick (DEX) or force (STR). On the table [[From the island chronicle]] and [[Wiebke’s diary]]. The bed has not been slept in.',
    },
    grave: {
      title: 'Open grave',
      body: 'The stone bears the name of Ole’s grandfather. The earth was thrown up from within. Sanity roll 0/1d3, then **One comes across the mud**.',
    },
    chapel: {
      title: 'Chapel',
      body: 'Cold, tidy, no tower. On a pew [[Wiebke’s drawing]]. *Listen*: water is slapping beneath the floor.',
    },
    hut: {
      title: 'Sexton’s cottage',
      body: 'Two plates, two cups, one of them full of seawater. Under the pillow the [[Letter to Jan]].',
    },
    ossuary: {
      title: 'Ossuary',
      body: 'Coffins from the sunken church. The dead lie face down.',
    },
    cell: {
      title: 'Wiebke Thomsen',
      body: 'Sits behind the locked door: make her token visible. She needs a blanket and something warm, then she wants to come along.',
    },
    bell: {
      title: 'Bell',
      body: 'No rust, no seam. The signs move when you look away. The clapper hangs from a bolt. See [[Thirteen strokes]].',
    },
    sexton: {
      title: 'Harm Petersen',
      body: 'He does not want to hurt anyone. He wants his son. The key to the lock-up is on his belt. If he fights after all: click his token and add it to combat.',
    },
  },
  regions: {
    leaveInn: 'To the chapel',
    toInn: 'To the inn',
    toCrypt: 'Stairs down',
    toChapel: 'Stairs up',
    surf: 'Surf',
    flooded: 'Knee-deep water',
    lake: 'Black water',
  },
  loot: {
    shotgun: {
      title: 'Shotgun above the bar',
      items: [{ name: 'Box of shotgun shells', note: 'Ten of them, two are damp.' }],
    },
    chest: {
      title: 'Travel trunk',
      items: [
        { name: 'Wax plugs', note: 'For the ears. A bonus die against the sound of the bell.' },
        { name: 'Woollen blanket', note: 'Scratchy but warm.' },
      ],
    },
    seaChest: {
      title: 'Sea chest',
      items: [
        { name: 'Spare key to the chapel', note: 'Large, black, well oiled.' },
        {
          name: 'Photograph of Jan',
          note: 'A young man laughs at the camera. On the back: “For the old man”.',
        },
      ],
    },
  },
  macros: {
    grave: 'Grave (Sanity)',
    drowned: 'Drowned one (Sanity)',
    bell: 'Stroke (Sanity)',
    listener: 'Listener (Sanity)',
    spot: 'Spot hidden',
    listen: 'Listen',
    library: 'Library use',
    psychology: 'Psychology (blind)',
    luck: 'Luck',
    unrest: 'Unrest in the crypt',
  },
  plan: {
    assign: 'Assign the sheets to the players (Characters → Owner)',
    inn: 'The evening begins here',
    welcome: 'Read aloud and let everyone introduce their investigator',
    letter: 'Everyone carries the letter',
    rumours: 'One rumour for each investigator who asks around',
    chronicle: 'Lies in Wiebke’s room',
    diary: 'Lies next to it',
    chapel: 'Show to everyone once the group is by the dyke',
    grave: 'After the open grave, roll Sanity first',
    farewell: 'Under the pillow in the sexton’s cottage',
    sketch: 'On a pew in the chapel',
    crypt: 'Show to everyone once the group is below',
    visions: 'When the bell strikes, one vision per investigator',
    finale: 'When the group tries to stop Petersen',
    ending: 'Three ways out, rewards, what comes next',
  },
};
