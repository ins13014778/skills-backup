// ego-browser < scripts/06_finish_read_task.js
// 处理"阅读"类任务点（非测验）：进入章节页 → cards iframe → read/indexV2 iframe →
// readv2job/preview iframe → 点 .readInfo（触发 parent.finishJob → GET /mooc-ans/job/readv2）。
// 完成后刷新课程页校验 Tasks Completed 进度。
const fs = await import('node:fs')
await taskSpaces.useOrCreate(2)
const WD = process.env.CX_WORKDIR || '/tmp/cx_work'
const courses = JSON.parse(fs.readFileSync(WD + '/courses.json', 'utf8'))

for (const [key, c] of Object.entries(courses)) {
  const readItems = (c.items || []).filter(x => /unfinished/i.test(x.tip || '') && /阅读/.test(x.name || ''))
  if (!readItems.length) continue
  console.log(key + ' 阅读任务点: ' + readItems.map(x => x.bar + ' ' + x.name).join(', '))
  for (const it of readItems) {
    await page.goto(c.url, { timeout: 30000, settle: 2000 })
    const clicked = await page.evaluate(`(() => { const el = document.querySelector('#cur${it.id}'); if (!el) return false; el.click(); return true })()`)
    if (!clicked) { console.log('  cannot find #cur' + it.id); continue }
    await page.waitForTimeout(4500)
    const res = await page.evaluate(String.raw`(() => {
      try {
        const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/knowledge/cards'))
        if (!f) return 'no cards iframe'
        const d = f.contentDocument
        const rf = [...d.querySelectorAll('iframe')].find(x => (x.src || '').includes('read/indexV2'))
        if (!rf) return 'no read iframe'
        const rd = rf.contentDocument
        const pf = [...rd.querySelectorAll('iframe')].find(x => (x.src || '').includes('readv2job/preview'))
        if (!pf) return 'no preview iframe'
        const pd = pf.contentDocument
        const el = pd.querySelector('.readInfo')
        if (!el) return 'no .readInfo'
        el.click()
        return 'clicked'
      } catch (e) { return 'ERR ' + e.message }
    })()`)
    console.log('  ' + it.bar + ' -> ' + res)
    await page.waitForTimeout(3000)
    // 校验进度
    await page.goto(c.url, { timeout: 30000, settle: 2500 })
    const sum = await page.evaluate(`(document.body.innerText.match(/Tasks Completed[^\\n]*/i)||[''])[0]`)
    console.log('  after: ' + sum)
  }
}