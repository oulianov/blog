// Draws the figures of docs/periods_day.markdown, as SVG, in
// public/assets/periods-day/. Run: node scripts/periods-day-figures.ts
//
// The encoder below is a copy of periods.day's (src/lib/cycle.ts in
// github.com/oulianov/periods.day), reduced to what the figures need.

import { mkdir, writeFile } from 'node:fs/promises'

const out = new URL('../public/assets/periods-day/', import.meta.url)

// ---------------------------------------------------------------- encoder

const DAY = 86_400_000
const EPOCH = Date.UTC(2000, 0, 1)
const dayNumber = (date: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - EPOCH) / DAY)
const dateOf = (day: number) => new Date(EPOCH + day * DAY).toISOString().slice(0, 10)

function varint(bytes: number[], value: number) {
  let remaining = value
  do {
    const chunk = remaining % 128
    remaining = Math.floor(remaining / 128)
    bytes.push(chunk | (remaining > 0 ? 0x80 : 0))
  } while (remaining > 0)
}

const zigzag = (n: number) => (n >= 0 ? n * 2 : -n * 2 - 1)

function runsOf(days: number[]) {
  const runs: Array<{ start: number; length: number }> = []
  for (const day of days) {
    const last = runs.at(-1)
    if (last && day === last.start + last.length) last.length += 1
    else runs.push({ start: day, length: 1 })
  }
  return runs
}

/** The bytes of a link with no goal and automatic settings. */
function encode(dates: string[]) {
  const days = [...new Set(dates)].sort().map(dayNumber)
  const gaps = [1]
  varint(gaps, zigzag(days[0]))
  days.slice(1).forEach((day, i) => varint(gaps, day - days[i]))
  const runs = runsOf(days)
  const runBytes = [2]
  varint(runBytes, zigzag(runs[0].start))
  varint(runBytes, runs[0].length)
  runs.slice(1).forEach((run, i) => {
    const previous = runs[i]
    varint(runBytes, run.start - (previous.start + previous.length - 1))
    varint(runBytes, run.length)
  })
  return [3, 0, 0, 0, 0, ...(runBytes.length < gaps.length ? runBytes : gaps)]
}

const base64url = (bytes: number[]) =>
  Buffer.from(bytes).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')

// ---------------------------------------------------------------- drawing

const C = {
  bg: '#27262b',
  text: '#e6e1e8',
  muted: '#a9a4ab',
  axis: '#5c5a61',
  empty: '#3a393f',
  pink: '#ea4f9b',
  green: '#9ccb3b',
  orange: '#fbb02a',
  blue: '#1d9ad9',
}
const FONT = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
const MONO = 'ui-monospace, SF Mono, Menlo, Consolas, monospace'
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const fmt = (n: number) => n.toLocaleString('en-US')

function svg(width: number, height: number, title: string, desc: string, body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="t d">
<title id="t">${esc(title)}</title>
<desc id="d">${esc(desc)}</desc>
<rect width="${width}" height="${height}" fill="${C.bg}"/>
<g font-family="${FONT}" font-size="13">
${body}
</g>
</svg>
`
}

const text = (x: number, y: number, s: string, attrs = '') =>
  `<text x="${x}" y="${y}"${attrs.includes('fill=') ? '' : ` fill="${C.text}"`} ${attrs}>${esc(s)}</text>`

// ------------------------------------------- figure 1: the steps, on an example

function pipeline() {
  // Three periods: October 5th to 9th, November 2nd to 6th, and December
  // 1st to 4th, 2026.
  const first = dayNumber('2026-10-05')
  const offsets = [0, 1, 2, 3, 4, 28, 29, 30, 31, 32, 57, 58, 59, 60]
  const span = offsets.at(-1)! + 1
  const dates = offsets.map((i) => dateOf(first + i))
  const bytes = encode(dates)
  const link = base64url(bytes)
  const hex = (b: number) => `0x${b.toString(16).padStart(2, '0')}`
  const short = (day: number) => new Date(EPOCH + day * DAY).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

  const W = 640
  const left = 24
  const right = W - 24
  const cell = (right - left) / span
  const cellX = (i: number) => left + i * cell
  const parts: string[] = []

  // The calendar: dates above each period, a colored mark below each part
  // that is stored.
  const runs = runsOf(offsets)
  parts.push(text(left, 24, 'Three periods on your calendar', `font-weight="600"`))
  parts.push(text(right, 24, `${span} days`, `fill="${C.muted}" text-anchor="end"`))
  const calY = 60
  for (let i = 0; i < span; i++) {
    const on = offsets.includes(i)
    parts.push(`<rect x="${(cellX(i) + 0.75).toFixed(1)}" y="${calY - 6}" width="${(cell - 1.5).toFixed(1)}" height="24" rx="2" fill="${on ? C.pink : C.empty}"/>`)
  }
  for (const run of runs) {
    parts.push(text(cellX(run.start), calY - 12, short(first + run.start), `fill="${C.muted}" font-size="11"`))
  }

  // What is stored: the first start, then for each period its length, and
  // the gap to the next one. Each points at its part of the calendar.
  type Column = { from: number; to: number; title: string; value: string; note: string; bytes: number[]; stored: string; color: string }
  const columns: Column[] = []
  let at = 9 // bytes 6 to 8 hold the start
  columns.push({ from: 0, to: 0.15, title: 'Starts', value: short(first), note: `day ${fmt(first)}`, bytes: bytes.slice(6, 9), stored: `${fmt(first)} × 2`, color: C.blue })
  runs.forEach((run, i) => {
    if (i > 0) {
      const gap = run.start - (runs[i - 1].start + runs[i - 1].length - 1)
      columns.push({ from: runs[i - 1].start + runs[i - 1].length, to: run.start, title: 'Then', value: `${gap} days`, note: 'the gap', bytes: [bytes[at++]], stored: `${gap}`, color: C.orange })
    }
    columns.push({ from: run.start, to: run.start + run.length, title: 'Lasts', value: `${run.length} days`, note: 'a run', bytes: [bytes[at++]], stored: `${run.length}`, color: C.pink })
  })

  const boxY = 138
  const gapBetween = 8
  const boxW = (right - left - gapBetween * (columns.length - 1)) / columns.length
  columns.forEach((c, i) => {
    const bx = left + i * (boxW + gapBetween)
    const cx = bx + boxW / 2
    const x1 = cellX(c.from)
    const x2 = Math.max(cellX(c.to), x1 + 2)
    const mid = (x1 + x2) / 2
    parts.push(`<rect x="${x1.toFixed(1)}" y="${calY + 20}" width="${(x2 - x1).toFixed(1)}" height="3" fill="${c.color}"/>`)
    parts.push(`<path d="M${mid.toFixed(1)} ${calY + 23} C${mid.toFixed(1)} ${boxY - 20}, ${cx.toFixed(1)} ${calY + 50}, ${cx.toFixed(1)} ${boxY}" fill="none" stroke="${c.color}" stroke-width="1.5"/>`)
    parts.push(`<rect x="${bx.toFixed(1)}" y="${boxY}" width="${boxW.toFixed(1)}" height="58" rx="6" fill="none" stroke="${c.color}" stroke-width="1.5"/>`)
    parts.push(text(cx, boxY + 17, c.title, `fill="${C.muted}" font-size="11" text-anchor="middle"`))
    parts.push(text(cx, boxY + 35, c.value, `fill="${c.color}" font-weight="600" text-anchor="middle"`))
    parts.push(text(cx, boxY + 50, c.note, `fill="${C.muted}" font-size="11" text-anchor="middle"`))
    // Its bytes, right below.
    const by = boxY + 82
    const bw = 38
    const total = c.bytes.length * bw + (c.bytes.length - 1) * 3
    parts.push(`<line x1="${cx.toFixed(1)}" y1="${boxY + 58}" x2="${cx.toFixed(1)}" y2="${by}" stroke="${c.color}" stroke-width="1.5"/>`)
    c.bytes.forEach((b, j) => {
      const x = cx - total / 2 + j * (bw + 3)
      parts.push(`<rect x="${x.toFixed(1)}" y="${by}" width="${bw}" height="24" rx="4" fill="${C.empty}"/>`)
      parts.push(`<text x="${(x + bw / 2).toFixed(1)}" y="${by + 16.5}" fill="${c.color}" font-family="${MONO}" font-size="11" text-anchor="middle">${hex(b)}</text>`)
    })
    parts.push(text(cx, by + 40, c.bytes.length === 1 ? '1 byte' : `${c.bytes.length} bytes`, `fill="${C.muted}" font-size="11" text-anchor="middle"`))
  })

  // The whole link: version and settings first, then the days.
  const allY = 336
  parts.push(text(left, allY - 16, 'The whole link', `font-weight="600"`))
  parts.push(text(right, allY - 16, `${bytes.length} bytes`, `fill="${C.muted}" text-anchor="end"`))
  const pitch = (right - left + 4) / bytes.length
  const bw = pitch - 4
  let index = 6
  const colors: string[] = Array(6).fill(C.muted)
  for (const c of columns) for (const _ of c.bytes) colors[index++] = c.color
  bytes.forEach((b, i) => {
    const x = left + i * pitch
    parts.push(`<rect x="${x.toFixed(1)}" y="${allY}" width="${bw.toFixed(1)}" height="24" rx="4" fill="${C.empty}"/>`)
    parts.push(`<text x="${(x + bw / 2).toFixed(1)}" y="${allY + 16.5}" fill="${colors[i]}" font-family="${MONO}" font-size="11" text-anchor="middle">${hex(b)}</text>`)
  })
  // What each group of bytes is: one or two short lines under a bracket.
  const brace = (from: number, to: number, lines: string[]) => {
    const x1 = left + from * pitch
    const x2 = left + to * pitch - 4
    parts.push(`<path d="M${x1.toFixed(1)} ${allY + 30} v4 H${x2.toFixed(1)} v-4" fill="none" stroke="${C.muted}" stroke-width="1"/>`)
    lines.forEach((line, i) => parts.push(text((x1 + x2) / 2, allY + 48 + i * 14, line, `fill="${C.muted}" font-size="11" text-anchor="middle"`)))
  }
  brace(0, 1, ['version'])
  brace(1, 5, ['goal and 3 settings', '0 = automatic'])
  brace(5, 6, ['format', '2 = runs'])
  brace(6, bytes.length, ['the numbers above'])
  parts.push(text(left, allY + 96, 'In Base64url:', `fill="${C.muted}"`))
  parts.push(`<text x="${left + 92}" y="${allY + 96}" fill="${C.text}" font-family="${MONO}" font-size="15">#cycle=<tspan fill="${C.pink}" font-weight="600">${link}</tspan></text>`)
  parts.push(text(right, allY + 96, `${link.length} characters`, `fill="${C.muted}" text-anchor="end"`))

  return svg(
    W,
    allY + 114,
    'How periods.day stores three periods in a link',
    `Three periods: October 5th to 9th, November 2nd to 6th and December 1st to 4th, 2026. periods.day stores their shape: the first one starts on October 5th, 2026 (3 bytes) and lasts 5 days, the next one comes 24 days later and lasts 5 days, the last one 25 days later and lasts 4 days (1 byte each). With 6 bytes of version and settings first, that's ${bytes.length} bytes, and ${link.length} characters of link: #cycle=${link}.`,
    parts.join('\n'),
  )
}

// ------------------------------------------- figure 2: link length, by duration

function history(months: number) {
  // A realistic history: cycles of 26 to 31 days, periods of 4 to 6 days,
  // from a fixed seed so the figure is the same every time.
  let seed = 7
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const start = dayNumber('2021-01-04')
  const end = start + Math.round(months * 30.44)
  const dates: string[] = []
  let day = start
  while (day < end) {
    const length = 4 + Math.floor(random() * 3)
    for (let i = 0; i < length && day + i < end; i++) dates.push(dateOf(day + i))
    day += 26 + Math.floor(random() * 6)
  }
  return dates
}

function comparison() {
  const durations: Array<[number, string]> = [
    [1, '1 month'],
    [3, '3 months'],
    [6, '6 months'],
    [12, '1 year'],
    [24, '2 years'],
    [60, '5 years'],
    [120, '10 years'],
  ]
  const rows = durations.map(([months, label]) => {
    const dates = history(months)
    const json = JSON.stringify(dates)
    return {
      months,
      label,
      json: encodeURIComponent(json).length,
      base64: Buffer.from(json).toString('base64url').length,
      ours: base64url(encode(dates)).length,
    }
  })
  const series = [
    { key: 'json', label: 'JSON list of dates, in a URL', color: C.orange },
    { key: 'base64', label: 'The same JSON, in Base64', color: C.blue },
    { key: 'ours', label: 'periods.day', color: C.pink },
  ] as const

  const W = 640
  const H = 380
  const plot = { x: 78, y: 76, w: 546, h: 250 }
  const step = 2000
  const maxY = Math.ceil(Math.max(...rows.map((r) => r.json)) / step) * step
  const py = (v: number) => plot.y + plot.h - (v / maxY) * plot.h
  const groupW = plot.w / rows.length
  const barW = 21
  const barGap = 2
  const parts: string[] = []

  // Legend.
  let lx = plot.x
  for (const s of series) {
    parts.push(`<rect x="${lx}" y="19" width="12" height="12" rx="2" fill="${s.color}"/>`)
    parts.push(text(lx + 18, 30, s.label))
    lx += s.label.length * 7 + 44
  }

  // Grid.
  for (let v = 0; v <= maxY; v += step) {
    parts.push(`<line x1="${plot.x}" y1="${py(v)}" x2="${plot.x + plot.w}" y2="${py(v)}" stroke="${v === 0 ? C.axis : '#35343a'}" stroke-width="1"/>`)
    parts.push(text(plot.x - 8, py(v) + 4.5, fmt(v), `fill="${C.muted}" text-anchor="end"`))
  }
  parts.push(`<text transform="translate(16,${plot.y + plot.h / 2}) rotate(-90)" fill="${C.muted}" text-anchor="middle">characters in the link</text>`)

  // Bars, each with its value on top. JSON and Base64 are close, so the JSON
  // label moves up when it would sit on the Base64 one.
  rows.forEach((r, g) => {
    const cx = plot.x + groupW * (g + 0.5)
    const x0 = cx - (barW * 3 + barGap * 2) / 2
    const labelY: Record<string, number> = {}
    for (const [i, s] of series.entries()) {
      const top = py(r[s.key])
      parts.push(`<rect x="${(x0 + i * (barW + barGap)).toFixed(1)}" y="${top.toFixed(1)}" width="${barW}" height="${Math.max(plot.y + plot.h - top, 1).toFixed(1)}" fill="${s.color}"/>`)
    }
    for (const [i, s] of [...series.entries()].reverse()) {
      const v = r[s.key]
      const x = x0 + i * (barW + barGap)
      const top = py(v)
      let y = top - 5
      if (s.key === 'json') y = Math.min(y, labelY.base64 - 13)
      labelY[s.key] = y
      parts.push(text(x + barW / 2, y, fmt(v), `fill="${s.color}" font-size="11" font-weight="600" text-anchor="middle" stroke="${C.bg}" stroke-width="3" paint-order="stroke"`))
    }
    parts.push(text(cx, plot.y + plot.h + 20, r.label, `fill="${C.muted}" text-anchor="middle"`))
  })

  const last = rows.at(-1)!
  return {
    svg: svg(
      W,
      H,
      'Link length, from 1 month to 10 years of tracking',
      `Characters needed to store a period history in a link. ${rows.map((r) => `${r.label}: JSON ${fmt(r.json)}, Base64 ${fmt(r.base64)}, periods.day ${fmt(r.ours)}`).join('. ')}.`,
      parts.join('\n'),
    ),
    rows,
    last,
  }
}

await mkdir(out, { recursive: true })
await writeFile(new URL('compression-steps.svg', out), pipeline())
const chart = comparison()
await writeFile(new URL('link-length.svg', out), chart.svg)
for (const r of chart.rows) console.log(r.label, r.json, r.base64, r.ours, (r.json / r.ours).toFixed(1))
