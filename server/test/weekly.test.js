import test from 'node:test'
import assert from 'node:assert/strict'
import {fetchWeekly} from '../../dist/api/_lib/weekly.mjs'

// 00:03 on New Year's Day in Beijing, still the previous day in UTC.
const now=Date.parse('2025-12-31T16:03:00Z')
const archive='https://raw.githubusercontent.com/justjavac/weibo-trending-hot-search/master/raw/'
const wiki='https://wikimedia.org/api/rest_v1/metrics/pageviews/top/zh.wikipedia.org/all-access/'
const trend=(title,rank=5)=>({
  title,url:'/weibo?q='+encodeURIComponent('#'+title+'#')+'&t=31&band_rank='+rank+'&Refer=top',
})
const oneDay=(rows)=>fetchWeekly({now,fetcher:async url=>
  url===archive+'2026-01-01.json' ? Response.json(rows) : new Response(null,{status:404})})

test('weekly topics use only the seven Beijing calendar dates and contain no visitor parameters',async()=>{
  const calls=[]
  let concurrent=0, peak=0
  const results=await fetchWeekly({
    now,query:'private-query',diary:'private-text',userId:'private-id',
    fetcher:async(url,init)=>{
      calls.push([url,init])
      peak=Math.max(peak,++concurrent)
      await new Promise(resolve=>setTimeout(resolve,url.endsWith('01.json') ? 15 : 1))
      concurrent--
      if (url.endsWith('01.json')) return Response.json([
        trend('公园里的樱花',30),trend('公园里的 樱花',35),trend('冬至',1),
      ])
      if (url.endsWith('31.json')) return Response.json([trend('公园里的樱花',6)])
      if (url.endsWith('30.json')) return new Response('{bad json')
      if (url.endsWith('29.json')) throw Error('offline')
      return new Response(null,{status:404})
    },
  })
  assert.equal(peak,3)
  assert.equal(results.start,'2025-12-26')
  assert.equal(results.end,'2026-01-01')
  assert.equal(results.updatedAt,now)
  assert.equal(results.days,2)
  assert.equal(results.source,'微博热搜归档')
  assert.deepEqual(calls.map(([url])=>url),[
    '2026-01-01','2025-12-31','2025-12-30','2025-12-29','2025-12-28','2025-12-27','2025-12-26',
  ].map(day=>archive+day+'.json'))
  for (const [,init] of calls) {
    assert.equal(init.credentials,'omit')
    assert.equal(init.redirect,'error')
    assert.equal(init.referrerPolicy,'no-referrer')
    assert.equal(init.body,undefined)
    assert.deepEqual(Object.keys(init.headers).sort(),['Accept','User-Agent'])
    assert.match(init.headers['User-Agent'],/github\.com\/wangkaiming823\/echo-diary/)
  }
  assert.doesNotMatch(JSON.stringify([calls,results]),/private-/)
  assert.deepEqual(results.items.map(item=>item.title),['公园里的樱花','冬至'])
  const [first]=results.items
  assert.equal(first.hitDays,2)
  assert.equal(first.peakRank,6)
  assert.equal(first.date,'2026-01-01')
  assert.equal(first.category,'自然')
  assert.equal(first.source,results.source)
  assert.match(first.sourceUrl,/github\.com\/justjavac\/weibo-trending-hot-search\/blob\/master\/archives\/2026-01-01.md$/)
  assert.equal(first.url,'https://s.weibo.com/weibo?q='+encodeURIComponent('#公园里的樱花#'))
  assert.match(first.prompt,/？$/)
})

test('archive entries must be ranked, organic, on topic, safe to display and linked by matching query only',async()=>{
  const sample=trend('冬至')
  const rows=[
    ...['演唱会现场发生暴力事件','公园里有人自残','小狗坠楼','立春有地震','露营遭强奸','成人片首映',
      '滑雪事故','跑步者走失','海边有人轻生','演唱会粉丝打架','AI裸照','AI生成色情图片','明星演唱会绯闻',
      '明星演唱会偷拍','AI泄露身份证','小猫主人电话13800138000','明星聊天记录有演唱会门票',
      '咖啡店诈骗','博物馆盗窃','总统参加音乐会','军队在海边','反对政府的足球运动员','震惊博物馆',
      '恶搞乒乓球选手','最丑的樱花','演唱会垃圾','滑雪有多可怕','电影票抽奖','咖啡送优惠券',
      '火锅半价促销','咖啡广 告','早餐吃什么减肥','新歌热搜','樱花\u200b','<script>樱花',
      'javascript:咖啡','无关话题','花开'.repeat(40)].map(title=>trend(title)),
    null,{},trend('电影',51),trend('电影',0),trend('电影','01'),trend('电影',1.2),
    {...sample,url:sample.url+'&ad=1'}, {...sample,url:sample.url+'&q=whatever'},
    {...sample,url:sample.url+'&band_rank=1'}, {...sample,url:'https://example.org'+sample.url},
    {...sample,url:sample.url.replace('top','new_time')}, {...sample,url:sample.url.replace('t=31','t=30')},
    {...sample,title:'演唱会'}, {...sample,url:sample.url+'&redirect=https://example.org'},
  ]
  const result=await oneDay(rows)
  assert.deepEqual(result.items.map(item=>item.title),['冬至'])
  assert.equal(result.items[0].url,'https://s.weibo.com/weibo?q='+encodeURIComponent('#冬至#'))
  assert.doesNotMatch(JSON.stringify(result),/example\.org|redirect|<script>/)
})

test('bounded selection mixes topics, prioritizes rank and stays deterministic',async()=>{
  const topics=['早餐','宠物','假期去','老朋友','饺子','初雪','花开','日落','候鸟','歌单','音乐会','动画片','书展',
    '画展','冰球','游泳','足球','机器人','望远镜看太阳系','科技馆']
  const rows=topics.flatMap(topic=>Array.from({length:10},(_,i)=>trend(topic+(i+1),10-i)))
  const result=await oneDay(rows)
  const again=await oneDay([...rows].reverse())
  assert.deepEqual(result.items,again.items)
  assert.ok(result.items.length>=5 && result.items.length<=30)
  assert.equal(new Set(result.items.slice(0,5).map(item=>item.category)).size,5)
  assert.equal(new Set(result.items.map(item=>item.title)).size,result.items.length)
  assert.ok(result.items.slice(0,5).every(item=>item.peakRank===1 && item.hitDays===1))
})

test('if no daily topics survive, fallback uses only completed UTC reports, never mixes sources',async()=>{
  const calls=[]
  const results=await fetchWeekly({now,fetcher:async(url)=>{
    calls.push(url)
    if (url.startsWith(archive)) return Response.json([trend('演唱会广告')])
    const [year,month,day]=url.slice(wiki.length).split('/')
    const report={project:'zh.wikipedia',access:'all-access',year,month,day,articles:[
      {article:'人工智能',views:700,rank:9},
      {article:'电影_宣传片',views:10000,rank:1},
      {article:'电影_宣传片',views:2,rank:4},
      {article:'../月亮/电影',views:1,rank:7},
      {article:'自杀电影',views:11,rank:6},
      {article:'电视剧',views:1,rank:1001},
      {article:'樱花',views:0,rank:5},
    ]}
    if (day==='29') report.project='en.wikipedia'
    if (day==='28') report.day='31'
    if (day==='27') report.access='desktop'
    return Response.json({items:[report]})
  }})
  assert.deepEqual(calls.slice(7),['30','29','28','27','26'].map(day=>wiki+'2025/12/'+day))
  assert.equal(results.days,2)
  assert.equal(results.source,'中文维基百科热门阅读')
  assert.deepEqual(results.items.map(item=>item.title),['电影 宣传片','人工智能'])
  for (const item of results.items) {
    assert.equal(item.date,'2025-12-30')
    assert.equal(item.hitDays,2)
    assert.equal(item.sourceUrl,wiki+'2025/12/30')
    assert.equal(new URL(item.url).origin,'https://zh.wikipedia.org')
  }
})

test('discard oversized, malformed and unavailable sources instead of serving fabricated data',async()=>{
  let count=0
  const result=await fetchWeekly({now,fetcher:async()=>{
    if (++count===1) return new Response(JSON.stringify([trend('冬至')])+' '.repeat(512*1024))
    if (count===2) return Response.json([trend('樱花')],{headers:{'Content-Length':'999999'}})
    if (count===3) return Response.json([trend('音乐会')],{status:429})
    if (count===4) return new Response('not json')
    return new Response(null,{status:503})
  }})
  assert.equal(count,12)
  assert.deepEqual(result.items,[])
  assert.equal(result.source,'')
  assert.equal(result.sourceUrl,'')
  assert.equal(result.days,0)
})

test('a stalled upstream cannot hang the feed even if it ignores cancellation',{timeout:1000},async()=>{
  const signals=[]
  const result=await fetchWeekly({now,timeoutMs:60,fetcher:(_,init)=>{
    signals.push(init.signal)
    return new Promise(()=>{})
  }})
  assert.deepEqual(result.items,[])
  assert.ok(signals.length>0)
  assert.ok(signals.every(s=>s.aborted))
})
