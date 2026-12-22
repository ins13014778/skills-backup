// ego-browser < scripts/01_login.js
// 学习通（超星）网页版登录。账号密码从环境变量读取，不要硬编码进文件。
//   export CX_PHONE=手机号  CX_PWD=密码
// 成功后登录态保存在 ego-browser 的 Chromium profile 里，后续 heredoc 直接复用。
const fs = await import('node:fs')
await taskSpaces.useOrCreate(2)

const PHONE = process.env.CX_PHONE
const PWD = process.env.CX_PWD
if (!PHONE || !PWD) { console.log('ERROR: 请先 export CX_PHONE / CX_PWD'); throw new Error('no credentials') }

await page.goto('https://i.chaoxing.com/', { timeout: 30000, settle: 2500 })
console.log('before: ' + (await page.url()) + ' | ' + (await page.title()))

const needLogin = await page.evaluate(`!!document.querySelector('#phone') && !!document.querySelector('#pwd')`)
if (needLogin) {
  await page.locator('#phone').fill(PHONE)
  await page.locator('#pwd').fill(PWD)
  // 协议勾选框（自定义 span.check-input，不是原生 checkbox）
  const hasCheck = await page.evaluate(`!!document.querySelector('span.check-input')`)
  if (hasCheck) await page.locator('span.check-input').click()
  await page.locator('#loginBtn').click()
  await page.waitForTimeout(4000)
}
console.log('after: ' + (await page.url()) + ' | ' + (await page.title()))
const logged = await page.evaluate(`/登录|login/i.test(document.body.innerText) ? document.body.innerText.slice(0,120) : 'ok'`)
console.log('state: ' + logged)

// 保存 cookie 到 WORKDIR（可选，调试用）
try {
  const WD = process.env.CX_WORKDIR || '/tmp/cx_work'
  fs.mkdirSync(WD, { recursive: true })
  const ck = await cdp('Network.getAllCookies', {})
  fs.writeFileSync(WD + '/cookies.json', JSON.stringify(ck.cookies || ck))
  console.log('cookies saved')
} catch (e) { console.log('cookie save skipped: ' + e.message) }