import test from 'node:test'
import assert from 'node:assert/strict'
import { calendarPeriod } from '../../dist/reflection.js'

const local = (year, month, day, hour = 12) => new Date(year, month - 1, day, hour)
const row = (id, date, mood = 0, other = {}) => ({id, time:+date, mood, ...other})

test('翻月按自然月展示，闰日隔天和跨月边界不会混入统计', () => {
  const now = local(2028,3,5)
  const rows = [
    row('jan', local(2028,1,31,23)),
    row('feb1', local(2028,2,1,0)),
    row('feb29', local(2028,2,29,23)),
    row('mar', local(2028,3,1,0)),
  ]
  const feb = calendarPeriod(rows, local(2028,2,7), 'month', now)
  assert.equal(feb.groups.length,29)
  assert.equal(feb.activeDays,2)
  assert.deepEqual(feb.entries.map(r=>r.id),['feb1','feb29'])
  assert.equal(feb.groups[28].key,'2028-02-29')
  const mar = calendarPeriod(rows, now, 'month', now)
  assert.equal(mar.activeDays,1)
  assert.equal(mar.groups.length,31)
  assert.equal(mar.groups.filter(g=>g.today).length,1)
  assert.equal(mar.groups[4].today,true)
  assert.equal(mar.groups[5].future,true)
  assert.equal(calendarPeriod([],local(2027,2,1),'month',now).groups.length,28)
})

test('跨年周按本地周一开始，显示两个年份且不计将来记录', () => {
  const now = local(2027,1,1)
  const rows = [
    row('sunday', local(2026,12,27,23)),
    row('monday', local(2026,12,28,0)),
    row('today', now),
    row('future', local(2027,1,2,0)),
  ]
  const report = calendarPeriod(rows, now, 'week', now)
  assert.match(report.title, /2026\.12\.28.*2027\.01\.03/)
  assert.deepEqual(report.groups.map(g=>g.date.getDay()),[1,2,3,4,5,6,0])
  assert.equal(report.groups.filter(g=>g.future).length,2)
  assert.deepEqual(report.entries.map(r=>r.id),['monday','today'])
})

test('日历和柱图共用可见记录，只纳入已拆胶囊并按日取最后一次心情', () => {
  const now = local(2026,12,23,17)
  const rows = [
    row('morning', local(2026,12,23,8),3),
    row('locked', now,0,{locked:true, openAt:1, seen:true}),
    row('not-read', now,3,{locked:false,openAt:1,seen:false}),
    row('private', now,0,{openAt:Number.MAX_SAFE_INTEGER,seen:true}),
    row('opened', local(2026,12,23,11),2,{openAt:1,seen:true}),
    row('afternoon', local(2026,12,23,15),1),
  ]
  for (const period of ['week','month']) {
    const result = calendarPeriod(rows, now, period, now)
    const today = result.groups.find(day=>day.today)
    assert.equal(result.activeDays,1)
    assert.deepEqual(today.items.map(r=>r.id),['afternoon','opened','morning'])
    assert.equal(result.entries.length,3)
    assert.equal(today.mood.name,'开心')
    assert.equal(result.groups[0].mood,null)
  }
  const hidden = calendarPeriod(rows,now,'week',now,()=>false)
  assert.equal(hidden.activeDays,0)
  assert.equal(hidden.entries.length,0)
})
