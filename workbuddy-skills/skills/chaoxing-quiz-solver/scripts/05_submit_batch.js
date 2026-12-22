// ego-browser < scripts/05_submit_batch.js
// 读取 WORKDIR 下 quizzes_parsed.json / answers.json / quizmeta_*.json / courses.json，
// 对尚未提交（submit_state.json 里无 score）的测验逐个：打开 api/work → 按答案点选 li →
// 点 a.btnSubmit → 弹窗 #popok 确认 → 等跳转 selectWorkQuestionYiPiYue → 解析 "This time X score"。
//
// 环境变量：
//   CX_WORKDIR   默认 /tmp/cx_work
//   CX_BATCH     本次最多提交几个（默认 20；单个 heredoc 建议 15~20，避免超过 5 分钟超时）
//   CX_COURSES   只处理指定课程，如 "music,party"（默认全部）
//
// answers.json 结构： { "<course>": { "<bar>": ["B","C","A","BC"] } }  字母 = 页面选项显示字母
//   （解析出的 quizzes_parsed.json 里每个 option 的 letter 字段；多选为多个字母连写，如 "ABD"）
// 每提交完一个就写盘 submit_state.json，可断点续跑。
const fs = await import('node:fs')
await taskSpaces.useOrCreate(2)

const WD = process.env.CX_WORKDIR || '/tmp/cx_work'
const BATCH = parseInt(process.env.CX_BATCH || '20', 10)
const onlyCourses = (process.env.CX_COURSES || '').split(',').filter(Boolean)

const courses = JSON.parse(fs.readFileSync(WD + '/courses.json', 'utf8'))
const parsed = JSON.parse(fs.readFileSync(WD + '/quizzes_parsed.json', 'utf8'))
const answers = JSON.parse(fs.readFileSync(WD + '/answers.json', 'utf8'))
let state = {}
try { state = JSON.parse(fs.readFileSync(WD + '/submit_state.json', 'utf8')) } catch (e) {}

const keys = Object.keys(courses).filter(k => !onlyCourses.length || onlyCourses.includes(k))
const order = []
for (const key of keys) {
  const meta = JSON.parse(fs.readFileSync(WD + '/quizmeta_' + key + '.json', 'utf8')).filter(x => x.workid)
  for (const m of meta) order.push({ key, m })
}
const todo = order.filter(({ key, m }) => state[key + '_' + m.bar] == null || state[key + '_' + m.bar].score == null)
const batch = todo.slice(0, BATCH)
console.log('todo: ' + todo.length + ' batch: ' + batch.length + (batch.length ? ' first=' + batch[0].key + batch[0].m.bar : ''))
const t0 = Date.now()

for (const { key, m } of batch) {
  const c = courses[key]
  const pq = parsed.find(x => x.course === key && x.bar === m.bar)
  if (!pq) { console.log('ERR no parsed quiz ' + key + ' ' + m.bar); continue }
  const bars = answers[key] && answers[key][m.bar]
  if (!bars || bars.length !== pq.questions.length) { console.log('ERR answer missing/length ' + key + ' ' + m.bar); continue }
  const cpi = new URL(c.url).searchParams.get('cpi') || ''
  const url = `https://mooc1.chaoxing.com/mooc-ans/api/work?api=1&workId=${m.workid}&jobid=work-${m.workid}&originJobId=work-${m.workid}&needRedirect=true&skipHeader=true&knowledgeid=${m.id}&ktoken=${m.ktoken}&cpi=${cpi}&ut=s&clazzId=${c.clazzid}&type=&enc=${m.enc}&utenc=undefined&mooc2=1&courseid=${c.courseid}`
  try {
    await page.goto(url, { timeout: 30000, settle: 1200 })
    await page.waitForFunction(`document.querySelectorAll('.TiMu').length > 0`, { timeout: 12000 })
    const plan = pq.questions.map((qq, i) => ({
      qid: qq.qid,
      datas: bars[i].split('').map(L => (qq.options.find(o => o.letter === L) || {}).data)
    }))
    // 按每个选项的 data 属性找对应 li 并 click()（多选：显示字母与 data 顺序不一致，必须按 data 定位）
    await page.evaluate(`(() => { const plan = ${JSON.stringify(plan)}; for (const p of plan) { for (const d of p.datas) { const li = [...document.querySelectorAll('li[qid="' + p.qid + '"]')].find(l => { const s = l.querySelector('.num_option, .num_option_dx'); return s && s.getAttribute('data') === d }); if (li) li.click() } } })()`)
    await page.evaluate(`document.querySelector('a.btnSubmit').click()`)
    await page.waitForTimeout(900)
    const pop = await page.evaluate(`(() => { const e = document.querySelector('#popok'); return e && e.offsetParent !== null })()`)
    if (!pop) throw new Error('no confirm popup')
    await page.evaluate(`document.querySelector('#popok').click()`)
    let txt = '', sub = false
    for (let i = 0; i < 50; i++) {
      await page.waitForTimeout(500)
      try { const u = await page.url(); if (u.includes('selectWorkQuestionYiPiYue')) sub = true } catch (e) {}
      if (sub) {
        try { txt = await page.evaluate(`(document.body && document.body.innerText) ? document.body.innerText.replace(/\\s+/g,' ') : ''`) } catch (e) { txt = '' }
        if (txt.length > 80) break
      }
    }
    if (!sub) throw new Error('not redirected: ' + (await page.url()).slice(0, 90))
    const sm = txt.match(/This time\s*([\d.]+)\s*score/i)
    state[key + '_' + m.bar] = { score: sm ? parseFloat(sm[1]) : null, quizName: m.name }
    console.log('OK ' + key + ' ' + m.bar + ' score=' + (sm ? sm[1] : 'null') + ' (' + Math.round((Date.now() - t0) / 1000) + 's)')
  } catch (e) {
    state[key + '_' + m.bar] = { error: String(e.message || e).slice(0, 180) }
    console.log('ERR ' + key + ' ' + m.bar + ' :: ' + String(e.message || e).slice(0, 130))
  }
  fs.writeFileSync(WD + '/submit_state.json', JSON.stringify(state, null, 1))
}
console.log('batch done in ' + Math.round((Date.now() - t0) / 1000) + 's')