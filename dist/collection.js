import { inJournal, isGuestExample, moods } from './storage.js'

const stamp = time => new Date(time).toLocaleDateString('sv-SE')
const dateName = (time, now) => {
  const when = new Date(time)
  if (stamp(when) === stamp(now)) return '今天'
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (stamp(when) === stamp(yesterday)) return '昨天'
  if (when.getFullYear() !== now.getFullYear()) return stamp(time).replaceAll('-','.')
  return when.toLocaleDateString('zh-CN', {month:'long', day:'numeric'})
}

// No record text in localStorage. Use the account scope, including for cloud
// sessions on a shared device. An unopened capsule can never be bookmarked.
export function favoritesFor(storage, scope) {
  const key = 'echo-favorites-v1/' + scope
  function read() {
    try {
      const data = JSON.parse(storage.getItem(key))
      if (Array.isArray(data)) return new Set(data.filter(id => typeof id === 'string'))
    } catch {}
    return new Set()
  }
  const save = ids => storage.setItem(key, JSON.stringify([...ids]))
  return {
    key, read,
    toggle(row) {
      if (!row || !inJournal(row) || isGuestExample(row)) throw Error('只能收藏已打开的个人记录')
      const ids = read()
      if (ids.has(row.id)) ids.delete(row.id)
      else ids.add(row.id)
      save(ids)
      return ids.has(row.id)
    },
    forget(id) {
      const ids = read()
      if (ids.delete(id)) save(ids)
    },
    merge(ids) {
      if (ids.length) save(new Set([...read(), ...ids]))
    },
  }
}

// Only link ordinary, visible entries. The on-device key can differ from its
// stable backup ID if this backup was also imported into a second local account.
function linkable(rows) {
  return rows.filter(r => !r.openAt && inJournal(r) && !isGuestExample(r))
}
export function backupLinks(records, rows, storage, scope) {
  const exported = new Set(linkable(records).map(row => row.id))
  const ids = new Map(linkable(rows).map(r => [r.id, r.sourceId || r.id]))
  const links = []
  for (const [id, child] of ids) {
    if (!exported.has(child)) continue
    const parent = ids.get(storage.getItem('echo-origin/' + scope + '/' + id))
    if (parent && parent !== child && exported.has(parent)) links.push([child,parent])
  }
  return links
}

export function restoreLinks(data, rows, storage, scope) {
  if (!Array.isArray(data.links)) return
  const incoming = new Set(linkable(data.records).map(r => r.id))
  const ids = new Map(linkable(rows).map(r => [r.sourceId || r.id, r]))
  for (const pair of data.links) {
    if (!Array.isArray(pair) || pair.length !== 2) continue
    const [child,parent] = pair
    // The link table is shared by all parts. Either endpoint can arrive last.
    if (child === parent || !(incoming.has(child) || incoming.has(parent))) continue
    const from = ids.get(child), to = ids.get(parent)
    if (!from || !to || from.time < to.time) continue
    const key = 'echo-origin/' + scope + '/' + from.id
    if (!storage.getItem(key)) storage.setItem(key, to.id)
  }
}

export function collectionRows(rows, {filter = 'all', mood = '', favorites = new Set(), examples = false} = {}) {
  return rows.filter(row => inJournal(row) && isGuestExample(row) === examples &&
    (mood === '' || row.mood === Number(mood)) &&
    (filter !== 'saved' || favorites.has(row.id)) &&
    (filter !== 'media' || row.media?.length))
    .sort((a,b) => b.time - a.time)
}

export function journeyCounts(rows, favorites) {
  const personal = rows.filter(row=>!isGuestExample(row))
  const visible = personal.filter(inJournal)
  return {
    days: new Set(visible.map(row=>stamp(row.time))).size,
    notes: visible.filter(row=>!row.openAt).length,
    capsules: personal.filter(row=>row.openAt).length,
    saved: visible.filter(row=>favorites.has(row.id)).length,
  }
}

function node(tag, cls, value) {
  const el = document.createElement(tag)
  el.className = cls
  if (value !== undefined) el.textContent = value
  return el
}
function button(cls, label, action) {
  const el = node('button', cls, label)
  el.type = 'button'
  el.onclick = action
  return el
}
export function bookmark(row, favorites, change) {
  const mark = button('book-mark', '', () => change(row))
  const active = favorites.has(row.id)
  mark.setAttribute('aria-label', active ? '取消收藏' : '收藏这条记录')
  mark.setAttribute('aria-pressed', String(active))
  mark.dataset.bookmark = row.id
  mark.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 4.8A1.8 1.8 0 0 1 7.8 3h8.4A1.8 1.8 0 0 1 18 4.8V21l-6-4.2L6 21Z" stroke="currentColor" stroke-linejoin="round" stroke-width="1.8"/></svg>'
  return mark
}

function mediaLabel(row) {
  const kinds = new Set(row.media?.map(item => item.type?.split('/')[0]))
  return [['image','照片'],['video','视频'],['audio','录音']]
    .filter(([key]) => kinds.has(key)).map(([,label]) => label).join(' · ')
}

export function renderCollection(area, rows, options, state, detail) {
  const favorites = options.favorites?.read() || new Set()
  const examples = !!options.examples
  const all = collectionRows(rows,{examples})
  const now = new Date()
  const list = node('div','book-list')
  const group = node('section','book')
  group.setAttribute('aria-label', examples ? '示例日记' : '我的记录')
  area.replaceChildren(group)
  const urls = new Set()

  function empty(title, body) {
    const wrap = node('div','book-empty')
    wrap.append(node('strong','',title),node('p','',body))
    return wrap
  }
  if (!all.length) {
    const start = empty('还没有日记','从今天的一件小事写起。')
    if (!examples && options.onCompose)
      start.append(button('book-new','写第一篇日记', options.onCompose))
    group.append(start)
    return () => {}
  }

  // Keep the one filter control beside the most recent date, including when
  // a filter has no matches. Opening the options pushes the list down in flow.
  const header = node('div','book-toolbar')
  const heading = node('h3','book-date')
  const filters = node('div','book-filters')
  filters.setAttribute('role','group')
  filters.setAttribute('aria-label','筛选日记')
  const toggle = button('book-filter-toggle','',()=>showFilters(filters.hidden))
  const label = node('span','')
  toggle.append(label)
  const clear = button('book-filter-clear','清除',()=>{
    state.filter = 'all'
    state.mood = mood.value = ''
    state.limit = 10
    showFilters(false)
    update()
    toggle.focus({preventScroll:true})
  })
  clear.setAttribute('aria-label','清除筛选')
  function showFilters(open) {
    state.filtersOpen = open
    filters.hidden = !open
    toggle.setAttribute('aria-expanded',String(open))
  }
  showFilters(!!state.filtersOpen)
  header.append(heading,toggle,clear)
  group.append(header,filters,list)
  const choices = examples ? [['all','全部'],['media','影音']] :
    [['all','全部'],['saved','收藏'],['media','影音']]
  for (const [key,label] of choices) {
    if (examples && key === 'media' && !all.some(row=>row.media?.length)) continue
    const item = button('', label, () => {
      if (key === state.filter) return
      state.filter = key
      state.limit = 10
      update()
    })
    item.dataset.filter = key
    filters.append(item)
  }
  const mood = node('select','book-mood')
  mood.setAttribute('aria-label','按心情筛选')
  mood.add(new Option('所有心情',''))
  moods.forEach((name,i)=>mood.add(new Option(name,String(i))))
  mood.value = state.mood
  mood.onchange = () => { state.mood = mood.value; state.limit = 10; update() }
  filters.append(mood)

  function line(row) {
    const item = node('article','book-entry')
    item.dataset.mood = String(row.mood)
    const link = button('book-open','',()=>detail(row))
    const head = node('span','book-meta')
    const face = node('span','book-face')
    face.innerHTML = options.stamp(row.mood)
    const time = new Date(row.time)
    const clock = node('time','',time.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}))
    clock.dateTime = time.toISOString()
    head.append(face, node('span','',moods[row.mood]), clock)
    const media = mediaLabel(row)
    if (row.openAt) head.append(node('small','','已拆胶囊'))
    else if (media) head.append(node('small','',media))
    const content = row.content?.trim() || ''
    const title = row.summary?.trim()
    const simple = !title || content.replace(/[。！？!?]$/,'') === title.replace(/[。！？!?]$/,'')
    const preview = node('span','book-preview')
    const copy = node('span','book-copy')
    copy.append(node('strong','', simple ? content || media || '一条记录' : title))
    if (!simple && content) {
      // An extracted opening sentence already serves as the title.
      const rest = content.startsWith(title) ? content.slice(title.length) : ''
      const continuation = /^[。！？，、；?!,;\s]/u.test(rest)
        ? rest.replace(/^[。！？，、；?!,;\s]+/u, '') : content
      if (continuation) copy.append(node('span','',continuation))
    }
    preview.append(copy)
    const photo = row.media?.find(m => m.type?.startsWith('image/') && m.blob)
    if (photo) {
      const thumbnail = node('img','book-photo')
      thumbnail.loading = 'lazy'
      thumbnail.alt = ''
      thumbnail.onerror = () => thumbnail.remove()
      thumbnail.src = URL.createObjectURL(photo.blob)
      urls.add(thumbnail.src)
      preview.append(thumbnail)
    }
    link.append(head, preview)
    item.append(link)
    if (options.onMark) item.append(bookmark(row, favorites, options.onMark))
    return item
  }

  function reset() {
    for (const url of urls) URL.revokeObjectURL(url)
    urls.clear()
  }
  function showDate(title, time) {
    title.replaceChildren(dateName(time,now),node('small','',new Date(time).toLocaleDateString('zh-CN',{weekday:'long'})))
  }
  function update() {
    reset()
    list.replaceChildren()
    const regular = state.filter === 'all' && !state.mood
    const kind = state.filter !== 'all' && choices.find(([key])=>key === state.filter)?.[1]
    const active = [kind,state.mood && moods[state.mood]].filter(Boolean).join(' · ')
    label.textContent = active || '筛选'
    toggle.setAttribute('aria-label',active ? '筛选，已选'+active : '筛选')
    clear.hidden = regular
    for (const tab of filters.querySelectorAll('button')) {
      tab.setAttribute('aria-pressed', String(tab.dataset.filter === state.filter))
    }
    const results = regular ? all : collectionRows(all,{...state, favorites, examples})
    if (!results.length) {
      heading.textContent = '筛选结果'
      const saved = state.filter === 'saved' && !state.mood
      const hint = empty(saved ? '还没有收藏' : '暂时没有这样的记录',
        saved ? '点日记右上角的书签，把想常看的那一篇留在这里。' : '换个心情或看看全部日记。')
      list.append(hint)
      return
    }
    showDate(heading,results[0].time)
    let previousDay = stamp(results[0].time)
    for (const row of results.slice(0, state.limit)) {
      const date = stamp(row.time)
      if (date !== previousDay) {
        const title = node('h3','book-date')
        showDate(title,row.time)
        list.append(title)
        previousDay = date
      }
      list.append(line(row))
    }
    if (state.limit < results.length) {
      const more = button('book-more','再看早一些的记录',()=>{
        state.limit += 10
        update()
      })
      list.append(more)
    }
  }
  update()
  return reset
}

// Each part is a complete v1 JSON backup. Keep attachments with their diary,
// keep private capsule IDs out of the index, and measure UTF-8 bytes, not chars.
export function backupFiles(data, maxBytes=80*1024*1024) {
  const {records, ...header} = data
  const files = []
  const prefix = JSON.stringify({...header, records:[]}).slice(0,-2)
  const headerBytes = new Blob([prefix, ']}']).size
  let batch = [], bytes = headerBytes
  function finish() {
    files.push(new Blob([prefix, ...batch, ']}'], {type:'application/json'}))
    batch = []
    bytes = headerBytes
  }
  for (const row of records) {
    const payload = new Blob([JSON.stringify(row)])
    if (payload.size+headerBytes > maxBytes) throw Error('单篇日记连同附件超过备份大小上限，请先单独保存较大的附件。')
    if (batch.length && (bytes+payload.size+1 > maxBytes || batch.length >= 39999)) finish()
    if (batch.length) { batch.push(','); bytes++ }
    batch.push(payload)
    bytes += payload.size
  }
  if (batch.length || !files.length) finish()
  return files
}
