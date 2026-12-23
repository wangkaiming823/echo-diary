import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import test from 'node:test'
import { chromium } from 'playwright-core'

const site = new URL('../dist/', import.meta.url)
const types = {
  '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json',
}

// Isolated static site, no backend, persistent browser profile or external API.
async function fixture(t) {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    const name = path === '/' ? 'index.html' : path.slice(1)
    if (/^(vendor\/)?[\w-]+\.(js|css|html|png|webmanifest)$/.test(name)) {
      const file = await readFile(new URL(name, site)).catch(() => null)
      if (file) {
        res.writeHead(200, {'Content-Type': types[extname(name)]})
        return res.end(file)
      }
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/'
  const executablePath = process.env.CHROME_BIN
  const browser = await chromium.launch({
    headless: true, ...(executablePath ? {executablePath} : {channel:'chrome'}),
  })
  t.after(() => browser.close())
  const context = await browser.newContext({
    locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: {width:375, height:800},
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => {
    if (r.method() !== 'GET' || (/^https?:/.test(r.url()) && !r.url().startsWith(url))) errors.push(r.url())
  })
  t.after(() => assert.deepEqual(errors, []))
  page.setDefaultTimeout(6000)
  await page.clock.setFixedTime(new Date('2026-12-18T10:00:00+08:00'))
  await page.goto(url)
  await page.locator('#readWeek').waitFor()
  const click = selector => page.locator(selector).click()
  const button = name => page.getByRole('button', {name, exact:true}).click()
  const tab = id => click('[data-tab=' + id + ']')
  const close = async () => {
    await click('#close')
    await page.locator('#modal').waitFor({state:'hidden'})
  }
  const backup = async () => {
    await tab('profile')
    await page.getByText('备份与恢复', {exact:true}).click()
    await button('准备备份')
  }
  const download = async () => {
    const file = page.waitForEvent('download')
    await button('下载备份')
    return readFile(await (await file).path())
  }
  return {page, context, tab, close, click, button, backup, download}
}

test('unfinished writing, a sequel and its bookmark survive reload and account migration', async t => {
  const {page, context, tab, close, click, button, backup, download} = await fixture(t)
  assert.equal(await page.locator('#badge').isHidden(), true)
  await tab('echo')
  await button('先看看示例日记')
  await page.locator('.book-entry').first().waitFor()
  await button('回到我的日记')
  assert.equal(await page.locator('.book-entry').count(), 0)
  await tab('today')
  await click('#dailyQuestion')
  const words = '好开心，和小满绕着小河散步，路过一家开到深夜的书店。'
  await page.locator('.compose-words').fill(words)
  await close()
  await page.reload()
  await click('.draft-portal')
  await click('.draft-shelf strong')
  await page.locator('.compose-words:not([readonly])').waitFor()
  assert.equal(await page.locator('.compose-words').inputValue(), words)
  await click('.compose-save')
  await click('.diary-note .book-mark')
  await click('.note-sequel')
  await page.locator('.compose-words').fill('又去了一次书店，买到了那本插画集。')
  await click('.mood-option[aria-label=开心]')
  await click('.compose-save')
  await button('回看当时的日记')
  await page.locator('.book-link').waitFor()
  await close()
  await tab('calendar')
  await click('.rf-range button:first-child')
  await page.locator('.rf-grid button').nth(8).click()
  await button('补写这一天')
  await page.locator('.compose-words').fill('今天跑完五公里，好开心。')
  await button('保存补记')
  await page.locator('.diary-note').waitFor()
  await close()
  await backup()
  assert.doesNotMatch(await page.locator('body').innerText(), /提现|会员|Plus|广告|订阅/)
  const bytes = await download()
  const data = JSON.parse(bytes)
  assert.equal(data.records.length, 3)
  assert.equal(data.links.length, 1)
  assert.equal(data.records.filter(r => r.favorite).length, 1)
  await page.getByText('账号', {exact:true}).click()
  await button('切换本机账号')
  await page.locator('#mb input').fill('另一本日记')
  await click('#mb form button')
  await page.locator('#modal').waitFor({state:'hidden'})
  await tab('profile')
  await page.getByText('备份与恢复', {exact:true}).click()
  for (const count of [3,0]) {
    await page.locator('.profile-page input[accept*=".json"]').setInputFiles({
      name:'回声备份.json', mimeType:'application/json', buffer:bytes,
    })
    await button('确认恢复')
    await page.getByText('已恢复 ' + count + ' 条记录').waitFor()
  }
  await click('.personal-counts button:last-child')
  await click('.book-open')
  await click('.book-link')
  await button('回看当时的日记')
  await close()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.reload()
  await tab('echo')
  await page.locator('.book-entry').first().waitFor()
  assert.equal(await page.locator('.book-entry').count(), 3)
})

test('a due but unread capsule is private until opened, including its image', async t => {
  const {page, tab, click, button, backup, download} = await fixture(t)
  const bytes = await readFile(new URL('icon-192.png', site))
  await click('#sealToday')
  await page.locator('.compose-words').fill('这封信终于到了。')
  await page.locator('.attachment-input').setInputFiles({name:'云朵.png', mimeType:'image/png', buffer:bytes})
  await click('.mood-option[aria-label=期待]')
  await page.locator('.capsule-delay select').selectOption('test')
  await click('.compose-save')
  await page.locator('#modal').waitFor({state:'hidden'})
  await backup()
  await page.getByText(/1 颗未到期/).waitFor()
  await page.clock.setFixedTime(new Date('2026-12-18T10:01:00+08:00'))
  await page.reload()
  await page.locator('#badge:not([hidden])').waitFor()
  await backup()
  await page.getByText(/1 颗未拆开/).waitFor()
  assert.equal(await page.getByText('下载备份').count(),0)
  await tab('echo')
  await click('.rf-notice')
  await page.locator('.rf-dialog textarea').fill('我收到啦。')
  await button('保存回信')
  await page.getByText('回信已保存').waitFor()
  await click('.rf-dialog header button')
  await backup()
  const {records} = JSON.parse(await download())
  assert.equal(records.length,1)
  assert.equal(records[0].response,'我收到啦。')
  assert.deepEqual(Buffer.from(records[0].media[0].data,'base64'), bytes)
})

test('the 15-day walkthrough never uses personal storage, even after a real draft', async t => {
  const {page, tab, close, click} = await fixture(t)
  const marker = '本机未写完的原文'
  await tab('add')
  await page.locator('.compose-words').fill(marker)
  await close()
  await page.locator('.draft-portal').waitFor()
  await page.addInitScript(() => {
    if (!location.pathname.endsWith('/try.html')) return
    for (const key of ['indexedDB', 'localStorage', 'sessionStorage']) {
      Object.defineProperty(window, key, {get() { throw Error('Unexpected personal storage access ' + key) }})
    }
  })
  await page.goto(new URL('try.html', page.url()).href)
  await page.locator('#feelings button').first().waitFor()
  assert.match(await page.locator('#question').innerText(), /阿陶/)
  assert.ok(!(await page.locator('body').innerText()).includes(marker))
  await click('#choices button:nth-child(2)')
  assert.equal(await page.locator('#feelings [aria-pressed=true]').innerText(),'难过')
  await page.locator('#answer').fill('试写 <b>平静</b> 的一天。')
  await click('#continue')
  assert.equal(await page.locator('#chapter b').count(),0)
  assert.match(await page.locator('#chapter').innerText(), /试写 <b>平静/)
  await click('#next-view')
  assert.equal(await page.locator('.dates button').count(),15)
  await click('#next-view')
  await click('.lt-tabs button:nth-child(2)')
  await page.locator('.lt-sources button').first().click()
  await page.locator('#source p').waitFor()
  await click('#page button')
  await page.reload()
  await page.locator('#choices button').first().waitFor()
  assert.doesNotMatch(await page.locator('#answer').inputValue(), /<b>平静/)
  await click('.brand a')
  await page.locator('.draft-portal').waitFor()
  await tab('add')
  await page.locator('.compose-words:not([readonly])').waitFor()
  assert.equal(await page.locator('.compose-words').inputValue(),marker)
})
