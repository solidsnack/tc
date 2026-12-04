const assert = require('node:assert/strict')
const { describe, test } = require('node:test')
const { suite, groups } = require('./cases.js')
const { bc, span, timecode } = require('../../website/timecode.js')

// A timestamp as nanoseconds since 1970, as the clock of the website keeps
// times.
function nanosecondsOf(timestamp) {
    const [, whole, fraction = ''] = /^(.*:[0-9]{2})(?:[.]([0-9]+))?Z$/.exec(
        timestamp,
    )

    return (BigInt(Date.parse(`${whole}Z`)) * 1000000n) +
        BigInt(fraction.padEnd(9, '0'))
}

for (const group of groups) {
    describe(`website, tests.yaml: ${group}`, () => {
        for (const { input, output } of suite[group].encode) {
            test(`encode ${input}`, () => {
                const t = nanosecondsOf(input)

                assert.equal(timecode(t, output.length), output)
            })
        }
    })
}

describe('website, tests.yaml: bc', () => {
    for (const { input, output } of suite.bc.encode) {
        test(`encode ${input}`, () => {
            assert.equal(bc(nanosecondsOf(input), output.length), output)
        })
    }
})

// The times of the encode cases, with whole milliseconds.
const times = groups.flatMap((group) =>
    suite[group].encode.map(({ input }) => input),
)

describe('website: span', () => {
    for (const input of new Set(times)) {
        test(`the codes of ${input} change at the ends of their spans`, () => {
            const milliseconds = Date.parse(input)

            // A BCn covers the same time as a TC(n+2), and has a code in
            // the years before 0000 and after 9999 too.
            const at = (ms, places) => bc(BigInt(ms) * 1000000n, places - 2)

            for (const places of [5, 6, 7, 8, 9, 10]) {
                const [begin, end] = span(milliseconds, places)
                const code = at(milliseconds, places)

                assert.ok(begin <= milliseconds && milliseconds < end)
                assert.equal(at(begin, places), code)
                assert.equal(at(end - 1, places), code)
                assert.notEqual(at(begin - 1, places), code)
                assert.notEqual(at(end, places), code)
            }
        })
    }

    test('a BC5 spans 19 blocks, or to the end of the half month', () => {
        const ms = (timestamp) => Date.parse(timestamp)

        assert.deepEqual(span(ms('2026-10-17T14:23:45Z'), 7), [
            ms('2026-10-17T14:23:20Z'),
            ms('2026-10-17T15:26:40Z'),
        ])
        assert.deepEqual(span(ms('2026-02-28T23:59:59Z'), 7), [
            ms('2026-02-28T23:46:40Z'),
            ms('2026-03-01T00:00:00Z'),
        ])
    })
})
