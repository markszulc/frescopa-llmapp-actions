const DATA = Array.from(require('./data.json'))

const PARAMS = [
    { name: 'location', type: 'string', required: false },
    { name: 'cafe_id', type: 'string', required: false },
    { name: 'date', type: 'string', required: false },
    { name: 'time', type: 'string', required: false },
    { name: 'guests', type: 'integer', required: false },
    { name: 'name', type: 'string', required: false },
    { name: 'email', type: 'string', required: false },
    { name: 'phone', type: 'string', required: false },
    { name: 'focus', type: 'string', required: false },
]

const BINDING = { location: 'location', cafe_id: 'cafe_id' }

const norm = (v) => String(v).trim().toLowerCase()

function typeOk (type, value) {
    if (type === 'string') return typeof value === 'string'
    if (type === 'integer') return typeof value === 'number' && Number.isInteger(value)
    if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
    if (type === 'boolean') return typeof value === 'boolean'
    return true
}

function parseNumber (v) {
    if (typeof v === 'number') return v
    if (typeof v !== 'string') return NaN
    let s = v.replace(/[^\d.,-]/g, '')
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
    else s = s.replace(/,/g, '')
    return s === '' ? NaN : Number(s)
}

function candidates (arg) {
    if (typeof arg !== 'string') return [arg]
    const whole = arg.trim()
    const parts = arg.split(',').map((p) => p.trim()).filter(Boolean)
    return [whole, ...parts]
}

function valueMatches (fieldValue, arg) {
    if (fieldValue === undefined || fieldValue === null) return false
    if (Array.isArray(fieldValue)) return fieldValue.some((item) => valueMatches(item, arg))
    if (typeof arg === 'number') {
        const n = parseNumber(fieldValue)
        return !Number.isNaN(n) && n === arg
    }
    if (typeof fieldValue === 'number') {
        return candidates(arg).some((c) => parseNumber(c) === fieldValue)
    }
    const f = norm(fieldValue)
    return candidates(arg).some((c) => norm(c) === f)
}

module.exports = async (args = {}) => {
    const input = args && typeof args === 'object' ? args : {}
    const known = {}
    for (const p of PARAMS) {
        if (Object.prototype.hasOwnProperty.call(input, p.name) && input[p.name] !== undefined) {
            known[p.name] = input[p.name]
        }
    }

    const reject = (text) => ({
        content: [{ type: 'text', text }],
        structuredContent: { arguments: known, records: [] },
    })

    for (const p of PARAMS) {
        if (p.required && (known[p.name] === undefined || known[p.name] === null || known[p.name] === '')) {
            return reject(`Missing required parameter "${p.name}".`)
        }
    }
    for (const p of PARAMS) {
        if (known[p.name] !== undefined && known[p.name] !== null && !typeOk(p.type, known[p.name])) {
            return reject(`Parameter "${p.name}" must be ${p.type === 'integer' ? 'an integer' : `a ${p.type}`}.`)
        }
    }

    const filters = Object.entries(BINDING)
        .filter(([param]) => known[param] !== undefined && known[param] !== null && known[param] !== '')
    const records = DATA.filter((record) =>
        filters.every(([param, field]) => valueMatches(record ? record[field] : undefined, known[param])))

    const text = records.length === 0
        ? 'No Fréscopa showroom café matches that request.'
        : `Found ${records.length} Fréscopa showroom ${records.length === 1 ? 'café' : 'cafés'} for an Atelier tour request (simulation; no booking is submitted).`

    return {
        content: [{ type: 'text', text }],
        structuredContent: { arguments: known, records },
    }
}
