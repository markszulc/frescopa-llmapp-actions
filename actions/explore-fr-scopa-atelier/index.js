const DATA = Array.from(require('./data.json'))

const PARAMS = [
    { name: 'finish', type: 'string', required: false },
    { name: 'cart_id', type: 'string', required: false },
]

const BINDING = { finish: 'finishes' }

function parseNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null
    if (typeof value !== 'string') return null
    let s = value.replace(/[^0-9.,-]/g, '')
    if (!s || !/[0-9]/.test(s)) return null
    const lastComma = s.lastIndexOf(',')
    const lastDot = s.lastIndexOf('.')
    if (lastComma > lastDot) {
        s = s.replace(/\./g, '').replace(',', '.')
    } else {
        s = s.replace(/,/g, '')
    }
    const n = Number(s)
    return Number.isFinite(n) ? n : null
}

function scalarMatches(fieldValue, wanted) {
    if (fieldValue === null || fieldValue === undefined) return false
    if (typeof wanted === 'number') {
        const n = parseNumber(fieldValue)
        return n !== null && n === wanted
    }
    if (typeof wanted === 'boolean') return fieldValue === wanted
    const w = String(wanted).trim().toLowerCase()
    if (typeof fieldValue === 'number') {
        const n = parseNumber(wanted)
        return n !== null && n === fieldValue
    }
    return String(fieldValue).trim().toLowerCase() === w
}

function fieldMatches(fieldValue, wanted) {
    if (Array.isArray(fieldValue)) return fieldValue.some((item) => scalarMatches(item, wanted))
    return scalarMatches(fieldValue, wanted)
}

function recordMatches(record, field, value) {
    const fieldValue = record ? record[field] : undefined
    if (fieldValue === null || fieldValue === undefined) return false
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

function typeOk(param, value) {
    if (param.type === 'string') return typeof value === 'string'
    if (param.type === 'number' || param.type === 'integer') return typeof value === 'number' && Number.isFinite(value)
    if (param.type === 'boolean') return typeof value === 'boolean'
    if (param.type === 'array') return Array.isArray(value)
    return true
}

function result(text, known, records) {
    return {
        content: [{ type: 'text', text }],
        structuredContent: { arguments: known, records },
    }
}

module.exports = async (args = {}) => {
    const input = args && typeof args === 'object' && !Array.isArray(args) ? args : {}
    const known = {}
    for (const param of PARAMS) {
        if (Object.prototype.hasOwnProperty.call(input, param.name) && input[param.name] !== undefined) {
            known[param.name] = input[param.name]
        }
    }

    for (const param of PARAMS) {
        const present = Object.prototype.hasOwnProperty.call(known, param.name) && known[param.name] !== null
        if (param.required && !present) {
            return result(`Missing required parameter: ${param.name}.`, known, [])
        }
        if (present && !typeOk(param, known[param.name])) {
            return result(`Invalid parameter: ${param.name} must be a ${param.type}.`, known, [])
        }
    }

    let records = DATA
    for (const [param, field] of Object.entries(BINDING)) {
        const value = known[param]
        if (value === undefined || value === null || value === '') continue
        records = records.filter((record) => recordMatches(record, field, value))
    }

    const count = records.length
    const text = count === 0
        ? 'No Atelier purchase options match that request.'
        : `Found ${count} Atelier purchase option${count === 1 ? '' : 's'}.`
    return result(text, known, records)
}
