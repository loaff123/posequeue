// The label at (completed set, last shot) carries two additive costs.
function fields(row, keys, where) {
  if (
    !row ||
    typeof row !== 'object' ||
    Array.isArray(row) ||
    Object.keys(row).sort().join('|') !== keys.split(' ').sort().join('|') ||
    keys.split(' ').some((k) => !Object.hasOwn(row, k))
  )
    throw Error(where + ' · ' + keys)
}
function integer(x, min, max, key) {
  if (!Number.isInteger(x) || x < min || x > max) throw Error(key + ' · ' + min + '–' + max)
}
function list(x, max, key) {
  if (!Array.isArray(x)) throw Error(key)
  integer(x.length, 1, max, key)
}
function label(x, seen, key) {
  if (
    typeof x !== 'string' ||
    !x.isWellFormed() ||
    !x.length ||
    x.length > 48 ||
    x.trim() !== x ||
    /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(x) ||
    /^[=+@\-＝＋＠－]/u.test(x) ||
    seen.has(x.normalize('NFC'))
  )
    throw Error(key + ' · 1–48')
  seen.add(x.normalize('NFC'))
}
export function validate(x) {
  fields(x, 'shots parties base move limit', 'JSON')
  list(x.shots, 14, 'shots')
  list(x.parties, 30, 'parties')
  integer(x.base, 0, 300, 'base')
  integer(x.move, 0, 60, 'move')
  integer(x.limit, 1, 86400, 'limit')
  const names = new Set(),
    titles = new Set(),
    used = new Set()
  for (const [i, p] of x.parties.entries()) {
    fields(p, 'name size by', 'parties[' + i + ']')
    label(p.name, names, 'name[' + i + ']')
    integer(p.size, 1, 50, 'size[' + i + ']')
    integer(p.by, 0, 86400, 'by[' + i + ']')
  }
  for (const [i, s] of x.shots.entries()) {
    fields(s, 'title seconds who', 'shots[' + i + ']')
    label(s.title, titles, 'title[' + i + ']')
    integer(s.seconds, 1, 1800, 'seconds[' + i + ']')
    list(s.who, x.parties.length, 'who[' + i + ']')
    for (const j of s.who) {
      integer(j, 0, x.parties.length - 1, 'who[' + i + ']')
      used.add(j)
    }
    if (new Set(s.who).size !== s.who.length) throw Error('who[' + i + '] ×2')
  }
  for (let j = 0; j < x.parties.length; j++) if (!used.has(j)) throw Error('parties[' + j + '] ×0')
}

function add(labels, finish, wait, prev, shot) {
  // Sorted ascending time, strictly decreasing hold. Keep one tied witness.
  let i = 0
  while (i < labels.length && labels[i].finish < finish) i++
  if ((i && labels[i - 1].wait <= wait) || (labels[i]?.finish === finish && labels[i].wait <= wait))
    return
  let j = i
  while (j < labels.length && labels[j].wait >= wait) j++
  labels.splice(i, j - i, { finish, wait, prev, shot })
}
export function solve(x) {
  validate(x)
  const { shots, parties } = x,
    n = shots.length,
    full = (1 << n) - 1
  const people = shots.map((s) => s.who.reduce((m, p) => m | (1 << p), 0))
  const due = shots.map((s) => Math.min(...s.who.map((j) => parties[j].by || Infinity)))
  function size(bits) {
    let total = 0
    for (; bits; bits &= bits - 1) total += parties[31 - Math.clz32(bits & -bits)].size
    return total
  }
  const gap = people.map((a) => people.map((b) => x.base + x.move * size(a ^ b)))
  const seen = new Int32Array(full + 1),
    count = new Uint8Array(full + 1)
  for (let m = 1; m <= full; m++) {
    const before = m & (m - 1)
    seen[m] = seen[before] | people[31 - Math.clz32(m ^ before)]
    count[m] = 1 + count[before]
  }
  const dp = Array((full + 1) * n),
    best = []
  let conflict = 0,
    work = 0,
    kept = 0
  for (let m = 1; m <= full; m++) {
    let feasible = false
    for (let end = m; end; end &= end - 1) {
      const j = 31 - Math.clz32(end & -end),
        prev = m ^ (1 << j)
      const out = (dp[m * n + j] = []),
        length = shots[j].seconds
      if (!prev) {
        if (length <= due[j]) add(out, length, 0, null, j)
      } else {
        const waiting = size(seen[prev] & seen[full ^ prev])
        const idle = length * size(seen[prev] & seen[full ^ m] & ~people[j])
        for (let bits = prev; bits; bits &= bits - 1) {
          const k = 31 - Math.clz32(bits & -bits),
            change = gap[k][j]
          const from = dp[prev * n + k]
          work += from.length
          if (work > 8000000) throw RangeError('8M · search limit / 搜索超限')
          for (const a of from) {
            const finish = a.finish + change + length
            if (finish > due[j]) break
            add(out, finish, a.wait + idle + change * waiting, a, j)
          }
        }
      }
      kept += out.length
      if (kept > 1000000) throw RangeError('1M · label limit / 状态超限')
      if (out.length) feasible = true
      if (m === full) for (const a of out) add(best, a.finish, a.wait, a.prev, j)
    }
    // Prefix feasibility depends only on the elapsed time, even when the
    // waiting objective accounts for people in shots outside this subset.
    if (!feasible && (!conflict || count[m] < count[conflict])) conflict = m
  }
  const frontier = best.map((a) => {
    const order = []
    for (let q = a; q; q = q.prev) order.push(q.shot)
    return { finish: a.finish, wait: a.wait, order: order.reverse() }
  })
  const block = shots.map((_, i) => i).filter((i) => conflict & (1 << i))
  return { frontier, selected: frontier.findLastIndex((a) => a.finish <= x.limit), block }
}

// Replay a specific order from first to last appearances, independent of DP.
export function sheet(x, order) {
  validate(x)
  if (
    !Array.isArray(order) ||
    order.length !== x.shots.length ||
    x.shots.some((_, i) => !order.includes(i))
  )
    throw Error('order')
  const calls = x.parties.map((p) => ({ ...p, first: null, last: 0, busy: 0 }))
  let end = 0,
    prior
  const rows = order.map((id) => {
    const s = x.shots[id]
    const changed = calls.reduce(
      (n, p, i) => n + (prior?.includes(i) !== s.who.includes(i) ? p.size : 0),
      0,
    )
    const gap = prior ? x.base + x.move * changed : 0,
      start = end + gap
    end = start + s.seconds
    for (const i of s.who) {
      calls[i].ready ??= start - gap
      calls[i].first ??= start
      calls[i].last = end
      calls[i].busy += s.seconds
    }
    prior = s.who
    return { ...s, id, gap, start, end }
  })
  for (const p of calls) p.wait = p.last - p.first - p.busy
  return {
    rows,
    calls,
    finish: end,
    wait: calls.reduce((n, p) => n + p.wait * p.size, 0),
    late: calls.filter((p) => p.by && p.last > p.by).map((p) => p.name),
  }
}
export function csv(x, order) {
  const { rows, calls } = sheet(x, order)
  const table = [
    [
      'kind',
      'label',
      'start_s',
      'end_s',
      'size',
      'idle_s_per_person',
      'deadline_s',
      'change_s',
      'ready_s',
      ...calls.map((p) => 'party:' + p.name),
    ],
  ]
  for (const r of rows)
    table.push([
      'shot',
      r.title,
      r.start,
      r.end,
      r.who.reduce((n, i) => n + calls[i].size, 0),
      '',
      '',
      r.gap,
      '',
      ...calls.map((_, i) => +r.who.includes(i)),
    ])
  for (const p of calls)
    table.push([
      'party',
      p.name,
      p.first,
      p.last,
      p.size,
      p.wait,
      p.by || '',
      '',
      p.ready,
      ...calls.map(() => ''),
    ])
  return (
    table
      .map((row) => row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
      .join('\r\n') + '\r\n'
  )
}
