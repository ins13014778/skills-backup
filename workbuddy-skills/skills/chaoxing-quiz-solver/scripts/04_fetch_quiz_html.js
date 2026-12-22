// ego-browser < scripts/04_fetch_quiz_html.js
// 用 Node https + 浏览器 Cookie 抓取所有 api/work 测验页（跟随 302 到 doHomeWorkNew），
// 保存到 WORKDIR/quizzes_raw/{course}_{chapterId}.html
// 注意：不要用 fetch.browser（跨域会失败）。
const fs = await import('node:fs')
const https = await import('node:https')
await taskSpaces.useOrCreate(2)

const WD = process.env.CX_WORKDIR || '/tmp/cx_work'
const ck = await cdp('Network.getAllCookies', {})
const cookieHeader = ck.cookies.filter(c => /chaoxing/.test(c.domain)).map(c => c.name + '=' + c.value).join('; ')

function get(url, depth = 0) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const req = https.request({ hostname: u.hostname, path: u.pathname + u.search, method: 'GET',
      headers: { Cookie: cookieHeader,
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36',
        Referer: 'https://mooc1.chaoxing.com/' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && depth < 5) {
        res.resume()
        const loc = res.headers.location.startsWith('http') ? res.headers.location : 'https://' + u.hostname + res.headers.location
        return resolve(get(loc, depth + 1))
      }
      let data = ''
      res.setEncoding('utf8')
      res.on('data', c => data += c)
      res.on('end', () => resolve(data))
    })
    req.on('error', reject)
    req.setTimeout(25000, () => req.destroy(new Error('timeout')))
    req.end()
  })
}

const courses = JSON.parse(fs.readFileSync(WD + '/courses.json', 'utf8'))
fs.mkdirSync(WD + '/quizzes_raw', { recursive: true })
const todo = []
for (const key of Object.keys(courses)) {
  const c = courses[key]
  const meta = JSON.parse(fs.readFileSync(WD + '/quizmeta_' + key + '.json', 'utf8')).filter(x => x.workid)
  for (const m of meta) todo.push({ key, c, m })
}
console.log('total to fetch: ' + todo.length)
let done = 0
const failed = []
async function worker() {
  while (todo.length) {
    const { key, c, m } = todo.shift()
    const cpi = new URL(c.url).searchParams.get('cpi') || ''
    const url = `https://mooc1.chaoxing.com/mooc-ans/api/work?api=1&workId=${m.workid}&jobid=work-${m.workid}&originJobId=work-${m.workid}&needRedirect=true&skipHeader=true&knowledgeid=${m.id}&ktoken=${m.ktoken}&cpi=${cpi}&ut=s&clazzId=${c.clazzid}&type=&enc=${m.enc}&utenc=undefined&mooc2=1&courseid=${c.courseid}`
    try {
      const html = await get(url)
      fs.writeFileSync(`${WD}/quizzes_raw/${key}_${m.id}.html`, html)
      done++
      if (done % 20 === 0) console.log('fetched ' + done)
    } catch (e) { failed.push(key + '_' + m.bar + ': ' + e.message) }
  }
}
await Promise.all([worker(), worker(), worker(), worker()])
console.log('DONE fetched=' + done + ' failed=' + failed.length)
failed.slice(0, 20).forEach(f => console.log('FAIL', f))