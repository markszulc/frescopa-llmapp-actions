const test = require('node:test')
const assert = require('node:assert/strict')

const handler = require('../actions/explore-fr-scopa-atelier/index.js')
const example = require('../eds/example.json')
const expected = require('../eds/explore-fr-scopa-atelier.json')
const DATA = require('../actions/explore-fr-scopa-atelier/data.json')
const fixture = require('../fixture.json')

test('example arguments reproduce eds/explore-fr-scopa-atelier.json', async () => {
    const res = await handler(example.arguments)
    assert.deepEqual(res.structuredContent, expected)
    assert.deepEqual(res.structuredContent.records.map((r) => r.id), example.record_ids)
})

test('data.json matches fixture dataset records', () => {
    assert.deepEqual(DATA, fixture.dataset.records)
})

test('content[0] is a text item', async () => {
    const res = await handler(example.arguments)
    assert.equal(res.content[0].type, 'text')
    assert.equal(typeof res.content[0].text, 'string')
    assert.deepEqual(Object.keys(res.content[0]).sort(), ['text', 'type'])
})

test('no required params: empty call returns every record in source order', async () => {
    const required = fixture.action.params.filter((p) => p.required)
    assert.equal(required.length, 0)
    const res = await handler({})
    assert.deepEqual(res.structuredContent, { arguments: {}, records: DATA })
})

test('wrong type for finish is rejected naming the param', async () => {
    const res = await handler({ finish: 7 })
    assert.deepEqual(res.structuredContent.records, [])
    assert.match(res.content[0].text, /finish/)
})

test('no-match call keeps the same top-level keys', async () => {
    const res = await handler({ finish: 'Mauve' })
    assert.deepEqual(Object.keys(res.structuredContent).sort(), Object.keys(expected).sort())
    assert.deepEqual(res.structuredContent.records, [])
    assert.deepEqual(res.structuredContent.arguments, { finish: 'Mauve' })
})

test('finish filters on finishes, case-insensitively', async () => {
    const res = await handler({ finish: 'charcoal' })
    const want = DATA.filter((r) => (r.finishes || []).some((f) => f.toLowerCase() === 'charcoal'))
    assert.ok(want.length > 0)
    assert.deepEqual(res.structuredContent.records, want)
})

test('comma-separated finish selects records holding either value', async () => {
    const res = await handler({ finish: 'Mauve, Terracotta' })
    const want = DATA.filter((r) => (r.finishes || []).includes('Terracotta'))
    assert.ok(want.length > 0)
    assert.deepEqual(res.structuredContent.records, want)
    const both = await handler({ finish: 'Cream,Charcoal' })
    assert.deepEqual(both.structuredContent.records, DATA.filter((r) => (r.finishes || []).some((f) => f === 'Cream' || f === 'Charcoal')))
})

test('cart_id is context only and unknown keys are dropped', async () => {
    const res = await handler({ cart_id: 'cart-123', bogus: 'x' })
    assert.deepEqual(res.structuredContent.arguments, { cart_id: 'cart-123' })
    assert.deepEqual(res.structuredContent.records, DATA)
    assert.deepEqual(Object.keys(res.structuredContent).sort(), ['arguments', 'records'])
})

test('records are the same whole objects, not copies', async () => {
    const res = await handler({ finish: 'Cream' })
    for (const r of res.structuredContent.records) {
        assert.ok(DATA.includes(r))
    }
})
