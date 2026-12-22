// ego-browser < scripts/03_fetch_work_meta.js
// 遍历每门课"未完成"的章节，抓取 knowledge/cards 页面，从 mArg 的 attachments 中
// 找到 type=work 的条目，提取 workid / enc / ktoken 等测验元数据 → WORKDIR/quizmeta_{key}.json
// 需要已在浏览器中登录学习通。环境变量 CX_WORKDIR 可改工作目录（默认 /tmp/cx_work）。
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
      res.on('end', () => resolve({ status: res.statusCode, body: data, url }))
    })
    req.on('error', reject)
    req.setTimeout(25000, () => req.destroy(new Error('timeout')))
    req.end()
  })
}

const courses = JSON.parse(fs.readFileSync(WD + '/courses.json', 'utf8'))

async function processCourse(key) {
  const c = courses[key]
  const cpi = new URL(c.url).searchParams.get('cpi') || ''
  const targets = c.items.filter(x => /unfinished/i.test(x.tip || ''))
  const meta = []
  async function one(ch) {
    for (let num = 0; num <= 5; num++) {
      const url = `https://mooc1.chaoxing.com/mooc-ans/knowledge/cards?clazzid=${c.clazzid}&courseid=${c.courseid}&knowledgeid=${ch.id}&num=${num}&ut=s&cpi=${cpi}&v=2025-0424-1038-3&mooc2=1&isMicroCourse=false&editorPreview=0`
      try {
        const r = await get(url)
        const m = r.body.match(/mArg\s*=\s*(\{[\s\S]*?\});/)
        if (!m) continue
        const j = JSON.parse(m[1])
        const ws = (j.attachments || []).filter(a => (a.property && a.property.module) === 'work')
        if (ws.length) {
          const w = ws[0]
          meta.push({ id: ch.id, bar: ch.bar, name: ch.name, num, workid: w.property.workid,
                      enc: w.enc, ktoken: j.defaults.ktoken, worktype: w.property.worktype, wtitle: w.property.title })
          return
        }
        const mods = (j.attachments || []).map(a => a.property ? a.property.module : '?').join(',')
        if (num >= 2 && mods && !mods.includes('work')) { meta.push({ id: ch.id, bar: ch.bar, name: ch.name, num: -1, error: 'modules: ' + mods }); return }
      } catch (e) { /* try next num */ }
    }
    meta.push({ id: ch.id, bar: ch.bar, name: ch.name, num: -1, error: 'no work module found' })
  }
  const queue = [...targets]
  const workers = Array.from({ length: 5 }, async () => { while (queue.length) { await one(queue.shift()) } })
  await Promise.all(workers)
  meta.sort((a, b) => a.bar.localeCompare(b.bar, undefined, { numeric: true }))
  fs.writeFileSync(WD + '/quizmeta_' + key + '.json', JSON.stringify(meta, null, 1))
  console.log(key, 'done:', meta.length, 'found:', meta.filter(x => x.workid).length, 'missing:', meta.filter(x => !x.workid).length)
  meta.filter(x => !x.workid).forEach(x => console.log('  MISSING', x.bar, x.name, x.error || ''))
}

for (const key of Object.keys(courses)) await processCourse(key)