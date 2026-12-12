import test from 'node:test'
import assert from 'node:assert/strict'
import { capsuleOpenTime } from '../../dist/compose.js'
import { dueCapsules, inJournal } from '../../dist/storage.js'
import { setCapsuleBadge } from '../../dist/reflection.js'
import { recommendations } from '../../dist/journal.js'

test('胶囊预设保留当地钟点，跨月或闰年时落在有效日期', () => {
  const noon = (year, month, day) => new Date(year, month - 1, day, 12, 15).getTime()
  const start = noon(2027, 8, 31)
  for (const [preset, expected] of [
    ['1', noon(2027, 9, 1)], ['7', noon(2027, 9, 7)], ['30', noon(2027, 9, 30)],
    ['6m', noon(2028, 2, 29)], ['1y', noon(2028, 8, 31)], ['test', start + 15000],
    ['custom', noon(2028, 5, 3)],
  ]) assert.equal(capsuleOpenTime(preset, '2028-05-03T12:15', start), expected, preset)
  assert.equal(capsuleOpenTime('1y', '', noon(2028, 2, 29)), noon(2029, 2, 28))
  assert.ok(Number.isNaN(capsuleOpenTime('custom', '', start)))
})

test('两个入口只提示已到期未拆的胶囊，拆开后才参与高光', () => {
  const now = Date.now()
  const base = {time: now - 8 * 86400000, content: '那天去跑步', mood: 1}
  const localLocked = {...base, id: 'future', openAt: now + 86400000}
  const serverLocked = {...base, id: 'behind', openAt: now - 1000, locked: true}
  const ready = {...base, id: 'ready', openAt: now - 10000, seen: false}
  const readyLater = {...ready, id: 'later', openAt: now - 1000}
  const opened = {...ready, id: 'opened', seen: true}
  const diary = {...base, id: 'diary'}
  const rows = [readyLater, localLocked, serverLocked, opened, ready, diary]
  assert.deepEqual(dueCapsules(rows).map(r => r.id), ['ready', 'later'])
  const badge = {}
  setCapsuleBadge(badge, dueCapsules(rows).length)
  assert.deepEqual(badge, {textContent: '2', hidden: false})
  setCapsuleBadge(badge, 1000)
  assert.deepEqual(badge, {textContent: '999+', hidden: false})
  setCapsuleBadge(badge, dueCapsules([localLocked, serverLocked, opened, diary]).length)
  assert.deepEqual(badge, {textContent: '0', hidden: true})
  assert.deepEqual(rows.filter(inJournal).map(r => r.id), ['opened', 'diary'])
  const echoes = recommendations({time: now, content: '今天又去跑步', mood: 1}, rows)
  assert.deepEqual(echoes.cards.map(r => r.id).sort(), ['diary', 'opened'])
})
