// Keeps the clock at the top of the page, and renders the specification
// below it, from its Markdown, with marked.
import { bc, span, timecode } from './timecode.js'

// The cells of the clock: the code each shows, and the places of the
// TimeCode that covers the same time, so that a tick can tell when the code
// may change. The TC20 changes with every tick.
const cells = [
    ['tc8', (t) => timecode(t, 8), 8],
    ['tcx', (t) => timecode(t, 10), 10],
    ['tc20', (t) => timecode(t, 20), null],
    ['tc5', (t) => timecode(t, 5), 5],
    ['bc5', (t) => bc(t, 5), 7],
    ['bc8', (t) => bc(t, 8), 10],
].map(([id, code, places]) => ({
    element: document.getElementById(id),
    code,
    places,
}))

// The time, in nanoseconds since 1970. Date.now() gives whole milliseconds
// and performance.now() a fraction of one too, but it may stop while the
// computer sleeps, so its origin is set again whenever the two drift apart.
let origin = performance.timeOrigin

function now() {
    const wall = Date.now()
    let milliseconds = origin + performance.now()

    if (Math.abs(milliseconds - wall) > 2) {
        origin = wall - performance.now()
        milliseconds = wall
    }

    return BigInt(Math.floor(milliseconds * 1e6))
}

// A tick writes a cell when its code may change: within 80 ms of the start
// or end of the time the code covers, or when that time began since the
// last tick, as it may have when the browser slows the timer of a hidden
// page, or the computer sleeps.
const margin = 80
let last = -Infinity

function tick() {
    const t = now()
    const milliseconds = Number(t / 1000000n)

    // A clock that is set back may cross a change again, so every cell is
    // written.
    const since = milliseconds < last
        ? -Infinity
        : Math.min(last, milliseconds - margin)

    for (const { element, code, places } of cells) {
        if (places === null) {
            element.textContent = code(t)
            continue
        }

        const [begin, end] = span(milliseconds, places)

        if (begin > since || end - milliseconds <= margin) {
            element.textContent = code(t)
        }
    }

    last = milliseconds
}

tick()
setInterval(tick, 50)

const main = document.querySelector('main')

try {
    const response = await fetch('specification.md')

    if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`)
    }

    main.innerHTML = marked.parse(await response.text())
} catch (error) {
    main.textContent = `The specification could not be loaded: ${error}`
}
