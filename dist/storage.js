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

// Ten entries per calendar month; the current month stops at today.
function sampleTime(index, now) {
  const today = new Date(now)
  const month = Math.floor(index / 10) - 2
  const date = new Date(today.getFullYear(), today.getMonth() + month, 1)
  const last = month === 0 ? today.getDate() :
    new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(1 + Math.round((index % 10) * (last - 1) / 9))
  date.setHours(9 + index % 6, (index * 7) % 60, 0, 0)
  return Math.min(date.getTime(), now)
}

const sampleCapsules = new Map([
  [2, 'opened'], [8, 'ready'], [12, 'opened'],
  [18, 'ready'], [23, 'ready'], [28, 'sealed'],
])
const sampleReply = '再读到这一天，还是想把这个瞬间留下来。'

function writeGuestSamples(records, existing, migrating) {
  const now = Date.now()
  for (const [i, [mood, title, note, letter]] of guestEntries.entries()) {
    const time = sampleTime(i, now)
    const base = { account: '访客', mood, media: [], seen: false }
    const label = '示例 · ' + title
    const content = label + '。' + note
    const capsuleContent = '示例胶囊 · ' + title + '。' + letter
    // v1 used random IDs. Only migrate unique, unchanged sample payloads.
    const original = (body, summary, capsule) => {
      const matches = existing.filter(r => r.account === '访客' && r.content === body &&
        r.summary === summary && r.mood === mood && !r.media?.length && !!r.openAt === capsule)
      return matches.length === 1 ? matches[0] : undefined
    }
    const diary = original(content, label, false)
    if (diary) records.put({ ...diary, time })
    else if (!migrating) records.add({ ...base, id: crypto.randomUUID(), time, summary: label, content, openAt: null })

    const summary = label + '的回信'
    const previous = original(capsuleContent, summary, true)
    if (migrating && !previous) continue
    if (previous && (previous.seen !== (i % 5 === 0) || (previous.reply || '') !==
        (i % 5 === 0 ? sampleReply : '') || previous.response && previous.response !== previous.reply)) continue
    const state = sampleCapsules.get(i)
    if (!state) {
      if (previous) records.delete(previous.id)
      continue
    }
    const seen = state === 'opened'
    const openAt = state === 'sealed' ? now + (1 + i % 14) * 86400000 : Math.min(time + 60000, now)
    records.put({ ...base, id: previous?.id || crypto.randomUUID(), time, summary,
      content: capsuleContent, openAt, seen, reply: seen ? sampleReply : '' })
  }
}

let guestSetup
function prepareGuestSamples() {
  if (!guestSetup) guestSetup = transaction('readwrite', records => {
    const marker = 'guest-three-month-samples-v3'
    const check = records.getKey(marker)
    check.onsuccess = () => {
      if (check.result !== undefined) return
      const all = records.getAll()
      all.onsuccess = () => {
        const rows = all.result
        if (rows.some(r => r.id === 'guest-three-month-samples-v2')) {
          const now = Date.now()
          for (const i of [8, 23]) {
            const [mood, title, , letter] = guestEntries[i]
            const matches = rows.filter(r => r.account === '访客' && r.mood === mood &&
              r.summary === '示例 · ' + title + '的回信' && r.content === '示例胶囊 · ' + title + '。' + letter &&
              r.openAt > now && !r.seen && !r.reply && !r.response && !r.media?.length)
            if (matches.length === 1) records.put({ ...matches[0], openAt: now })
          }
        } else {
          const migrating = rows.some(r => r.id === 'guest-month-samples-v1')
          writeGuestSamples(records, migrating ? rows : [], migrating)
        }
        records.add({ id: marker })
      }
    }
  }).catch(error => { guestSetup = undefined; throw error })
  return guestSetup
}

export class DiaryStore {
  constructor(name, cloud) {
    this.name = name
    this.cloud = cloud
  }
  async list() {
    if (!this.cloud && this.name === '访客') await prepareGuestSamples()
    const records = this.cloud
      ? (await api('records')).records.map(unpack)
      : (await transaction('readonly', (store) => store.getAll())).filter(
          (row) => row.account === this.name,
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
    const local = checkedLocalRow({ ...row, account: this.name })
    await transaction('readwrite', (store) => store.put(local))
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
    const updated = await this.updateLocal(row.id, (current) => checkedLocalRow({
      ...mergeRecordPatch(current, fields),
      reply: fields.response ?? fields.reply ?? current.reply,
    }))
    if (!updated) throw Error('这条记录暂时无法修改。')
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
    if (this.cloud)
      await api('records/' + row.id, 'DELETE', { revision: row.revision })
    else await transaction('readwrite', (store) => store.delete(row.id))
  }
  async backup() {
    if (this.cloud) return api('backup')
    const records = await this.list()
    return {
      version: 1,
      records: await Promise.all(records.filter(openRecord).map(pack)),
      excludedLocked: records.filter((r) => !openRecord(r)).length,
    }
  }
  async restore(data) {
    if (!data || data.version !== 1 || !Array.isArray(data.records))
      throw Error('请选择回声导出的备份')
    if (this.cloud) return api('restore', 'POST', data)
    const known = new Set(await transaction('readonly', (s) => s.getAllKeys()))
    const additions = []
    for (const row of data.records) {
      if (
        typeof row?.id !== 'string' ||
        !/^[\w-]{1,80}$/.test(row.id) ||
        !Number.isFinite(row.time) ||
        !Number.isInteger(row.mood) ||
        !moods[row.mood] ||
        typeof row.content !== 'string' ||
        !Array.isArray(row.media) ||
        row.media.some(
          (f) =>
            typeof f?.data !== 'string' ||
            !/^(image|audio|video)\//.test(f.type),
        )
      )
        throw Error('备份中的记录格式有误')
      if (known.has(row.id)) continue
      known.add(row.id)
      const restored = checkedLocalRow(unpack(row))
      delete restored.locked
      additions.push({ ...restored, account: this.name })
    }
    await transaction('readwrite', (s) => {
      for (const row of additions) s.add(row)
    })
    return { imported: additions.length }
  }
}
