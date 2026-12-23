import test from 'node:test'
import assert from 'node:assert/strict'
import {printFields, printLines} from '../../dist/moment-print.js'
import {sampleLibrary} from '../../dist/storage.js'

const now = Date.now()
const note = {id:'d', account:'小禾', time:now, mood:1, content:'  夜市里看见有人在捏面人。 '}
const image = new Blob(['photo'],{type:'image/jpeg'})
const next = new Blob(['second'],{type:'image/png'})
const row = {...note, media:[
  {type:'image/png', url:'https://example.org/photo.png'},
  {type:'image/svg+xml', blob:new Blob(['<svg/>'], {type:'image/svg+xml'})},
  {blob:new Blob([], {type:'image/jpeg'})},
  {blob:image, name:'我家的照片.jpg'},
  {blob:new Blob(['audio'], {type:'audio/mp4'})},
  {blob:next},
]}

test('postcard defaults omit body, photos, author, attachment names and addresses', () => {
  const expected = {date:new Date(now), mood:1, hasText:true, count:2, quote:'', image:undefined}
  assert.deepEqual(printFields(row),expected)
  assert.deepEqual(printFields(row,{hide:null,photo:'false'}),expected)
  assert.equal(printFields({...note,media:{}}).count,0)
  assert.equal(printFields({...note,content:' '}).hasText,false)
})

test('photo and text permissions are independent and selecting another image is explicit', () => {
  const hidden = printFields(row)
  assert.deepEqual(printFields(row,{hide:false}),{...hidden,quote:note.content.trim()})
  assert.deepEqual(printFields(row,{photo:true}),{...hidden,image})
  assert.deepEqual(printFields(row,{photo:true,index:1,hide:false}),
    {...hidden,image:next,quote:note.content.trim()})
  assert.deepEqual(printFields(row,{photo:true,index:2}),hidden)
  assert.deepEqual(printFields(row),hidden)
})

test('postcards cannot be made from capsules, samples, locked or invalid rows', () => {
  for (const entry of [null, ...sampleLibrary(), {...note,openAt:now+60000},
    {...note,openAt:now-60000}, {...note,openAt:now-60000,seen:true},
    {...note,locked:true}, {...note,time:NaN}, {...note,mood:9}]) {
    assert.equal(printFields(entry,{photo:true,hide:false}),null)
  }
})

test('the excerpt keeps emoji intact and reserves space for a visible ellipsis', () => {
  const segmenter = new Intl.Segmenter('zh-CN')
  const fits = s => [...segmenter.segment(s)].length <= 3
  assert.deepEqual(printLines('  拍下👩‍👧\n\n  了 ',fits),{lines:['拍下👩‍👧','了'],shortened:false})
  assert.deepEqual(printLines('一二三四五六七八九',fits),{lines:['一二三','四五六','七八九'],shortened:false})
  assert.deepEqual(printLines('一二三四五六七👩‍👧九十',fits),{lines:['一二三','四五六','七👩‍👧…'],shortened:true})
})
