import test from 'node:test'
import assert from 'node:assert/strict'
import { canExportTheme, shareCardRows } from '../../dist/reflection.js'

test('original share themes stay free, premium export requires an active entitlement', () => {
  for (const id of ['paper', 'berry', 'dusk']) assert.equal(canExportTheme(id, false), true)
  for (const id of ['stars', 'sakura']) {
    assert.equal(canExportTheme(id), false)
    assert.equal(canExportTheme(id, 'false'), false)
    assert.equal(canExportTheme(id, true), true)
  }
  assert.equal(canExportTheme('unknown', true), false)
  assert.equal(canExportTheme('constructor', true), false)
})

test('share cards use local inclusive dates, never sealed or unread capsule text', () => {
  const row = (date, opts = {}) => ({ time: new Date(2026, 11, date, 23, 59).getTime(), ...opts })
  const first = row(3), last = row(7), opened = row(5, {openAt:1, seen:true})
  const rows = [
    first, row(6, {openAt:1, seen:false}), row(7, {locked:true}), last,
    row(4, {openAt:Date.now()+3600000, seen:true}), opened, row(8), row(2),
  ]
  assert.deepEqual(shareCardRows(rows,'2026-12-03','2026-12-07'),[last,opened,first])
  assert.deepEqual(shareCardRows(rows,'2026-12-07','2026-12-03'),[])
})
