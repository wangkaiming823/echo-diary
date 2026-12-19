// Internal only. Use one durable SQLite database shared by all instances.
// resolveSubject must return a stable, opaque person ID from a verified server
// session, common to both channels. A nickname, client ID or wallet ID won't do.
// Never credit client demo state. No account numbers, auth tokens or payment
// requests are handled here. This module does not transfer funds.
import { randomUUID } from 'node:crypto'
import { check } from './store.js'

const shanghai = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' })
const dailyFen = 10
const lifetimeFen = 100
const channels = ['wechat', 'alipay']
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export function createRewardLedger(db, {
  resolveSubject, merchants = {}, clock = Date.now, budgetFen = 0,
} = {}) {
  check(typeof resolveSubject === 'function', '需要可信的身份验证服务', 503)
  check(Number.isSafeInteger(budgetFen) && budgetFen >= 0 && budgetFen % lifetimeFen === 0,
    '请按整元设置奖励预算，单位为分')
  db.exec(`
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS reward_budget (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      ceilingFen INTEGER NOT NULL CHECK(ceilingFen > 0 AND ceilingFen % 100 = 0)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS daily_rewards (
      subject TEXT NOT NULL,
      day TEXT NOT NULL,
      PRIMARY KEY (subject, day)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS reward_withdrawals (
      id TEXT PRIMARY KEY,
      subject TEXT NOT NULL,
      requestKey TEXT NOT NULL,
      channel TEXT NOT NULL CHECK(channel IN ('wechat','alipay')),
      amountFen INTEGER NOT NULL CHECK(amountFen = 100),
      status TEXT NOT NULL CHECK(status IN ('pending','paid','failed')),
      createdAt INTEGER NOT NULL,
      settledAt INTEGER,
      UNIQUE(subject, requestKey)
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS reward_lifetime_limit
      ON reward_withdrawals(subject) WHERE status IN ('pending','paid');
  `)

  // All balance checks occur after acquiring the database write lock.
  function transaction(fn, write = true) {
    db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function person(session) {
    const id = resolveSubject(session)
    check(typeof id === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(id), '请先完成身份验证', 403)
    return id
  }
  // The first stamp is a promise of the full lifetime amount. Count even
  // inactive and paid participants. Failed payouts never free a campaign slot.
  const capacity = db.prepare('SELECT COUNT(DISTINCT subject) AS participants FROM daily_rewards')
  const ceiling = db.prepare('SELECT ceilingFen FROM reward_budget WHERE id = 1')
  if (budgetFen) transaction(() => {
    db.prepare('INSERT OR IGNORE INTO reward_budget VALUES (1, ?)').run(budgetFen)
    check(ceiling.get().ceilingFen === budgetFen, '预算与已登记的总额度不一致', 409)
    check(capacity.get().participants * lifetimeFen <= budgetFen, '预算不足以覆盖已参与用户', 409)
  })
  function requireBudget() {
    check(budgetFen && ceiling.get()?.ceilingFen === budgetFen, '真实奖励活动未启用', 503)
  }
  const totals = db.prepare(`
    SELECT COUNT(*) AS days, COUNT(*) FILTER (WHERE day=?) AS today
    FROM daily_rewards WHERE subject=?
  `)
  const existing = db.prepare(`
    SELECT id,channel,amountFen,status FROM reward_withdrawals
    WHERE subject=? AND status IN ('pending','paid')
  `)
  function summary(subject, day) {
    const { days, today } = totals.get(day, subject)
    const earnedFen = days * dailyFen
    const current = existing.get(subject)
    return {
      days, checkedIn: today === 1, earnedFen,
      availableFen: current ? 0 : earnedFen,
      pendingFen: current?.status === 'pending' ? current.amountFen : 0,
      paidFen: current?.status === 'paid' ? current.amountFen : 0,
    }
  }

  const fields = 'id,channel,amountFen,status'
  const replay = db.prepare(`SELECT ${fields} FROM reward_withdrawals WHERE subject=? AND requestKey=?`)
  const byId = db.prepare(`SELECT ${fields} FROM reward_withdrawals WHERE id=?`)
  return {
    // Internal operations only. Exclude participant IDs, sessions and wallet data.
    report() {
      return transaction(() => {
        const { participants } = capacity.get()
        const reservedFen = lifetimeFen * participants
        const ceilingFen = ceiling.get()?.ceilingFen ?? 0
        const { stamps } = db.prepare('SELECT COUNT(*) AS stamps FROM daily_rewards').get()
        const { paidFen, pendingFen, failedAttempts } = db.prepare(`
          SELECT COALESCE(SUM(amountFen) FILTER (WHERE status='paid'),0) AS paidFen,
                 COALESCE(SUM(amountFen) FILTER (WHERE status='pending'),0) AS pendingFen,
                 COUNT(*) FILTER (WHERE status='failed') AS failedAttempts
          FROM reward_withdrawals
        `).get()
        return {
          enabled: budgetFen > 0 && ceilingFen === budgetFen,
          ceilingFen, participants, reservedFen, unallocatedFen: ceilingFen - reservedFen,
          earnedFen: stamps * dailyFen, pendingFen, paidFen, failedAttempts,
        }
      }, false)
    },
    // A timeout is a reason to query the original order, never to resubmit it.
    pendingForReconciliation(minAgeMs = 0) {
      check(Number.isSafeInteger(minAgeMs) && minAgeMs >= 0, '无效的待查时长')
      return db.prepare(`
        SELECT id,channel,amountFen,createdAt FROM reward_withdrawals
        WHERE status='pending' AND createdAt <= ? ORDER BY createdAt, id
      `).all(clock() - minAgeMs).map(row => ({ ...row }))
    },
    balance(session) {
      const id = person(session)
      return transaction(() => summary(id, shanghai.format(clock())), false)
    },
    checkIn(session) {
      const id = person(session)
      return transaction(() => {
        const day = shanghai.format(clock())
        const before = summary(id, day)
        if (before.checkedIn || before.earnedFen >= lifetimeFen) return { ...before, addedFen: 0 }
        requireBudget()
        if (!before.days) {
          check(capacity.get().participants < budgetFen / lifetimeFen, '本次活动名额已满', 409)
        }
        db.prepare('INSERT INTO daily_rewards(subject,day) VALUES (?,?)').run(id, day)
        return { ...summary(id, day), addedFen: dailyFen }
      })
    },
    // requestKey identifies one attempt. A transport retry must reuse this key.
    // Only a new user request after a definitive failure gets a fresh key.
    requestWithdrawal(session, channel, requestKey) {
      const id = person(session)
      check(channels.includes(channel), '仅支持微信和支付宝')
      check(typeof requestKey === 'string' && uuid.test(requestKey), '无效的请求编号')
      return transaction(() => {
        const old = replay.get(id, requestKey)
        if (old) {
          check(old.channel === channel, '请求编号已用于其他渠道', 409)
          return old
        }
        requireBudget()
        const merchant = Object.hasOwn(merchants, channel) && merchants[channel]
        check(merchant?.enabled === true && typeof merchant.merchantId === 'string' &&
          merchant.merchantId.trim(), '该渠道尚未开通提现', 503)
        const now = clock()
        check(summary(id, shanghai.format(now)).availableFen === lifetimeFen,
          '余额不足或已申请提现', 409)
        const orderId = randomUUID()
        db.prepare(`
          INSERT INTO reward_withdrawals(id,subject,requestKey,channel,amountFen,status,createdAt)
          VALUES (?,?,?,?,?,'pending',?)
        `).run(orderId, id, requestKey, channel, lifetimeFen, now)
        return byId.get(orderId)
      })
    },
    // Call only from trusted settlement code after authenticating the provider,
    // merchant, recipient binding and final result. Timeouts remain pending.
    // The merchant adapter must deduplicate submissions using the order id.
    recordFinalResult({ id, channel, amountFen, status }) {
      check(typeof id === 'string' && uuid.test(id), '无效的订单编号')
      check(status === 'paid' || status === 'failed', '需要明确的终态')
      return transaction(() => {
        const order = byId.get(id)
        check(order, '找不到提现单', 404)
        check(order.channel === channel && order.amountFen === amountFen, '渠道或金额不符', 409)
        if (order.status === status) return order
        check(order.status === 'pending', '提现状态冲突，请对账', 409)
        db.prepare('UPDATE reward_withdrawals SET status=?,settledAt=? WHERE id=?')
          .run(status, clock(), id)
        return byId.get(id)
      })
    },
  }
}
