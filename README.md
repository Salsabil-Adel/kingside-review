# Kingside Review 3.1 — a coach with a face, a more human voice, and advice you can act on

A personal chess review app: import your public Chess.com games, step through them on an interactive board,
get Stockfish evaluations, and talk to **Coach Gambit**, an original cartoon coach who comments on your moves.

**What is new in 3.1** (nothing else was redesigned):

1. **A character, not a note.** Coach Gambit sits next to the board in a speech bubble and reacts with his face
   (happy, worried, shocked, cheeky, celebrating…). The move label and verdict are small; the conversation is the point.
2. **Advice you can act on.** For a mistake the coach says what you did, what your opponent can now do, which of *your*
   pieces is in danger, the likely continuation, what to play instead and why, and what happens after it. Percentages
   are gone from the explanation (they remain under **Show the numbers**).
3. **A more human voice.** Phrasing, pauses and pacing are shaped sentence by sentence, and the best free voice is
   chosen automatically (see "The voice" below).

Independent personal project. Not affiliated with Chess.com.

---

## Run it on Windows

This version unzips into its **own folder** (`kingside-review-3.1`), so your existing folders are not touched.

1. Unzip `kingside-review-3.1.zip`.
2. *Optional shortcut:* copy the `node_modules` folder from your working folder into the new one (skips the big download).
3. Double-click **`start.bat`**. The first time without the shortcut it downloads what it needs (the Stockfish package is large).
4. Your browser opens the app (or go to http://localhost:5173). Keep the black window open; close it to stop.

Use **Microsoft Edge** if you can: it has the best free voices (below).

## The voice

**What I found (researched, not assumed):**

| Option | Cost | Quality | Notes |
|---|---|---|---|
| **Edge "Natural" voices** (e.g. *Microsoft Aria Online (Natural)*) | free, no account, no key | by far the most human of the free options | Edge only; needs internet. **Already used automatically.** A recent Edge bug listed them with missing names; the app ignores such entries and tells you to update Edge |
| Windows system voices (David, Zira, Mark) | free, offline | the robotic sound you noticed | what Chrome gives you |
| Google voices in Chrome | free | middling, varies by version | used if nothing better is present |
| In-browser neural models (Kokoro, Piper) | free, no key, runs on your PC | much better than system voices | large download (sources disagree: roughly 80–330 MB), heavy on CPU/GPU, **not tested here, so NOT included** |
| Cloud voice services | need an account/key and usually payment | highest | **NOT included** (you asked to hear the options first) |

**What the app does now:** it picks the best-sounding English voice (Natural voices first, marked ★; US English on ties),
and shapes delivery because browsers do not support SSML: sentences are cut into breathable pieces; paragraphs get a real
pause; "..." hesitates; "!" has energy; questions lift; pace varies from sentence to sentence; long lists of moves are cut
to "…and so on"; emoji, symbols and move numbers are never read out. Natural voices get gentler shaping (they already phrase
well); the robotic voices get more. Replay, stop, mute, auto-voice, voice choice and speed all work as before.

**Honest limit:** even the best free browser voice is not a human. If you want to go further, the next step would be one of
the in-browser neural models above: tell me and I will describe the cost in download size and speed before adding anything.

## The explanations

For a mistake the coach answers, in order: *what did I do wrong · what can my opponent do now · which of my pieces is
threatened · what is the likely continuation · what should I have played · why is that better · what happens after it.*

Everything comes from two sources only: real legal-move facts about the board (is a piece attacked, is it protected, would
an exchange win material) and the engine's own lines. It also separates **an immediate capture**, **a tactic a few moves
later**, **checkmate**, **a missed chance to win material**, and **a purely positional slip**; and for the last one, or when
the engine line is too short, it says so instead of inventing a threat. "Protecting" is only said when the better move
really adds a defender.

## Test it step by step (Windows)

1. `start.bat`, connect, open a game. The coach greets you in a bubble and (Auto voice on) says it aloud.
2. Press **Start engine**, open **Voice and commentary settings**, press **Run coach self-test (real Stockfish)**.
   You should see **7 × PASS**. Three of them are new: a queen left to be captured, a bishop left unprotected when its
   defender moved, and a calm position where the coach must *not* invent a threat. **If any line says FAIL, send me a
   screenshot** (each line shows what Stockfish really answered).
3. Check the voice list: Natural voices (★) should be first in Edge. Press **Test voice**. Does it sound better? Is the pacing natural?
4. Step through a game with **Next ›** or → and find a move you *know* was a mistake. Read the bubble: is every piece and square it
   names correct? Does the suggested move make sense? Press **Show the numbers** to see the engine facts.
5. Try Quiet / Balanced / Chatty, replay, Stop, Mute, **Earlier comments**, and clicking another game while it speaks.
6. Resize the window or open it on a phone: the board must stay the main thing, with nothing covered.
7. Double-click **`run-tests.bat`** and look for **`fail 0`**.

## What has and has not been verified

The developer environment has **no internet, no real Stockfish, no chess.js and no speakers**. (It was also reset once
during this phase; everything was rebuilt from the previous package and **every test below was re-run afterwards**.)

| Verified by running (sandbox) | Not verified by anyone yet |
|---|---|
| 270 offline tests: threat/exchange logic on real positions, ~20 explanation scenarios with every named piece and square re-checked against the board, speech planning, voice ranking, plus all earlier tests | **The coach against real Stockfish** (use the self-test and your own games) |
| 16 deliberate breakages of the new logic, all caught by the tests | **Real speech and real Edge/Windows voices**: how it *sounds* has only been checked as a plan (text, pace, pauses), through a recording fake speech engine |
| 52 browser checks of the character interface (moods, bubble, paragraphs, spoken text identical to the plan for the shown text, voice choice and tips, history, interruption, no-speech browsers), run on the real compiled Tailwind styling | chess.js tests, including the new comparison of chess.js against the reference rules |
| 54 browser regression checks of importing games, the board, replay, exploring moves, promotion, the engine panel and its error messages (rewritten more compactly after the reset, so the count is not comparable to earlier reports) | `npm install`, the Vite server, Windows itself, Microsoft Edge |
| Layout measured at 1440, 1100 and 390 px wide: board beside the coach on wide screens, coach under the board otherwise, no sideways scrolling | Appearance in a real Edge/Chrome window (checked in headless Chromium) |

The browser checks used a **clearly labelled scripted engine** ("FakeEngine (TEST DOUBLE, not Stockfish)") and a fake speech
engine; neither exists in the app. The app never invents an evaluation, and the coach refuses to judge a move without real
analysis of both positions.

**Bugs found and fixed in this phase** (some only visible once the real styling was rendered): a stylesheet breakpoint in
pixels that Tailwind sorted *before* its own rem breakpoints (would have kept the coach under the board on your PC); the
Chess.com profile card being squeezed; a 10 px sideways scroll on phones; wording that claimed "protecting" when the move
only removed the danger; a missing explanation for a missed free queen.

**Known limits.** The coach judges the move you are looking at (no whole-game review). Explanations use the engine's main
line, so a positional slip gets an honest "nothing concrete to point at" rather than a story. "Brilliant" and "great" are
conservative. The voice is the best free browser voice, not a human.

## Troubleshooting

- **No sound** — press **Test voice**; check the tab is not muted and the volume. Some browsers only speak after you have clicked the page.
- **Robotic voice** — use Edge and pick a ★ voice. If the list shows a note about missing names, update Edge and restart it.
- **"The Stockfish engine files were not found"** — close the app and double-click `start.bat` again (it installs them; be online).
- **Chess.com problems** — check your internet; a VPN or ad-blocker may block `api.chess.com`.

## For developers

- `src/coach`: `threats.ts` (exchange logic on legal moves), `explain.ts` (the seven questions), `compose.ts` (wording and when to speak),
  `speechPlan.ts` (delivery), `speech.ts` (voices and playback), `mood.ts`, `selfTest.ts` (real-engine checks).
- `src/ui`: `CoachAvatar.tsx` (the character), `CoachPanel.tsx` (bubble, history, settings). Board and coach sit side by side from the
  `wide` breakpoint (84rem, defined in `src/index.css`, in rem on purpose so it sorts correctly).
- Tests: `tests/offline` (nothing needed), `tests/needs-install` (chess.js), `tests/live` (Chess.com, optional).
