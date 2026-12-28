# Program Peace · Paced Breathing

A responsive, browser-based breathing guide. The app uses static HTML, CSS and native JavaScript modules. Follow a moving sine wave or a vertical bar, adjust the four phases of each breath, explore eight guided exercises and see time, breath counts, streaks and milestones. The artwork and fonts are served locally. No package manager or build step is required to serve the app.

## Run

Serve the `dist` folder using any static HTTP server. For example, run `python3 -m http.server 3000 --directory dist` from the project directory, then visit http://localhost:3000. Use HTTPS for deployment. Opening the HTML file directly can block JavaScript modules.

Run the engine tests with Node 22.8 or later using `node --test --test-isolation=none tests/*.test.mjs`.

## Adjust your pace during a session

Change **Inhale**, **Inhale hold**, **Exhale** and **Exhale hold** independently while breathing or paused. In full screen, use the sliders icon to show the controls. Drag a slider, use − or + for half-second changes, or select a time to enter tenths of a second. Inhales and exhales range from 1 to 60 seconds. Both holds range from 0 to 60 seconds.

An edit keeps your position in the current phase. If you change a four-second inhale to six seconds halfway through, you have three seconds left. Set a hold to zero to skip it immediately. **Restore pace** brings back the starting pattern without starting over.

Timed sessions keep their original end time, excluding pauses. Sessions set by cycle count keep that count and update the remaining time. The clock and completed breaths reflect the practice already done. Changes to a regular session carry over to the next session in this browser. Changes during an exercise apply only to that exercise. The CSV export includes the starting and final patterns for each session.

## Where to edit

- `dist/engine.js` contains the presets, elapsed time calculations, cycle counts, levels and local-day statistics.
- `dist/guide.js` draws smooth half-cosines for each inhale and exhale and horizontal sections for the holds. A fixed horizontal position marks the current point in time. Each phase takes up its actual fraction of the cycle. The bar shows linear progress through that same phase. Switching views keeps the current breath and all session counters.
- `dist/exercises.js` contains eight short practices adapted from the Program Peace examples. Each has a stable identifier, suggested practice count, duration and three prompts. Keep identifiers stable to preserve the existing completion totals.
- `dist/app.js` manages the interface, local persistence, session controls, exercise prompts and CSV export.
- `dist/sound.js` provides short Web Audio cues and optional device speech. Vibration and screen wake lock depend on device support.
- `dist/index.html`, `dist/styles.css`, `dist/pacer.css`, `dist/icons.js`, `dist/illustrations.js` and `dist/assets` contain the presentation and artwork.

## Session behavior

The guide uses a monotonic elapsed-time clock. Paused intervals are excluded. A session set by time ends at the selected duration, even in the middle of a cycle. Only full cycles add to the breath count. The numbers describe guided cycles and do not measure a person's breathing. Exercise counts include only fully completed exercise sessions. Saving an early stop records active time and completed cycles.

Saved sessions count toward the local calendar day when they ended. Level progress uses the total number of guided breaths. Streaks remain active through the day following a practice. The latest seven local dates appear in the progress chart.

Settings and history are stored in this browser's local storage. Session data is never posted to an application server. Clearing site data removes this history. The CSV export gives people a portable record. An active session is lost on reload or closing the app. Browsers may suspend sound, speech, timers and vibration in a background tab or on a locked screen.

## Credits

The exercises and pacing approach draw on [Program Peace by Jared Edward Reser, Ph.D.](https://programpeace.com/). The original [breathing technique graphic](https://programpeace.com/wp-content/uploads/2022/09/Program-Peace-Ad-Technique.png), circular logo and [book artwork](https://programpeace.com/wp-content/uploads/2022/09/Program-Peace-Ad-book2.png) belong to Program Peace. The typefaces DM Sans and Source Serif 4 are distributed under the SIL Open Font License. See the license files in `dist/assets/`.
