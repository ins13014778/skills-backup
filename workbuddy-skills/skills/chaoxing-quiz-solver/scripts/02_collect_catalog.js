// 在 ego-browser heredoc 中运行:  ego-browser < scripts/02_collect_catalog.js
// 环境变量:
//   CX_WORKDIR       工作目录，默认 /tmp/cx_work
//   CX_COURSE_KEYWORDS  形如 "music:音乐鉴赏,party:习党史,culture:传统文化"，按课程名匹配
//
// 做两件事:
//   1) 打开 https://mooc1.chaoxing.com/visit/interaction（我的课程），收集每门课的
//      stucoursemiddle 链接 → 进入后读取 iframe[src*=studentcourse] 的完整 URL
//      （含 courseid / clazzid / enc2 / stuenc 等），写入 WORKDIR/courses.json
//   2) 依次打开每门课的 studentcourse 页面，解析章节清单（chapter_item 的 id/bar/name/tip/cnt），
//      并记录 Tasks Completed: x/y 进度
const fs = await import('node:fs')
const path = await import('node:path')
await taskSpaces.useOrCreate(2)

const WD = process.env.CX_WORKDIR || '/tmp/cx_work'
fs.mkdirSync(WD, { recursive: true })
const kwSpec = (process.env.CX_COURSE_KEYWORDS || '').split(',').filter(Boolean).map(s => {
  const i = s.indexOf(':')
  return { key: s.slice(0, i).trim(), kw: s.slice(i + 1).trim() }
})

await page.goto('https://mooc1.chaoxing.com/visit/interaction', { timeout: 30000, settle: 2500 })
const links = JSON.parse(await page.evaluate(String.raw`(() => {
  // 同一门课有多个 a[href*=stucoursemiddle]（封面的空文本链接 + 标题链接），按 href 合并并取非空文本
  const map = new Map()
  for (const a of document.querySelectorAll('a[href*="stucoursemiddle"]')) {
    const h = a.href
    const cur = map.get(h) || { href: h, text: '', boxText: '' }
    const t = (a.innerText || '').replace(/\s+/g, ' ').trim() || ((a.querySelector('[title]') || {}).getAttribute ? (a.querySelector('[title]').getAttribute('title') || '') : '')
    if (t && t.length > cur.text.length) cur.text = t.slice(0, 120)
    const box = a.closest('li, .course-info, [class*="course"]')
    if (box && !cur.boxText) cur.boxText = (box.innerText || '').replace(/\s+/g, ' ').slice(0, 160)
    map.set(h, cur)
  }
  return JSON.stringify([...map.values()])
})()`))
console.log('课程入口链接: ' + links.length)
links.forEach(l => console.log('  ' + (l.text || l.boxText) + ' :: ' + l.href))

const out = {}
for (const l of links) {
  const label = (l.text || l.boxText || '')
  let key = null
  for (const s of kwSpec) { if (label.includes(s.kw) || l.boxText.includes(s.kw)) { key = s.key; break } }
  if (!key) continue
  await page.goto(l.href, { timeout: 30000, settle: 2500 })
  const frameUrl = await page.evaluate(String.raw`(() => {
    const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('studentcourse'))
    return f ? f.src : ''
  })()`)
  if (!frameUrl) { console.log('!! 未找到 studentcourse iframe: ' + label); continue }
  const u = new URL(frameUrl)
  out[key] = { url: frameUrl, courseid: u.searchParams.get('courseid'), clazzid: u.searchParams.get('clazzid'), name: label }
  console.log('MATCH ' + key + ' <- ' + label + ' courseid=' + out[key].courseid + ' clazzid=' + out[key].clazzid)
}

// 2) 抓章节清单
for (const [key, c] of Object.entries(out)) {
  await page.goto(c.url, { timeout: 30000, settle: 2500 })
  const data = await page.evaluate(String.raw`(() => {
    const items = []
    document.querySelectorAll('.catalog_level li').forEach(li => {
      const item = li.querySelector('.chapter_item')
      if (!item) return
      items.push({ id: item.id.replace('cur', ''), bar: (item.querySelector('.catalog_sbar')?.textContent || '').trim(),
                   name: (item.getAttribute('title') || '').trim(),
                   tip: (item.querySelector('.bntHoverTips')?.textContent || '').trim(),
                   cnt: item.querySelector('.knowledgeJobCount')?.value })
    })
    const sum = (document.body.innerText.match(/Tasks Completed[^\n]*/i) || [''])[0]
    return JSON.stringify({ sum, items })
  })()`)
  const parsed = JSON.parse(data)
  c.summary = parsed.sum
  c.items = parsed.items
  console.log(key + ' ' + parsed.sum + ' items=' + parsed.items.length + ' unfinished=' + parsed.items.filter(x => /unfinished/i.test(x.tip)).length)
}

fs.writeFileSync(path.join(WD, 'courses.json'), JSON.stringify(out, null, 1))
console.log('saved ' + path.join(WD, 'courses.json'))