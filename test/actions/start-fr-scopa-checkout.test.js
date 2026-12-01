const test = require('node:test')
const assert = require('node:assert/strict')
const handler = require('../actions/start-fr-scopa-checkout/index.js')
const example = require('../eds/example.json')
const expected = require('../eds/start-fr-scopa-checkout.json')
const fixture = require('../fixture.json')

const ids = (res) => res.structuredContent.records.map((r) => r.id)

test('example arguments reproduce eds/start-fr-scopa-checkout.json', async () => {
    const res = await handler(example.arguments)
    assert.deepEqual(res.structuredContent, expected)
    assert.deepEqual(ids(res), example.record_ids)
})

test('content[0] is a text item', async () => {
    const res = await handler(example.arguments)
    assert.equal(res.content[0].type, 'text')
    assert.equal(typeof res.content[0].text, 'string')
    assert.deepEqual(Object.keys(res.content[0]).sort(), ['text', 'type'])
    assert.match(res.content[0].text, /simulat/i)
})

test('missing required cart_id returns no records and names the param', async () => {
    for (const args of [{}, { postal_code: '94103' }, { cart_id: '' }]) {
        const res = await handler(args)
        assert.deepEqual(res.structuredContent.records, [])
        assert.match(res.content[0].text, /cart_id/)
        assert.deepEqual(Object.keys(res.structuredContent).sort(), Object.keys(expected).sort())
    }
})

test('wrong types are rejected naming the param', async () => {
    let res = await handler({ cart_id: 42 })
    assert.deepEqual(res.structuredContent.records, [])
    assert.match(res.content[0].text, /cart_id/)
    res = await handler({ cart_id: 'c1', postal_code: 94103 })
    assert.deepEqual(res.structuredContent.records, [])
    assert.match(res.content[0].text, /postal_code/)
})

test('unknown keys are dropped from arguments', async () => {
    const res = await handler({ cart_id: 'c1', bogus: 'x' })
    assert.deepEqual(res.structuredContent.arguments, { cart_id: 'c1' })
})

test('unbound params never filter: any cart_id/postal_code returns all records in source order', async () => {
    const all = fixture.dataset.records.map((r) => r.id)
    for (const args of [{ cart_id: 'other' }, { cart_id: 'a,b', postal_code: 'zzz' }, { cart_id: 'x', postal_code: '00000' }]) {
        const res = await handler(args)
        assert.deepEqual(ids(res), all)
        assert.deepEqual(res.structuredContent.arguments, args)
        assert.deepEqual(Object.keys(res.structuredContent).sort(), Object.keys(expected).sort())
    }
})

test('records are whole dataset objects', async () => {
    const res = await handler(example.arguments)
    assert.deepEqual(res.structuredContent.records, fixture.dataset.records)
})
