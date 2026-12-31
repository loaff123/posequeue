// Run with no arguments for the full comparison, or supply a row ID to recover its input.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { performance } from 'node:perf_hooks'
import { solve } from './core.mjs'

const indices = (n) => Array.from({ length: n }, (_, i) => i)
const seed = 731905
const rosters = ['nested', 'split', 'mixed', 'sparse']
const policies = ['open', 'clock', 'early', 'reserved']
const cases = []
for (let n = 6; n <= 11; n++)
  for (const roster of rosters)
    for (const policy of policies)
      for (let rep = 0; rep < 4; rep++) cases.push({ n, roster, policy })
for (const roster of ['nested', 'mixed', 'sparse']) cases.push({ n: 14, roster, policy: 'open' })

// Replay each guest party's first call, last release and actual time on camera.
// No bit masks, subset tables or objective calculations from the solver are used.
function score({ parties, shots, base, move, limit }, order, trace = false) {
  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    indices(shots.length),
  )
  const log = parties.map(() => ({ on: 0 }))
  let finish = 0,
    previous = null
  for (const i of order) {
    const { seconds, who } = shots[i]
    if (previous) {
      finish += base
      parties.forEach(({ size }, p) => {
        if (previous.includes(p) !== who.includes(p)) finish += move * size
      })
    }
    for (const p of who) {
      log[p].first ??= finish
      log[p].last = finish + seconds
      log[p].on += seconds
    }
    previous = who
    finish += seconds
  }
  let wait = 0
  const late = []
  parties.forEach(({ size, by }, p) => {
    const { first, last, on } = log[p]
    assert(on > 0)
    wait += size * (last - first - on)
    if (by && last > by) late.push(p)
  })
  if (trace) return { finish, log }
  return { finish, wait, order, late, fits: !late.length && finish <= limit }
}

function fixture(id) {
  const { n, roster, policy } = cases[id]
  let state = seed + id
  function draw(k) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return Math.floor(((state >>> 0) * k) / 2 ** 32)
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = draw(i + 1)
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }

  // Skip correlated initial draws from neighbouring seeds.
  for (let i = 0; i < 16; i++) draw(1)
  const count = n === 14 ? 30 : n + 3 + draw(n - 2)
  const parties = indices(count).map((p) => ({
    name: 'P' + p,
    size: p === 0 ? 2 : 1 + draw(4),
    by: 0,
  }))
  // Party zero hosts every portrait. Assign each other party at least one shot.
  const guests = shuffle(indices(count).slice(1))
  const shots = indices(n).map((i) => ({
    title: 'Frame ' + i,
    seconds: 20 + 5 * draw(15),
    who: [0],
  }))
  guests.forEach((p, j) => {
    shots.forEach(({ who }, i) => {
      const anchored = j % n === i
      const include = {
        nested: j % n <= i,
        split: (j % n) % 2 === i % 2 && draw(100) < 60,
        mixed: draw(100) < 45,
        sparse: draw(100) < 12,
      }[roster]
      if (anchored || include) who.push(p)
    })
  })
  shuffle(shots)
  const input = { parties, shots, base: 5 + draw(16), move: 1 + draw(5), limit: 86400 }
  const natural = score(input, indices(n)).finish
  const fixed = shots.reduce((t, s) => t + s.seconds, input.base * (n - 1))
  if (policy === 'clock') input.limit = fixed + Math.floor((natural - fixed) * 0.8)
  if (policy === 'early') {
    guests
      .slice(0, 2)
      .forEach((p) => (parties[p].by = Math.floor((natural * (45 + draw(31))) / 100)))
    input.limit = natural
  }
  // A planted feasible order is used to set a tight cap and one departure.
  if (policy === 'reserved') {
    const order = shuffle(indices(n))
    const { finish, log } = score(input, order, true)
    input.limit = finish
    const p = guests.find((k) => log[k].last < finish) ?? guests[0]
    parties[p].by = log[p].last
  }
  return input
}

// Greedy overlap breaks ties by fewer moved people, then input order.
function heuristic(input, method) {
  const { parties, shots } = input
  const mass = (who) => who.reduce((total, p) => total + parties[p].size, 0)
  const sizes = shots.map((s) => mass(s.who))
  const ranked = indices(shots.length).sort((a, b) => sizes[b] - sizes[a])
  function greedy(first) {
    const order = [first]
    const left = new Set(indices(shots.length))
    left.delete(first)
    while (left.size) {
      const prev = shots[order.at(-1)].who
      let next,
        best = -1
      for (const i of left) {
        const retained = mass(shots[i].who.filter((p) => prev.includes(p)))
        if (retained > best || (retained === best && sizes[i] < sizes[next])) {
          next = i
          best = retained
        }
      }
      order.push(next)
      left.delete(next)
    }
    return score(input, order)
  }
  if (method === 'largest') return score(input, ranked)
  if (method === 'overlap') return greedy(ranked[0])
  return [score(input, ranked), ...ranked.map(greedy)].sort(
    (a, b) => Number(b.fits) - Number(a.fits) || a.wait - b.wait || a.finish - b.finish,
  )[0]
}

function verify(input, { frontier, selected, block }) {
  let pick = -1
  for (const [i, plan] of frontier.entries()) {
    const actual = score(input, plan.order)
    assert.equal(actual.finish, plan.finish)
    assert.equal(actual.wait, plan.wait)
    assert.equal(actual.late.length, 0)
    if (i) {
      assert(plan.finish > frontier[i - 1].finish)
      assert(plan.wait < frontier[i - 1].wait)
    }
    if (actual.fits) pick = i
  }
  assert.equal(pick, selected)
  if (pick < 0) return { fits: false, cause: frontier.length ? 'clock' : 'departure', block }
  return { ...frontier[pick], fits: true, choices: frontier.length }
}

const baselines = ['largest', 'overlap', 'portfolio']
const methods = ['exact', ...baselines]
const budget = { msPerJob: 3000, processKiB: 384 * 1024 }
function measure(id) {
  const input = fixture(id)
  const before = JSON.stringify(input)
  const row = { id, seed: seed + id, ...cases[id] }
  for (let j = 0; j < methods.length; j++) {
    const key = methods[(id + j) % methods.length]
    const start = performance.now()
    const result = key === 'exact' ? solve(input) : heuristic(input, key)
    const ms = +(performance.now() - start).toFixed(6)
    assert.equal(JSON.stringify(input), before)
    row[key] = { ...(key === 'exact' ? verify(input, result) : result), ms }
  }
  for (const key of baselines) {
    const b = row[key]
    if (b.fits) {
      assert(row.exact.fits)
      assert(row.exact.wait < b.wait || (row.exact.wait === b.wait && row.exact.finish <= b.finish))
    }
  }
  return row
}

function compare(rows, key) {
  const counts = {
    strict: 0,
    tiedWait: 0,
    exactOnly: 0,
    neither: 0,
    savedPersonSeconds: 0,
    longerForLessWait: 0,
    bestSaving: 0,
    bestId: null,
  }
  for (const { id, exact, [key]: b } of rows) {
    if (!exact.fits) counts.neither++
    else if (!b.fits) counts.exactOnly++
    else if (exact.wait === b.wait) counts.tiedWait++
    else {
      const saving = b.wait - exact.wait
      counts.strict++
      counts.savedPersonSeconds += saving
      if (exact.finish > b.finish) counts.longerForLessWait++
      if (saving > counts.bestSaving) {
        counts.bestSaving = saving
        counts.bestId = id
      }
    }
  }
  return counts
}

function benchmark() {
  for (let j = 0; j < 8; j++) measure(35 * j)
  const rows = cases.map((_, id) => measure(id))
  const sample = rows.filter((r) => r.n < 14)
  const stress = rows.filter((r) => r.n === 14)
  const timing = {}
  for (const key of methods) {
    const t = sample.map((r) => r[key].ms).sort((a, b) => a - b)
    const m = t.length / 2
    timing[key] = {
      median: (t[m - 1] + t[m]) / 2,
      p95: t[Math.ceil(0.95 * t.length) - 1],
      max: t.at(-1),
      stress: stress.map((r) => r[key].ms),
    }
  }
  const peakKiB = process.resourceUsage().maxRSS
  const comparison = Object.fromEntries(baselines.map((k) => [k, compare(sample, k)]))
  const slow = rows.filter((r) => methods.some((k) => r[k].ms > budget.msPerJob)).map((r) => r.id)
  const passed =
    !slow.length && peakKiB < budget.processKiB && baselines.every((k) => comparison[k].strict > 0)
  const metadata = {
    node: process.version,
    os: process.platform,
    arch: process.arch,
    cpu: cpus()[0].model,
    seed,
    generator: 'xorshift32',
    simulated: true,
  }
  const summary = {
    sample: sample.length,
    stress: stress.length,
    comparison,
    timing,
    peakKiB,
    budget,
    slow,
    passed,
  }
  console.log(JSON.stringify({ metadata, summary, rows }))
  if (!passed) process.exitCode = 1
}

if (process.argv.length === 2) benchmark()
else {
  const id = Number(process.argv[2])
  assert(Number.isInteger(id) && cases[id], 'Supply one case ID from 0 to ' + (cases.length - 1))
  console.log(JSON.stringify(fixture(id), null, 2))
}
