const test = require('node:test')
const assert = require('node:assert/strict')

const handler = require('../actions/compare-atelier-bundles/index.js')
const example = require('../eds/example.json')
const expected = require('../eds/compare-atelier-bundles.json')
const fixture = require('../fixture.json')

const RECORDS = fixture.dataset.records
const ids = (res) => res.structuredContent.records.map((r) => r.id)

test('example arguments reproduce eds/compare-atelier-bundles.json', async () => {
    const res = await handler(example.arguments)
    assert.deepEqual(res.structuredContent, expected)
    assert.deepEqual(ids(res), example.record_ids)
})

test('content[0] is a text item', async () => {
    const res = await handler(example.arguments)
    assert.equal(res.content[0].type, 'text')
    assert.equal(typeof res.content[0].text, 'string')
    assert.deepEqual(Object.keys(res.content[0]).sort(), ['text', 'type'])
})

test('missing required bundle_names returns no records and names the param', async () => {
    const res = await handler({ cart_id: 'cart-1' })
    assert.deepEqual(res.structuredContent.records, [])
    assert.match(res.content[0].text, /bundle_names/)
    assert.deepEqual(res.structuredContent.arguments, { cart_id: 'cart-1' })
    const res2 = await handler()
    assert.deepEqual(res2.structuredContent, { arguments: {}, records: [] })
    assert.match(res2.content[0].text, /bundle_names/)
})

test('wrong type for bundle_names is rejected', async () => {
    const res = await handler({ bundle_names: 42 })
    assert.deepEqual(res.structuredContent.records, [])
    assert.match(res.content[0].text, /bundle_names/)
})

test('no-match call keeps the same top-level keys', async () => {
    const res = await handler({ bundle_names: 'Nonexistent bundle' })
    assert.deepEqual(Object.keys(res.structuredContent).sort(), Object.keys(expected).sort())
    assert.deepEqual(res.structuredContent.records, [])
})

test('bundle_names filters on its own, case-insensitively', async () => {
    for (const r of RECORDS) {
        const res = await handler({ bundle_names: r.name.toUpperCase() })
        assert.deepEqual(ids(res), RECORDS.filter((x) => x.name.toLowerCase() === r.name.toLowerCase()).map((x) => x.id))
        assert.deepEqual(res.structuredContent.records[0], r)
    }
})

test('comma-separated bundle_names selects both records', async () => {
    const a = RECORDS[1]
    const b = RECORDS[2]
    const res = await handler({ bundle_names: `${a.name} , ${b.name}` })
    assert.deepEqual(ids(res), [a.id, b.id])
})

test('unbound cart_id is context only and passed through', async () => {
    const res = await handler({ ...example.arguments, cart_id: 'cart-xyz', extra: 'drop me' })
    assert.deepEqual(res.structuredContent.records, expected.records)
    assert.deepEqual(res.structuredContent.arguments, { ...example.arguments, cart_id: 'cart-xyz' })
})

test('no compare_options key since the example sets no compare_field', async () => {
    assert.equal(example.compare_field, undefined)
    const res = await handler(example.arguments)
    assert.equal('compare_options' in res.structuredContent, false)
})
