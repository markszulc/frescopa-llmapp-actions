'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const handler = require('../actions/manage-shopping-cart/index.js')
const { createHandler } = handler
const example = require('../eds/example.json')
const expected = require('../eds/manage-shopping-cart.json')
const DATA = require('../actions/manage-shopping-cart/data.json')
const fixture = require('../fixture.json')

const ALL_IDS = DATA.map((r) => r.id)

// Test-only in-memory adapter with versioned writes; not a production store.
function memoryStore() {
    const carts = new Map()
    const key = (scope, id) => `${scope}\u0000${id}`
    return {
        carts,
        async get(scope, id) {
            const c = carts.get(key(scope, id))
            return c ? JSON.parse(JSON.stringify(c)) : null
        },
        async put(scope, cart, { expectedVersion }) {
            const current = carts.get(key(scope, cart.cart_id))
            const version = current ? current.version : 0
            if (version !== expectedVersion) return { ok: false, conflict: true }
            carts.set(key(scope, cart.cart_id), { ...JSON.parse(JSON.stringify(cart)), version: version + 1 })
            return { ok: true, version: version + 1 }
        },
    }
}

function stateful(store = memoryStore()) {
    let n = 0
    return { store, run: createHandler({ store, newId: () => `cart-${++n}` }) }
}

const ctx = { scope: 'app:user-a' }

test('example arguments reproduce eds/manage-shopping-cart.json exactly', async () => {
    const res = await handler(example.arguments)
    assert.deepEqual(res.structuredContent, expected)
    assert.deepEqual(res.structuredContent.records.map((r) => r.id), example.record_ids)
})

test('content[0] is a single text block', async () => {
    const res = await handler(example.arguments)
    assert.equal(res.content.length, 1)
    assert.equal(res.content[0].type, 'text')
    assert.equal(typeof res.content[0].text, 'string')
    assert.deepEqual(Object.keys(res.content[0]).sort(), ['text', 'type'])
    assert.match(res.content[0].text, /simulat/i)
})

test('no param is required: an empty call still returns the canonical shape', async () => {
    assert.equal(fixture.action.params.filter((p) => p.required).length, 0)
    const res = await handler({})
    assert.deepEqual(Object.keys(res.structuredContent).sort(), Object.keys(expected).sort())
    assert.deepEqual(res.structuredContent.arguments, {})
})

test('type failures return records [] and name the param', async () => {
    for (const [name, bad] of [['quantity', '2'], ['quantity', 1.5], ['cart_id', 7], ['item_id', null]]) {
        const res = await handler({ ...example.arguments, [name]: bad })
        assert.deepEqual(res.structuredContent.records, [])
        assert.ok(res.content[0].text.includes(name), `${name} named`)
        assert.deepEqual(Object.keys(res.structuredContent).sort(), Object.keys(expected).sort())
    }
})

test('unknown keys are dropped and argument values are unchanged', async () => {
    const res = await handler({ ...example.arguments, price: '$0', extra: 1 })
    assert.deepEqual(res.structuredContent.arguments, example.arguments)
})

test('a no-match / invalid item call keeps the same top-level keys', async () => {
    const res = await handler({ operation: 'add', item_id: 'no-such-coffee', variant_id: 'Ground', quantity: 1 })
    assert.deepEqual(Object.keys(res.structuredContent).sort(), Object.keys(expected).sort())
    assert.match(res.content[0].text, /item_id/)
})

test('params_binding is empty: no param filters the catalog', async () => {
    assert.deepEqual(fixture.action.params_binding, {})
    const calls = [
        { item_id: 'ethiopian' },
        { item_id: 'cof-mb,ethiopian' },
        { operation: 'view', cart_id: 'x' },
        { operation: 'remove', cart_id: 'x', cart_line_id: 'cof-mb~ground' },
    ]
    for (const args of calls) {
        const res = await handler(args)
        assert.deepEqual(res.structuredContent.records.map((r) => r.id), ALL_IDS)
    }
})

test('stateless handler rejects invalid operations and quantities by name', async () => {
    const cases = [
        [{ operation: 'checkout' }, 'operation'],
        [{ operation: 'add', item_id: 'cof-mb', variant_id: 'Ground', quantity: 0 }, 'quantity'],
        [{ operation: 'add', item_id: 'cof-mb', variant_id: 'Decaf' }, 'variant_id'],
        [{ operation: 'update', cart_id: 'c', cart_line_id: 'l' }, 'quantity'],
        [{ operation: 'remove', cart_id: 'c' }, 'cart_line_id'],
    ]
    for (const [args, name] of cases) {
        const res = await handler(args)
        assert.ok(res.content[0].text.includes(name), `${JSON.stringify(args)} names ${name}`)
        assert.ok(!/nothing was saved/.test(res.content[0].text))
    }
})

test('stateful: add starts a cart, repeated add increments, identity is preserved', async () => {
    const { run } = stateful()
    const first = await run({ operation: 'add', item_id: 'cof-mb', variant_id: 'ground', quantity: 1 }, ctx)
    const cart = first.structuredContent.cart
    assert.equal(cart.cart_id, 'cart-1')
    assert.deepEqual(cart.lines, [
        { cart_line_id: 'cof-mb~ground', item_id: 'cof-mb', variant_id: 'Ground', quantity: 1, record_id: 'coffees-1' },
    ])
    assert.equal(cart.subtotal, '$10')
    assert.equal(cart.subtotal_is_from, false)
    assert.equal(cart.currency, 'USD')

    const again = await run({ operation: 'add', cart_id: 'cart-1', item_id: 'COF-MB', variant_id: 'Ground', quantity: 2 }, ctx)
    assert.equal(again.structuredContent.cart.cart_id, 'cart-1')
    assert.equal(again.structuredContent.cart.lines.length, 1)
    assert.equal(again.structuredContent.cart.lines[0].quantity, 3)
    assert.equal(again.structuredContent.cart.subtotal, '$30')

    const other = await run({ operation: 'add', cart_id: 'cart-1', item_id: 'instant-blend', variant_id: 'Regular' }, ctx)
    assert.equal(other.structuredContent.cart.lines.length, 2)
    assert.equal(other.structuredContent.cart.subtotal, '$43')
    assert.equal(other.structuredContent.cart.subtotal_is_from, true)
})

test('stateful: caller-supplied prices are ignored (authoritative catalog)', async () => {
    const { run } = stateful()
    const res = await run({ operation: 'add', item_id: 'cof-mb', variant_id: 'Pods', quantity: 2, price: '$0' }, ctx)
    assert.equal(res.structuredContent.cart.subtotal, '$20')
    assert.ok(!('price' in res.structuredContent.arguments))
})

test('stateful: update, view and remove to empty', async () => {
    const { run } = stateful()
    await run({ operation: 'add', item_id: 'cof-mb', variant_id: 'Ground' }, ctx)
    const upd = await run({ operation: 'update', cart_id: 'cart-1', cart_line_id: 'cof-mb~ground', quantity: 4 }, ctx)
    assert.equal(upd.structuredContent.cart.lines[0].quantity, 4)
    const view = await run({ operation: 'view', cart_id: 'cart-1' }, ctx)
    assert.equal(view.structuredContent.cart.subtotal, '$40')
    const rem = await run({ operation: 'remove', cart_id: 'cart-1', cart_line_id: 'cof-mb~ground' }, ctx)
    assert.deepEqual(rem.structuredContent.cart.lines, [])
    assert.equal(rem.structuredContent.cart.subtotal, null)
    assert.equal(rem.structuredContent.cart.cart_id, 'cart-1')
})

test('stateful: invalid quantity and ids return an error and keep the last cart', async () => {
    const { run } = stateful()
    await run({ operation: 'add', item_id: 'cof-mb', variant_id: 'Ground' }, ctx)
    const zero = await run({ operation: 'update', cart_id: 'cart-1', cart_line_id: 'cof-mb~ground', quantity: 0 }, ctx)
    assert.equal(zero.structuredContent.error.code, 'invalid_quantity')
    assert.equal(zero.structuredContent.cart.lines[0].quantity, 1)
    const frac = await run({ operation: 'update', cart_id: 'cart-1', cart_line_id: 'cof-mb~ground', quantity: 1.5 }, ctx)
    assert.deepEqual(frac.structuredContent.records, [])
    const item = await run({ operation: 'add', cart_id: 'cart-1', item_id: 'espresso', variant_id: 'Ground' }, ctx)
    assert.equal(item.structuredContent.error.code, 'unknown_item')
    assert.equal(item.structuredContent.cart.lines.length, 1)
    const line = await run({ operation: 'remove', cart_id: 'cart-1', cart_line_id: 'nope' }, ctx)
    assert.equal(line.structuredContent.error.code, 'unknown_line')
    assert.equal(line.structuredContent.cart.lines.length, 1)
})

test('stateful: carts are isolated by scope', async () => {
    const { run } = stateful()
    await run({ operation: 'add', item_id: 'cof-mb', variant_id: 'Ground' }, ctx)
    const res = await run({ operation: 'view', cart_id: 'cart-1' }, { scope: 'app:user-b' })
    assert.equal(res.structuredContent.error.code, 'cart_not_found')
    assert.ok(!('cart' in res.structuredContent))
    const noScope = await run({ operation: 'view', cart_id: 'cart-1' }, {})
    assert.equal(noScope.structuredContent.error.code, 'unauthorized')
})

test('stateful: missing or failing storage fails explicitly, never fake success', async () => {
    const none = await createHandler({})({ operation: 'add', item_id: 'cof-mb', variant_id: 'Ground' }, ctx)
    assert.equal(none.structuredContent.error.code, 'storage_unavailable')
    assert.ok(!('cart' in none.structuredContent))
    const broken = createHandler({
        store: { get: async () => null, put: async () => { throw new Error('down') } },
        newId: () => 'c',
    })
    const res = await broken({ operation: 'add', item_id: 'cof-mb', variant_id: 'Ground' }, ctx)
    assert.equal(res.structuredContent.error.code, 'storage_error')
    assert.ok(!('cart' in res.structuredContent))
})

test('stateful: stale writes are rejected as conflicts', async () => {
    const { store, run } = stateful()
    await run({ operation: 'add', item_id: 'cof-mb', variant_id: 'Ground' }, ctx)
    const realGet = store.get
    store.get = async (scope, id) => {
        const c = await realGet(scope, id)
        await store.put(scope, { cart_id: c.cart_id, lines: [] }, { expectedVersion: c.version })
        return c
    }
    const res = await run({ operation: 'update', cart_id: 'cart-1', cart_line_id: 'cof-mb~ground', quantity: 2 }, ctx)
    assert.equal(res.structuredContent.error.code, 'conflict')
})
