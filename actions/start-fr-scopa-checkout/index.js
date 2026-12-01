const DATA = Array.from(require('./data.json'))

const PARAMS = [
    { name: 'cart_id', type: 'string', required: true },
    { name: 'postal_code', type: 'string', required: false },
]

// params_binding is empty: no param filters records; every record is returned in source order.
const BINDING = {}

function typeOk(value, type) {
    if (type === 'string') return typeof value === 'string'
    if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
    if (type === 'boolean') return typeof value === 'boolean'
    return true
}

function toNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null
    if (typeof value !== 'string') return null
    let s = value.replace(/[^0-9.,-]/g, '')
    if (!s) return null
    if (s.includes(',') && s.includes('.')) {
        s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
    } else if (s.includes(',')) {
        s = /,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '')
    }
    const n = Number(s)
    return Number.isFinite(n) ? n : null
}

function valueMatches(fieldValue, arg) {
    if (fieldValue === undefined || fieldValue === null) return false
    if (Array.isArray(fieldValue)) return fieldValue.some((v) => valueMatches(v, arg))
    if (typeof arg === 'number') {
        const n = toNumber(fieldValue)
        return n !== null && n === arg
    }
    if (typeof arg === 'string') {
        const whole = arg.trim().toLowerCase()
        const fv = String(fieldValue).trim().toLowerCase()
        if (fv === whole) return true
        return arg.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean).some((p) => p === fv)
    }
    return fieldValue === arg
}

module.exports = async (args = {}) => {
    const input = args && typeof args === 'object' ? args : {}
    const known = {}
    for (const p of PARAMS) {
        if (Object.prototype.hasOwnProperty.call(input, p.name) && input[p.name] !== undefined) {
            known[p.name] = input[p.name]
        }
    }

    for (const p of PARAMS) {
        const v = known[p.name]
        const missing = v === undefined || v === null || (typeof v === 'string' && v.trim() === '')
        if (p.required && missing) {
            return {
                content: [{ type: 'text', text: `Missing required parameter: ${p.name}.` }],
                structuredContent: { arguments: known, records: [] },
            }
        }
        if (v !== undefined && v !== null && !typeOk(v, p.type)) {
            return {
                content: [{ type: 'text', text: `Parameter ${p.name} must be a ${p.type}.` }],
                structuredContent: { arguments: known, records: [] },
            }
        }
    }

    let records = DATA
    for (const [param, field] of Object.entries(BINDING)) {
        if (known[param] === undefined || known[param] === null) continue
        records = records.filter((r) => r && valueMatches(r[field], known[param]))
    }

    const text = records.length
        ? `Simulated handoff of cart ${known.cart_id} to Fréscopa checkout with ${records.length} coffees; no payment was collected and no order was placed.`
        : `Simulated handoff of cart ${known.cart_id} to Fréscopa checkout found no coffees; no order was placed.`

    return {
        content: [{ type: 'text', text }],
        structuredContent: { arguments: known, records },
    }
}
