// Test-only scene driver. Never include this file in a distribution build.
// Run on a fresh simulator or an ephemeral browser context. No live data is needed.
;(() => {
  const scene = Number(window.__ECHO_SCENE ??
    new URLSearchParams(location.hash.slice(1)).get('scene') ??
    document.currentScript?.dataset.scene)
  const select = selector => document.querySelector(selector)
  const delay = ms => new Promise(resolve => setTimeout(resolve,ms))
  const prefix = 'store-shot-v1-'
  const marker = 'echo-store-shot-v1'
  const account = '我的日记'

  function signal(status,error) {
    const message = error ? String(error.message || error) : ''
    window.__ECHO_ERROR = message
    window.__ECHO_SHOT = status
    document.title = status
    console.log('ECHO_SHOT '+scene+' '+status)
    window.dispatchEvent(new CustomEvent('echo-shot',{detail:{status,scene,message}}))
  }
  if (!Number.isInteger(scene) || scene < 1 || scene > 5 || !select('meta[name="echo-offline"]')) {
    signal('ERROR','Expected a local test shell and scene 1–5')
    return
  }

  // The five views share a simulated Sunday. Preserve elapsed time for app timers.
  const Clock = Date
  const base = new Clock(2026,4,31,17,48,0).getTime()
  const started = performance.now()
  window.Date = class extends Clock {
    constructor(...args) { super(...(args.length ? args : [Date.now()])) }
    static now() { return base + Math.floor(performance.now()-started) }
  }

  const entries = [
    [1,10,35,0,'没有闹钟的早晨。煮了一壶茶，听完了整张唱片。'],
    [2,15,17,1,'春天最后一篮草莓。小满边洗边吃，留给蛋糕的只有六颗。'],
    [3,19,26,2,'借到了一把木吉他。小满说，先学会四个和弦，就能唱好多歌。'],
    [5,17,46,0,'沿着旧铁路散步。铁轨旁长满白色的小雏菊，也没见谁来浇水。'],
    [6,21,14,5,'把闹钟调晚了半小时。今天最盼着的事，就是躺进刚晒好的被子。'],
    [7,18,21,1,'等到第一颗小番茄转红。摘下来跟爸爸一人一半，酸得同时皱起了眉。'],
    [8,12,37,4,'第一次带着吉他去排练。一直记不住进拍，幸好大家愿意再来一次。'],
    [9,19,41,0,'听了一场雨。玻璃窗上有两滴水跑得特别快，我跟它们下了个注。'],
    [10,20,34,1,'陪妈妈看老相册。原来她二十岁的时候，也爱把头发剪得那么短。'],
    [12,17,21,2,'公园的栀子要开了。路过时看见一树绿色的小尖角。'],
    [13,21,17,3,'搬走的邻居。楼道里那盆薄荷被带走了，开门时还下意识看了一眼。'],
    [14,18,40,0,'剪了几枝薄荷。给阿姨留了一杯插在门口，我的那杯放在书桌上。'],
    [15,15,42,4,'报名了周末的小舞台。按下确认的时候手有点抖，小满发来三个掌声。'],
    [16,11,14,1,'纸袋里的蝴蝶酥。老板多塞了一块，说路上趁热吃。'],
    [17,19,58,5,'把没洗的杯子留给明天。晚上只想窝在沙发上，陪猫看窗外的飞虫。'],
    [18,12,46,0,'绕了条远路。坐在湖边吃便当，发现柳树的影子比上周长了。'],
    [20,19,9,1,'楼下的橘猫跟了我一路。走到门口才知道，它认得我袋子上的鱼。'],
    [21,17,25,3,'散场时有点舍不得。看完电影一直坐到片尾的字幕都走光了。'],
    [22,21,6,2,'收到一叠旧唱片。小满在每一张的背面都写了推荐的理由。'],
    [23,10,26,1,'早市买到一大把栀子花。没有花瓶，找了个果酱罐也挺好看。'],
    [24,20,36,0,'收拾书架。翻出一张小时候画的小船，歪歪扭扭的，还是很喜欢。'],
    [25,18,53,2,'排练室里的约定。周末演出结束，要跟小满去吃一大碗冰。'],
    [26,22,13,5,'弹到手指发酸。最后一遍终于没有按错，合上了琴盒。'],
    [27,15,56,1,'赶上一趟空荡荡的公交车。坐到最后一排，像小时候春游那样。'],
    [28,19,19,0,'晚风吹进厨房。妈妈教我做的番茄鸡蛋面，这次居然一点也没剩。'],
    [29,21,36,4,'第一次上台唱歌。后天就要演出了，我最怕一紧张就忘词。小满说她会坐在第一排。'],
    [30,17,28,2,'排练结束了。下班高峰的地铁上，琴盒像个打瞌睡的朋友靠在我肩上。'],
    [31,9,18,0,'今天的第一束光。拉开窗帘，阳光刚好停在吉他的弦上。'],
    [31,13,28,2,'藏在琴盒里的纸条。小满画了只举着加油牌的猫。'],
    [31,16,42,1,'第一排的笑脸。唱到第二段真的忘词了。小满朝我做了个口型，我笑着唱完了整首歌。'],
  ]
  const letters = [
    [2,1,1,'小满教你烤的蛋糕，现在自己也会做了吗？要记得放足草莓呀。'],
    [5,0,8,'走过的那条旧铁路还在吗？如果你又去了一次，看看雏菊还在不在。'],
    [9,3,23,'下次拆信的时候，希望你已经不再为那场雨难过。'],
    [12,2,11,'今天的栀子还裹着绿衣服。想知道现在，花开了吗？'],
    [14,1,5,'剪下的那几枝薄荷，应该已经长根了吧？记得把它们种进小花盆。'],
    [16,5,15,'这个月你睡得还好吗？能早点休息就好。'],
    [18,3,2,'今天看到窗子里的灯，就想起小时候。读信的时候，给妈妈打个电话吧。'],
    [21,4,30,'还会为了上台的事紧张吗？我想把此刻的勇气放在这儿，等你来取。'],
    [25,1,7,'和小满说好的那碗冰，最好带着两把勺子去吃。'],
    [29,0,3,'写给演出后的自己。只要站上去了，就已经很棒了。'],
  ]

  async function waitFor(test,description) {
    const end = performance.now() + 12000
    while(performance.now() < end) {
      const found = test()
      if(found)return found
      await delay(40)
    }
    throw Error('Timed out waiting for ' + description)
  }
  const find = selector => waitFor(()=>select(selector),selector)
  const click = async selector => (await find(selector)).click()
  async function seed() {
    const [{DiaryStore},{localEnrichment}] = await Promise.all([
      import(new URL('./storage.js',document.baseURI).href),
      import(new URL('./enrichment.js',document.baseURI).href)
    ])
    const diary = new DiaryStore(account,false)
    const planned = [
      ...entries.map(([day,h,m,mood,content]) => ({
        id:prefix+'note-'+day+'-'+h,time:+new Date(2026,4,day,h,m),mood,content,
        media:[],openAt:0,seen:false,...localEnrichment(content),
      })),
      ...letters.map(([day,mood,delay,content]) => ({
        id:prefix+'letter-'+day,time:+new Date(2026,4,day,13,21),mood,content,
        media:[],openAt:+new Date(2026,4,31+delay,9,30),seen:false,...localEnrichment(content),
      })),
    ]
    const expected = new Map(planned.map(row=>[row.id,row]))
    const existing = await diary.list()
    if ((existing.length && localStorage.getItem(marker) !== 'synthetic') ||
        existing.some(row=>!expected.has(row.id)||row.content!==expected.get(row.id).content)) {
      throw Error('Use an empty, disposable simulator or browser profile')
    }
    if (scene===1) return
    localStorage.setItem(marker,'synthetic')
    const saved=new Set(existing.map(row=>row.id))
    for(const row of planned) if(!saved.has(row.id))await diary.save(row)
    // Same relationship as the app's “写后续” action.
    localStorage.setItem('echo-origin/device/'+account+'/'+prefix+'note-31-16',prefix+'note-29-21')
    document.dispatchEvent(new Event('visibilitychange'))
  }

  async function render() {
    await waitFor(()=>{
      const consent=select('#mobilePrivacy [data-privacy-start]')
      if(consent && consent.getClientRects().length && !consent.disabled)consent.click()
      return select('#oneLine textarea') && !select('#mobilePrivacy[open]') && !document.hidden
    },'local test account')
    if(localStorage.getItem('echo-account') && localStorage.getItem('echo-account')!==account)
      throw Error('Use a new simulator or browser profile')
    await seed()
    if(scene===1) {
      await waitFor(()=>select('#moodStrip button')?.getClientRects().length,'visible mood strip')
      for(let i=0;i<11 && !select('#dailyHeading').textContent.includes('偷偷笑');i++) {
        const swap=select('#nextOpening')
        if(swap.hidden)break
        swap.click()
      }
      if(select('#oneLine textarea').value)
        throw Error('Expected a fresh, empty diary editor')
    } else {
      await click('[data-tab=echo]')
      await waitFor(()=>select('.book-entry .book-copy')?.textContent.includes('第一排的笑脸'),'fixture feed')
      if(scene===2) {
        const mark = await find('.book-entry .book-mark')
        if(mark.getAttribute('aria-pressed')!=='true')mark.click()
      }
      if(scene===3) {
        await click('[data-mode=calendar]')
        await find('.rf-grid [data-day="2026-05-31"] .rf-day-count')
        if(innerHeight>=850)await click('.rf-weekreport summary')
      }
      if(scene===4) {
        await click('[data-mode=capsules]')
        await waitFor(()=>document.querySelectorAll('.rf-capsule[data-state=sealed]').length===letters.length,'sealed capsule field')
      }
      if(scene===5) {
        await click('[data-tab=today]')
        await click('#todayBuddy')
        await click('.memory-review')
        const sheet=await find('.life-sheet')
        if(!sheet.textContent.includes('第一次上台唱歌')||!sheet.textContent.includes('第一排的笑脸'))
          throw Error('Expected both entries in the performance story')
      }
    }
    await document.fonts.ready
    if (select('#mobilePrivacy[open]'))throw Error('Incomplete local first-run flow')
    await delay(450)
    await waitFor(()=>!select('#toast:not([hidden])'),'transient notice to disappear')
    if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  }
  render().then(()=>signal('READY'),error=>signal('ERROR',error))
})()
