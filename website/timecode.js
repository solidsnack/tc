// TimeCodes and bicentennial codes, calculated as in the specification, for
// the clock at the top of the page.
//
// A time is a count of nanoseconds since 1970, as a BigInt: the
// epochNanoseconds of a Temporal.Instant, which few browsers have yet.

// The TimeCode of a time, with so many places, from 4 to 20. As in the
// specification, a TC11 is formatted like a TC12.
export function timecode(t, digits) {
    const { year, rest } = encode(t)

    if (year < 0 || year > 9999) {
        throw new RangeError('TimeCodes support four digit years.')
    }

    const code = `${year}`.padStart(4, '0') + rest

    return code.slice(0, digits === 11 ? 12 : digits)
}

// The bicentennial code of a time, with so many places, from 2 to 18. A BC9
// is formatted like a BC10, as a TC11 is like a TC12.
export function bc(t, digits) {
    const b1 = 'ABCDEFGHIJKLMNOPQRST'

    const { year, rest } = encode(t)

    // The place of the year in the cycle, from 0 to 199, for any year.
    const years = ((year % 200) + 200) % 200
    const code = b1[Math.floor(years / 10)] + `${years % 10}` + rest

    return code.slice(0, digits === 9 ? 10 : digits)
}

// The time that the code of a time with so many places, from 5 to 10,
// covers: from the start of the code to the start of the next, in
// milliseconds since 1970. A BCn covers the same time as a TC(n+2).
export function span(milliseconds, places) {
    const hm = halfMonth(milliseconds)

    if (places === 5) {
        return [hm.begin, hm.end]
    }

    // The seconds the last place counts: 361 blocks of 200 seconds in P6,
    // 19 in P7 and 1 in P8, then 10 seconds in P9 and 1 in PX.
    const unit = 1000 * [361 * 200, 19 * 200, 200, 10, 1][places - 6]
    const begin = hm.begin +
        (Math.floor((milliseconds - hm.begin) / unit) * unit)

    // The end of the half month cuts its last unit short.
    return [begin, Math.min(begin + unit, hm.end)]
}

// The year of a time, and the places of its TimeCode from P5 on, with the
// fraction of the second to the nanosecond.
function encode(t) {
    const p5 = 'ABCDEFGHIJKLOPQRSTUVWXYZ'
    const p6 = 'BDFGHJKLMPQRSTVWXYZ'
    const p7 = 'BCDFGHJKLMNPQRVWXYZ'
    const p8 = 'BCDFGHJLMNPQRSVWXYZ'
    const p9 = 'BCDEFHIJLMNOPQUVWXYZ'

    // BigInts are divided toward 0, so a time before 1970 is corrected.
    let seconds = t / 1000000000n

    if (seconds * 1000000000n > t) {
        seconds -= 1n
    }

    const nanoseconds = t - (seconds * 1000000000n)
    const milliseconds = Number(seconds) * 1000
    const hm = halfMonth(milliseconds)

    // Calculate the block of 200s and the seconds in the block.
    const locInHalfMonth = (milliseconds - hm.begin) / 1000
    const block = Math.floor(locInHalfMonth / 200)
    const second = locInHalfMonth % 200

    return {
        year: new Date(milliseconds).getUTCFullYear(),
        rest: p5[hm.index] +
            p6[Math.floor(block / (19 * 19))] +
            p7[Math.floor(block / 19) % 19] +
            p8[block % 19] +
            p9[Math.floor(second / 10)] +
            `${second % 10}` +
            '.' + `${nanoseconds}`.padStart(9, '0'),
    }
}

// The half month of a time in milliseconds since 1970: its index in the
// year, from 0 to 23, and its start and end, in milliseconds.
function halfMonth(milliseconds) {
    const mBegin = new Date(milliseconds)
    mBegin.setUTCDate(1)
    mBegin.setUTCHours(0, 0, 0, 0)

    const mEnd = new Date(mBegin.getTime())
    mEnd.setUTCMonth(mBegin.getUTCMonth() + 1)

    // The start of the second half month. 372 hours is 15.5 days.
    const hm2Begin = mBegin.getTime() + (372 * 3600 * 1000)
    const wholeMonth = mBegin.getUTCMonth()

    if (milliseconds < hm2Begin) {
        return {
            index: 2 * wholeMonth,
            begin: mBegin.getTime(),
            end: hm2Begin,
        }
    }

    return {
        index: (2 * wholeMonth) + 1,
        begin: hm2Begin,
        end: mEnd.getTime(),
    }
}
