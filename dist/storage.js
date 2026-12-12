export const moods = ['平静', '开心', '期待', '难过', '紧张', '疲惫']
export const openRecord = (row) =>
  row.locked === undefined
    ? !row.openAt || Date.now() >= row.openAt
    : !row.locked

export async function api(path, method = 'GET', body) {
  const response = await fetch('/api/' + path, {
    method,
    cache: 'no-store',
    credentials: 'same-origin',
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
export class DiaryStore {
  constructor(name, cloud) {
    this.name = name
    this.cloud = cloud
  }
  async list() {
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
    const local = { ...row, account: this.name }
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
    let updated
    await transaction('readwrite', (store) => {
      const read = store.get(row.id)
      read.onsuccess = () => {
        const current = read.result
        if (!current || current.account !== this.name || !openRecord(current)) return
        updated = { ...current, ...fields, reply: fields.response ?? current.reply }
        store.put(updated)
      }
    })
    if (!updated) throw Error('这条记录暂时无法修改。')
    return updated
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
      const restored = unpack(row)
      delete restored.locked
      additions.push({ ...restored, account: this.name })
    }
    await transaction('readwrite', (s) => {
      for (const row of additions) s.add(row)
    })
    return { imported: additions.length }
  }
}
export class DiaryIndex {
  constructor() {
    this.forward = new Map()
    this.inverted = new Map()
  }
  rebuild(rows) {
    this.forward.clear()
    this.inverted.clear()
    for (const row of rows.filter(openRecord)) {
      this.forward.set(row.id, row)
      for (const ch of new Set((row.content || '').toLocaleLowerCase())) {
        if (!this.inverted.has(ch)) this.inverted.set(ch, new Set())
        this.inverted.get(ch).add(row.id)
      }
    }
  }
  search(query) {
    const term = query.trim().toLocaleLowerCase()
    if (!term) return []
    const sets = [...new Set(term)].map((ch) => this.inverted.get(ch))
    if (sets.some((set) => !set)) return []
    sets.sort((a, b) => a.size - b.size)
    return [...sets[0]]
      .filter((id) => sets.every((set) => set.has(id)))
      .map((id) => this.forward.get(id))
      .filter(
        (row) =>
          openRecord(row) && row.content.toLocaleLowerCase().includes(term),
      )
      .sort((a, b) => b.time - a.time)
  }
}
