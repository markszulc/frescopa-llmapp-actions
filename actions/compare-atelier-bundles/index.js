const DATA = Array.from(require('./data.json'))

const PARAMS = [
    { name: 'bundle_names', type: 'string', required: true },
    { name: 'cart_id', type: 'string', required: false },
]

const BINDING = { bundle_names: 'name' }

function parseNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null
    if (typeof value !== 'string') return null
    let n = value.replace(/[^0-9,.+-]/g, '')
    if (!n) return null
    if (n.includes('.') && n.includes(',')) {
        const dec = n.lastIndexOf('.') > n.lastIndexOf(',') ? '.' : ','
        const grp = dec === '.' ? ',' : '.'
        n = n.split(grp).join('').replace(dec, '.')
    } else if (n.includes(',')) {
        const i = n.lastIndexOf(',')
        const frac = n.slice(i + 1)
        n = frac.length === 1 || frac.length === 2
            ? `${n.slice(0, i).split(',').join('')}.${frac}`
            : n.split(',').join('')
    } else if ((n.match(/\./g) || []).length > 1) {
        const i = n.lastIndexOf('.')
        const frac = n.slice(i + 1)
        n = frac.length === 1 || frac.length === 2
            ? `${n.slice(0, i).split('.').join('')}.${frac}`
            : n.split('.').join('')
    }
    const num = Number(n)
    return Number.isFinite(num) ? num : null
}

function scalarMatches(recordValue, arg) {
    if (recordValue === null || recordValue === undefined || arg === null || arg === undefined) return false
    if (typeof arg === 'string') {
        return typeof recordValue === 'string' && recordValue.toLowerCase() === arg.toLowerCase()
    }
    if (typeof arg === 'boolean') return recordValue === arg
    if (typeof arg === 'number') {
        const v = parseNumber(recordValue)
        return v !== null && v === arg
    }
    return recordValue === arg
}

function matches(recordValue, arg) {
    if (Array.isArray(recordValue)) return recordValue.some((item) => matches(item, arg))
    if (typeof arg === 'string' && arg.includes(',')) {
        const items = arg.split(',').map((s) => s.trim()).filter(Boolean)
        return [arg, ...items].some((v) => scalarMatches(recordValue, v))
    }
    return scalarMatches(recordValue, arg)
}

function result(text, known, records) {
    return {
        content: [{ type: 'text', text }],
        structuredContent: { arguments: known, records },
    }
}

module.exports = async (args = {}) => {
    const input = args && typeof args === 'object' ? args : {}
    const known = {}
    for (const p of PARAMS) {
        if (Object.prototype.hasOwnProperty.call(input, p.name)) known[p.name] = input[p.name]
    }

    for (const p of PARAMS) {
        const value = known[p.name]
        const missing = value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
        if (missing) {
            if (p.required) return result(`Missing required parameter: ${p.name}.`, known, [])
            continue
        }
        if (typeof value !== p.type) {
            return result(`Parameter ${p.name} must be a ${p.type}.`, known, [])
        }
    }

    const records = DATA.filter((record) =>
        Object.entries(BINDING).every(([param, field]) =>
            !(param in known) || known[param] === undefined || known[param] === null || known[param] === ''
                ? true
                : matches(record == null ? undefined : record[field], known[param])))

    if (records.length === 0) {
        return result('No Atelier purchase options matched those names.', known, records)
    }
    if (records.length === 1) {
        return result('Found 1 Atelier purchase option; choose two to compare.', known, records)
    }
    return result(`Comparing ${records.length} Atelier purchase options side by side.`, known, records)
}
