import demo from './demo.mjs'
import { solve, sheet, csv, validate } from './core.mjs'

const $ = (id) => document.getElementById(id)
let zh = false,
  x = demo,
  result = solve(x),
  index = result.selected,
  active = 0,
  draft,
  version = 0
const t = (a, b) => (zh ? b : a)
const clock = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
function el(tag, text = '', cls = '') {
  const node = document.createElement(tag)
  node.textContent = text
  node.className = cls
  return node
}
function button(text, fn, on) {
  const b = el('button', text)
  b.type = 'button'
  b.onclick = fn
  if (on !== undefined) b.setAttribute('aria-pressed', on)
  return b
}
function download(name, data, type) {
  const a = el('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 15000)
}
function names(r) {
  return r.who.map((i) => x.parties[i].name).join(t(', ', '、'))
}
function view() {
  document.documentElement.lang = t('en', 'zh-CN')
  document.title = 'PoseQueue · ' + t('Group portraits', '合影排程')
  const total = x.parties.reduce((n, p) => n + p.size, 0)
  const copy = {
    lang: t('简体中文', 'English'),
    local: t('On this device', '在此设备计算'),
    tag: t(
      x === demo ? 'Wedding  /  example' : 'Portrait session',
      x === demo ? '婚礼  /  示例' : '合影计划',
    ),
    title: t('Group portraits', '合影排程'),
    intro: t(
      'Have each party ready before the change. Release them after their last photo.',
      '每组提前到位，最后一张拍完即可离场。',
    ),
    edit: t('Edit shot list', '编辑拍摄清单'),
    choose: t('Choose a finish time', '选择结束时间'),
    cap: t('Time limit ', '时限 ') + clock(x.limit) + ' · ' + t('min:sec', '分:秒'),
    timeline: t('Guest timeline', '来宾时间表'),
    order: t('Shot list', '拍摄顺序'),
    print: t('Print', '打印'),
    csv: t('Download CSV', '下载 CSV'),
    guide: t('How to read the schedule', '如何读表'),
    rules: t(
      'All times are minutes and seconds from the first shot. Tap a numbered frame or a shot name to inspect it. Ready marks the change before the first photo. Allow extra travel time. Waiting counts only from first exposure until release, excluding time in photos. The striped sections include changes of group and other photos between appearances. Total wait adds these intervals across everyone. One minute for ten people is ten person-minutes. Each option gives the least wait for its finish time, with one order shown in case of a tie. Estimates assume on-time arrivals, a single camera and no breaks.',
      '时间从第一张开始，以分和秒显示。点编号或照片名查看该张详情。到位指首次入镜前的换人起点，请另留赶路时间。等待仅从首次入镜起算，扣除拍照时长。斜纹包括两次入镜之间的换人时间和其他拍摄时间。累计等待将每位来宾的空闲时间相加，十人各等一分钟就是十人分。各选项给出该结束时间下最少的总等待，并列时展示一种顺序。估算假设单机位、准时到场、中间不休息。',
    ),
    privacy: t(
      'No uploads or autosave. Use aliases and save your list before refreshing.',
      '不上传或自动保存。建议用代号，刷新前请保存清单。',
    ),
  }
  for (const [id, str] of Object.entries(copy)) $(id).textContent = str
  $('tag').append(
    t(
      '   ·   ' + total + ' people   /   ' + x.shots.length + ' shots',
      '   ·   ' + total + ' 人   /   ' + x.shots.length + ' 张',
    ),
  )
  $('key').replaceChildren(el('span', t('In photo', '入镜')), el('span', t('Waiting', '等待')))
  $('choices').replaceChildren()
  const { frontier, selected, block } = result
  frontier.forEach((a, i) => {
    const b = button(
      '',
      () => {
        index = i
        active = 0
        for (const c of $('choices').children) c.setAttribute('aria-pressed', c === b)
        draw()
      },
      i === index,
    )
    b.disabled = a.finish > x.limit
    b.append(
      el('strong', clock(a.finish)),
      el(
        'span',
        b.disabled
          ? t('Over limit', '超时')
          : i === selected
            ? t('Least wait', '等待最少')
            : i === 0
              ? t('Fastest', '最快')
              : t('Option ' + (i + 1), '方案 ' + (i + 1)),
      ),
      el('small', a.wait.toLocaleString('en-US') + t(' person-sec waiting', ' 人秒等待')),
    )
    $('choices').append(b)
  })
  $('chart').hidden = $('run').hidden = index < 0
  $('note').className = index < 0 ? 'warn' : ''
  if (index < 0) {
    $('bars').replaceChildren()
    $('list').replaceChildren()
    $('current').replaceChildren()
    $('note').textContent = block.length
      ? t(
          'These shots alone already conflict with departures. Check their durations and leave times. ',
          '仅以下照片就无法满足离场限制，请核对时长与离场时间。',
        ) + block.map((i) => x.shots[i].title).join(' / ')
      : frontier[0].finish > 86400
        ? t(
            'Even the fastest order exceeds 24 hours. Shorten shots or changes.',
            '最快方案也超过 24 小时，请缩短拍摄或换人时间。',
          )
        : t('Increase the session by at least ', '至少延长 ') +
          clock(frontier[0].finish - x.limit) +
          t(' to fit every shot.', ' 才能拍完。')
  } else draw()
}
let observer
function draw() {
  const a = result.frontier[index],
    fast = result.frontier[0]
  const { rows, calls, finish } = sheet(x, a.order)
  const idle = a.wait,
    delta = fast.wait - idle
  $('note').textContent =
    t('Finish ', '结束 ') +
    clock(finish) +
    t('  ·  Total wait ', '  ·  累计等待 ') +
    idle +
    t(' person-sec', ' 人秒') +
    (delta
      ? t(
          '  ·  Saves ' +
            delta +
            ' person-sec for ' +
            (finish - fast.finish) +
            ' extra seconds vs fastest.',
          '  ·  比最快方案多用 ' + (finish - fast.finish) + ' 秒，少等 ' + delta + ' 人秒。',
        )
      : t('  ·  Earliest possible finish.', '  ·  最早结束。'))
  const bars = $('bars'),
    list = $('list'),
    strip = el('div', '', 'strip'),
    head = el('div', '', 'band')
  const place = (node, start, end) => {
    node.style.left = (100 * start) / finish + '%'
    node.style.width = (100 * (end - start)) / finish + '%'
    return node
  }
  head.append(
    el('span', t('Party × size', '组别 × 人数'), 'tick'),
    strip,
    el('span', t('First → End', '入镜 → 离场'), 'tick'),
    el('span', t('Idle/ea', '每人等'), 'tick'),
  )
  bars.replaceChildren(head)
  list.replaceChildren()
  const buttons = [],
    markers = []
  function highlight(k) {
    active = k
    for (const [i, b, c] of buttons) {
      b.setAttribute('aria-pressed', i === k)
      c.classList.toggle('chosen', i === k)
    }
    for (const [i, m] of markers) m.classList.toggle('active', i === k)
    const r = rows[k]
    $('current').replaceChildren(
      el(
        'strong',
        '#' + (k + 1) + '   ' + r.title + '   ·   ' + clock(r.start) + ' – ' + clock(r.end),
      ),
      el('p', names(r)),
      el(
        'p',
        t('Be ready at ', '首次到位 ') +
          clock(r.start - r.gap) +
          ' · ' +
          (r.who
            .filter((j) => calls[j].first === r.start)
            .map((j) => calls[j].name)
            .join(t(', ', '、')) || t('No new arrivals', '无需新增来宾')),
      ),
    )
  }
  rows.forEach((r, i) => {
    const b = button(i + 1, () => highlight(i), false)
    b.title = b.ariaLabel = i + 1 + ' · ' + r.title
    strip.append(place(b, r.start, r.end))
    const card = el('div', '', 'card'),
      line = el('div', '', 'line')
    line.append(
      el('span', '#' + (i + 1), 'num'),
      el('span', clock(r.start) + ' – ' + clock(r.end), 'clock'),
    )
    const title = button(r.title, () => {
      highlight(i)
      $('current').scrollIntoView({ block: 'center' })
      $('current').focus({ preventScroll: true })
    })
    card.append(
      line,
      title,
      el('p', names(r)),
      el('p', t('Set up at ', '开始准备 ') + clock(r.start - r.gap) + ' · ' + r.gap + ' s'),
    )
    list.append(card)
    buttons.push([i, b, card])
  })
  for (const [j, p] of calls.entries()) {
    const band = el('div', '', 'band'),
      track = el('div', '', 'track')
    track.setAttribute('aria-hidden', 'true')
    track.append(place(el('div', '', 'hold'), p.first, p.last))
    rows.forEach((r, i) => {
      if (r.who.includes(j)) {
        const m = place(el('div', '', 'expose'), r.start, r.end)
        track.append(m)
        markers.push([i, m])
      }
    })
    const name = el('div', p.name + ' ×' + p.size, 'name')
    name.append(el('div', t('Ready ', '到位 ') + clock(p.ready), 'ready'))
    if (p.by) name.append(el('div', t('By ', '最迟 ') + clock(p.by), 'label'))
    band.append(
      name,
      track,
      el('div', clock(p.first) + ' → ' + clock(p.last), 'metric'),
      el('div', clock(p.wait), 'metric'),
    )
    bars.append(band)
  }
  observer?.disconnect()
  const fraction = Math.min(...rows.map((r) => r.seconds / finish))
  observer = new ResizeObserver(() =>
    strip.classList.toggle('compact', strip.clientWidth * fraction < 28),
  )
  observer.observe(strip)
  highlight(active)
}
$('csv').onclick = () =>
  download('posequeue.csv', csv(x, result.frontier[index].order), 'text/csv;charset=utf-8')
$('print').onclick = () => window.print()
$('lang').onclick = () => {
  zh = !zh
  view()
}

function field(obj, key, title, lo, hi) {
  const l = el('label', title),
    inp = el('input')
  if (lo !== undefined) {
    inp.type = 'number'
    inp.min = lo
    inp.max = hi
  } else inp.maxLength = 48
  inp.required = true
  inp.value = obj[key] ?? ''
  inp.oninput = () => {
    obj[key] = lo === undefined ? inp.value : inp.value === '' ? null : inp.valueAsNumber
    if (key === 'name')
      for (const span of document.querySelectorAll(
        '[data-person="' + draft.parties.indexOf(obj) + '"]',
      ))
        span.textContent = inp.value
  }
  l.append(inp)
  return l
}
function showEditor() {
  version++
  const { parties, shots } = draft
  const labels = {
    editing: t('Edit shot list', '编辑拍摄清单'),
    cancel: t('Cancel', '取消'),
    groupTitle: t('Parties · up to 30', '来宾组 · 最多 30'),
    shotTitle: t('Shots · up to 14', '照片 · 最多 14'),
    addPerson: t('+ Party', '+ 添加组'),
    addShot: t('+ Shot', '+ 添加照片'),
    reset: t('Load example', '载入示例'),
    save: t('Save input', '保存输入'),
    import: t('Open JSON', '打开 JSON'),
    apply: t('Plan session', '生成排程'),
    hint: t(
      'Enter seconds. Each change costs the base plus the time for every person entering or leaving. “Leave by” is measured from the session start. Use 0 for no deadline. Use unique labels.',
      '时间单位为秒。换人耗时等于固定时间加上每位进出者的用时。最迟离场时间从开拍算起，0 表示不限。请使用不重复的名称。',
    ),
    invalid: '',
  }
  for (const [id, v] of Object.entries(labels)) $(id).textContent = v
  $('numbers').replaceChildren(
    field(draft, 'limit', t('Time limit', '总时限'), 1, 86400),
    field(draft, 'base', t('Change base', '固定换人时间'), 0, 300),
    field(draft, 'move', t('Per person', '每人用时'), 0, 60),
  )
  $('people').replaceChildren()
  $('shots').replaceChildren()
  function remove(fn, name, disabled) {
    const b = button('×', () => {
      fn()
      showEditor()
    })
    b.ariaLabel = t('Remove ', '移除 ') + name
    b.disabled = disabled
    return b
  }
  parties.forEach((p, i) => {
    const div = el('div', '', 'person')
    div.append(
      field(p, 'name', t('Party ', '组别 ') + (i + 1)),
      field(p, 'size', t('Size', '人数'), 1, 50),
      field(p, 'by', t('Leave by', '最迟离场'), 0, 86400),
      remove(
        () => {
          parties.splice(i, 1)
          for (const s of shots)
            s.who = s.who.filter((j) => j !== i).map((j) => (j > i ? j - 1 : j))
        },
        p.name,
        parties.length === 1,
      ),
    )
    $('people').append(div)
  })
  shots.forEach((s, i) => {
    const div = el('div', '', 'shot'),
      checks = el('div', '', 'checks')
    div.append(
      field(s, 'title', t('Shot ', '照片 ') + (i + 1)),
      field(s, 'seconds', t('Seconds', '秒'), 1, 1800),
      remove(() => shots.splice(i, 1), s.title, shots.length === 1),
      checks,
    )
    parties.forEach((p, j) => {
      const l = el('label'),
        box = el('input'),
        span = el('span', p.name)
      span.dataset.person = j
      box.type = 'checkbox'
      box.checked = s.who.includes(j)
      box.onchange = () => {
        s.who = box.checked ? [...s.who, j] : s.who.filter((k) => k !== j)
      }
      l.append(box, span)
      checks.append(l)
    })
    $('shots').append(div)
  })
  $('addPerson').disabled = parties.length >= 30
  $('addShot').disabled = shots.length >= 14
}
$('addPerson').onclick = () => {
  draft.parties.push({ name: '', size: 1, by: 0 })
  showEditor()
  $('people').lastChild.querySelector('input').focus()
}
$('addShot').onclick = () => {
  draft.shots.push({ title: '', seconds: 45, who: [] })
  showEditor()
  $('shots').lastChild.querySelector('input').focus()
}
$('edit').onclick = () => {
  draft = structuredClone(x)
  showEditor()
  $('dialog').showModal()
  $('dialog').scrollTop = 0
}
$('cancel').onclick = () => $('dialog').close()
$('reset').onclick = () => {
  draft = structuredClone(demo)
  showEditor()
  $('dialog').scrollTop = 0
}
function invalid(e) {
  $('invalid').textContent =
    t('Check names, ranges and party assignments. ', '请检查名称、数值和入镜组别。') +
    (e instanceof SyntaxError ? 'JSON' : e.message)
}
$('save').onclick = () => {
  try {
    validate(draft)
    download('session.json', JSON.stringify(draft, null, 2) + '\n', 'application/json')
  } catch (e) {
    invalid(e)
  }
}
$('import').onclick = () => $('file').click()
$('file').onchange = async () => {
  const f = $('file').files[0],
    v = version
  $('file').value = ''
  if (!f) return
  try {
    if (f.size > 65536) throw Error('64 KiB')
    const next = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(await f.arrayBuffer()))
    if (v !== version || !$('dialog').open) return
    validate(next)
    draft = next
    showEditor()
    $('dialog').scrollTop = 0
  } catch (e) {
    invalid(e)
  }
}
$('form').onsubmit = (e) => {
  e.preventDefault()
  try {
    const next = solve(draft)
    x = draft
    result = next
    index = result.selected
    active = 0
    $('dialog').close()
    view()
    $('choose').scrollIntoView({ block: 'center' })
  } catch (err) {
    invalid(err)
  }
}
view()
