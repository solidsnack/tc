const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { describe, test } = require('node:test')

const { parse } = require('yaml')

// A file, by its path from website/.
function read(file) {
    return fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
}

const page = read('index.html')
const specification = read('../specification/index.md')
const suite = parse(read('../specification/tests.yaml'))
const groups = ['tc5', 'tc8', 'tcx', 'tcn']

// The blocks of the page with ids, by id: the text between their tags.
const pattern = /<script[^>]* id="([a-z-]+)">\n([\s\S]*?)^ *<\/script>/gm
const blocks = Object.fromEntries(
    [...page.matchAll(pattern)].map(([, id, text]) => [id, text]),
)

// What the blocks define. marked exports itself to a module, as it would in
// Node.
const { bc, span, timecode } = new Function(
    `${blocks.timecode}\nreturn { bc, span, timecode }`,
)()
const marked = new Function(
    'module',
    'exports',
    `${blocks['markdown-parser']}\nreturn module.exports`,
)({ exports: {} }, {})
const { markdown } = new Function(
    'marked',
    `${blocks.markdown}\nreturn { markdown }`,
)(marked)

describe('website: the page', () => {
    test('is one file, and loads nothing from elsewhere', () => {
        // But for marked, which has the HTML of the images it renders.
        const own = page.replace(blocks['markdown-parser'], '')

        assert.doesNotMatch(own, /<(script|img|iframe)\b[^>]*\ssrc=|<link\b/)
        assert.doesNotMatch(page, /sourceMappingURL/)
    })

    // The blocks the justfile fills in, and their files. marked is copied
    // without the address of its source map.
    const copies = {
        'markdown-parser': 'node_modules/marked/lib/marked.umd.js',
        spec: '../specification/index.md',
        timecode: 'timecode.js',
    }

    for (const [id, file] of Object.entries(copies)) {
        test(`has a copy of ${file}, in #${id}`, () => {
            const copy = read(file).replace(
                /^[/][/]# sourceMappingURL=.*\n/m,
                '',
            )

            // A script tag in it would end the block early, or keep it from
            // ending.
            assert.doesNotMatch(copy, /<[/]?script/i)
            assert.equal(blocks[id], copy, 'Run just, in website/.')
        })
    }

    test('renders every heading, list item, table and code block', () => {
        const html = markdown.parse(specification)
        const count = (pattern, text) => (text.match(pattern) ?? []).length

        // The Markdown outside the code blocks.
        const prose = specification.replace(/^```[\s\S]*?^```$/gm, '')

        assert.equal(count(/<h[1-6]>/g, html), count(/^#{1,6} /gm, prose))
        assert.equal(count(/<li>/g, html), count(/^- /gm, prose))
        assert.equal(count(/<table>/g, html), count(/^[|][- |]+[|]$/gm, prose))
        assert.equal(
            count(/<pre>/g, html),
            count(/^```/gm, specification) / 2,
        )
        assert.doesNotMatch(html, /```|^[|#]/m)
    })

    test('keeps the spaces in code spans, and makes links', () => {
        const html = markdown.parse(specification)

        assert.match(html, /<code> {10}ABCDEFGHIJKLMNOPQRST {6}<\/code>/)
        assert.match(html, /locInMonth &lt; hm2Begin/)
        assert.match(
            html,
            /<a href="https:[/][/]tc39[.]es[/]proposal-temporal[/]docs[/]">/,
        )
    })
})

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
