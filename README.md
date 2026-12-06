# Football

A retro, pixel-art football game for the browser. TypeScript and the plain
Canvas API, no game engine.

## Run

```
npm install
npm run dev
```

Open the address it prints. Press `F` for fullscreen.

## The 3D experiment (this branch)

On the `3d` branch the match is drawn in 3D with the
[three.js](https://threejs.org) library: jointed player models, a stadium
with a crowd, floodlights and shadows, and a broadcast-style camera. The
rules, the menus and the career are untouched: only the picture of the
match is different.

The original pixel-art picture is still there. Add `?2d` to the page's
address to play with it instead.

The 3D renderer is in `src/render3d/`, one part per file (`renderer3d.ts`
lists them). The camera's settings are `VIEW_3D` in `src/config.ts`; how
each movement looks is in `src/render3d/pose.ts`.

## Publishing

Every push to `main` builds the game and publishes it to GitHub Pages
(`.github/workflows/deploy.yml`). One-off setup on GitHub: Settings → Pages →
Source: **GitHub Actions**. `npm run build` followed by `npm run preview`
shows the built version locally.

| Key             | Action                                                        |
| --------------- | ------------------------------------------------------------- |
| Arrows          | Move                                                          |
| Hold `Shift`    | Sprint: a burst of speed that drains the energy bar under the player |
| Hold `C`        | Ground pass: longer hold = harder                             |
| Hold `X`        | Lob: longer hold = further                                    |
| Hold `X` + `C`  | Through-ball: chipped into space ahead of a team-mate, who sprints on to it. Longer hold = further ahead |
| Hold `Z`        | Shoot: longer hold = harder and higher (up/down picks a corner) |
| Tap `Z`         | Jump for a header when the ball is in the air: time it so the ball arrives while you are up (aim with the arrows) |
| `Z`             | Without the ball, a standing tackle: takes the ball off an opponent within reach    |
| `Z` + `X`       | Slide tackle: lunges at the ball (no direction needed) and knocks it away |
| `V`             | Skill move: a step-over, or a spin if you aim well away from the way you are going. Beats a close defender on a dice roll (dribbling against tackling), or loses the ball. After you score: a jump for joy, or a knee slide if you hold a direction |
| `Space`         | Switch to your player nearest the ball (the game also does this for you when an opponent gets the ball far from your player) |

Press `P` to pause.

The match starts, and restarts after a goal, with a pass back from the centre
spot.

Throw-ins, corners, goal kicks and free kicks are taken like a pass: turn
with the arrows, then hold `C` or `X`. A corner can only be passed or lobbed, and only into
the pitch.

In the final quarter of the pitch a lob becomes a cross: it goes to a
team-mate in the penalty area whichever way you are facing, arriving at head
height. Hold longer for a team-mate further away.

## Playing offline

The published game works with no internet connection. Open it once while
connected and the browser keeps its own copy; after that the same address
opens offline, and it updates itself whenever there is a connection. This is
done by a service worker, `public/sw.js`, registered by `src/core/offline.ts`.
It only applies to the built game (`npm run build`, then `npm run preview` to
try it locally), not to `npm run dev`.

## Players, attributes and dice

Each player has eight attributes scored out of 100, kept in
`src/data/squads.json`: speed, physical, shooting, passing, tackling,
interceptions, dribbling and vision. Passing is itself made of accuracy, power,
long and crossing; shooting of accuracy, power and curve. Their rating is the average. A team's
stand-out players have `"star": true` and a star above their head.

The clubs are the 20 of the 2026-27 Premier League and the 24 of the
Championship, with their real first-team players as of December 2026. The
ratings, looks and kit colours are this game's own guesses. Each team's
`players` list is its starting eleven: the goalkeeper first, then one player
per formation slot, in the order the slots appear in `src/sim/formations.ts`.
To change a line-up, edit the list.

## Line-up and substitutions

`L` (or the LINE-UP button) pauses the match and opens the line-up screen:
your team in its formation, the substitutes with their attributes, and
buttons to change formation. Click a player and then another to swap them.
Two players on the pitch trade places; a player on the pitch and a
substitute is a substitution, and the new player comes on at 100% fitness.
You get five substitutions, and a player who has gone off can't come back.
The screen also opens before kick-off, where changes are free: that is
picking your team, not substituting.
The substitutes are the `bench` list in `src/data/squads.json`; the rules are
in `src/sim/lineup.ts` and the screen in `src/render/lineupScreen.ts`.

The mouse pointer hides after a few seconds without moving, and always in
fullscreen. `H` opens the controls list without it.

Each player also has a `look` (skin, hair colour, hair style, boot colour).
The options are listed in `src/render/palette.ts`.

A match is two three-minute halves. The clock starts with the first kick of
each half and then runs without stopping. Players start at
100% fitness and tire as it goes on, which slows them down; a player who is
out of breath or worn out also shoots less accurately and with less power.

- `src/sim/attributes.ts` turns scores into game numbers (top speed, sprint
  time, pass and shot pace, interception reach, how often they make runs).
  The ranges are `ATTRIBUTE_EFFECTS` in `src/config.ts`.
- `src/sim/dice.ts` adds luck. Every pass, lob, shot, header and tackle rolls
  a six-sided die weighted by the relevant attribute. Better players roll
  well more often, but even a 100 rolls a 1 about one time in twenty. What
  each face means for a kick is `DICE` in `src/config.ts`.

Kicks are assisted. A faint ring marks the team-mate a pass will lock on to:
someone within a narrow cone of where you are aiming (the arrows, or the way
you are facing). With nobody in that cone, or a lob charged for a distance
nobody is standing at, the ball goes exactly where you aimed.

## Teams and tactics

The game opens by asking which club to play as and which to play against.
Your club plays as the home side (attacking to the right).
Each club's starting `formation` and tactical `style` are set alongside its
players in `src/data/squads.json`; its colours are in `src/data/kits.json`.
If the two clubs' shirts are too alike, the away side wears a change kit
(`matchKits` in `src/render/palette.ts`). `SIDES` in `src/config.ts` sets how sharp each side's
computer-controlled players are.

- **Formations** (`src/sim/formations.ts`) are ten outfield slots each.
- **Styles** (`src/sim/tactics.ts`) are `totalFootball`, `counterpress` and
  `modernBlock`. Each is a short list of numbers: how high and how compact the
  shape sits with and without the ball, how many players press, and from where.
- **Skill** (`SKILLS` in `src/config.ts`) sets how fast, how alert and how
  accurate a team's computer-controlled players are.

## Career

From the home screen you can start a career, continue the saved one, or just
play a match between any two clubs from the Premier League down to League
Two. (The League One and League Two clubs are real; their players are made up.)

A career gives you a new club in League Two. You name it and choose its
colours, formation and style. Its squad is unknown players, made up for that
career, plus one real star from `src/data/knownPlayers.json`. The other clubs
are in `src/data/leagueTwo.json`; their players are made up too.

Finish in the top four and you are promoted to League One (its clubs are in
`src/data/leagueOne.json`), with some money from the board to spend. Finish
in the bottom four there and you go back down. The same number of clubs come
the other way each season. There are no play-offs, and nothing above League
One or below League Two yet. The rules are in `src/career/season.ts`.

Each round you either play your match on the pitch or skip it for a quick
result. Either way the rest of the round is decided by dice weighted by how
good each team is, and the table updates. The team you send out is kept for
the next match.

Every player has an age, a rating now, a rating they could reach, and a
value. After each round everyone trains: young players and those who played
improve fastest, until they reach their potential, and players past 30 lose
speed and stamina. Click a player in your squad to see their attributes and
choose what they work on: balanced, fitness, defending, passing or attacking.
The rules are in `src/career/development.ts` and the numbers behind all of
this are in `CAREER` in `src/config.ts`.

The transfers screen has two tabs. On "your team" you can sell a player for
his value; on "market" you can buy one for his value plus 15%. You start with
a little money, so the way to afford better players is to improve the ones
you have and sell them for more. A few players leave the market and new ones
arrive after every round. The rules are in `src/career/transfers.ts`.

You can skip at most three of your matches in a row; then one must be played.

The career is saved in your browser after every round, on this device only.

Not in the career yet: contracts, morale, board expectations, other clubs
buying and selling, play-offs, and the divisions above League One.

## How the code is organised

The game follows the standard loop every engine uses: **read input, update the
simulation, draw**. Each part lives in its own folder and only talks to the
next through plain data.

```
src/
  config.ts        every tunable number: pitch size, speeds, camera angle
  main.ts          wires the parts together
  core/            loop (fixed timestep), keyboard, maths helpers
  sim/             the rules of the game, in metres and seconds; no drawing
    world.ts         creates the world; stepWorld() advances it one tick
    formations.ts    who stands where relative to each other
    tactics.ts       tactical styles: where the shape sits and who presses
    ai.ts            computer-controlled outfield players
    forecast.ts      predicting a loose ball's path, for interceptions
    player.ts        movement with momentum
    keeper.ts        what a keeper does when nobody is controlling them
    tackle.ts        standing and slide tackles
    ball.ts          flight, bouncing, dribbling, catching, who gathers a loose ball
    actions.ts       charging kicks, choosing a target, switching player
    kicks.ts         the physics of each kind of kick
    match.ts         goals and kick-offs
    replay.ts        records the last few seconds and plays a goal back in slow motion
    replayCamera.ts  where the replay's camera stands, and which angles are worth trying
    restarts.ts      ball out of play, and taking throw-ins, corners, goal kicks, free kicks
    offside.ts       the offside line and who is beyond it
    header.ts        heading a ball in the air
    attributes.ts    player attributes and what each one changes
    dice.ts          weighted dice rolls for kicks and tackles
    attack.ts        runs off the ball: overlap, come short, decoy, cross, edge of box
  career/          the manager's career: plain data plus the rules that change it; no drawing
    types.ts         what a career is made of: clubs, players, fixtures
    newCareer.ts     starts one: your new club, its squad, and the clubs of both divisions
    players.ts       makes a player from position, rating and age; what a player is worth
    names.ts         surnames for made-up players
    season.ts        fixture list, quick results for matches nobody plays, league table
    development.ts   training plans, improvement with age and matches, decline
    transfers.ts     the market, and buying and selling players
    matchDay.ts      hands a career club to the match as a squad
    storage.ts       saves and loads the career (in the browser, for now)
  render/          turns the world into pixels; never changes it
    homeScreen.ts    the first screen: new career, continue, or just play a match
    newClubScreen.ts naming your new club and choosing its colours and set-up
    careerScreen.ts  the manager's office: table, next match, results, squad
    transfersScreen.ts  transfers: tabs for your team (sell) and the market (buy)
    dom.ts           small helpers for screens built from page elements
    attributeList.ts a player's attributes, alone or compared with another's
    camera.ts        the broadcast camera: pitch metres -> canvas pixels
    shotCamera.ts    the goal replay's camera: stands behind the shot (or to one side, if players hide the ball), looking at the goal
    shotView.ts      draws the pitch, goal and players through that camera
    controlsKeyboard.ts  the keyboard-and-hands drawing in the controls panel
    renderer.ts      per-frame drawing and depth sorting
    stadium.ts       grass, lines, boards and stands
    stands.ts        the shape of the four stands and their roofs, shared by both views
    crowd.ts         the seats and supporters, painted once and stretched onto each stand
    goal.ts          goal frames and nets
    sprites.ts       player and ball sprites, painted once from code
    poses.ts         the poses a player is drawn in, as joint angles (run, kick, tackle, header, dive)
    figure.ts        paints a jointed player in a pose
    netRipple.ts     makes the net bulge and ripple when the ball hits it
```

Three ideas to know:

- **Fixed timestep** (`core/loop.ts`). The simulation always advances in
  1/120 s steps, so physics is identical on any machine or refresh rate.
- **Simulation and rendering are separate.** `sim/` works in real pitch
  coordinates and could run without a screen. `render/` reads it and draws.
- **Paint once, copy every frame.** Sprites, the crowd and the board
  lettering are drawn into off-screen images at start-up. A frame is a few
  dozen flat shapes and image copies onto a small canvas that the browser
  scales up.

## Not built yet

Fouls, penalties, substitutions, computer-controlled headers, sound.
