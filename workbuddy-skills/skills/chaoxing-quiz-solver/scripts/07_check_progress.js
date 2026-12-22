// ego-browser < scripts/07_check_progress.js
// 打开每门课的 studentcourse 页面（以及从 courses.json 读到的 url），打印 Tasks Completed 进度；
// 同时汇总 submit_state.json 中的提交统计与低分列表。
const fs = await import('node:fs')
await taskSpaces.useOrCreate(2)
const WD = process.env.CX_WORKDIR || '/tmp/cx_work'
const courses = JSON.parse(fs.readFileSync(WD + '/courses.json', 'utf8'))
for (const [key, c] of Object.entries(courses)) {
  await page.goto(c.url, { timeout: 30000, settle: 2500 })
  const t = await page.evaluate(`(document.body ? document.body.innerText : '').replace(/\\s+/g,' ').slice(0, 120)`)
  console.log(key + ' :: ' + t)
}
try {
  const state = JSON.parse(fs.readFileSync(WD + '/submit_state.json', 'utf8'))
  const by = {}
  for (const [k, v] of Object.entries(state)) {
    const c = k.split('_')[0]
    ;(by[c] = by[c] || []).push(v)
  }
  for (const [c, arr] of Object.entries(by)) {
    const sc = arr.filter(x => x.score != null).map(x => x.score)
    console.log(c + ': submitted=' + sc.length + ' avg=' + (sc.reduce((a, b) => a + b, 0) / (sc.length || 1)).toFixed(1) + ' <100=' + sc.filter(x => x < 100).length)
  }
} catch (e) { console.log('no submit_state.json yet') }