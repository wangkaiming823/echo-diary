import test from 'node:test'
import assert from 'node:assert/strict'
import {getEventListeners} from 'node:events'
import {mountSponsor, sponsorLink, sponsorSchedule} from '../../dist/sponsor.js'

const creative = {name:'品牌名称', copy:'一句简介', href:'https://example.org/about'}
const first = {...creative, startsAt:'2027-01-01T08:00:00+08:00', endsAt:'2027-01-01T00:00:01Z'}
const second = {...creative, name:'下一家', startsAt:first.endsAt, endsAt:'2027-01-01T00:00:02Z'}
const start = Date.parse(first.startsAt)

test('sponsor placements require explicit copy and a direct untracked HTTPS URL', () => {
  assert.deepEqual(sponsorLink({...creative, extra:'discarded'}), creative)
  for (const field of Object.keys(creative)) {
    assert.equal(sponsorLink({...creative,[field]:' '}), null)
  }
  for (const href of ['http://example.org','javascript:void(0)','//example.org',
    'https://example.org/?uid=1','https://example.org/#session','https://user@example.org',
    'https://example.org:443','https://example.org?','https://example.org/#',
    'https://@example.org','https://example.org/\n','https://example.org/%0a',
    'https://127.0.0.1','https://localhost','https://example.org/' + 'a'.repeat(512)]) {
    assert.equal(sponsorLink({...creative, href}), null, href)
  }
  assert.equal(sponsorLink(null), null)
  for (const [key, limit] of [['name',16], ['copy',42]]) {
    const text = '🌟'.repeat(limit)
    assert.equal(sponsorLink({...creative, [key]:text})[key], text)
    assert.equal(sponsorLink({...creative, [key]:text+'字'}), null)
    assert.equal(sponsorLink({...creative, [key]:'一\n二'}), null)
  }
})

test('only valid non-overlapping schedules are accepted, regardless of the input order', () => {
  assert.deepEqual(sponsorSchedule([second, first]).map(slot => slot.start), [start, start+1000])
  for (const invalid of [
    null, creative, {...first, href:'https://example.org/?ref=id'},
    {...second, startsAt:'2027-01-01T08:00:00.999+08:00'},
    {...second, startsAt:second.endsAt}, {...second, endsAt:first.startsAt},
    {...second, endsAt:'2027-01-02T00:00:00'}, {...second, endsAt:'2027-02-29T00:00:00Z'},
    {...second, endsAt:'2027-01-02T00:00:00+19:00'},
  ]) {
    assert.deepEqual(sponsorSchedule([first, invalid]), [])
  }
  assert.deepEqual(sponsorSchedule(null), [])
})

function setup(t, offline = false) {
  t.mock.timers.enable({apis:['setTimeout','Date'], now:start-1})
  class Element {
    children = []
    constructor(tag) { this.tag = tag }
    setAttribute(key, value) { this[key] = value }
    append(...nodes) { this.children.push(...nodes) }
    replaceChildren(...nodes) { this.children = nodes }
    remove() { this.removed = true }
  }
  const root = new Element('div')
  const document = Object.assign(new EventTarget(), {
    createElement: tag => new Element(tag),
    querySelector: selector => offline && selector === 'meta[name=echo-offline]',
  })
  const window = new EventTarget()
  Object.assign(globalThis, {document, window, sessionStorage: new Map()})
  sessionStorage.getItem = sessionStorage.get
  sessionStorage.setItem = sessionStorage.set
  Object.defineProperty(navigator, 'onLine', {value:true, configurable:true, writable:true})
  t.after(() => {
    delete globalThis.window
    delete globalThis.document
    delete globalThis.sessionStorage
    delete navigator.onLine
  })
  return root
}

test('a mounted card rotates on [start, end), suspends offline and stops after teardown', t => {
  const root = setup(t)
  const dispose = mountSponsor(root, {campaigns:[second, first], onPlus: t.mock.fn()})
  const [card] = root.children
  const link = () => card.children[0]
  assert.equal(link().tag, 'button')
  t.mock.timers.tick(1)
  assert.equal(link().href, first.href)
  assert.equal(link().referrerPolicy, 'no-referrer')
  assert.equal(link().rel, 'noopener noreferrer sponsored')
  t.mock.timers.tick(1000)
  assert.equal(link().children[1].textContent, second.name)
  navigator.onLine = false
  window.dispatchEvent(new Event('offline'))
  assert.equal(link().tag, 'button')
  navigator.onLine = true
  window.dispatchEvent(new Event('online'))
  assert.equal(link().tag, 'a')
  t.mock.timers.tick(1000)
  assert.equal(link().tag, 'button')
  dispose()
  assert.ok(card.removed)
  for (const event of ['pageshow', 'online', 'offline']) {
    assert.equal(getEventListeners(window, event).length, 0)
  }
  assert.equal(getEventListeners(document, 'visibilitychange').length, 0)
})

test('a suspended tab cannot follow a stale link even before its timer fires', t => {
  const root = setup(t)
  const dispose = mountSponsor(root, {campaigns:[first]})
  t.mock.timers.tick(1)
  const [card] = root.children
  t.mock.timers.setTime(start+1200)
  const click = new Event('click', {cancelable:true})
  card.children[0].onclick(click)
  assert.ok(click.defaultPrevented)
  assert.equal(card.children[0].tag, 'div')
  dispose()
})

test('offline packages show only house promotion, even with a signed placement', t => {
  const root = setup(t, true)
  t.mock.timers.tick(1)
  const onPlus = t.mock.fn()
  const dispose = mountSponsor(root, {campaigns:[first], onPlus})
  const link = root.children[0].children[0]
  assert.equal(link.tag, 'button')
  link.onclick()
  assert.equal(onPlus.mock.callCount(), 1)
  assert.equal(getEventListeners(window, 'online').length, 0)
  dispose()
})

test('close cancels pending changes and persists for the session', t => {
  const root = setup(t)
  const dispose = mountSponsor(root, {campaigns:[first]})
  const [card] = root.children
  const [house, close] = card.children
  close.onclick()
  assert.ok(card.removed)
  assert.equal(sessionStorage.getItem('echo-sponsor-dismissed-v1'), '1')
  t.mock.timers.tick(1)
  assert.equal(card.children[0], house)
  assert.equal(getEventListeners(document, 'visibilitychange').length, 0)
  dispose()
  mountSponsor(root, {campaigns:[first]})
  assert.equal(root.children.length, 1)
})
