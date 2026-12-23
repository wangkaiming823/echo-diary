// Public sources only. This module takes a clock and a transport, never a
// request object, user identifier, search query, location or diary entry.
const dayMs = 86400000
const agent = 'EchoDiaryTopics/1.0 (https://github.com/wangkaiming823/echo-diary)'
// justjavac/weibo-trending-hot-search (MIT, 2020 迷渡) archives sampled
// hot-search links. The app uses only short topic names and archived ranks.
const repo = 'justjavac/weibo-trending-hot-search'
const weibo = {
  name:'微博热搜归档', home:'https://github.com/' + repo,
  endpoint:date=>'https://raw.githubusercontent.com/' + repo + '/master/raw/' + date + '.json',
  archive:date=>'https://github.com/' + repo + '/blob/master/archives/' + date + '.md',
}
const wiki = {
  name:'中文维基百科热门阅读', home:'https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/reference/page-views.html',
  endpoint:date=>'https://wikimedia.org/api/rest_v1/metrics/pageviews/top/zh.wikipedia.org/all-access/' + date.replaceAll('-', '/'),
}

// Keep a narrow set of ordinary subjects suitable for a personal diary.
// Each prompt is authored here. Neither headlines nor external text are
// interpreted as instructions, interpolated into prompts or used as HTML.
const subjects = [
  ['生活', /饺子|餃子|汤圆|月饼|粽子|年夜饭|团圆饭/, '你家过节时，最让你惦记的是哪道菜？'],
  ['生活', /咖啡|奶茶|早餐|晚餐|夜宵|面包|美食|甜品|甜点|小吃|火锅|冰淇淋|零食|麻辣烫|烤红薯|牛肉面|蛋糕/, '这周有哪一口，让你想再吃一次？'],
  ['生活', /小猫|猫咪|小狗|毛孩子|宠物|萌宠|狗狗|猫猫|柴犬|猫爪|狗爪/, '最近遇见的小动物，有哪个动作逗笑了你？'],
  ['生活', /^(?:春节|春節|元宵节?|端午节?|七夕|中秋节?|国庆节?|元旦|除夕|小年|圣诞节?|平安夜|劳动节|儿童节|母亲节|父亲节|教师节|腊八节?|重阳节?|情人节|妇女节|新年快乐)$/, '想给谁留一句节日里的话？'],
  ['生活', /朋友圈|生日祝福|同学聚会|老朋友|童年回忆|家乡味道|寄语|写给自己|给父母|生活碎片|童年照|老照片/, '这周有哪件事，想单独讲给一个人听？'],
  ['生活', /旅行日记|假期去|自驾游|踏青|出游|露营|风景区|赏景|海岛游|毕业旅行|最美公路|旅行攻略|骑车看风景/, '如果明天多出一天假，你最想去哪儿？'],
  ['自然', /^(?:今日|今天|迎来)?(?:立春|雨水|惊蛰|春分|清明|谷雨|立夏|小满|芒种|夏至|小暑|大暑|立秋|处暑|白露|秋分|寒露|霜降|立冬|小雪|大雪|冬至|小寒|大寒)(?:节气|快乐|日)?$/, '你是从哪一个细节发现季节变了的？'],
  ['自然', /雪乡|雪景|初雪|下雪|飘雪|雪花|冰挂|冰蝴蝶|雾凇|冰雕|雪雕|雪山|看雪|银装素裹/, '冬天里哪一个画面，你最想给朋友看看？'],
  ['自然', /海边|海邊|海浪|晚霞|日落|日出|夕阳|彩虹|云海|流星雨|月全食|日全食|星空(?![联聯]盟)|极光|彗星|满月|超级月亮|霞光/, '如果给这周的天空留一张照片，你会选哪一刻？'],
  ['自然', /赏花|花开|开花|樱花|油菜花|银杏|桂花|梅花|枫叶|向日葵|郁金香|花海|迎春花/, '你走过的路上，哪种颜色或气味最像这个季节？'],
  ['自然', /大熊猫|大熊貓|候鸟|观鸟|白鹭|丹顶鹤|海豚|萤火虫|小动物|雪豹|北极熊|企鹅|松鼠|鲸鱼/, '最近有哪只小动物，让你不由得停下脚步？'],
  ['文娱', /春晚|春節聯歡晚會|春节联欢晚会/, '你还记得哪一年，全家一起等着看同一个节目？'],
  ['文娱', /跨年|新年音乐会/, '今年最想带到明年的一件小事是什么？'],
  ['文娱', /演唱会|演唱會|音乐节|音乐会|巡回演出/, '哪首歌一响，你就能想起曾经一起听歌的人？'],
  ['文娱', /歌单|新歌|主题曲|主題曲|专辑|專輯|新曲|单曲|点歌|钢琴曲|乐队/, '如果给今天配一首歌，你会选哪首？'],
  ['文娱', /电影|電影|动画片|首映|剧集|電視劇|电视剧|大结局|大結局|动画剧集|预告片|纪录片|紀錄片|首播|完结篇/, '最近看过的故事里，有哪个画面一直留在你脑子里？'],
  ['文娱', /美术馆|博物馆|博物館|画展|艺术展|摄影展|非遗|书法|文物展|雕塑展/, '最近见到过什么有趣的东西，想带谁再看一遍？'],
  ['文娱', /读书日|世界图书日|书展|图书馆|新书|诗词|读书笔记|文学奖/, '最近读到哪句话，想抄给以后的自己？'],
  ['运动', /滑雪|滑冰|花样滑冰|冬奥|冰球|单板|短道速滑/, '有没有一项你想和朋友一起试试的冬季运动？'],
  ['运动', /马拉松|骑行|跑步|徒步|登山|散步|爬山|晨跑|夜跑|游泳|攀岩/, '这周动起来的时候，哪一段让你最舒畅？'],
  ['运动', /世界杯|世界盃|冠军赛|篮球|籃球|足球|乒乓|羽毛球|羽球|网球|球赛|網球|奥运|奧運|亚运|全运会|(?:NBA|CBA)(?:总决赛|季后赛|常规赛|全明星)|女排|男排|欧洲杯|超级联赛|田径|金牌(?!手)|锦标赛|中国队|晋级决赛|进决赛|夺冠/i, '你上一次为谁紧张到屏住呼吸，是什么时候？'],
  ['科技', /空间站|太空站|天文望远镜|宇航员|航天员|载人飞船|天文台|行星探测|月球探测|天文摄影|火星车|探月|月球车|太空旅行|太阳系/, '小时候想去的那个地方，现在还想去吗？'],
  ['科技', /人工智能|生成式AI|大模型|智能助手|机器人|機器人|(?:^|[^a-z])(?:AI|GPT)(?:[^a-z]|$)/i, '如果能把一件琐事交给机器，省下来的时间你想怎么过？'],
  ['科技', /深海探测|天眼望远镜|量子计算|超级计算机|科学展|科技馆|科普日|显微镜/, '今天遇到什么，让你又有了小时候的好奇心？'],
]
// Treat a topic match as a candidate only. Keep crime, crises, private
// matters, politics, sensationalism, medical advice and promos out of it.
const exclusions = [
  // Injury and distress
  /[死亡虐暴兇凶杀殺坠墜伤傷血尸屍葬災灾溺丧喪殴毆摔撞劫砍捅泼拐毒]|自[殘残焚]|[輕轻]生|跳[楼樓河桥橋]|割腕|抑郁|霸凌|遗体|爆炸|地震|失踪|遇难|事故|车祸|袭击|失联|绝症/,
  /噩耗|被困|抢救|昏迷|危险|惊吓|打架|逃生|持刀|强制|恐怖|冲突|遇险|急救|骨折|人质|遗书|走失|失控|滑[进入落]|溜进|突发|去世|离世|逝世|劝阻|告别式|救援|洪水|泥石流/,
  /哀悼/,
  // Sexual content and privacy
  /性[犯侵交骚虐暗诱感欲爱恋]|[奸姦淫裸]|[涉扫]黄|色情|成人片|成人向|艳照|诱惑|避孕|怀孕|私处|亲密照|骚扰|一夜情|猥亵|露胸|床戏|未成年|女童|男童|偷拍|私密|聊天记录/,
  /个人信息|隐私|电话|号码|手机号|住址|身份证|微信号|开盒|人肉|泄露|离婚|出轨|分手|绯闻|婚变|前任|恋情|塌房|脱粉|网红|绯聞|牵手|接吻|吻戏|监控|酒店|隐秘|隐瞒|读唇语/,
  /私下|马赛克|\d岁|\d{6}|性暗示|黄赌|婚外|儿子|女儿|伴侣|夫妻|男友|女友|小三|离异|出柜|暴露|家暴|群聊记录/,
  // Criminal and political topics
  /涉嫌|罪|犯法|执法|调查|警察|刑|通报|逮捕|警方|判决|立案|拘|诈骗|赌|毒品|吸毒|盗|处罚|起诉|诉讼|案情|强迫|违规|违法|造假|走私|狱|洗钱|维权|罚款|罚单|欺诈/,
  /政[府治策]|主席|总统|军[事队用]|外交|制裁|战[争场火]|炮弹|导弹|武器|开战|中美|中日|局势|抗议|侵略|国防|台独|政党|选举|官员|习近平|特朗普|普京|领导人|人民[网日]/,
  /新华社|官方回应|辟谣|黑产|违禁|行贿|贪污|骗|造谣|国会|政变|大使馆|主权|问责|政治|法院|官司/,
  // Abuse and sensationalism
  /爆料|被曝|曝|遭|封禁|封杀|封号|禁播|骂|羞辱|嘲|质疑|审判|道歉|致歉|被指|谣|爆雷|爆红|震惊|离谱|竟然|竟是|天塌了|逆天|全网|热议|争议|热搜|内幕|揭秘|惨|恶心|丑/,
  /滚出|滚开|废物|神经病|崩溃|奇葩|智障|傻[子逼]|付费|抵制|怒怼|不满|讨厌|网传|据传|传闻|疑似|分歧|否认|发声|澄清|回应|怒斥|痛批|心碎|擦边|丑闻|尴尬|放屁|屁股|大便/,
  /粪|低俗|不雅|风波|丢脸|冲上|流量|天价|反转|可怕|别再|千万|肛|屎|尿|屁|猥琐|[男女]子|争番|玄学|红毯|烤到几分|炒作|危机|不选|吃瓜|吐槽|翻车|翻脸|被迫|被毕业|疯/,
  /气哭|破防|明星私|锐评|警惕|打脸|不要脸|垃圾|脑残|歧视|被扒|惊呆|震撼|看完|真相|没想到|竟|惊现|沉迷|造神|愤怒|缺席|耻辱|滚蛋|撒谎|恶评|恶意|恶搞|破口大骂|不雅词/,
  /辱骂|打人|骗子|训斥|人渣|没素质|低能|弱智|小丑|羞耻|喷子|贬低|性别对立|骚扰/,
  // Medical and body claims
  /医[院生学]|癌|疾病|患者|健康|过敏|病|手术|治疗|诊断|确诊|甲亢|睡眠|药|养生|科普辟谣|减肥|减重|瘦|胖|身材|体重|热量|酒驾|安全隐患|高压|疫情|感染|避雷|千万别|提醒/,
  /专家|建议|秘诀|预防|好处|习惯|禁忌|摄入|变美|整形|食用|保健|保养|好物|效果|功效|成瘾|戒瘾|猝|生育|焦虑|心理|痛苦/,
  // Commerce and promotion
  /广告|代言|推广|加群|领券|领取|旗舰店|新品|官宣|专享|试用|抢先|购物|爆款|充值|登录|抵扣|转发|转赞|预定|开卖|赞助商|黄牛|代购|夺宝|团购|必买|必看|折起|预约|合作伙伴/i,
  /必备|大盘|跌破|涨停|薪资|裁员|代写|赞助|促销|带货|打折|优惠|抽奖|送礼|免费|福利|折扣|抢票|下单|秒杀|电商|新款|限时|预售|开售|销售|销售额|营收|收入|入账|上市/i,
  /股[票市价]|投资|理财|贷款|涨价|降价|成本|价格|售价|补贴|省钱|赚钱|好价|直播间|下架|关停|同款|[万亿]元|年入|票房|销量|品牌|直播带|[0-9]折|[0-9]元|优惠券/i,
  /免费领|联名|加盟|入手|全新|测评|购买|首发|抢购|上架|开抢|免单|超级粉丝|售罄|返现|填问卷|VIP|https?|www|javascript|telegram|wechat/i,
  /[\d]万|[\d]亿|折扣码|置顶|抽送|返利|刷单|全网首|积分兑换|优惠价|开箱|旗舰|产品发布|团购券|代拍|代言人|品牌大使|买一送|包邮|好礼/i,
]

function classify(title) {
  if (typeof title!=='string' || title.length>62 || /[\p{Cc}\p{Cf}]/u.test(title)) return
  const clean=title.normalize('NFKC').trim().replace(/ +/g,' ')
  if (!/^[\p{Script=Han}a-zA-Z0-9 ().·，。!?、-]{2,34}$/u.test(clean) || !/\p{Script=Han}/u.test(clean)) return
  const compact=clean.replace(/[\p{P}\s]+/gu,'')
  const index=subjects.findIndex(([,rule])=>rule.test(clean))
  if (index<0 || exclusions.some(rule=>rule.test(compact))) return
  const [category,,prompt]=subjects[index]
  return {title:clean,category,prompt,topic:index}
}

function archiveRecord(row) {
  if (typeof row?.url!=='string' || row.url.length>900 || !row.url.startsWith('/weibo?') ||
      typeof row.title!=='string' || row.title.length>62) return
  // Never follow or forward untrusted archive URLs. Accept only a matching
  // topic from an organic ranked slot. Drop tracking and promotional fields.
  const params=new URLSearchParams(row.url.slice(7))
  const query=params.get('q')
  const rank=params.get('band_rank')
  if (!query || params.get('Refer')!=='top' || params.get('t')!=='31' ||
      params.getAll('q').length!==1 || params.getAll('band_rank').length!==1 ||
      params.has('is_ad') || params.has('ad') ||
      !/^(?:[1-9]|[1-4][0-9]|50)$/.test(rank) ||
      (query!==row.title && query!=='#'+row.title+'#')) return
  const detail=classify(row.title)
  if (detail) return {...detail,url:'https://s.weibo.com/weibo?q='+encodeURIComponent(query),rank:Number(rank)}
}

function pageRecord(row) {
  if (!Number.isInteger(row?.rank) || row.rank<1 || row.rank>1000 ||
      !Number.isSafeInteger(row.views) || row.views<=0 || typeof row.article!=='string' || row.article.length>62) return
  const detail=classify(row.article.replaceAll('_',' '))
  if (detail) return {...detail,url:'https://zh.wikipedia.org/zh-hans/'+encodeURIComponent(row.article),rank:row.rank}
}

function dailyEntries(data,date,source) {
  if (source===weibo) {
    if (Array.isArray(data)) return data.slice(0,1200).map(archiveRecord).filter(Boolean)
  } else {
    const entry=data?.items?.[0]
    if (entry?.project==='zh.wikipedia' && entry.access==='all-access' &&
        [entry.year,entry.month,entry.day].join('-')===date && Array.isArray(entry.articles))
      return entry.articles.slice(0,1000).map(pageRecord).filter(Boolean)
  }
}

async function readJson(response) {
  const limit=512*1024
  if (!response.body) return
  if (!response.ok || Number(response.headers.get('content-length'))>limit) {
    await response.body.cancel()
    return
  }
  const reader=response.body.getReader()
  let total=0
  const decoder=new TextDecoder()
  let text=''
  try {
    while (true) {
      const {value,done}=await reader.read()
      if (done) break
      total+=value.byteLength
      if (total>limit) { await reader.cancel(); return }
      text+=decoder.decode(value,{stream:true})
    }
    return JSON.parse(text+decoder.decode())
  } finally { reader.releaseLock() }
}

async function fetchDay(source,date,fetcher,budget) {
  const controller=new AbortController()
  let timer
  const timeout=new Promise(resolve=>{
    timer=setTimeout(()=>{ controller.abort();resolve() },budget)
  })
  try {
    return await Promise.race([timeout,(async()=>{
      const response=await fetcher(source.endpoint(date),{
        credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal,
        headers:{'User-Agent':agent, Accept:'application/json, text/plain'},
      })
      return dailyEntries(await readJson(response),date,source)
    })()])
  } catch { return undefined }
  finally { clearTimeout(timer) }
}

async function collect(source,dates,fetcher,deadline) {
  const batches=[]
  let cursor=0
  async function drain() {
    while (cursor<dates.length) {
      const remaining=deadline-Date.now()
      if (remaining<=0) return
      const date=dates[cursor++]
      const rows=await fetchDay(source,date,fetcher,Math.min(remaining,1750))
      if (rows?.length) batches.push({date,rows})
    }
  }
  // Keep concurrent upstream requests bounded, including on partial outages.
  await Promise.all(Array.from({length:source===weibo ? 3 : 2},drain))
  return batches.sort((a,b)=>b.date.localeCompare(a.date))
}

function select(batches,dates,source) {
  const groups=new Map()
  for (const {date,rows} of batches) {
    for (const {title,category,prompt,topic,url,rank} of rows) {
      const key=title.toLowerCase().replace(/[\p{P}\s]+/gu,'')
      if (!groups.has(key)) groups.set(key,{
        title,category,prompt,topic,url,date,peakRank:rank,source:source.name,
        sourceUrl:source===weibo ? source.archive(date) : source.endpoint(date),seen:new Set(),
      })
      const item=groups.get(key)
      item.seen.add(date)
      item.peakRank=Math.min(item.peakRank,rank)
    }
  }
  // A daily archive retains a sampled position, not an official peak or
  // week-long ranking. Favor recurrence, freshness and high archived ranks.
  const scored=[...groups.values()].map(({seen,...item})=>{
    const score=14*(seen.size-1) - dates.indexOf(item.date)*2 - Math.log2(item.peakRank)*1.5
    return {...item,hitDays:seen.size,score}
  }).sort((a,b)=>b.score-a.score || a.title.localeCompare(b.title,'zh-CN'))
  const picks=[]
  const categories=new Map(), topics=new Map()
  for (let round=1;round<=6;round++) {
    for (const candidate of scored) {
      const {category,topic,score,...item}=candidate
      if ((categories.get(category)||0)>=round || picks.some(p=>p.title===item.title)) continue
      if ((topics.get(topic)||0)>=Math.ceil(round/3)) continue
      picks.push({...item,category})
      categories.set(category,(categories.get(category)||0)+1)
      topics.set(topic,(topics.get(topic)||0)+1)
      if (picks.length===30) return picks
    }
  }
  return picks
}

export async function fetchWeekly({now=Date.now(),fetcher=fetch,timeoutMs=5200}={}) {
  const time=+now
  if (!Number.isFinite(time)) throw Error('Invalid weekly clock')
  const timeout=Number.isFinite(timeoutMs) ? Math.max(0,Math.min(8000,timeoutMs)) : 5200
  const start=Date.now()
  const dates=Array.from({length:7},(_,i)=>new Date(time+8*3600000-i*dayMs).toISOString().slice(0,10))
  let source=weibo
  let batches=await collect(source,dates,fetcher,start+Math.floor(timeout*.72))
  if (!batches.length) {
    source=wiki
    // Pageview reports follow UTC. Only request completed dates within the
    // displayed window. The two sources never compete in the same ranking.
    const utc=new Date(time).toISOString().slice(0,10)
    batches=await collect(source,dates.filter(date=>date<utc),fetcher,start+timeout)
  }
  return {
    start:dates.at(-1),end:dates[0],updatedAt:time,days:batches.length,
    source:batches.length ? source.name : '',sourceUrl:batches.length ? source.home : '',
    items:select(batches,dates,source),
  }
}
