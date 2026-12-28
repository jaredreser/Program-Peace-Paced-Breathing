# Program Peace · Paced Breathing

A responsive, browser-based breathing guide. The app uses static HTML, CSS and native JavaScript modules. Follow a moving sine wave or a vertical bar, adjust the four phases of each breath, explore eight guided exercises and see time, breath counts, streaks and milestones. The artwork and fonts are served locally. No package manager or build step is required to serve the app.

## Run

Serve the `dist` folder using any static HTTP server. For example, run `python3 -m http.server 3000 --directory dist` from the project directory, then visit http://localhost:3000. Use HTTPS for deployment. Opening the HTML file directly can block JavaScript modules.

Run the automated tests with Node 22.8 or later using `node --test --test-isolation=none tests/*.test.mjs`.

## Sample your breathing

Use **Sample** or **Sample mine** on the Breathe screen. For microphone access, open the site directly over HTTPS or on localhost. On a phone or computer, choose 10, 30 or 60 seconds. The default is a minute. In a quiet room select **Enable microphone**, allow access and place the microphone near one side of your nose or mouth. Look for both phases on the level meter. Avoid blowing into it.

Select **Start on inhale** when a natural inhale begins. No more taps are needed. Marking the first exhale provides an optional timing check. A missed or late tap never changes the measured times or cancels the analysis. Continue breathing comfortably with the page visible. The app analyzes the sample automatically. A longer sample can also be finished early after 10 seconds. **Tap instead** measures the intervals between taps at successive changes of direction, without opening the microphone.

### Review a sample

The app looks for steady inhales followed by louder, fading exhales in the same volume signal you see on the meter. It also checks for individual sounds separated by quieter turns. A resonant microphone can concentrate sound in a few frequencies even in a quiet room. That alone does not rule out a usable sample.

Check the blue inhale and turquoise exhale sections against your waveform. If a boundary is off, choose **Adjust on waveform**, select the transition, then tap the waveform or move the slider. The minus and plus buttons move in tenths of a second. **Use timings** updates the report. **Restore estimate** returns to the original analysis.

If the app captures sound but cannot reliably separate the phases, it shows the waveform for review. Mark the start of an inhale, the start of the exhale, and the start of the next inhale. Continue for more cycles or choose **Use timings**. This is also available through **Mark from scratch** when adjusting an estimate. Pauses between your manual marks count toward the preceding phase. You can review the sample with the microphone off.

The report shows estimated phase averages and ranges, a timeline, the ratio of inhale to exhale time and individual breath timings. Average cycle length uses intervals between successive inhale onsets, including quiet gaps. The rate is 60 divided by this mean in seconds. Cycle variation is the population standard deviation when three or more such intervals are available. A single pair is labeled as a brief observation. **Use this pace** copies rounded inhale and exhale means into Session Setup only when at least two pairs fit the guide's timing limits. It sets the two holds to zero, preserves the user's duration or cycle goal, and waits for the user to start.

### Privacy and limitations

The microphone is opt-in. Short frames are processed locally in memory. The app has no audio recorder or audio upload. Playback is silent. Capture ends on completion, cancellation, leaving Sample, hiding the page, interruption or a microphone check timeout. Leaving Sample clears the waveform and report. Sampling does not earn practice credit.

**Save to Progress** stores the date, method, sample type, duration, breath count, phase averages and available cycle statistics in this browser. Comparisons also retain the first sample’s timestamp and practice duration. Corrections replace a saved summary only after **Update saved sample** or **Update comparison**. Sample and session histories have separate CSV exports. No trace, audio, individual transition, profile or live microphone data goes into the sample log.

These experimental estimates describe audible breathing sounds. A single microphone cannot establish airflow direction or distinguish silence from a breath hold. The start tap anchors the first inhale. Sound shapes vary by person and device. Soft breathing can shorten estimates. A missed sound, repeated background noise or speech can lead to incorrect timings or reversed labels. Silence, clipping and incomplete breaths may leave too little evidence for a measurement. Use taps when the microphone misses a phase. This feature is for breathing practice only. It cannot evaluate respiratory health.

## Before and after assessments

1. Open **Sample → Before & after**, or choose **Start assessment** on Breathe. Take a natural sample with the microphone or taps. You can also use an ordinary natural sample as the first reading.
2. Check the waveform and correct the timing if needed. Choose a practice of one, three or five minutes. The current guide and a gentle pattern are available. A qualifying sample can supply its own pace. Children and teens with an under-18 profile use an untimed practice with an adult.
3. When the guide stops, follow your natural rhythm again. Choose **Sample again**. For a fairer comparison, use the same position, duration and method. You can retake either sample at its review step.
4. Review the overlay, measurements and differences. The curves illustrate average phase durations. The heights are schematic. Mixed methods, short samples or different sample lengths make the comparison less reliable. No health score is assigned.
5. **Save comparison** writes both summaries as one change to browser storage. Retaking the second sample or revising a boundary updates the same pair on explicit save. Deleting the comparison removes both samples and keeps the practice session. You can open saved comparisons from Progress.

Session logging works as usual. Assessment pace edits are temporary. Measurements stay in memory until you choose to save. Navigate back to Sample within the same tab to review a pending comparison. The waveform clears on navigation. Closing or reloading the page loses unfinished work.

## Natural breathing trends

**Progress** groups natural samples and before readings by local calendar day. After samples, readings marked Other and guided practice stay separate. Exclude or include an ordinary sample at any time without deleting it. A 7, 30, 90 or 365 day filter and an all-time option work with either input method. Microphone results include manual corrections on the waveform. Choose a point or the previous and next buttons to inspect a day. A table gives the same daily values in text.

Phase averages weight breaths equally. The ratio divides total exhale time by total inhale time. Rate divides the number of timed intervals multiplied by 60 by their total length, so it includes quiet gaps. Variation describes consistency of cycle timing within each sample. The day value averages the available within-sample standard deviations weighted by timed intervals. A microphone cannot measure physiological smoothness or lung volume. Earlier ordinary samples remain available for phase and ratio charts. Their missing interval statistics are never guessed.

## Inhale and exhale tracking

The first number is always inhale. For 4 seconds in and 6 out, the normalized ratio is 1:1.50 and the exhale is 50% longer. For 5 in and 7 out, it is 1:1.40 and the exhale is 40% longer. The second pattern has a longer cycle but a smaller proportional difference.

In each history, the ratio is total exhale time divided by total inhale time. Averages are weighted by breath count. Comparisons use unrounded durations, and the CSV includes the numeric quotient. Sample results also show the ratio for each breath. Quiet gaps outside the detected phases are excluded. Taps and manual marks can include pauses.

Guided times are the seconds the guide spent on inhales and exhales over full cycles, including edits during a phase. Pauses, both holds and unfinished cycles are excluded. Earlier sessions with a fixed pace can be included. Earlier edited sessions without phase totals have blank ratio fields. The guide does not measure breathing.

## Find my pace

Open **Breathe → Find my pace**, **Settings → Edit profile** or **Find my pace** on a sample report. Adults can select a comfortable starting point, choose equal or shorter phases, try a slower pace, or use the timings of a comfortable sample. If at least two measured breaths fit the guide and the average exhale is no longer than the inhale, an adult can also add half a second to the sampled exhale. Using a pace sets both holds to zero and waits for the user to start.

Children and teens can practice together with an adult using untimed prompts. Saving an under-18 profile makes that the default Breathe view. Timed controls remain available by explicit choice. The under-18 option is a conservative interface choice.

All fields are optional. **Save profile** remembers age group, comfort choice, gender, height, weight and unit preference in this browser. Measurements support feet, inches and pounds or centimeters and kilograms. **Clear profile** removes the profile independently of practice history. Profile data stays out of exports. Anyone sharing this browser can see local entries.

The app uses comfort, age group and user-selected samples for guidance. The evidence does not establish target seconds from gender, height or weight. See the [research notes](RESEARCH.md) for studies, clinical guidance and limitations.

## Adjust your pace during a session

Change **Inhale**, **Inhale hold**, **Exhale** and **Exhale hold** independently while breathing or paused. In full screen, use the sliders icon to show the controls. Drag a slider, use − or + for half-second changes, or select a time to enter tenths of a second. Inhales and exhales range from 1 to 60 seconds. Both holds range from 0 to 60 seconds.

An edit keeps your position in the current phase. If you change a four-second inhale to six seconds halfway through, you have three seconds left. Set a hold to zero to skip it immediately. **Restore pace** brings back the starting pattern without starting over.

Timed sessions keep their original end time, excluding pauses. Sessions set by cycle count keep that count and update the remaining time. The clock and completed breaths reflect the practice already done. Changes to a regular session carry over to the next session in this browser. Changes during an exercise apply only to that exercise. The CSV export includes the starting and final patterns for each session.

## Pace coach, challenge and live microphone

- The **pace coach** uses optional feedback on saved regular or assessment sessions with complete breaths. A choice can be toggled off in the completion dialog. When appropriate it suggests a nearby previously comfortable rhythm or a change of up to half a second per phase. It never starts a session or edits a running pace. Use the suggestion or dismiss it on Breathe.
- The **30-day challenge** on Exercises counts one practice per local date from enrollment. A completed session with at least one full cycle or an explicit untimed check-in qualifies. Taking a day off keeps progress. Badges unlock on practice days 1, 7, 14, 21 and 30. Manual check-ins have no effect on guided breath counts or streaks. Leaving the challenge preserves sessions and samples.
- During practice, **Enable live mic** opens an optional silent monitor. Select **Start on inhale** to align the first breath. The screen displays 30 seconds of guide timing, microphone level and estimated phases. The analyzer uses up to a minute of short-term sound features in memory. It needs at least ten seconds and two usable pairs. The guide never supplies the measured timing. Quiet or ambiguous input may leave gaps. Restart on inhale to realign. Motion reduction hides the moving traces.
- Live mode mutes sound and vibration cues. Turn off the microphone on the panel or tap the mic icon on the guide. It also closes on pause, session end, loss of visibility, navigation away, entering full screen, Settings, access timeout and audio interruption. Resume never reopens the microphone. Live input is discarded and never contributes to the natural trend.

## Where to edit

- `dist/engine.js` contains the presets, elapsed time calculations, cycle counts, levels and local-day statistics.
- `dist/guide.js` draws smooth half-cosines for each inhale and exhale and horizontal sections for the holds. A fixed horizontal position marks the current point in time. Each phase takes up its actual fraction of the cycle. The bar shows linear progress through that same phase. Switching views keeps the current breath and all session counters.
- `dist/exercises.js` contains eight short practices adapted from the Program Peace examples. Each has a stable identifier, suggested practice count, duration and three prompts. Keep identifiers stable to preserve the existing completion totals.
- `dist/app.js` manages the interface, local persistence, session controls, exercise prompts and CSV export.
- `dist/assessment.js` handles comparison summaries, the timing overlay and practice choices. `dist/trends.js` groups daily readings and draws the interactive chart.
- `dist/coach.js`, `dist/challenge.js` and `dist/live-feedback.js` provide pace guidance, challenge progress and opt-in sound comparison. `dist/journey.css` styles the new views.
- `dist/balance.js` computes ratios, validates saved summaries and combines guided or sampled times. `dist/practice.js` handles optional profiles, unit conversions and practice suggestions. `dist/balance.css` styles these views.
- `dist/sound.js` provides short Web Audio cues and optional device speech. Vibration and screen wake lock depend on device support.
- `dist/sampler.js`, `dist/sample-report.js`, `dist/sample-review.js` and `dist/sample.css` handle sample controls, manual timing, waveform review and results.
- `dist/microphone.js`, `dist/breath-worklet.js` and `dist/breath-signal.js` handle audio input, lifecycle and short-time frequency analysis. Both the worklet and the legacy callback compute the same band levels at 25 frames per second.
- `dist/breath-shape.js` fits a falling sound followed by a steady section between successive onsets. It uses both amplitude and decibel levels and keeps original frame indices across quiet gaps.
- `dist/breath-analysis.js` combines these estimates with checks for separate sounds, compares levels against local and frequency-specific noise floors, and calculates timings.
- `dist/index.html`, `dist/styles.css`, `dist/pacer.css`, `dist/icons.js`, `dist/illustrations.js` and `dist/assets` contain the presentation and artwork.

## Session behavior

The guide uses a monotonic elapsed-time clock. Paused intervals are excluded. A session set by time ends at the selected duration, even in the middle of a cycle. Only full cycles add to the breath count. The numbers describe guided cycles and do not measure a person's breathing. Exercise counts include only fully completed exercise sessions. Saving an early stop records active time and completed cycles.

Saved sessions count toward the local calendar day when they ended. Level progress uses the total number of guided breaths. Streaks remain active through the day following a practice. The latest seven local dates appear in the progress chart.

Settings and history are stored in this browser's local storage. Session data is never posted to an application server. Clearing site data removes this history. The CSV export gives people a portable record. An active session is lost on reload or closing the app. Browsers may suspend sound, speech, timers and vibration in a background tab or on a locked screen.

## Credits

The exercises and pacing approach draw on [Program Peace by Jared Edward Reser, Ph.D.](https://programpeace.com/). The original [breathing technique graphic](https://programpeace.com/wp-content/uploads/2022/09/Program-Peace-Ad-Technique.png), circular logo and [book artwork](https://programpeace.com/wp-content/uploads/2022/09/Program-Peace-Ad-book2.png) belong to Program Peace. The typefaces DM Sans and Source Serif 4 are distributed under the SIL Open Font License. See the license files in `dist/assets/`.

Development checks included a subset of [Piotr Sulewski's labeled breathing audio](https://github.com/piotrsulewski/breathing-classification-v2/tree/8a0412a40a30ac9fccd8fbe45af8f8daf2eb943e/breathing_model/data/eval_unseen_people). None of these recordings or their labels are included in this project. The automated tests use synthetic signals and simulated browser audio interfaces.
