const DATA = Array.from(require('./data.json'))

const PARAMS = {
    query: { type: 'string', required: false },
    category: { type: 'string', required: false },
    format: { type: 'string', required: false },
    sort: { type: 'string', required: false },
    limit: { type: 'integer', required: false },
    cart_id: { type: 'string', required: false },
}

// bound param -> record field
const BINDING = {
    category: 'category',
    format: 'formats',
}

function typeOk(value, type) {
    if (type === 'string') return typeof value === 'string'
    if (type === 'integer') return typeof value === 'number' && Number.isInteger(value)
    if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
    if (type === 'boolean') return typeof value === 'boolean'
    return true
}

function parseNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null
    if (typeof value !== 'string') return null
    let s = value.replace(/[^\d.,-]/g, '')
    if (!/\d/.test(s)) return null
    const lastComma = s.lastIndexOf(',')
    const lastDot = s.lastIndexOf('.')
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.')
    else s = s.replace(/,/g, '')
    const n = Number(s)
    return Number.isFinite(n) ? n : null
}

function scalarMatches(fieldValue, wanted) {
    if (fieldValue === null || fieldValue === undefined) return false
    if (typeof wanted === 'number') {
        const n = parseNumber(fieldValue)
        return n !== null && n === wanted
    }
    if (typeof fieldValue === 'number') {
        const n = parseNumber(wanted)
        return n !== null && n === fieldValue
    }
    return String(fieldValue).trim().toLowerCase() === String(wanted).trim().toLowerCase()
}

function fieldMatches(fieldValue, wanted) {
    if (Array.isArray(fieldValue)) return fieldValue.some((item) => scalarMatches(item, wanted))
    return scalarMatches(fieldValue, wanted)
}

function recordMatches(record, field, value) {
    const fieldValue = record ? record[field] : undefined
    if (fieldMatches(fieldValue, value)) return true
    if (typeof value === 'string' && value.includes(',')) {
        return value
            .split(',')
            .map((part) => part.trim())
            .filter((part) => part !== '')
            .some((part) => fieldMatches(fieldValue, part))
    }
    return false
}

module.exports = async (args = {}) => {
    const input = args && typeof args === 'object' && !Array.isArray(args) ? args : {}
    const known = {}
    for (const name of Object.keys(PARAMS)) {
        if (Object.prototype.hasOwnProperty.call(input, name) && input[name] !== undefined) {
            known[name] = input[name]
        }
    }

    for (const [name, spec] of Object.entries(PARAMS)) {
        if (spec.required && (known[name] === undefined || known[name] === null || known[name] === '')) {
            return {
                content: [{ type: 'text', text: `Missing required parameter: ${name}.` }],
                structuredContent: { arguments: known, records: [] },
            }
        }
        if (known[name] !== undefined && known[name] !== null && !typeOk(known[name], spec.type)) {
            return {
                content: [{ type: 'text', text: `Invalid parameter: ${name} must be a ${spec.type}.` }],
                structuredContent: { arguments: known, records: [] },
            }
        }
    }

    let records = DATA
    for (const [param, field] of Object.entries(BINDING)) {
        const value = known[param]
        if (value === undefined || value === null || value === '') continue
        records = records.filter((record) => recordMatches(record, field, value))
    }

    const n = records.length
    const text = n === 0
        ? 'No Fréscopa coffees match these filters.'
        : `Found ${n} Fréscopa ${n === 1 ? 'coffee' : 'coffees'}.`

    return {
        content: [{ type: 'text', text }],
        structuredContent: { arguments: known, records },
    }
}
