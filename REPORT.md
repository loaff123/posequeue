# Ordering group portraits with departure deadlines

## Decision and comparators

A photographer may finish earlier by moving fewer people between shots while leaving relatives waiting through unrelated portraits. The [largest-first planner](https://www.leszekchrzastowski.com/wedding-group-photo-planner/) and [overlap-aware planner](https://eventphotography.com.my/en/tools/group-photo-plan/) motivate two simple rules. The comparisons below implement our own rules. They do not measure those websites. Reducing the time between first and last appearances is a known [talent scheduling problem](https://www.dcs.gla.ac.uk/~pat/cpM/jchoco/rehersalProblem/opt1993.pdf). The practical question here combines composition-dependent transitions, departure deadlines and a choice of finish times. Demand for that combination remains a hypothesis.

The default list is invented. It has 24 people in eight indivisible parties and nine shots taking 472 seconds on camera. Each transition takes 12 seconds plus 4 seconds per person entering or leaving. Setup before the first shot is outside the session. Time starts at the first exposure. The grandparents have 410 seconds and the children have 550. At a 760-second cap the solver returns 5,356 person-seconds of waiting. Caps 764, 772 and 780 reduce this to 3,378, 2,824 and 2,664. [Replay](evidence/demo.json) includes all four witnesses. Ready time allows the change immediately preceding a party's first shot. Waiting in that initial change is excluded. Adjust the constants to your venue. A guest who must stay all day will experience a different wait.

## Method

[core.mjs](core.mjs) uses a bit set of completed shots S, last shot i, and a list of labels (elapsed, wait, previous label, shot). For each S precompute the union U(S) of its party sets. Let weight count individuals. Append j with cast C, time d, and transition g equal to base plus move times the weight of the symmetric difference of casts i and j. At the first shot g is zero. Reject a label if the new finish exceeds any deadline in C. Let R be the remaining shots before adding j.

- During the change, charge g times the weight of U(S) intersected with U(R).
- During the exposure, charge d times the weight of that intersection excluding C.

Every waiting interval between successive appearances is counted exactly once. Earlier finish and lower or equal accumulated wait at the same (S,i) dominate a label, as do equal finish and lower wait. Every suffix has the same increments and only upper time bounds. Ties need just one witness. Merging the final lists gives the full nondominated frontier independently of the session cap. [sheet](core.mjs) replays a witness from its first and last appearances for export.

A subset's **feasibility** is independent of the waiting charged for future shots. The earliest feasible label for each last shot always survives. An empty set of labels for every possible last shot proves that subset impossible. Removing shots cannot lengthen the remaining route because weighted symmetric difference obeys the triangle inequality and costs are nonnegative. Thus a minimum-cardinality conflicting subset explains failure even if the full list can be rearranged. This does not identify a unique cause or the cheapest repair.

With n shots and at most L labels per state, the implementation needs O(n 2^n L) space and O(n² 2^n L²) worst-case time for sorted array insertion at fixed party bound. L can grow quickly. The engine stops with an explicit error after eight million candidate labels examined in predecessor lists or one million labels kept across states. These are work limits, not a RAM or latency guarantee. No approximate plan is substituted. Integer arithmetic stays within exact JavaScript bounds even with 1,500 guests. The synchronous browser solver may briefly block interaction.

## Verification

The [23 tests](evidence/tests.txt) include the numerical constraints of Barbara Smith's [CSPLib 039 rehearsal](https://www.csplib.org/Problems/prob039/), encoded by task rather than by player. With zero transitions and no deadlines the original order scores 49 and the optimizer reproduces the published 17. This checks a special case. The other cases cover capacity, ready times, ties, impossible sets, long input, CSV and malformed data.

[reference.py](reference.py) directly counts gaps between appearances and enumerates all orders, then checks smaller subsets on infeasible jobs. Seed 170253, 448 random jobs and two fixed controls. [Results](evidence/reference.json) cover 378,558 full permutations, 363 frontier witnesses, 137 departure conflicts and 112 over-cap jobs. All agreed. Sixteen deliberately corrupted selections, scores, orders, frontiers and conflict reports failed the checker.

## Matched benchmark

[benchmark.mjs](benchmark.mjs) runs 384 simulated jobs with 6–11 shots, four roster patterns, four timing policies and four seeds in each cell. Every generated session includes a host party in all shots. Seed is 731905 plus case ID, xorshift32 with 16 initial draws discarded. All methods get identical input, one solver thread, three seconds per job and the same 384 MiB process ceiling checked after the run. Eight warmups precede rotating method order. Parsing, independent replay and file output are excluded from timed calls. See [raw per-job data](evidence/benchmark.json). This synthetic mix is not an estimate of field performance.

| Comparator | Lower wait with exact search | Equal wait | Only exact feasible | Neither | Median ms |
|---|---:|---:|---:|---:|---:|
| Largest first | 121 | 72 | 137 | 54 | 0.007 |
| Largest then greedy overlap | 172 | 88 | 70 | 54 | 0.013 |
| Largest plus greedy from each start | 139 | 165 | 26 | 54 | 0.094 |

Greedy keeps the most people from the last shot, then moves the fewest, then uses input order. The portfolio selects its best feasible order. Exact search found 330 feasible sessions. Of the 54 failures, 47 conflict with departures and 7 exceed the cap. Across 304 jointly feasible sessions it saved 112,089 person-seconds against the portfolio. **55 took longer** to finish despite the lower wait. Case 383 saved 5,328 person-seconds. Generate its full input with `node benchmark.mjs 383`.

The solver median was 0.642 ms, p95 11.13 ms. Three open 14-shot, 30-party jobs took 110.27, 143.50 and 224.11 ms. Peak process RSS was 280,736 KiB. This includes all methods. Timings vary with runtime and hardware. Larger results are replayed for feasibility and scores, without independent exhaustive optimality checks.

## Clean reproduction

See [runtime.lock](runtime.lock). Run from the unpacked source directory using Linux, Node 24 and Python 3.12. The browser suite expects Chromium on PATH. The first four commands need no downloads.

```sh
node --test test.mjs
python3 -B reference.py
node benchmark.mjs > ../rerun.json
node cli.mjs demo | cmp - evidence/demo.json
python3 -m venv ../qa-env
../qa-env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts --no-fund --no-audit
../qa-env/bin/python -B browser.py ../shots --axe qa/node_modules/axe-core/axe.min.js
python3 -B release.py ../bundles
```

For a clean Git checkout keep the npm install outside the tree or build archives before installing. [qa/wheels.sha256](qa/wheels.sha256) describes the Linux x86-64 wheels used here. [Browser evidence](evidence/browser.txt) covers Chromium at 1366, 390, 320 and 768 CSS pixels, the actual /posequeue/ subpath, default English, Chinese, keyboard, editor, malformed files, CSV byte comparison, JSON round-trip, deadline and cap failures, extreme timeline, refresh and print CSS. Twelve axe-core scans used the WCAG 2.0 and 2.1 A/AA tags. Automated checks do not certify accessibility. No physical phone, printer, screen reader or real event was tested.

Review identified header collisions in CSV, file size checks on streams, subpixel frame controls, excess-cap advice and an unlabeled file control. The release qualifies membership columns, limits actual bytes read, wraps short controls, distinguishes the 24-hour ceiling and labels imports. The page inserts labels as text. Users should use trusted lists with unique JSON keys. Standard JSON parsing keeps the last duplicate key.

Original implementation and illustrative inputs use MIT. The public rehearsal check uses only numerical facts with the source linked above. No external code, fonts, photographs or other assets ship in the site. Test dependencies are installed separately. Playwright uses Apache-2.0, axe-core MPL-2.0, pyee MIT, greenlet MIT and PSF terms, and typing-extensions PSF terms.
