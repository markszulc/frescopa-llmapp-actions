const test = require('node:test')
const assert = require('node:assert/strict')
const handler = require('../actions/book-atelier-tour/index.js')
const example = require('../eds/example.json')
const expected = require('../eds/book-atelier-tour.json')
const DATA = require('../actions/book-atelier-tour/data.json')

const ids = (res) => res.structuredContent.records.map((r) => r.id)

test('example arguments reproduce eds/book-atelier-tour.json', async () => {
    const res = await handler(example.arguments)
    assert.deepEqual(res.structuredContent, expected)
    assert.deepEqual(ids(res), example.record_ids)
})

test('content[0] is a text block', async () => {
    const res = await handler(example.arguments)
    assert.equal(res.content[0].type, 'text')
    assert.equal(typeof res.content[0].text, 'string')
    assert.deepEqual(Object.keys(res.content[0]).sort(), ['text', 'type'])
    assert.match(res.content[0].text, /simulation/i)
})

test('no required params: empty call returns every record in source order', async () => {
    const res = await handler()
    assert.deepEqual(ids(res), DATA.map((r) => r.id))
    assert.deepEqual(res.structuredContent.arguments, {})
})

test('invalid type for guests returns no records and names the param', async () => {
    const res = await handler({ guests: 'two' })
    assert.deepEqual(res.structuredContent.records, [])
    assert.match(res.content[0].text, /guests/)
    assert.deepEqual(Object.keys(res.structuredContent).sort(), Object.keys(expected).sort())
})

test('invalid type for location returns no records and names the param', async () => {
    const res = await handler({ location: 42 })
    assert.deepEqual(res.structuredContent.records, [])
    assert.match(res.content[0].text, /location/)
})

test('no-match call keeps the same top-level keys', async () => {
    const res = await handler({ location: 'Nowhere, ZZ' })
    assert.deepEqual(res.structuredContent.records, [])
    assert.deepEqual(Object.keys(res.structuredContent).sort(), Object.keys(expected).sort())
    assert.deepEqual(res.structuredContent.arguments, { location: 'Nowhere, ZZ' })
})

test('location filters on its own, case-insensitively, whole value with comma', async () => {
    const res = await handler({ location: 'boston, ma' })
    assert.deepEqual(ids(res), DATA.filter((r) => r.location === 'Boston, MA').map((r) => r.id))
    assert.equal(ids(res).length, 1)
})

test('cafe_id filters on its own', async () => {
    const res = await handler({ cafe_id: 'fréscopa-rino' })
    assert.deepEqual(ids(res), DATA.filter((r) => r.cafe_id === 'fréscopa-rino').map((r) => r.id))
    assert.equal(ids(res).length, 1)
})

test('comma-separated cafe_id selects both records in source order', async () => {
    const res = await handler({ cafe_id: 'fréscopa-ballard, the-fréscopa-flagship' })
    assert.deepEqual(ids(res), DATA.filter((r) => ['fréscopa-ballard', 'the-fréscopa-flagship'].includes(r.cafe_id)).map((r) => r.id))
    assert.equal(ids(res).length, 2)
})

test('bound params combine; contradictory location and cafe_id match nothing', async () => {
    const res = await handler({ location: 'Chicago, IL', cafe_id: 'fréscopa-rino' })
    assert.deepEqual(res.structuredContent.records, [])
})

test('unknown keys are dropped and unbound params do not filter', async () => {
    const res = await handler({ bogus: 1, name: 'Ada', email: 'ada@example.com', focus: 'Nope' })
    assert.deepEqual(res.structuredContent.arguments, { name: 'Ada', email: 'ada@example.com', focus: 'Nope' })
    assert.equal(ids(res).length, DATA.length)
})

test('records are whole objects from data.json', async () => {
    const res = await handler({ cafe_id: 'fréscopa-wynwood' })
    assert.deepEqual(res.structuredContent.records[0], DATA.find((r) => r.cafe_id === 'fréscopa-wynwood'))
})
