// A disposable local dress rehearsal. No environment credentials or gateway calls.
import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {createRewardLedger} from './reward-ledger.js'
import {payoutDraft} from './payout-draft.js'

const db = new DatabaseSync(':memory:')
try {
  let now = Date.parse('2026-12-01T12:00:00+08:00')
  const ledger = createRewardLedger(db, {
    budgetFen:200,
    clock:()=>now,
    resolveSubject:key=>new Map([['a','fixture_person_1'],['b','fixture_person_2'],['c','fixture_person_3']]).get(key),
    merchants:{
      wechat:{enabled:true,merchantId:'fixture-a'},
      alipay:{enabled:true,merchantId:'fixture-b'},
    },
  })
  for (let day=0;day<10;day++) {
    for (const user of ['a','b']) {
      assert.equal(ledger.checkIn(user).addedFen,10)
      assert.equal(ledger.checkIn(user).addedFen,0)
    }
    now+=86400000
  }
  assert.throws(()=>ledger.checkIn('c'),/名额已满/)
  console.log('离线演练 · 全部使用虚构身份与内存数据库，不连接支付平台')
  console.log('两人签到满十天，重复签到未计入。2 元额度已预留，第三人无法加入。')
  for (const [user,channel] of [['a','wechat'],['b','alipay']]) {
    const key=randomUUID()
    const order=ledger.requestWithdrawal(user,channel,key)
    const draft=payoutDraft(order,{
      orderId:order.id,channel,appId:'fixture-app',openId:'fixture-recipient',
    },{alipaySceneInfo:[{info_type:'离线测试字段',info_content:'待商家平台核准'}]})
    if (channel==='wechat') assert.equal(draft.transfer_amount,100)
    else assert.equal(draft.trans_amount,'1.00')
    now+=86400000*2
    assert.equal(ledger.pendingForReconciliation(86400000)[0].id,order.id)
    assert.deepEqual(ledger.requestWithdrawal(user,channel,key),order)
    const other=channel==='wechat'?'alipay':'wechat'
    assert.throws(()=>ledger.requestWithdrawal(user,other,randomUUID()),/已申请/)
    ledger.recordFinalResult({...order,status:'paid'})
    ledger.recordFinalResult({...order,status:'paid'})
    assert.throws(()=>ledger.requestWithdrawal(user,other,randomUUID()),/已申请/)
    console.log(channel==='wechat'?'微信 100 分':'支付宝 1.00 元','· 超时保留原单，重复回执只记一次，无法换渠道重复领。')
  }
  const {pendingFen,paidFen,unallocatedFen}=ledger.report()
  assert.deepEqual([pendingFen,paidFen,unallocatedFen],[0,200,0])
  console.log('模拟对账通过 · 已结算 200 分，待查 0 分，实际出款 0 元。')
} finally {
  db.close()
}
