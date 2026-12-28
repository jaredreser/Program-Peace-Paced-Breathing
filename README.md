# Program Peace · Paced Breathing

A responsive, browser-based breathing guide. The app uses static HTML, CSS and native JavaScript modules. Follow a moving sine wave or a vertical bar, adjust the four phases of each breath, explore eight guided exercises and see time, breath counts, streaks and milestones. The artwork and fonts are served locally. No package manager or build step is required to serve the app.

## Run

Serve the `dist` folder using any static HTTP server. For example, run `python3 -m http.server 3000 --directory dist` from the project directory, then visit http://localhost:3000. Use HTTPS for deployment. Opening the HTML file directly can block JavaScript modules.

Run the automated tests with Node 22.8 or later using `node --test --test-isolation=none tests/*.test.mjs`.

## Sample your breathing

Use **Sample** or **Sample mine** on the Breathe screen. For microphone access, open the site directly over HTTPS or on localhost. On a phone or computer, choose 10, 30 or 60 seconds. The default is a minute. In a quiet room select **Enable microphone**, allow access and place the microphone near one side of your nose or mouth. Look for both phases on the level meter. Avoid blowing into it.

Select **Start on inhale** when a natural inhale begins. For a timing check, optionally mark the start of the first exhale. Continue breathing comfortably with the page visible. The app analyzes the sample automatically. A longer sample can also be finished early after 10 seconds. **Tap instead** measures the intervals between taps at successive changes of direction, without opening the microphone.

The report shows estimated phase averages and ranges, a timeline, the ratio of inhale to exhale time and individual breath timings. Average cycle length uses intervals between successive inhale onsets, including quiet gaps. The rate is 60 divided by this mean in seconds. Cycle variation is the population standard deviation when three or more such intervals are available. A single pair is labeled as a brief observation. **Use this pace** copies rounded inhale and exhale means into Session Setup only when at least two pairs fit the guide's timing limits. It sets the two holds to zero, preserves the user's duration or cycle goal, and waits for the user to start.

### Privacy and limitations

The microphone is opt-in. Short frames are processed locally in memory. The app has no audio recorder, audio upload, or saved sample history. Playback is silent. Capture ends on completion, cancellation, leaving Sample, hiding the page, interruption or a microphone check timeout. Leaving Sample clears the report. Only settings explicitly applied to the guide are stored. Sampling does not earn practice credit.

These experimental estimates describe audible breathing sounds. A single microphone cannot establish airflow direction or distinguish silence from a breath hold. Labels alternate from the first marked inhale. Soft breathing can shorten estimates and missed sounds or speech can reverse the phase labels. Clipping, flat signals, unclear timing or a first exhale mark inconsistent with the audio can prompt a retry. Use taps when the microphone misses a phase. This feature is for breathing practice only. It cannot evaluate respiratory health.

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
- `dist/sampler.js`, `dist/sample-report.js` and `dist/sample.css` handle sample controls, the manual alternative and results.
- `dist/microphone.js`, `dist/breath-worklet.js` and `dist/breath-signal.js` handle audio input, lifecycle and short-time frequency analysis. Both the worklet and the legacy callback compute the same band levels at 25 frames per second.
- `dist/breath-analysis.js` estimates activity relative to each band’s noise floor, separates sustained sounds, checks sample quality and calculates timings.
- `dist/index.html`, `dist/styles.css`, `dist/pacer.css`, `dist/icons.js`, `dist/illustrations.js` and `dist/assets` contain the presentation and artwork.

## Session behavior

The guide uses a monotonic elapsed-time clock. Paused intervals are excluded. A session set by time ends at the selected duration, even in the middle of a cycle. Only full cycles add to the breath count. The numbers describe guided cycles and do not measure a person's breathing. Exercise counts include only fully completed exercise sessions. Saving an early stop records active time and completed cycles.

Saved sessions count toward the local calendar day when they ended. Level progress uses the total number of guided breaths. Streaks remain active through the day following a practice. The latest seven local dates appear in the progress chart.

Settings and history are stored in this browser's local storage. Session data is never posted to an application server. Clearing site data removes this history. The CSV export gives people a portable record. An active session is lost on reload or closing the app. Browsers may suspend sound, speech, timers and vibration in a background tab or on a locked screen.

## Credits

The exercises and pacing approach draw on [Program Peace by Jared Edward Reser, Ph.D.](https://programpeace.com/). The original [breathing technique graphic](https://programpeace.com/wp-content/uploads/2022/09/Program-Peace-Ad-Technique.png), circular logo and [book artwork](https://programpeace.com/wp-content/uploads/2022/09/Program-Peace-Ad-book2.png) belong to Program Peace. The typefaces DM Sans and Source Serif 4 are distributed under the SIL Open Font License. See the license files in `dist/assets/`.

Development checks included a subset of [Piotr Sulewski's labeled breathing audio](https://github.com/piotrsulewski/breathing-classification-v2/tree/8a0412a40a30ac9fccd8fbe45af8f8daf2eb943e/breathing_model/data/eval_unseen_people). None of these recordings or their labels are included in this project. The automated tests use synthetic signals and simulated browser audio interfaces.
