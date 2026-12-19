// Offline formatter, never an authorization boundary. No network, keys or signatures.
// Use only ledger orders and a matching, independently verified recipient binding.
// These drafts contain wallet identifiers. Never log or return them to a client.
import {check} from './store.js'

const activity = '回声日记十日签到'
const reward = '累计签到十天奖励一元，每人限领一次'
const text = value => typeof value === 'string' && value.trim().length && !/\p{Cc}/u.test(value)

export function merchantBillNo(id) {
  check(typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id),
    '无效的账本单号')
  // WeChat accepts up to 32 alphanumeric characters. Preserve the full UUID.
  return id.replaceAll('-', '')
}

export function payoutDraft(order, binding, {alipaySceneInfo} = {}) {
  check(order?.status === 'pending' && order.amountFen === 100, '只允许待处理的一元订单')
  const bill = merchantBillNo(order.id)
  check(binding?.orderId === order.id && binding.channel === order.channel &&
    text(binding.appId) && text(binding.openId), '缺少该订单的收款绑定')
  if (order.channel === 'wechat') {
    return {
      appid: binding.appId,
      out_bill_no: bill,
      transfer_scene_id: '1000',
      openid: binding.openId,
      transfer_amount: order.amountFen,
      transfer_remark: activity,
      transfer_scene_report_infos: [
        {info_type:'活动名称', info_content:activity},
        {info_type:'奖励说明', info_content:reward},
      ],
    }
  }
  check(order.channel === 'alipay', '不支持的提现渠道')
  // Do not copy WeChat's field names into a different provider's scene.
  // Take only the fields confirmed for the merchant in Alipay's console.
  check(Array.isArray(alipaySceneInfo) && alipaySceneInfo.length > 0, '尚未配置支付宝场景明细')
  const seen = new Set()
  const infos = Array.from(alipaySceneInfo, entry => {
    check(text(entry?.info_type) && text(entry?.info_content), '无效的支付宝场景明细')
    const key = entry.info_type.trim()
    check(!seen.has(key), '重复的支付宝场景字段')
    seen.add(key)
    return {info_type:key, info_content:entry.info_content.trim()}
  })
  // biz_content only. app_id belongs to the signed envelope.
  return {
    out_biz_no: bill,
    trans_amount: (order.amountFen / 100).toFixed(2),
    product_code: 'TRANS_ACCOUNT_NO_PWD',
    biz_scene: 'DIRECT_TRANSFER',
    order_title: activity,
    payee_info: {identity_type:'ALIPAY_OPEN_ID', identity:binding.openId},
    transfer_scene_name:'现金营销',
    transfer_scene_report_infos: infos,
  }
}
