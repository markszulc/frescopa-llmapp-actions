'use strict'

const DATA = Array.from(require('./data.json'))

const PARAMS = [
    { name: 'coffee_id', type: 'string', required: true },
    { name: 'cart_id', type: 'string', required: false },
]

const BINDING = { coffee_id: 'coffee_id' }

function norm(value) {
    return String(value).trim().toLowerCase()
}

function fieldMatches(fieldValue, wanted) {
    if (fieldValue === undefined || fieldValue === null) return false
    const values = Array.isArray(fieldValue) ? fieldValue : [fieldValue]
    return values.some((v) => v !== null && v !== undefined && wanted.has(norm(v)))
}

function wantedValues(arg, fieldValues) {
    const whole = norm(arg)
    const all = new Set()
    for (const v of fieldValues) all.add(v)
    // Try the whole value first, so a value containing a comma still matches exactly.
    if (all.has(whole)) return new Set([whole])
    const items = String(arg)
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s !== '')
    return new Set(items.length ? items : [whole])
}

function result(known, records, text) {
    return {
        content: [{ type: 'text', text }],
        structuredContent: { arguments: known, records },
    }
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
        const value = known[p.name]
        if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
            if (p.required) {
                return result(known, [], `Missing required parameter ${p.name}.`)
            }
            continue
        }
        if (typeof value !== p.type) {
            return result(known, [], `Parameter ${p.name} must be a ${p.type}.`)
        }
    }

    let records = DATA
    for (const [param, field] of Object.entries(BINDING)) {
        const arg = known[param]
        if (arg === undefined || arg === null || arg === '') continue
        const fieldValues = []
        for (const r of DATA) {
            const fv = r ? r[field] : null
            if (fv === undefined || fv === null) continue
            for (const v of Array.isArray(fv) ? fv : [fv]) {
                if (v !== null && v !== undefined) fieldValues.push(norm(v))
            }
        }
        const wanted = wantedValues(arg, fieldValues)
        records = records.filter((r) => r && fieldMatches(r[field], wanted))
    }

    if (records.length === 0) {
        return result(known, [], 'No Fréscopa coffee matches that coffee_id.')
    }
    const text =
        records.length === 1
            ? 'Found 1 Fréscopa coffee.'
            : `Found ${records.length} Fréscopa coffees.`
    return result(known, records, text)
}
