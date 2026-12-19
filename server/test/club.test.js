import test from 'node:test'
import assert from 'node:assert/strict'
import {clubState,updateClub} from '../../dist/club.js'

const fake = () => {
  const data = new Map()
  return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
}
test('a beta trial is explicit, scoped, non-renewing and expires at the exact boundary',()=>{
  const storage=fake(), t=1800000000000, end=t+7*86400000
  const a='device/alice'
  assert.equal(clubState(storage,a,t).used,false)
  assert.throws(()=>updateClub(storage,a,'night',t))
  assert.equal(updateClub(storage,a,'sprout',t).look.id,'sprout')
  assert.equal(updateClub(storage,a,'trial',t).until,end)
  assert.equal(updateClub(storage,a,'night',t+1).look.id,'night')
  assert.equal(clubState(storage,'cloud/alice',t+1).plus,false)
  assert.equal(clubState(storage,a,end-1).plus,true)
  assert.equal(clubState(storage,a,end).look.id,'classic')
  assert.equal(updateClub(storage,a,'trial',end+1).plus,false)
  assert.equal(updateClub(storage,a,'sprout',end+1).used,true)
})
test('corrupt preference never turns on membership',()=>{
  const storage=fake(), key=clubState(storage,'a').key
  for(const value of ['broken','{"trial":true,"look":"bloom"}','{"trial":9999999999999}']){
    storage.setItem(key,value)
    const state=clubState(storage,'a')
    assert.equal(state.plus,false)
    assert.equal(state.look.id,'classic')
  }
})
