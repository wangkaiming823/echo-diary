import test from 'node:test'
import assert from 'node:assert/strict'
import {claimStamp, rewardState} from '../../dist/rewards.js'
import {updateClub} from '../../dist/club.js'

const setup=()=>{
  const data=new Map()
  return { getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v) }
}
const scope='device/me', day=86400000
const start=Date.parse('2026-12-31T23:59:59.999+08:00')

test('local campaign counts Shanghai dates only once and scopes cosmetics by account',()=>{
  const storage=setup()
  assert.throws(()=>updateClub(storage,scope,'cat',start))
  assert.equal(claimStamp(storage,scope,start).days,1)
  assert.equal(claimStamp(storage,scope,start).days,1)
  assert.equal(updateClub(storage,scope,'cat',start).look.id,'cat')
  assert.equal(rewardState(storage,'cloud/me',start).days,0)
  assert.equal(claimStamp(storage,scope,start+1).days,2)
  assert.equal(claimStamp(storage,scope,start+4*day).days,3)
  assert.throws(()=>updateClub(storage,scope,'bear',start+4*day))
})

test('ten days unlock the bear and old simulated receipts never affect the collection',()=>{
  const storage=setup()
  for(let i=0;i<12;i++) claimStamp(storage,scope,start+i*day)
  const now=start+12*day
  const result=rewardState(storage,scope,now)
  assert.equal(result.days,10)
  assert.equal(result.complete,true)
  storage.setItem(result.key+'/simulated','支付宝')
  assert.deepEqual(claimStamp(storage,scope,now),result)
  assert.equal('previewFen' in result,false)
  assert.equal(updateClub(storage,scope,'bear',now).look.id,'bear')
})

test('invalid dates, duplicates and future days are skipped',()=>{
  const s=setup()
  s.setItem(rewardState(s,scope).key,JSON.stringify(['bad','2026-02-31','2026-12-30','2026-12-30','2027-01-01']))
  assert.equal(rewardState(s,scope,start).days,1)
})
