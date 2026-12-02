const test = require('node:test')
const assert = require('node:assert/strict')

const handler = require('../actions/browse-fr-scopa-coffee/index.js')
const example = require('../eds/example.json')
const expected = require('../eds/browse-fr-scopa-coffee.json')
const fixture = require('../fixture.json')

const ids = (result) => result.structuredContent.records.map((r) => r.id)

test('example arguments reproduce eds/browse-fr-scopa-coffee.json (parity)', async () => {
    const result = await handler(example.arguments)
    assert.deepEqual(result.structuredContent, expected)
    assert.deepEqual(ids(result), example.record_ids)
})

test('content[0] is a text item', async () => {
    const result = await handler(example.arguments)
    assert.equal(result.content[0].type, 'text')
    assert.equal(typeof result.content[0].text, 'string')
    assert.deepEqual(Object.keys(result.content[0]).sort(), ['text', 'type'])
})

test('no required params: every call without args returns all records in source order', async () => {
    const required = fixture.action.params.filter((p) => p.required)
    assert.equal(required.length, 0)
    const result = await handler({})
    assert.deepEqual(ids(result), fixture.dataset.records.map((r) => r.id))
    assert.deepEqual(result.structuredContent.arguments, {})
})

test('invalid type is rejected with empty records naming the param', async () => {
    const result = await handler({ limit: 'three' })
    assert.deepEqual(result.structuredContent.records, [])
    assert.match(result.content[0].text, /limit/)
})

test('no-match call returns the same top-level keys as the example', async () => {
    const result = await handler({ format: 'Espresso' })
    assert.deepEqual(result.structuredContent.records, [])
    assert.deepEqual(Object.keys(result.structuredContent).sort(), Object.keys(expected).sort())
    assert.deepEqual(Object.keys(result).sort(), ['content', 'structuredContent'])
})

test('category filters on its own, case-insensitively', async () => {
    assert.deepEqual(ids(await handler({ category: 'Instant' })), ['coffees-5', 'coffees-6'])
    assert.deepEqual(ids(await handler({ category: 'single origin' })), ['coffees-2', 'coffees-3', 'coffees-4'])
})

test('format filters on its own through the formats list', async () => {
    assert.deepEqual(ids(await handler({ format: 'Decaf' })), ['coffees-6'])
    assert.deepEqual(ids(await handler({ format: 'raw bean' })), ['coffees-2', 'coffees-3', 'coffees-4'])
})

test('comma-separated bound string values select both records', async () => {
    assert.deepEqual(ids(await handler({ category: 'Blends & roasts, Instant' })), ['coffees-1', 'coffees-5', 'coffees-6'])
    assert.deepEqual(ids(await handler({ format: 'Regular,Decaf' })), ['coffees-5', 'coffees-6'])
})

test('unbound params are context only and unknown keys are dropped', async () => {
    const result = await handler({ format: 'Ground', query: 'zzz', sort: 'price', limit: 1, cart_id: 'c-1', foo: 'bar' })
    assert.deepEqual(ids(result), example.record_ids)
    assert.deepEqual(result.structuredContent.arguments, { format: 'Ground', query: 'zzz', sort: 'price', limit: 1, cart_id: 'c-1' })
})

test('records are whole objects from the dataset', async () => {
    const result = await handler({ category: 'Instant' })
    const byId = Object.fromEntries(fixture.dataset.records.map((r) => [r.id, r]))
    for (const r of result.structuredContent.records) assert.deepEqual(r, byId[r.id])
})
