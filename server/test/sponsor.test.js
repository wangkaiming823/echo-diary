import test from 'node:test'
import assert from 'node:assert/strict'
import {sponsorLink} from '../../dist/sponsor.js'

test('sponsor placements require explicit copy and a direct untracked HTTPS URL', () => {
  const campaign = {name:'品牌名称', copy:'一句简介', href:'https://example.org/about'}
  assert.deepEqual(sponsorLink({...campaign, extra:'discarded'}), campaign)
  for (const field of Object.keys(campaign)) {
    assert.equal(sponsorLink({...campaign,[field]:' '}), null)
  }
  for (const href of ['http://example.org','javascript:void(0)','//example.org',
    'https://example.org/?uid=1','https://example.org/#session','https://user@example.org']) {
    assert.equal(sponsorLink({...campaign, href}), null)
  }
  assert.equal(sponsorLink(null), null)
})
