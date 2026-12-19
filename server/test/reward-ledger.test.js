import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRewardLedger } from '../reward-ledger.js'

const day = 86400000
const subjects = new Map([
  ['sessionA','verified_person_one'],
  ['sessionB','verified_person_one'],
  ['sessionC','verified_person_two'],
])
const merchants = {
  wechat: { enabled: true, merchantId: 'test-merchant-a' },
  alipay: { enabled: true, merchantId: 'test-merchant-b' },
}

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'echo-rewards-'))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  let now = Date.parse('2026-12-31T23:59:59.999+08:00')
  const open = config => {
    const db = new DatabaseSync(join(dir,'ledger.sqlite'))
    t.after(() => db.close())
    return createRewardLedger(db, {
      clock: () => now, resolveSubject: key => subjects.get(key), merchants: config,
    })
  }
  const ledger = open(merchants)
  function fill() {
    for (let i=0;i<10;i++) {
      assert.equal(ledger.checkIn('sessionA').addedFen,10)
      now += day
    }
  }
  return { ledger, open, fill, advance: ms => { now += ms } }
}

test('verified Shanghai check-in is idempotent across sessions, dates and DB connections', t => {
  const { ledger, open, advance } = setup(t)
  const other = open(merchants)
  assert.throws(() => ledger.checkIn({subjectId:'verified_person_one'}), /身份验证/)
  assert.throws(() => ledger.balance('guest'), /身份验证/)
  assert.equal(ledger.checkIn('sessionA').addedFen,10)
  assert.equal(other.checkIn('sessionB').addedFen,0)
  assert.equal(ledger.balance('sessionC').earnedFen,0)
  advance(1)
  assert.equal(other.balance('sessionA').checkedIn,false)
  assert.equal(other.checkIn('sessionB').earnedFen,20)
  assert.equal(ledger.checkIn('sessionA').addedFen,0)
})

test('no withdrawal without eligible balance, approved channel and configured merchant', t => {
  const { ledger, open, fill } = setup(t)
  const key = randomUUID()
  assert.throws(() => ledger.requestWithdrawal('sessionA','wechat',key), /余额不足/)
  fill()
  assert.throws(() => ledger.requestWithdrawal('sessionA','bank',key), /仅支持/)
  assert.throws(() => ledger.requestWithdrawal('sessionA','alipay','12345678'), /请求编号/)
  for (const config of [undefined, {}, {wechat:{enabled:true}}, {wechat:{merchantId:'x'}}]) {
    assert.throws(() => open(config).requestWithdrawal('sessionA','wechat',key), /尚未开通/)
  }
  assert.equal(ledger.balance('sessionA').availableFen,100)
})

test('reserve once across both channels, replay terminal results and cap lifetime credit', t => {
  const { ledger, open, fill, advance } = setup(t)
  fill()
  const other = open(merchants)
  const key = randomUUID()
  const order = ledger.requestWithdrawal('sessionA','wechat',key)
  assert.equal(order.amountFen,100)
  assert.equal(order.status,'pending')
  assert.equal(other.balance('sessionB').pendingFen,100)
  assert.equal(ledger.balance('sessionA').availableFen,0)
  assert.deepEqual(other.requestWithdrawal('sessionB','wechat',key),order)
  assert.throws(() => other.requestWithdrawal('sessionB','alipay',key), /其他渠道/)
  assert.throws(() => other.requestWithdrawal('sessionB','alipay',randomUUID()), /已申请/)
  assert.throws(() => ledger.requestWithdrawal('sessionC','wechat',key), /余额不足/)
  const paid = {...order,status:'paid'}
  assert.throws(() => ledger.recordFinalResult({...paid,channel:'alipay'}), /渠道或金额/)
  assert.throws(() => ledger.recordFinalResult({...paid,amountFen:99}), /渠道或金额/)
  assert.throws(() => ledger.recordFinalResult({...paid,status:'timeout'}), /终态/)
  assert.equal(other.balance('sessionB').pendingFen,100)
  assert.equal(ledger.recordFinalResult(paid).status,'paid')
  assert.equal(other.recordFinalResult(paid).status,'paid')
  assert.throws(() => ledger.recordFinalResult({...order,status:'failed'}), /状态冲突/)
  advance(100*day)
  assert.equal(other.checkIn('sessionB').addedFen,0)
  assert.equal(other.balance('sessionB').paidFen,100)
  assert.equal(other.balance('sessionB').earnedFen,100)
  assert.equal(ledger.requestWithdrawal('sessionA','wechat',key).status,'paid')
  assert.throws(() => ledger.requestWithdrawal('sessionA','wechat',randomUUID()), /已申请/)
})

test('confirmed failure releases the full reservation only once and permits a fresh attempt', t => {
  const { ledger, fill } = setup(t)
  fill()
  const key = randomUUID()
  const first = ledger.requestWithdrawal('sessionA','alipay',key)
  const failed = {...first, status:'failed'}
  ledger.recordFinalResult(failed)
  assert.equal(ledger.balance('sessionA').availableFen,100)
  assert.equal(ledger.requestWithdrawal('sessionA','alipay',key).status,'failed')
  const next = ledger.requestWithdrawal('sessionB','wechat',randomUUID())
  assert.notEqual(next.id,first.id)
  ledger.recordFinalResult(failed)
  assert.equal(ledger.balance('sessionA').availableFen,0)
  assert.throws(() => ledger.recordFinalResult({...first,status:'paid'}), /状态冲突/)
  assert.equal(ledger.recordFinalResult({...next,status:'paid'}).status,'paid')
  assert.equal(ledger.balance('sessionB').paidFen,100)
})
