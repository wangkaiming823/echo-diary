import { mergeRecordPatch, normalizeMetadata, sameEnrichmentSource } from './enrichment.js'

export const moods = ['平静', '开心', '期待', '难过', '紧张', '疲惫']
export const openRecord = (row) =>
  row.locked === undefined
    ? !row.openAt || Date.now() >= row.openAt
    : !row.locked

export const inJournal = (row) => openRecord(row) && (!row.openAt || Boolean(row.seen))

export function dueCapsules(rows, isOpen = openRecord) {
  return rows.filter(row => row.openAt && !row.seen && isOpen(row))
    .sort((a, b) => a.openAt - b.openAt || a.time - b.time)
}

export async function api(path, method = 'GET', body, signal) {
  const response = await fetch('/api/' + path, {
    method,
    cache: 'no-store',
    credentials: 'same-origin',
    signal,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('同步服务暂不可用')
  const data = await response.json()
  if (!response.ok)
    throw Object.assign(Error(data.error || '请求失败，请稍后重试'), {
      status: response.status,
    })
  return data
}

let connection
function openDb() {
  if (!connection)
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('echo-diary', 1)
      request.onupgradeneeded = () =>
        request.result.createObjectStore('records', { keyPath: 'id' })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  return connection
}
async function transaction(mode, run) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('records', mode)
    const request = run(tx.objectStore('records'))
    tx.oncomplete = () => resolve(request?.result)
    tx.onabort = tx.onerror = () => reject(tx.error || Error('本机存储失败'))
  })
}
// Some system pickers omit the MIME type. Only infer a common media format
// for a missing/generic value. Never reinterpret an explicit non-media type.
const mediaByExtension = new Map(Object.entries({
  jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', gif:'image/gif',
  webp:'image/webp', heic:'image/heic', heif:'image/heif', avif:'image/avif',
  m4a:'audio/mp4', mp3:'audio/mpeg', aac:'audio/aac', wav:'audio/wav',
  ogg:'audio/ogg', opus:'audio/opus', flac:'audio/flac', amr:'audio/amr',
  mp4:'video/mp4', mov:'video/quicktime', webm:'video/webm', m4v:'video/mp4',
}))
export function mediaType(type, name) {
  if (typeof type !== 'string') return ''
  if (/^(image|audio|video)\/[\w.+-]+(?:;[^\r\n]*)?$/i.test(type)) return type.toLowerCase()
  if (type && type !== 'application/octet-stream') return ''
  const ext = typeof name === 'string' && /\.([a-z0-9]+)$/i.exec(name)
  return ext ? mediaByExtension.get(ext[1].toLowerCase()) || '' : ''
}

// Older local backups could contain unnamed binary data. Preserve those
// bytes as inert blobs. Neither the preview nor the journal renders them.
function archiveType(item) {
  return mediaType(item.type, item.name) ||
    (item.type === 'application/octet-stream' ? item.type : '')
}

export function blobData(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
function unpack(row) {
  return {
    ...row,
    reply: row.response ?? row.reply ?? '',
    media: (row.media || []).map((item) => {
      if (typeof item.data !== 'string') return item
      const bytes = Uint8Array.from(atob(item.data), (c) => c.charCodeAt(0))
      return {
        type: item.type,
        name: item.name,
        blob: new Blob([bytes], { type: item.type }),
      }
    }),
  }
}
async function pack(row) {
  const media = await Promise.all(
    (row.media || []).map(async (item) => {
      if (!item.blob) return item
      return {
        type: item.type,
        name: item.name || '',
        data: await blobData(item.blob),
      }
    }),
  )
  return { ...row, response: row.reply ?? row.response ?? '', media }
}
function checkedLocalRow(row) {
  const metadata = normalizeMetadata(row.content ?? '', row.fields, row.themes)
  if (!metadata) throw Error('日记整理字段格式无效')
  return { ...row, ...metadata }
}
// Fictional guest entries, oldest to newest.
const guestEntries = [
  [0, '窗台的薄荷', '剪下两片薄荷放进水杯，整张书桌都有清凉的味道。', '薄荷冒出第三对叶子了吗？'],
  [1, '早餐摊记住了我', '老板没等我开口就问，今天也是少辣吗。我笑了一路。', '记得把这份熟悉传给别人。'],
  [4, '发言前的十分钟', '轮到我介绍方案时手心发热，好在第一句话练过好多遍。', '下一次上台前，回来看看今天。'],
  [2, '窗边的位置', '在图书馆借到想读很久的散文集，借书单夹在第一页。', '读完以后，哪一页最想折角？'],
  [5, '早一点关灯', '回到家只煮了一碗面。决定把没洗的杯子留给明早。', '希望那天的你睡够了。'],
  [3, '一场没赴成的约', '朋友临时取消野餐，冰箱里的葡萄已经洗好了。', '下次见面，把葡萄一起带上。'],
  [1, '重逢的老歌', '公交车上听到中学时喜欢的歌，居然还记得副歌。', '给过去那个戴耳机的人点首歌。'],
  [0, '雨落在遮阳棚上', '伞忘在公司了，索性在屋檐下听完一整场小雨。', '你还记得那阵不着急的雨声吗？'],
  [2, '第一次做面包', '揉面比想象中费劲，看着面团慢慢长大倒很开心。', '下一炉想加什么馅？'],
  [4, '按下发送', '邮件在草稿箱里躺了半天，检查过附件以后终于发出去了。', '后来收到回信了吗？'],
  [1, '猫给我让了半张椅子', '楼下的橘猫把尾巴收了收，我们分着晒了十分钟太阳。', '给那位不说话的邻居留个座。'],
  [5, '末班车靠窗', '夜班车晃得人犯困，玻璃上映着一排橙色路灯。', '下次忙完也给自己留一顿热饭。'],
  [0, '收拾抽屉', '把散落的票根夹进本子，意外拼出几次忘记的小旅行。', '别丢掉那张字迹模糊的车票。'],
  [3, '空出来的花盆', '养了很久的小花没挺过这次降温，还是舍不得扔掉花盆。', '等春天给这个位置种点新的吧。'],
  [1, '球场的最后一分', '我们都没记住比分，却记住了那个擦网又落下的球。', '下次约球记得带水。'],
  [2, '地图上的蓝线', '给周末散步画了一条陌生路线，终点是一家小书店。', '那家店里有没有让你停下来的书？'],
  [4, '电梯里的深呼吸', '带着改了三版的稿子去开会，电梯每一层都停得好慢。', '紧张的时候先把第一句话说完。'],
  [0, '厨房的节拍', '番茄在锅里咕嘟作响，等汤的时候正好把碗都洗了。', '以后再忙也想给自己煮一次汤。'],
  [5, '散步只走半圈', '今天腿很沉，走到桥边就回家了，晚风倒是刚刚好。', '半圈也算出门。'],
  [1, '走错路遇见花店', '绕路买到一枝黄色洋桔梗，插在空玻璃瓶里正合适。', '花开了几天？'],
  [3, '车站挥手', '送朋友上车，回家的路突然安静下来。我们约好下次视频。', '打开时给远方的人打个电话吧。'],
  [2, '报名陶艺课', '挑了周六上午的课，想做一个两只手都能捧住的杯子。', '杯口歪一点也没关系。'],
  [0, '把手机放远一点', '午饭时坐到树下，才发现楼前的鸟叫声分了好几种。', '今天也听一听窗外吧。'],
  [4, '演出前的空座位', '彩排时看着空观众席有点发怵，和身旁的人一起数了四拍。', '请记住有人在帮你数拍子。'],
  [1, '掌声落下来', '最后一个音落下时大家同时笑了，那一刻比录音更清楚。', '留一份掌声给排练的自己。'],
  [5, '给周末留白', '取消闹钟，把待办清单折起来，下午只打算晾一床被子。', '打开时摸摸晒过太阳的被角。'],
  [3, '迟到的道别', '整理相册翻到旧房间，才发现搬走时忘了拍下窗外的树。', '把记得的样子画下来也好。'],
  [2, '新的跑步路线', '找到一段沿河的小路，明天想试着跑到第二座桥。', '跑到了哪里？写一句告诉我。'],
  [1, '隔着屏幕一起吃饭', '和朋友开着视频各自做晚饭，一边切菜一边交换今天的小事。', '下回轮到你教我做那道菜。'],
  [0, '今天的天空', '傍晚抬头时云边亮了一圈。站在路口，安静地看完了这次绿灯。', '未来的你，抬头看看今天的天空。'],
]

const diaryCopy = [
  ["搬进来第一顿", "碗还封在纸箱里，我俩蹲在厨房门口，用外卖盒分了一碗馄饨。阿陶把最后一个夹给我，说算她送的乔迁礼。"],
  ["楼下那家蛋饼", "老板问加不加脆皮，我没听懂，跟着前面的人点了头。走到车站才咬第一口，差点回去再买一个。"],
  ["开场白写在手上", "第一次给隔壁组讲改版。怕开头卡住，把「先看旧版」写在左手心。轮到我时手都汗湿了，好在那四个字还认得出。"],
  ["借书卡办好了", "新家附近的图书馆要自带袋子。我抱着三本书走回来，一路都在想下次能不能抢到窗边那个插座。"],
  ["一只袜子也懒得找", "回来换衣服，发现晾衣架上只剩一只灰袜子。算了，明早穿两只不一样的也没人看见。"],
  ["买多了的葡萄", "阿陶临时要加班，没来吃饭。我已经洗了一大碗葡萄，一边看剧一边吃，片尾出来了还剩半碗。"],
  ["妈也唱错这一句", "公交上听到小时候那首歌，顺手发给我妈。她回了段语音，还是把「路口」唱成「渡口」。我戴着耳机笑出了声。"],
  ["雨停前的十三分钟", "在修鞋摊门口躲雨。师傅也没招呼我，就把挡路的小板凳往里挪了挪。坐了十三分钟，看他给一只靴子换完后跟。"],
  ["第一盘盐面包", "外面已经上色，我怕烤焦就提前出炉了。掰开一看中间还是黏的。阿陶挑了个最扁的，说这个熟，真的给吃完了。"],
  ["漏掉一张流程图", "邮件发出去才想起附件少了一张图。盯着撤回按钮看了半天，最后老老实实补了一封。人家只回了两个字：收到。"],
  ["橘猫肯挪窝了", "楼下橘猫占着长椅正中央。我刚坐到边上，它挪了半个身位，又把爪子搭在我包上。行吧，包借你。"],
  ["坐过了一站", "耳机没电，靠着车窗眯了一会儿。醒来发现车已经过站，只好走回来。便利店的关东煮只剩两块萝卜，都买了。"],
  ["那张蓝色的票根", "拆最后一箱书，掉出来一张蓝票，是以前跟阿陶看露天电影那次。背后还有她的字：散场买蚊香。"],
  ["薄荷还是没救回来", "换了位置也少浇了水，最后两片叶子还是垂下去了。把土倒掉的时候有点难受。那个缺角的小盆先留下吧。"],
  ["没算清的那一分", "下班被拉去打羽毛球。最后一球擦网滚过去，我和搭档都以为输了，拍子都放下了。对面举着手喊，你们赢啦。"],
  ["桥下还有一段路", "沿河慢跑到红桥，以为步道就到头了。下去才看见桥底还有一截，另一边连着旧书店。下次带点零钱。"],
  ["又轮到我讲了", "上楼前在电梯里对着镜面练第一句，门一开正好是上次听汇报的同事。他问我手上今天写字没。好，至少记住我了。"],
  ["爸说番茄不用剥皮", "打电话问爸番茄面怎么煮。他先纠正我，说他从来不剥皮，然后听着我切了五分钟的菜，谁都没挂。"],
  ["今天只跑到红桥", "换好鞋其实就有点想回去了。慢慢跑到红桥，坐下来系了次鞋带，决定直接往家走。路过豆浆摊还赶上最后一杯。"],
  ["一枝也卖", "绕路经过花店，问洋桔梗能不能只买一枝。老板剪短了点，说这样插在果酱瓶里刚好。他怎么知道我家只有果酱瓶？"],
  ["送阿陶去车站", "她拎着箱子还非要腾一只手给我塞橘子。回家路上我下意识点开她头像，才想起半小时前刚说过到了给我发消息。"],
  ["想捏只左手杯", "报了社区的陶艺课，备注里写「想做一只左手握着舒服的杯子」。老师回我，可以，到时先别急着粘把手。"],
  ["午休没带手机", "吃到一半想拍照，才发现手机在工位上充电。也挺好，把盘里那颗总是剩下的西兰花都给吃了。"],
  ["上台前先数四拍", "年末小演出的最后一次排练，我第二遍进早了。小林用鞋尖敲了四下地板。我突然听懂了，原来该跟他，不该盯指挥的手。"],
  ["第二段终于齐了", "演到第二段前，小林果然又敲了四下鞋尖。这次一个人也没抢。散场后回听录音，还能听到我们最后憋不住的笑。"],
  ["被子晒到一半", "本来列了六件周末要办的事，只晾了被子。下午发现背面还是凉的，翻了个面，又躺回去看了半本书。"],
  ["旧窗台少拍一张", "翻到搬家前拍的空房间，偏偏没拍窗台。以前每天在那儿晾杯子，总嫌水渍擦不干净。现在倒想看一眼。"],
  ["红桥之后那段跑完了", "今天没在红桥折返，沿着桥底那段一直跑到旧书店。门还没开，我借橱窗的倒影拍了张满脸通红的照片。"],
  ["屏幕两边煮同一锅面", "跟阿陶开着视频做晚饭。她那边的面先坨了，我这边忘了放盐。两个人端着碗举到镜头前碰了一下，汤差点洒到键盘上。明天打算去跑步，看看红桥那边的书店开了没。"],
  ["门口多了一把伞", "出门看见鞋柜旁边那把黄伞，才想起是阿陶上次落下的。问她要不要寄过去。她说放你那儿吧，下回来还要用。"],
]

const letterCopy = new Map([
  [2, ["下次讲改版前拆", "今天那四个字还印在手心上。你下次如果又想把整段讲稿背下来，先告诉我，那天到底有没有人发现你卡了两秒？", "讲完了。这次没写手心。问了小林，他说上次那两秒他在找眼镜，压根没注意。"]],
  [8, ["给第二盘面包", "今天这盘的问题记在这儿：面团分得太大，出炉又太早。下回别急着拍照，先掰一个看看。还有，边上最脆的那个给阿陶留着。"]],
  [12, ["别把蓝票夹丢了", "我把电影票夹进散文集第 46 页了。下回见阿陶，问问她还记不记得片名。我只记得我们被蚊子咬得提前走了。", "问了，她也不记得片名。倒是还留着那天买蚊香的小票，给我发了张照片。"]],
  [18, ["到了红桥再决定", "刚才坐在桥边喝豆浆，跑表一直没关，多算了八分钟。以后看到这个慢得离谱的配速，别笑。那天的豆浆很好喝。你后来跑过桥了吗？"]],
  [23, ["演完再听", "彩排录音的 1 分 42 秒，我又进早了半拍。小林答应正式上台前敲四下鞋尖。演完再回来听听，看看这回能不能找到那四下。"]],
  [28, ["下次一起吃面时拆", "刚才挂视频，才发现她那只碗还是我送的，碗沿缺了个口也没换。等她回来吃饭，记得买细面。她不爱宽的，嘴上每次都说随便。"]],
])

// Ten entries per calendar month; the current month stops at today.
function sampleTime(index, now) {
  const today = new Date(now)
  const month = Math.floor(index / 10) - 2
  const date = new Date(today.getFullYear(), today.getMonth() + month, 1)
  const last = month === 0 ? today.getDate() :
    new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(1 + Math.round((index % 10) * (last - 1) / 9))
  if (index === 28 && last > 1) date.setDate(last - 1)
  date.setHours(9 + index % 6, (index * 7) % 60, 0, 0)
  return Math.min(date.getTime(), now)
}

const sampleCapsules = new Map([
  [2, 'opened'], [8, 'ready'], [12, 'opened'],
  [18, 'ready'], [23, 'ready'], [28, 'sealed'],
])
const sampleReply = '再读到这一天，还是想把这个瞬间留下来。'

// Samples live in a separate, temporary book. Keep old guest data in place and
// recognise only unchanged seeded entries so edits, replies and photos survive.
const legacySamples = new Map()
guestEntries.forEach(([mood, title, body, letter], i) => {
  const remember = ([summary, content, reply], capsule) => {
    legacySamples.set(content, {summary, mood, capsule, reply})
  }
  remember(['示例 · '+title, '示例 · '+title+'。'+body], false)
  remember(['示例 · '+title+'的回信', '示例胶囊 · '+title+'。'+letter, sampleReply], true)
  remember(diaryCopy[i], false)
  if (letterCopy.has(i)) remember(letterCopy.get(i), true)
})

export function isGuestExample(row) {
  if (row.personal) return false
  if (row.example === true) return true
  if (row.account !== '访客' || row.media?.length) return false
  const match = legacySamples.get(row.content)
  return !!match && row.summary === match.summary && row.mood === match.mood &&
    !!row.openAt === match.capsule && [row.response, row.reply].every(value => !value || value === match.reply)
}

export function sampleLibrary(now = Date.now()) {
  const rows = []
  diaryCopy.forEach(([summary, content], i) => {
    const time = sampleTime(i, now)
    const base = { example: true, time, mood: guestEntries[i][0], media: [] }
    rows.push({ ...base, id:'demo-note-'+i, summary, content, openAt:0, seen:false })
    if (!sampleCapsules.has(i)) return
    const [subject, body, reply] = letterCopy.get(i)
    const state = sampleCapsules.get(i)
    rows.push({ ...base, id:'demo-letter-'+i, summary:subject, content:body,
      openAt:state==='sealed' ? now+86400000 : Math.min(time+60000, now),
      seen:state==='opened', reply:reply || '' })
  })
  return rows.sort((a,b)=>b.time-a.time)
}

const conflict = '别处已修改这条记录，请重新打开后再试。'
function sameRevision(a,b) {
  return (a.revision ?? 0) === (b.revision ?? 0)
}

export function backupSelection(records) {
  let excludedLocked = 0, excludedUnseen = 0
  const included = records.filter(row => {
    if (isGuestExample(row)) return false
    if (!openRecord(row)) { excludedLocked++; return false }
    if (row.openAt && !row.seen) { excludedUnseen++; return false }
    return true
  })
  return { included, excludedLocked, excludedUnseen }
}

export class DiaryStore {
  constructor(name, cloud) {
    this.name = name
    this.cloud = cloud
  }
  async list() {
    const records = this.cloud
      ? (await api('records')).records.map(unpack)
      : (await transaction('readonly', (store) => store.getAll())).filter(
          (row) => row.account === this.name && !isGuestExample(row),
        )
    return records.sort((a, b) => b.time - a.time)
  }
  async save(row, existing) {
    if (this.cloud) {
      const path = existing
        ? 'records/' + encodeURIComponent(row.id)
        : 'records'
      return unpack(
        (await api(path, existing ? 'PATCH' : 'POST', await pack(row))).record,
      )
    }
    if (existing) return this.patch(row, { ...row, account: this.name })
    const local = checkedLocalRow({ ...row, account: this.name, personal:true, revision:1 })
    try {
      await transaction('readwrite', (store) => store.add(local))
    } catch (error) {
      if (error.name === 'ConstraintError') throw Object.assign(Error('这份草稿已经保存过，请先到回声查看。'), {status:409})
      throw error
    }
    return local
  }
  async patch(row, fields) {
    if (this.cloud)
      return unpack(
        (
          await api('records/' + row.id, 'PATCH', {
            ...fields,
            revision: row.revision,
          })
        ).record,
      )
    const updated = await this.updateLocal(row.id, current => {
      if (!sameRevision(row, current)) throw Object.assign(Error(conflict), {status:409})
      return checkedLocalRow({
        ...mergeRecordPatch(current, fields),
        account:this.name, id:current.id, personal:true, revision:(current.revision ?? 0)+1,
        reply: fields.response ?? fields.reply ?? current.reply,
      })
    })
    if (!updated) throw Object.assign(Error('这条记录暂时无法修改。'), {status:404})
    return updated
  }
  async updateLocal(id, change) {
    let updated, failure
    await transaction('readwrite', (store) => {
      const read = store.get(id)
      read.onsuccess = () => {
        const current = read.result
        if (!current || current.account !== this.name || !openRecord(current)) return
        try {
          updated = change(current)
          if (updated) store.put(updated)
        } catch (error) {
          failure = error
        }
      }
    })
    if (failure) throw failure
    return updated ?? null
  }
  async patchEnrichment(snapshot, { fields, themes, summary }, isCurrent = () => true) {
    if (!openRecord(snapshot) || !isCurrent()) return null
    const result = { fields, themes, summary }
    if (!this.cloud)
      return this.updateLocal(snapshot.id, (current) =>
        isCurrent() && sameEnrichmentSource(current, snapshot)
          ? checkedLocalRow({ ...current, ...result })
          : null)

    const path = 'records/' + encodeURIComponent(snapshot.id)
    const ifSource = { time: snapshot.time, content: snapshot.content, summary: snapshot.summary }
    let revision = snapshot.revision
    // A reply or a read receipt may have advanced the revision while the model ran.
    for (let attempt = 0; attempt < 2 && isCurrent(); attempt++) {
      try {
        return unpack((await api(path, 'PATCH', { ...result, revision, ifSource })).record)
      } catch (error) {
        if ([404, 423].includes(error.status)) return null
        if (error.status !== 409) throw error
        if (attempt > 0 || !isCurrent()) return null
      }
      let latest
      try {
        latest = (await api(path)).record
      } catch (error) {
        if (error.status === 404) return null
        throw error
      }
      if (!openRecord(latest) || !sameEnrichmentSource(latest, snapshot)) return null
      revision = latest.revision
    }
    return null
  }
  async remove(row) {
    if (this.cloud) return api('records/' + row.id, 'DELETE', { revision: row.revision })
    let removed = false
    await transaction('readwrite', store => {
      const read = store.get(row.id)
      read.onsuccess = () => {
        const current = read.result
        if (current?.account !== this.name || !sameRevision(row, current) || isGuestExample(current)) return
        store.delete(row.id)
        removed = true
      }
    })
    if (!removed) throw Error(conflict)
  }
  async backup() {
    if (this.cloud) return api('backup')
    const { included, excludedLocked, excludedUnseen } = backupSelection(await this.list())
    const records = []
    for (const row of included) {
      // Avoid reading every recording and photo in the library concurrently.
      const media = (row.media || []).map(item => {
        const type = archiveType(item)
        if (!type) throw Error('请先检查 '+new Date(row.time).toLocaleDateString()+' 的附件格式，再备份。')
        return {...item, type}
      })
      const { account, personal, revision, sourceId, ...record } = await pack({...row, media})
      records.push({ ...record, id: sourceId || row.id })
    }
    return {version:1, records, excludedLocked, excludedUnseen}
  }
  async restore(data) {
    if (!data || data.version !== 1 || !Array.isArray(data.records))
      throw Error('请选择回声导出的备份')
    if (this.cloud) return api('restore', 'POST', data)
    const existing = await transaction('readonly', (s) => s.getAll())
    const taken = new Set(existing.map(row => row.id))
    const known = new Set(existing.filter(row => row.account === this.name)
      .flatMap(row => [row.id, row.sourceId]).filter(Boolean))
    const additions = []
    for (const row of data.records) {
      if (
        typeof row?.id !== 'string' ||
        !/^[\w-]{1,80}$/.test(row.id) ||
        !Number.isSafeInteger(row.time) || Math.abs(row.time) > 8640000000000000 ||
        (row.openAt != null && (!Number.isSafeInteger(row.openAt) || row.openAt < 0 || row.openAt > 8640000000000000)) ||
        !Number.isInteger(row.mood) ||
        !moods[row.mood] ||
        typeof row.content !== 'string' ||
        ['summary', 'response', 'reply'].some(field => row[field] != null && typeof row[field] !== 'string') ||
        !Array.isArray(row.media) ||
        row.media.some(
          (f) =>
            typeof f?.data !== 'string' ||
            typeof f.type !== 'string' ||
            (f.name != null && typeof f.name !== 'string') ||
            !archiveType(f),
        )
      )
        throw Error('备份中的记录格式有误')
      if (known.has(row.id) || isGuestExample(row)) continue
      known.add(row.id)
      const restored = checkedLocalRow(unpack({
        ...row, media: row.media.map(item => ({...item,type:archiveType(item)})),
      }))
      delete restored.locked
      delete restored.favorite
      delete restored.example
      // IDs are globally unique in the device DB. A copy in another local
      // account must never block import or overwrite the original.
      const id = taken.has(row.id) ? crypto.randomUUID() : row.id
      taken.add(id)
      additions.push({ ...restored, id, sourceId:row.id, personal:true, revision:1,
        seen:row.seen === true, account:this.name })
    }
    await transaction('readwrite', (s) => {
      for (const row of additions) s.add(row)
    })
    return { imported: additions.length }
  }
}
