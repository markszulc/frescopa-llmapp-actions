'use strict'

// MCP action handler for manage-shopping-cart (llm-apps-boilerplate layout).
//
// State mode (surface brief): app-owned persistent cart. Persistence needs a
// server-side storage adapter, isolated per app/user, that this fixture does
// not supply. The default export therefore has no store: it validates the call
// against the authoritative catalog and returns the canonical result
// `{ arguments, records }`, and its content says plainly that nothing was
// saved (a simulation). `createHandler({ store })` wires a real adapter and
// then also returns the `cart` (and optional `error`) object the surface brief
// defines. No checkout, payment or inventory reservation happens here.


const DATA = Array.from(require('./data.json'))

const PARAMS = {
    operation: 'string',
    cart_id: 'string',
    item_id: 'string',
    variant_id: 'string',
    cart_line_id: 'string',
    quantity: 'integer',
}

const OPERATIONS = ['view', 'add', 'update', 'remove']
const CURRENCY = 'USD'
const MAX_QUANTITY = 99

// Dependency-free cart id generator. Ids are identities, not secrets: access
// is enforced by the store's per-scope isolation, never by guessing an id.
let idCounter = 0
function defaultNewId() {
    idCounter += 1
    return `cart-${Date.now().toString(36)}-${idCounter.toString(36)}`
}

function lower(value) {
    return String(value).trim().toLowerCase()
}

function typeOk(type, value) {
    if (type === 'string') return typeof value === 'string'
    if (type === 'integer') return typeof value === 'number' && Number.isInteger(value)
    return true
}

// Only params listed in action.params that the caller sent, values unchanged.
function knownArguments(args) {
    const known = {}
    if (!args || typeof args !== 'object') return known
    for (const name of Object.keys(PARAMS)) {
        if (Object.prototype.hasOwnProperty.call(args, name) && args[name] !== undefined) {
            known[name] = args[name]
        }
    }
    return known
}

function text(message) {
    return [{ type: 'text', text: message }]
}

function findItem(itemId) {
    const wanted = lower(itemId)
    return DATA.find((r) => r && r.coffee_id != null && lower(r.coffee_id) === wanted) || null
}

// Variant identity: an exact record variant id when the record has variants,
// otherwise one of its formats (every record's `variants` is empty here).
function findVariant(record, variantId) {
    const wanted = lower(variantId)
    const variants = Array.isArray(record.variants) ? record.variants : []
    for (const v of variants) {
        const id = v && typeof v === 'object' ? v.id ?? v.variant_id : v
        if (id != null && lower(id) === wanted) return String(id)
    }
    const formats = Array.isArray(record.formats) ? record.formats : []
    const match = formats.find((f) => f != null && lower(f) === wanted)
    return match == null ? null : String(match)
}

// "$10" -> { amount: 10, from: false }; "from $13" -> { amount: 13, from: true }.
function parsePrice(price) {
    if (typeof price !== 'string') return null
    const m = price.match(/(\d[\d,]*(?:\.\d+)?)/)
    if (!m) return null
    const amount = Number(m[1].replace(/,/g, ''))
    if (!Number.isFinite(amount)) return null
    return { amount, from: /\bfrom\b/i.test(price) }
}

function formatMoney(amount) {
    const rounded = Math.round(amount * 100) / 100
    return Number.isInteger(rounded) ? `$${rounded}` : `$${rounded.toFixed(2)}`
}

function lineIdFor(itemId, variantId) {
    return `${lower(itemId)}~${lower(variantId).replace(/\s+/g, '-')}`
}

// Authoritative totals: prices come from the catalog, never from the caller.
function priceCart(cart) {
    let subtotal = 0
    let from = false
    let priced = true
    for (const line of cart.lines) {
        const record = DATA.find((r) => r.id === line.record_id)
        const price = record ? parsePrice(record.price) : null
        if (!price) {
            priced = false
            continue
        }
        subtotal += price.amount * line.quantity
        if (price.from) from = true
    }
    return {
        cart_id: cart.cart_id,
        lines: cart.lines.map((l) => ({ ...l })),
        currency: CURRENCY,
        subtotal: cart.lines.length && priced ? formatMoney(subtotal) : null,
        subtotal_is_from: from,
    }
}

// Semantic validation shared by the stateless and stateful handlers.
// Returns { operation, error } where error is { code, param, message } or null.
function checkOperation(known) {
    let operation = known.operation
    if (operation === undefined) operation = known.item_id !== undefined ? 'add' : 'view'
    operation = lower(operation)
    const fail = (code, param, message) => ({ operation, error: { code, param, message } })

    if (!OPERATIONS.includes(operation)) {
        return fail('invalid_operation', 'operation', 'operation must be view, add, update or remove.')
    }
    if (known.quantity !== undefined && (known.quantity < 1 || known.quantity > MAX_QUANTITY)) {
        return fail('invalid_quantity', 'quantity', `quantity must be a whole number from 1 to ${MAX_QUANTITY}.`)
    }
    if (operation === 'add') {
        if (known.item_id === undefined) return fail('missing_param', 'item_id', 'item_id is required to add an item.')
        const record = findItem(known.item_id)
        if (!record) return fail('unknown_item', 'item_id', `item_id "${known.item_id}" is not a Fréscopa coffee.`)
        if (known.variant_id === undefined) return fail('missing_param', 'variant_id', 'variant_id is required to add an item.')
        if (!findVariant(record, known.variant_id)) {
            return fail('unknown_variant', 'variant_id', `variant_id "${known.variant_id}" is not offered for this coffee.`)
        }
    }
    if (operation === 'update' || operation === 'remove') {
        if (known.cart_id === undefined) return fail('missing_param', 'cart_id', `cart_id is required to ${operation} a cart line.`)
        if (known.cart_line_id === undefined) return fail('missing_param', 'cart_line_id', `cart_line_id is required to ${operation} a cart line.`)
        if (operation === 'update' && known.quantity === undefined) {
            return fail('missing_param', 'quantity', 'quantity is required to update a cart line.')
        }
    }
    if (operation === 'view' && known.cart_id === undefined) {
        return fail('missing_param', 'cart_id', 'cart_id is required to view a cart.')
    }
    return { operation, error: null }
}

function typeFailure(known) {
    for (const [name, type] of Object.entries(PARAMS)) {
        if (known[name] !== undefined && !typeOk(type, known[name])) {
            return `Parameter ${name} must be ${type === 'integer' ? 'an integer' : 'a string'}.`
        }
    }
    return null
}

const SIMULATED = {
    add: 'Simulated adding 1 cart line',
    update: 'Simulated updating 1 cart line',
    remove: 'Simulated removing 1 cart line',
    view: 'Simulated viewing the cart',
}

// Stateless handler: no storage adapter is configured, so nothing is saved.
async function handler(args = {}) {
    const known = knownArguments(args)
    const typeError = typeFailure(known)
    if (typeError) {
        return { content: text(typeError), structuredContent: { arguments: known, records: [] } }
    }
    // params_binding is {}: no argument filters the catalog, so every record
    // is returned in source order as the authoritative catalog for the cart.
    const records = DATA.slice()
    const { operation, error } = checkOperation(known)
    const message = error
        ? `Cart not changed: ${error.message}`
        : `${SIMULATED[operation]}; cart storage is not configured, so nothing was saved.`
    return { content: text(message), structuredContent: { arguments: known, records } }
}

// Stateful handler factory. `store` is a server-side adapter:
//   get(scope, cartId)                       -> Promise<{ version, cart_id, lines } | null>
//   put(scope, cart, { expectedVersion })    -> Promise<{ ok: true, version } | { ok: false, conflict: true }>
// `scope` isolates carts per app/user; it comes from the runtime context
// (`context.scope`), never from tool arguments. Retention and encryption are
// the adapter's responsibility; no credentials live in this file.
function createHandler({ store, newId = defaultNewId } = {}) {
    return async function statefulHandler(args = {}, context = {}) {
        const known = knownArguments(args)
        const typeError = typeFailure(known)
        if (typeError) {
            return { content: text(typeError), structuredContent: { arguments: known, records: [] } }
        }
        const records = DATA.slice()
        const reply = (message, cart, error) => {
            const structuredContent = { arguments: known, records }
            if (cart) structuredContent.cart = priceCart(cart)
            if (error) structuredContent.error = { code: error.code, message: error.message }
            return { content: text(message), structuredContent }
        }

        if (!store || typeof store.get !== 'function' || typeof store.put !== 'function') {
            return reply('Cart storage is not configured, so the cart could not be changed.', null, {
                code: 'storage_unavailable',
                message: 'Cart storage is not configured.',
            })
        }
        const scope = context && typeof context.scope === 'string' && context.scope ? context.scope : null
        if (!scope) {
            return reply('The cart owner could not be identified, so the cart was not changed.', null, {
                code: 'unauthorized',
                message: 'No app/user scope for this cart.',
            })
        }

        let existing = null
        try {
            if (known.cart_id !== undefined) existing = await store.get(scope, known.cart_id)
        } catch {
            return reply('Cart storage failed, so the cart was not changed.', null, {
                code: 'storage_error',
                message: 'Cart storage failed.',
            })
        }

        const { operation, error } = checkOperation(known)
        if (error) return reply(`Cart not changed: ${error.message}`, existing, error)

        // A cart id that is unknown in this scope (or owned by someone else)
        // never resolves; add without one starts a new cart.
        if (known.cart_id !== undefined && !existing) {
            const notFound = { code: 'cart_not_found', message: 'That cart was not found.' }
            return reply('Cart not changed: that cart was not found.', null, notFound)
        }
        if (operation === 'view') return reply(`Your cart has ${existing.lines.length} line(s).`, existing)

        const cart = existing
            ? { cart_id: existing.cart_id, version: existing.version, lines: existing.lines.map((l) => ({ ...l })) }
            : { cart_id: newId(), version: 0, lines: [] }
        let message

        if (operation === 'add') {
            const record = findItem(known.item_id)
            const variant = findVariant(record, known.variant_id)
            const lineId = lineIdFor(record.coffee_id, variant)
            const qty = known.quantity === undefined ? 1 : known.quantity
            const line = cart.lines.find((l) => l.cart_line_id === lineId)
            if (line) {
                if (line.quantity + qty > MAX_QUANTITY) {
                    const err = { code: 'invalid_quantity', message: `quantity must be a whole number from 1 to ${MAX_QUANTITY}.` }
                    return reply(`Cart not changed: ${err.message}`, existing, err)
                }
                line.quantity += qty
            } else {
                cart.lines.push({
                    cart_line_id: lineId,
                    item_id: record.coffee_id,
                    variant_id: variant,
                    quantity: qty,
                    record_id: record.id,
                })
            }
            message = 'Added the item to your cart.'
        } else {
            const index = cart.lines.findIndex((l) => l.cart_line_id === known.cart_line_id)
            if (index < 0) {
                const err = { code: 'unknown_line', message: 'That cart line was not found.' }
                return reply('Cart not changed: that cart line was not found.', existing, err)
            }
            if (operation === 'update') {
                cart.lines[index].quantity = known.quantity
                message = 'Updated the cart line quantity.'
            } else {
                cart.lines.splice(index, 1)
                message = 'Removed the line from your cart.'
            }
        }

        let saved
        try {
            saved = await store.put(scope, { cart_id: cart.cart_id, lines: cart.lines }, { expectedVersion: cart.version })
        } catch {
            const err = { code: 'storage_error', message: 'Cart storage failed.' }
            return reply('Cart storage failed, so the cart was not changed.', existing, err)
        }
        if (!saved || saved.ok !== true) {
            const err = { code: 'conflict', message: 'The cart changed elsewhere; reload and try again.' }
            return reply('Cart not changed: it was updated elsewhere.', existing, err)
        }
        return reply(message, { ...cart, version: saved.version })
    }
}

module.exports = handler
module.exports.createHandler = createHandler
