# Chess openings trainer: implementation plan

Dec 29, 2026 · @DK

## Goal and scope

Build a web app where players learn an opening by playing its moves on the board, then repeat them until they remember them.

| In the first release | Left for later |
| --- | --- |
| Library of all named openings, with their variations | Courses written by titled players |
| 20 popular openings with written explanations | Community-created courses |
| Learn, Practice and Drill modes | Puzzles, timed and rated modes |
| Progress saved in the browser | Accounts, leaderboards, payments |
| Works on phone and desktop | Native mobile app |

## UI and UX

Borrow the learn-by-playing flow from [Chessreps](https://www.chessreps.com), and make the variation map your own signature feature.

| Idea | On Chessreps | In your app |
| --- | --- | --- |
| Home | Grid of course cards with board image, author and line count | Cards with board image, ECO code, line count and your progress ring; tabs for White and Black |
| Learning | You play each move, the board replies, notes explain | Same loop, with arrows for plans and a short “why” under the board |
| Mistakes | Wrong moves are explained | Explain the move, show the right one, queue the line for review |
| Modes | Learn, Practice, Drill, Puzzles, Time Trials, Arena | Learn, Practice, Drill first |
| Variations | Lines grouped into courses | A clickable tree showing learned, weak and new lines |
| Look | Dark only | Dark and light themes, with your own colors and pieces |

![Diagram: Two screens carry the app: choose an opening, then train it (wireframe · home and trainer screens)](images/chart-b01c9ebc71732952.png)

+ Home
  + Search openings
  + Play White (highlighted)
  + Play Black
  + Italian Game · lines and progress
  + Ruy Lopez · lines and progress
  + London System · lines and progress
  + Vienna Game · lines and progress
+ Trainer: Italian Game
  + Why this move · A short note explaining the plan
  + Hint
  + Line map
  + Next line (highlighted)

### Screens

1. **Home:** search, White/Black tabs, opening cards, and a “Continue” card for returning users.
2. **Opening page:** short description, variation map, progress and a Start button.
3. **Trainer:** board in the centre, line progress above, explanation and Hint button below.
4. **Review:** lines due today, weakest first.

### Learning loop

1. **Learn:** arrows show each move and the reason for it.
2. **Practice:** no arrows; a hint is available.
3. **Drill:** mixed lines from memory; misses come back sooner.

## Data sources

The [Lichess chess-openings](https://github.com/lichess-org/chess-openings) list is the backbone: free, public domain (CC0), with names, codes and moves.

| Data | Source | How to use it |
| --- | --- | --- |
| Names and variations | [chess-openings](https://github.com/lichess-org/chess-openings), files a.tsv to e.tsv | Convert to JSON when you build the app |
| Move popularity and results | [Lichess Opening Explorer](https://lichess.org/api) | Needs a token ([required since March 2026](https://github.com/Freddiekinns/chess-opening-explorer)); call from your server and cache |
| Background reading | [Wikibooks Chess Opening Theory](https://en.wikibooks.org/wiki/Chess_Opening_Theory) | Credit it and follow its CC BY-SA license |
| Move explanations | Written by you or a strong player | Start with 20 openings |

Do not copy Chessreps course lines or notes. Take the interaction ideas only, and write your own content.

## Architecture and data model

The first release is a static React app plus one small server function for Lichess statistics.

| Layer | Choice |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Chess rules | chess.js |
| Board | react-chessboard |
| Opening data | JSON files generated from the TSV files |
| Progress | Browser storage; a database when accounts arrive |
| Statistics | Server function that holds the token and caches results |

```
Opening  { id, name, eco, side, description, lineIds }
Line     { id, openingId, name, moves[] }
Position { epd, note, arrows[], nextMoves[] }
Progress { lineId, attempts, mistakes, intervalDays, dueDate }
```

Key positions by EPD (the board position without move numbers), so different move orders share one explanation.

**Review rule:** a correct run moves the next review from 1 to 3, 7, 14 and then 30 days. A mistake resets it to 1 day.

## Phases and tasks

Build in five phases, and finish each one’s check before starting the next.

### 1. Data and setup

- [ ] Create the React project and deploy an empty page
- [ ] Write the script that turns the TSV files into JSON
- [ ] Group names into opening, variation and subvariation

Done when every line in the files replays legally in chess.js.

### 2. Library

- [ ] Home page with search, side filter and cards
- [ ] Opening page with board and variation tree
- [ ] A shareable URL for each variation

Done when any named line can be found and stepped through on a phone.

### 3. Trainer

- [ ] Learn mode with arrows and notes
- [ ] Practice mode with hints and mistake feedback
- [ ] Drill mode and review schedule
- [ ] Save progress in the browser

Done when a missed line reappears on its due date.

### 4. Content and statistics

- [ ] Choose 20 openings and the lines to teach in each
- [ ] Write the explanations
- [ ] Add the statistics function and win/draw/loss bars

Done when all 20 openings have a note on each key move.

### 5. Polish and launch

- [ ] Dark and light themes, keyboard controls, sounds
- [ ] Test on small phones
- [ ] Ask 5 to 10 players to try it, then fix what confuses them

Done when a new user can finish a first line without help.

## Risks and open questions

| Risk | What to do |
| --- | --- |
| Writing explanations takes longest | Launch with 20 openings; show moves only for the rest |
| A named line is not always a good line | Choose taught lines by hand and check them with statistics |
| Lichess limits or changes its API | Cache results; the trainer must work without statistics |
| Some board libraries are GPL (for example Chessground) | Use react-chessboard unless you will publish your source |

**Questions to settle**

- Who is it for first: beginners or club players?
- Free, or paid later?
- Who will write and check the explanations?
