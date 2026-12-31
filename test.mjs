import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import demo from './demo.mjs'
import { solve, validate, sheet, csv } from './core.mjs'

test('CSPLib 039 · nine-piece rehearsal, Barbara Smith', () => {
  // Numerical constraints from https://www.csplib.org/Problems/prob039/
  // Re-expressed by task, using one second per abstract time unit.
  const cast = ['1234', '123', '5', '12', '245', '1245', '135', '235', '14']
  const x = {
    parties: [1, 2, 3, 4, 5].map((k) => ({ name: String(k), by: 0, size: 1 })),
    shots: [2, 4, 1, 3, 3, 2, 5, 7, 6].map((seconds, i) => ({
      seconds,
      title: String(i + 1),
      who: Array.from(cast[i], (c) => Number(c) - 1),
    })),
    limit: 33,
    base: 0,
    move: 0,
  }
  assert.equal(
    sheet(
      x,
      x.shots.map((_, i) => i),
    ).wait,
    49,
  )
  const a = solve(x)
  assert.equal(a.frontier.length, 1)
  assert.equal(a.frontier[0].wait, 17)
  assert.equal(sheet(x, a.frontier[0].order).wait, 17)
  assert.equal(a.selected, 0)
})
test('wedding · every option and exact cap', () => {
  const x = structuredClone(demo),
    a = solve(x)
  assert.deepEqual(
    a.frontier.map((r) => [r.finish, r.wait]),
    [
      [760, 5356],
      [764, 3378],
      [772, 2824],
      [780, 2664],
    ],
  )
  for (const [i, r] of a.frontier.entries()) {
    const v = sheet(x, r.order)
    assert.deepEqual([v.finish, v.wait, v.late], [r.finish, r.wait, []])
    assert.equal(solve({ ...x, limit: r.finish }).selected, i)
    assert.equal(solve({ ...x, limit: r.finish - 1 }).selected, i - 1)
  }
  assert.deepEqual(x, demo)
})
test('impossible even alone', () => {
  const x = structuredClone(demo)
  x.parties[1].by = 44
  const a = solve(x)
  assert.equal(a.block.length, 1)
  assert.equal(a.selected, -1)
  assert.deepEqual(a.frontier, [])
})
test('two individually feasible shots miss departure together', () => {
  const x = {
    base: 2,
    move: 3,
    limit: 70,
    parties: [
      { name: 'A', size: 4, by: 25 },
      { name: 'B', size: 2, by: 0 },
    ],
    shots: [
      { title: 'X', seconds: 10, who: [0] },
      { title: 'Y', seconds: 10, who: [0, 1] },
    ],
  }
  assert.deepEqual(solve(x).block, [0, 1])
  x.parties[0].by = 28
  const a = solve(x)
  assert.equal(a.frontier[0].wait, 32)
  assert.equal(a.frontier[0].finish, 28)
})
test('30 parties, elapsed outside supported cap', () => {
  const x = {
    parties: Array.from({ length: 30 }, (_, i) => ({ name: String(i), by: 0, size: 50 })),
    shots: [0, 15].map((k) => ({
      title: String(k),
      seconds: 1,
      who: Array.from({ length: 15 }, (_, i) => k + i),
    })),
    base: 300,
    move: 60,
    limit: 86400,
  }
  const a = solve(x)
  assert.equal(a.frontier[0].finish, 90302)
  assert.equal(a.frontier[0].wait, 0)
  assert.equal(a.selected, -1)
})
test('quote and qualify membership names', () => {
  const x = structuredClone(demo)
  x.parties[0].name = 'start_s'
  x.shots[0].title = 'A, "B"'
  const s = csv(x, solve(x).frontier[0].order)
  assert.match(s, /"party:start_s"/)
  assert.match(s, /"A, ""B"""/)
  assert.equal(s.split('\r\n').length, 19)
})
test('CLI input length cap includes streaming files', () => {
  const file = fileURLToPath(new URL('./cli.mjs', import.meta.url))
  for (const n of [65536, 65537]) {
    const r = spawnSync(process.execPath, [file, '/dev/stdin'], {
      input: JSON.stringify(demo).padEnd(n),
      encoding: 'utf8',
    })
    if (n === 65536) assert.equal(JSON.parse(r.stdout).sheet.wait, 2664)
    else assert.match(r.stderr, /64 KiB/)
  }
})
test('invalid permutation', () => assert.throws(() => sheet(demo, Array(9).fill(1))))
for (const [title, change] of Object.entries({
  'extra key': (x) => (x.cap = 9),
  'missing party': (x) => x.parties.push({ name: 'Absent', by: 0, size: 1 }),
  blank: (x) => (x.parties[2].name = ' '),
  duplicate: (x) => (x.shots[0].title = x.shots[1].title),
  'empty group': (x) => (x.shots[0].who = []),
  'duplicate participant': (x) => (x.shots[0].who = [0, 0]),
  'unknown person': (x) => (x.shots[0].who = [8]),
  'negative duration': (x) => (x.shots[0].seconds = -1),
  'out of range': (x) => (x.limit = 86401),
  fraction: (x) => (x.move = 0.5),
  formula: (x) => (x.parties[0].name = '=A3'),
  newline: (x) => (x.shots[0].title = 'A\nB'),
  bidi: (x) => (x.shots[0].title = 'X\u202e'),
  'too many': (x) => (x.shots = Array(15).fill(x.shots[0])),
})) {
  test('reject ' + title, () => {
    const x = structuredClone(demo)
    change(x)
    assert.throws(() => validate(x))
  })
}
test('each party ready at the start of its first change, independent of idle', () => {
  const a = solve(demo)
  const { calls, wait } = sheet(demo, a.frontier[a.selected].order)
  assert.deepEqual(calls.map((p) => [p.ready, p.first]).slice(0, 4), [
    [0, 0],
    [0, 0],
    [196, 244],
    [124, 156],
  ])
  assert.equal(wait, 2664)
})
