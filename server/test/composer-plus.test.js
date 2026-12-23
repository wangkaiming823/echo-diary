import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeMood, composeDraftKey, composeEntryTime, writingPrompt, pendingSlot,
} from '../../dist/compose.js'

const now = new Date(2028, 2, 1, 0, 4, 12, 456).getTime()

test('ordinary entries use now and backfills stay on the selected local day', () => {
  assert.equal(composeEntryTime(undefined, now), now)
  assert.equal(composeEntryTime('2028-03-01', now), now)
  assert.equal(composeEntryTime('2028-02-29', now), +new Date(2028, 1, 29, 0, 4, 12, 456))
  assert.equal(composeEntryTime('2027-12-31', now), +new Date(2027, 11, 31, 0, 4, 12, 456))
})

test('backfills refuse future, impossible and ambiguous calendar dates', () => {
  for (const invalid of ['2028-03-02', '2029-01-01', '2027-02-29', '2028-13-01',
    '2027-00-01', '2028-01-00', '2028-02-30', '2028-01-32', '2028-1-1',
    '2028-02-28T10:00:00Z', '', 1, {}, new Date()]) {
    assert.ok(Number.isNaN(composeEntryTime(invalid, now)), String(invalid))
  }
})

test('ordinary, capsule, reply, edit and dated drafts cannot take each other’s slots', () => {
  const key = options => composeDraftKey({account:'device/访客', ...options})
  const slots = [
    {}, {startSealed:true}, {entryDate:'2028-02-28'}, {entryDate:'2028-02-29'},
    {record:{id:'new'}}, {record:{id:'abc'}}, {followUp:{id:'abc'}},
    {account:'cloud/访客'}, {account:'device/他人', entryDate:'2028-02-29'}, {prompt:'写给自己的话'},
  ]
  assert.equal(new Set(slots.map(key)).size, slots.length)
  assert.equal(key({prompt:'换了一个问题'}), key({prompt:'写给自己的话'}))
  assert.equal(key({prompt:'  '}), key({}))
  assert.equal(key({inspiration:'首页的问题'}), key({}))
  assert.notEqual(key({prompt:'首页的问题'}), key({inspiration:'首页的问题'}))
  assert.equal(key({entryDate:'2028-02-29', startSealed:true}), key({entryDate:'2028-02-29'}))
  // Existing local drafts survive the update.
  assert.equal(key({}), '["device/访客","new"]')
  assert.equal(key({record:{id:'abc'}}), '["device/访客","abc"]')
  assert.equal(key({followUp:{id:'abc'}}), '["device/访客","follow/abc"]')
})

test('daily questions rotate by local day and can be swapped without changing the diary', () => {
  assert.equal(writingPrompt(now), writingPrompt(+new Date(2028, 2, 1, 23, 59)))
  assert.notEqual(writingPrompt(now), writingPrompt(now - 5 * 60000))
  const set = new Set()
  for (let i = 0; i < 14; i++) {
    const q = writingPrompt(now, i)
    assert.match(q, /今天.+？$/)
    assert.equal(writingPrompt(now, i, true), q.replace('今天','那天'))
    set.add(q)
  }
  assert.equal(set.size, 14)
})

test('mood suggestions distinguish an explicit feeling from an unknown one', () => {
  assert.equal(analyzeMood('我拿了一本书。', null), null)
  assert.equal(analyzeMood('这个月累计读了三本书。', null), null)
  assert.equal(analyzeMood('', null), null)
  assert.equal(analyzeMood('今天很平静。', null), 0)
  assert.equal(analyzeMood('上午有点紧张，不过回家之后很开心。', null), 1)
  assert.equal(analyzeMood('其实一点也不开心', null), 3)
  assert.equal(analyzeMood('今天有点心酸。', null), 3)
  assert.equal(analyzeMood('先是发愁，后来终于松了一口气。', null), 0)
  assert.equal(analyzeMood('I feel unhappy.', null), 3)
})

test('unfinished shelf only recognizes current account unsent drafts, never edited or unrelated keys', () => {
  const account = 'device/云朵"1'
  for (const info of [{},{followUp:{id:'ef8f-12'}},{startSealed:true},{prompt:'来信'},{entryDate:'2026-12-01'}]) {
    const key = composeDraftKey({account,...info})
    assert.ok(pendingSlot(account,key))
    assert.equal(pendingSlot(account + '2',key),undefined)
  }
  for (const key of [composeDraftKey({account,record:{id:'123'}}),'[1,','null',JSON.stringify([account,'new',true]),JSON.stringify([account,'day/all'])])
    assert.equal(pendingSlot(account,key),undefined)
})
