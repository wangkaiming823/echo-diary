import test from 'node:test'
import assert from 'node:assert/strict'
import {clubState,updateClub} from '../../dist/club.js'

const fake = () => {
  const data = new Map()
  return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
}
test('all non-stamp outfits can be worn without a trial and never expire',()=>{
  const storage=fake(), t=1800000000000
  const a='device/alice'
  for (const id of ['classic','sprout','night','bloom']) {
    assert.equal(updateClub(storage,a,id,t).look.id,id)
    assert.equal(clubState(storage,a,t+100*86400000).look.id,id)
  }
  assert.equal(clubState(storage,'cloud/alice',t).look.id,'classic')
  assert.throws(()=>updateClub(storage,a,'trial',t))
  assert.throws(()=>updateClub(storage,a,'unknown',t))
})
test('old outfits survive trial expiry, invalid preferences fall back to classic',()=>{
  const storage=fake(), key=clubState(storage,'a').key
  storage.setItem(key,'{"trial":1,"look":"bloom"}')
  assert.equal(clubState(storage,'a').look.id,'bloom')
  for(const value of ['broken','{"look":"bear"}','{"trial":9999999999999}']){
    storage.setItem(key,value)
    assert.equal(clubState(storage,'a').look.id,'classic')
  }
})
