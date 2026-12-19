import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {payoutDraft,merchantBillNo} from '../payout-draft.js'

function sample(channel) {
  const order = {id:randomUUID(),channel,status:'pending',amountFen:100}
  const binding = {channel,orderId:order.id,appId:'fixture-app',openId:'fixture-wallet',text:'private'}
  return {order,binding}
}

test('WeChat uses a stable 32-character ID, fen and explicit marketing disclosures', () => {
  const {order,binding} = sample('wechat')
  const payload = payoutDraft(order,binding)
  assert.match(payload.out_bill_no,/^[a-f0-9]{32}$/)
  assert.equal(payload.out_bill_no,merchantBillNo(order.id))
  assert.deepEqual(payoutDraft(order,binding),payload)
  assert.equal(payload.transfer_scene_id,'1000')
  assert.equal(payload.transfer_amount,100)
  assert.deepEqual(payload.transfer_scene_report_infos.map(row=>row.info_type),['活动名称','奖励说明'])
  assert.equal(JSON.stringify(payload).includes('private'),false)
})

test('Alipay formats yuan exactly, requires scene information and drops unrelated data', () => {
  const {order,binding} = sample('alipay')
  const info = {info_type:'测试字段',info_content:'测试内容',ignored:'private'}
  for (const alipaySceneInfo of [undefined,[],[null],[{}],[info,info],new Array(1)]) {
    assert.throws(() => payoutDraft(order,binding,{alipaySceneInfo}),/支付宝场景/)
  }
  const draft = payoutDraft(order,binding,{alipaySceneInfo:[info]})
  assert.equal(draft.out_biz_no,merchantBillNo(order.id))
  assert.equal(draft.product_code,'TRANS_ACCOUNT_NO_PWD')
  assert.equal(draft.trans_amount,'1.00')
  assert.equal(draft.payee_info.identity_type,'ALIPAY_OPEN_ID')
  assert.equal(draft.transfer_scene_name,'现金营销')
  assert.equal(JSON.stringify(draft).includes('private'),false)
})

test('do not format settled, mismatched or unsupported withdrawals', () => {
  const {order,binding} = sample('wechat')
  for (const arg of [{amountFen:101},{status:'paid'},{status:'failed'},{id:'bad'}]) {
    assert.throws(()=>payoutDraft({...order,...arg},binding))
  }
  for (const arg of [{orderId:randomUUID()},{channel:'alipay'},{openId:' '},{appId:''}]) {
    assert.throws(()=>payoutDraft(order,{...binding,...arg}), /收款绑定/)
  }
  const other = sample('bank')
  assert.throws(()=>payoutDraft(other.order,other.binding), /不支持/)
})
