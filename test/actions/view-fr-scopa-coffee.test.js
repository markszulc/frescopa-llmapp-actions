'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const handler = require('../actions/view-fr-scopa-coffee/index.js')
const example = require('../eds/example.json')
const expected = require('../eds/view-fr-scopa-coffee.json')
const fixture = require('../fixture.json')

const RECORDS = fixture.dataset.records
const ids = (res) => res.structuredContent.records.map((r) => r.id)

test('example arguments reproduce eds/view-fr-scopa-coffee.json', async () => {
    const res = await handler(example.arguments)
    assert.deepEqual(res.structuredContent, expected)
    assert.deepEqual(ids(res), example.record_ids)
})

test('content[0] is a text block', async () => {
    const res = await handler(example.arguments)
    assert.equal(res.content[0].type, 'text')
    assert.equal(typeof res.content[0].text, 'string')
    assert.deepEqual(Object.keys(res.content[0]).sort(), ['text', 'type'])
})

test('missing coffee_id returns no records and names the param', async () => {
    const res = await handler({ cart_id: 'cart-1' })
    assert.deepEqual(res.structuredContent.records, [])
    assert.deepEqual(res.structuredContent.arguments, { cart_id: 'cart-1' })
    assert.match(res.content[0].text, /coffee_id/)
    const empty = await handler()
    assert.deepEqual(empty.structuredContent, { arguments: {}, records: [] })
    assert.match(empty.content[0].text, /coffee_id/)
})

test('wrong type for coffee_id is rejected naming the param', async () => {
    const res = await handler({ coffee_id: 42 })
    assert.deepEqual(res.structuredContent.records, [])
    assert.match(res.content[0].text, /coffee_id/)
})

test('no-match call keeps the same top-level keys', async () => {
    const res = await handler({ coffee_id: 'does-not-exist' })
    assert.deepEqual(Object.keys(res.structuredContent).sort(), Object.keys(expected).sort())
    assert.deepEqual(res.structuredContent.records, [])
    assert.ok(!('compare_options' in res.structuredContent))
})

test('coffee_id filters on its own, case-insensitively, returning whole records', async () => {
    for (const rec of RECORDS) {
        const res = await handler({ coffee_id: rec.coffee_id.toUpperCase() })
        assert.deepEqual(res.structuredContent.records, [rec])
    }
})

test('comma-separated coffee_id selects both records in source order', async () => {
    const res = await handler({ coffee_id: 'colombian, ethiopian' })
    assert.deepEqual(ids(res), ['coffees-2', 'coffees-3'])
})

test('cart_id is context only: kept in arguments, never filters', async () => {
    const res = await handler({ coffee_id: 'ethiopian', cart_id: 'cart-xyz' })
    assert.deepEqual(res.structuredContent.arguments, { coffee_id: 'ethiopian', cart_id: 'cart-xyz' })
    assert.deepEqual(ids(res), ['coffees-2'])
})

test('unknown keys are dropped from arguments', async () => {
    const res = await handler({ coffee_id: 'cof-mb', extra: 'x' })
    assert.deepEqual(res.structuredContent.arguments, { coffee_id: 'cof-mb' })
    assert.deepEqual(Object.keys(res.structuredContent).sort(), ['arguments', 'records'])
})
