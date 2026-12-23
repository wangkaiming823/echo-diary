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
async function fixture(t, {legacyShell=false}={}) {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    const name = path === '/' ? 'index.html' : path.slice(1)
    if (legacyShell && name === 'sw.js') {
      // Represents an older worker which knows nothing about today's modules.
      res.writeHead(200, {'Content-Type':'application/javascript','Cache-Control':'no-cache'})
      return res.end("self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))")
    }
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
  return {page, context, tab, close, click, button, backup, download,
    upgrade:()=>{ legacyShell=false },
  }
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
  await tab('add')
  const words = '好开心，和小满绕着小河散步，路过一家开到深夜的书店。'
  await page.locator('#mb .compose-words').fill(words)
  await close()
  await page.reload()
  await click('.draft-portal')
  await click('.draft-shelf strong')
  await page.locator('#mb .compose-words:not([readonly])').waitFor()
  assert.equal(await page.locator('#mb .compose-words').inputValue(), words)
  await click('#mb .compose-save')
  await click('.diary-note .book-mark')
  await click('.moment-detail')
  await click('.note-sequel')
  await page.locator('#mb .compose-words').fill('又去了一次书店，买到了那本插画集。')
  await click('.mood-option[aria-label=开心]')
  await click('#mb .compose-save')
  await button('回看当时的日记')
  await page.locator('.book-link').waitFor()
  await close()
  await tab('calendar')
  await click('.rf-range button:first-child')
  await page.locator('.rf-grid button').nth(8).click()
  await button('补写这一天')
  await page.locator('#mb .compose-words').fill('今天跑完五公里，好开心。')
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
  const {page, tab, click, button, backup, download, close} = await fixture(t)
  const bytes = await readFile(new URL('icon-192.png', site))
  await click('#sealToday')
  await page.locator('#mb .compose-words').fill('这封信终于到了。')
  await page.locator('#mb .attachment-input').setInputFiles({name:'云朵.png', mimeType:'image/png', buffer:bytes})
  await click('.mood-option[aria-label=期待]')
  await page.locator('.capsule-delay select').selectOption('test')
  await click('#mb .compose-save')
  await page.locator('#modal').waitFor({state:'hidden'})
  await backup()
  await page.getByText(/1 颗未到期/).waitFor()
  await page.clock.setFixedTime(new Date('2026-12-18T10:01:00+08:00'))
  await page.reload()
  await page.locator('#badge:not([hidden])').waitFor()
  await backup()
  await page.getByText(/1 颗未拆开/).waitFor()
  assert.equal(await page.getByText('下载备份').count(),0)
  await click('#discover')
  await page.locator('.lookup-input').fill('这封信')
  assert.equal(await page.locator('.lookup-result').count(),0)
  await close()
  await tab('echo')
  await click('.rf-notice')
  await page.locator('.rf-dialog textarea').fill('我收到啦。')
  await button('保存回信')
  await page.getByText('回信已保存').waitFor()
  await click('.rf-dialog header button')
  await click('#discover')
  await page.locator('.lookup-input').fill('这封信 收到啦')
  await page.locator('.lookup-kind').selectOption('capsule')
  assert.equal(await page.locator('.lookup-result').count(),1)
  await close()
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
  await page.locator('#mb .compose-words').fill(marker)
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
  await click('#choices button:first-child')
  await click('#continue')
  await click('#chapter .reply-later')
  await page.locator('#tomorrow-answer').fill('看画时，想起了阿陶送我的小花。')
  await click('#source .next')
  assert.match(await page.locator('#tomorrow-note').innerText(), /小花/)
  await click('#rewrite')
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
  await page.locator('#mb .compose-words:not([readonly])').waitFor()
  assert.equal(await page.locator('#mb .compose-words').inputValue(),marker)
})

test('a one-tap mood, inline photo and an optional second sentence stay in one entry', async t => {
  const {page, tab, click, button, close, backup, download} = await fixture(t)
  await page.setViewportSize({width:320,height:640})
  const first=await page.locator('#dailyHeading').innerText()
  await click('#nextOpening')
  assert.notEqual(await page.locator('#dailyHeading').innerText(),first)
  await button('记下开心')
  await button('补写一句')
  const input=page.locator('#oneLine .compose-words')
  const original='今天路过一间开着窗的面包店。'
  const more='刚出炉的牛角包，是小时候的味道。'
  const photo=await readFile(new URL('icon-192.png',site))
  await page.locator('#oneLine .attachment-input').setInputFiles({name:'example.png',mimeType:'image/png',buffer:photo})
  await page.locator('#dailyHeading').filter({hasText:'照片'}).waitFor()
  await input.fill(original)
  await tab('calendar')
  await tab('today')
  await page.locator('.inline-composer.concealed').waitFor()
  assert.equal(await input.inputValue(),'')
  assert.equal(await page.locator('#oneLine img').count(),0)
  await click('#dailyQuestion')
  await page.locator('#oneLine .compose-words:not([readonly])').waitFor()
  assert.equal(await input.inputValue(),original)
  assert.equal(await page.locator('#oneLine img').count(),1)
  assert.equal(await page.locator('#oneLine select').first().inputValue(),'1')
  await click('#oneLine .compose-save')
  await page.locator('.reply-form textarea').fill(more)
  await click('#close')
  await button('继续编辑')
  await click('.reply-add')
  await page.locator('.reply-complete').waitFor()
  assert.equal(await page.locator('.moment-original').textContent(),original+'\n'+more)
  assert.equal(await page.locator('.reply-box').count(),0)
  await click('.moment-print-btn')
  const save=page.locator('.moment-print .rf-actions button:first-child')
  await page.locator('.moment-print .rf-actions button:first-child:enabled').waitFor()
  assert.equal(await page.getByLabel('隐藏原文').isChecked(),true)
  assert.equal(await page.getByLabel('加上照片').isChecked(),false)
  const done=page.waitForEvent('download')
  await save.click()
  const png=await readFile(await (await done).path())
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a')
  assert.equal(png.readUInt32BE(16),1080)
  assert.equal(png.readUInt32BE(20),1440)
  await click('.moment-print header button')
  await click('.moment-stamp')
  await page.locator('.album-entry').waitFor()
  assert.equal(await page.locator('.album-tile').count(),8)
  assert.equal(await page.locator('.album-tile:not(.waiting)').count(),1)
  assert.equal(await page.locator('.album-tile[aria-pressed=true] .postage').getAttribute('data-motif'),'table')
  await click('.album-entry')
  await button('‹ 回到邮票册')
  await close()
  await tab('echo')
  assert.equal(await page.locator('.book-entry').count(),1)
  assert.equal(await page.locator('.book-copy > span').textContent(),more)
  await backup()
  const {records}=JSON.parse(await download())
  assert.equal(records.length,1)
  assert.equal(records[0].content,original+'\n'+more)
  assert.equal(records[0].mood,1)
  assert.deepEqual(Buffer.from(records[0].media[0].data,'base64'),photo)
})

test('a deferred question uses the original stamp and connects the answer across local midnight', async t => {
  const {page,click,button,close} = await fixture(t)
  const write=async line=>{
    await page.locator('#oneLine textarea').fill(line)
    await click('#oneLine .compose-save')
    await page.locator('.moment-letter').waitFor()
  }
  const day=async n=>{
    await page.clock.setFixedTime(new Date('2026-12-'+n+'T09:00:00+08:00'))
    await page.reload()
    await page.locator('#dailyHeading').waitFor()
  }
  await write('下班买到了最后一个烤红薯。')
  const q=await page.locator('.reply-lead > div > p').innerText()
  await click('.reply-later')
  await button('撤销明天的约定')
  await button('明天再问我')
  await close()
  await day(19)
  assert.equal(await page.locator('#dailyHeading').innerText(),q)
  assert.equal(await page.locator('#dailyQuestion .postage').getAttribute('data-motif'),'table')
  await button('回看原文')
  assert.match(await page.locator('#mb').innerText(),/烤红薯/)
  await close()
  await write('像是放学路上闻到的香气。')
  await button('回看前一天的日记')
  await page.locator('.book-link').waitFor()
  await close()
  await write('明天和妈妈一起吃饭。')
  await close()
  await day(20)
  assert.match(await page.locator('#dailyHeading').innerText(),/和妈妈吃饭/)
  await button('跳过')
  await write('约在小云路123号。这件事想保密。')
  assert.equal(await page.locator('.reply-box').count(),0)
  await close()
  await day(21)
  assert.doesNotMatch(await page.locator('body').innerText(),/小云路|123号|保密/)
})

test('rotated home starter stays with a concealed draft and old personal postage is opt-in', async t => {
  const {page,tab,click,close,button}=await fixture(t)
  const note='小猫睡在我的手心里，呼噜呼噜。'
  await click('#nextOpening')
  const question=await page.locator('#dailyHeading').innerText()
  const slot=page.locator('#oneLine textarea')
  const starter=await slot.getAttribute('placeholder')
  await slot.fill(note)
  await tab('echo')
  await tab('today')
  await page.locator('.inline-composer.concealed').waitFor()
  assert.equal(await slot.inputValue(),'')
  await click('#dailyQuestion')
  await page.locator('.inline-composer:not(.concealed)').waitFor()
  assert.equal(await slot.inputValue(),note)
  assert.equal(await slot.getAttribute('placeholder'),starter)
  assert.equal(await page.locator('#dailyHeading').innerText(),question)
  await click('#oneLine .compose-save')
  await page.locator('.moment-letter').waitFor()
  await close()
  await page.clock.setFixedTime(new Date('2026-12-25T12:00:00+08:00'))
  await page.reload()
  await page.locator('#openAlbum').filter({hasText:'一周前'}).waitFor()
  assert.doesNotMatch(await page.locator('body').innerText(),/呼噜/)
  await click('#openAlbum')
  assert.match(await page.locator('.album-excerpt').innerText(),/呼噜/)
  await click('.album-answer')
  await page.locator('#mb textarea').fill('今天它醒着，还是有一点怕我。')
  await click('#mb .compose-save')
  await button('回看当时的日记')
  await page.locator('.book-link').waitFor()
  await close()
  assert.doesNotMatch(await page.locator('#openAlbum').innerText(),/一周前/)
})

test('an old tab hands over offline support without losing text or forcing a refresh',async t=>{
  const {context,page,click,upgrade}=await fixture(t,{legacyShell:true})
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  const other=await context.newPage()
  await other.goto(page.url())
  await other.locator('#oneLine').waitFor()
  const entry='这句写到一半，等一会儿再回来。'
  const input=page.locator('#oneLine textarea')
  await input.fill(entry)
  await page.locator('#oneLine .compose-draft-state').filter({hasText:'已存'}).waitFor()
  await page.evaluate(()=>{window.priorController=navigator.serviceWorker.controller})
  upgrade()
  await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()})
  await page.waitForFunction(()=>window.priorController && navigator.serviceWorker.controller &&
    window.priorController!==navigator.serviceWorker.controller)
  assert.equal(await input.inputValue(),entry)
  await context.setOffline(true)
  await page.reload()
  await page.locator('.inline-composer.concealed').waitFor()
  assert.equal(await input.inputValue(),'')
  await click('#dailyQuestion')
  await page.locator('.inline-composer:not(.concealed)').waitFor()
  assert.equal(await input.inputValue(),entry)
  await click('#oneLine .compose-save')
  await page.locator('.moment-original').waitFor()
  assert.equal(await page.locator('.moment-original').textContent(),entry)
})

// Intercept the complete origin in a brand new context. This never contacts
// the production counter or the topic archive.
test('public shell keeps searches on device and sends only consented stages, with erasure',async t=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_BIN ?
    {executablePath:process.env.CHROME_BIN}:{channel:'chrome'})})
  t.after(()=>browser.close())
  const origin='https://echo-diary-steel.vercel.app'
  const context=await browser.newContext({serviceWorkers:'block',timezoneId:'Asia/Shanghai',viewport:{width:360,height:780}})
  const packets=[],unexpected=[],requests=[]
  const stamp='2026-12-18'
  const headline='冬天里的第一场雪'
  const prompt='这个季节你最喜欢的颜色是什么？'
  await context.route('**/*',async route=>{
    const r=route.request()
    const url=new URL(r.url())
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1)
    const headers=r.headers()
    requests.push(file)
    if (url.origin===origin && !url.search) {
      if (r.method()==='GET' && /^(vendor\/)?[\w-]+\.(js|css|html|png|webmanifest)$/.test(file))
        return route.fulfill({contentType:types[extname(file)],body:await readFile(new URL(file,site))})
      if (!headers.cookie && !headers.authorization && !headers.referer) {
        if (file==='api/diary-pulse' && r.method()==='POST') {
          packets.push(r.postDataJSON())
          return route.fulfill({status:204})
        }
        if (file==='api/week' && r.method()==='GET') return route.fulfill({json:{
          updatedAt:Date.parse(stamp+'T06:00:00Z'),source:'微博热搜归档',sourceUrl:'https://github.com/justjavac/weibo-trending-hot-search',
          items:[{title:headline,prompt,date:stamp,category:'自然',url:'https://s.weibo.com/weibo?q=snow'},
            {title:'外站链接',date:stamp,prompt,category:'自然',url:'https://example.com/'}],
        }})
      }
    }
    unexpected.push(url.pathname)
    return route.abort()
  })
  const page=await context.newPage()
  page.setDefaultTimeout(6000)
  page.on('pageerror',e=>unexpected.push(e.message))
  await page.clock.setFixedTime(new Date(stamp+'T14:01:00+08:00'))
  await page.goto(origin+'/')
  const loc=s=>page.locator(s),click=s=>loc(s).first().click()
  const close=async()=>{await click('#close');await loc('#modal').waitFor({state:'hidden'})}
  const secret='紫色风筝'
  await click('#discover')
  await loc('.lookup-input').fill(secret)
  assert.ok(!requests.some(p=>p.startsWith('api/')))
  await click('.find-tabs button:nth-child(2)')
  await loc('.topic-card').first().waitFor()
  assert.equal(await loc('.topic-card').count(),1)
  await loc('.topic-week input').fill('场雪')
  assert.equal(await loc('.topic-card h3').textContent(),headline)
  await click('.topic-write')
  await loc('#mb .compose-words').waitFor()
  assert.equal(await loc('#mb .compose-words').inputValue(),'')
  assert.ok((await loc('#mb').innerText()).includes(prompt))
  await close()
  assert.equal(packets.length,0)
  assert.equal(requests.filter(p=>p==='api/week').length,1)
  await click('.pulse-invite .pulse-yes')
  await loc('.inline-composer textarea').fill(secret+'在屋顶上。今天买到了烤红薯。')
  await click('.inline-composer .compose-save')
  await loc('.reply-box textarea').fill('是小时候的味道。')
  const done=page.waitForRequest(req=>req.url().endsWith('/api/diary-pulse')&&req.postDataJSON()?.days[0]?.flags===15)
  await click('.reply-add')
  await done
  await loc('.reply-complete').waitFor()
  await close()
  await click('#discover')
  await loc('.lookup-period').selectOption('today')
  await loc('.lookup-input').fill(secret+' 味道')
  await click('.lookup-result')
  await click('.back-to-letter')
  assert.equal(await loc('.lookup-period').inputValue(),'today')
  assert.equal(await loc('.lookup-input').inputValue(),secret+' 味道')
  await close()
  await click('[data-tab=profile]')
  await click('.pulse-control')
  await click('.pulse-erase')
  await loc('#modal').waitFor({state:'hidden'})
  const id=packets[0].id
  assert.match(id,/^[0-9a-f]{32}$/)
  assert.deepEqual(packets.pop(),{id,forget:true})
  assert.equal(packets[0].days[0].flags,1)
  assert.equal(packets.at(-1).days[0].flags,15)
  for (const packet of packets) {
    const flags=packet.days[0].flags
    assert.ok([1,3,7,15].includes(flags))
    assert.deepEqual(packet,{id,days:[{date:stamp,flags}]})
  }
  const keys=await page.evaluate(()=>Object.keys(localStorage).map(k=>k+' '+localStorage[k]).join('\n'))
  assert.ok(!keys.includes(id)&&!keys.includes(secret+' 味道'))
  assert.deepEqual(unexpected,[])
})
