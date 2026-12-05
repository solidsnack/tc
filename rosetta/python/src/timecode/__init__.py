"""TimeCodes, sortable, short timestamps of digits and capital letters, and
the bicentennial codes made from them, as revision 1.2.0 of the TimeCode
specification describes them.

encode gives the TimeCode of a time, with the number of characters asked for
or with the precision of the time, and tc5, tc8 and tcx give the codes the
specification names. parse gives the time a TimeCode of any length stands
for. bc, bc4 and parse_bc do the same for bicentennial codes, which write
only the place of the year in a cycle of 200 years, and so are read near a
time. Codes are read in capitals or in lowercase.

A datetime keeps microseconds, and the years 1 to 9999. So a code made here
has at most six digits of the fraction of the second that are not 0, the
fraction of a code parsed here is cut off after six digits, and a code of
the year 0000 cannot be parsed. A datetime has no leap seconds either, so a
code past the end of its half month, like that of a leap second, is parsed
as the last second of the half month.
"""

import calendar
import operator
import re
import string
from dataclasses import dataclass
from datetime import MAXYEAR, MINYEAR, UTC, datetime, timedelta

__all__ = [
    'SPEC_VERSION',
    'bc',
    'bc4',
    'encode',
    'parse',
    'parse_bc',
    'tc5',
    'tc8',
    'tcx',
]

SPEC_VERSION = '1.2.0'
"""The revision of the TimeCode specification that the package follows."""

# The characters allowed in each place, which stand for the digits 0, 1, 2
# and so on, in that order.
_DECIMAL = '0123456789'
_B1 = 'ABCDEFGHIJKLMNOPQRST'
_P5 = 'ABCDEFGHIJKLOPQRSTUVWXYZ'
_P6 = 'BDFGHJKLMPQRSTVWXYZ'
_P7 = 'BCDFGHJKLMNPQRVWXYZ'
_P8 = 'BCDFGHJLMNPQRSVWXYZ'
_P9 = 'BCDEFHIJLMNOPQUVWXYZ'

# Codes are read in capitals, so that they may be given in lowercase. Only
# ASCII letters change: str.upper would also turn the dotless i into I and
# the long s into S.
_CAPITALS = str.maketrans(string.ascii_lowercase, string.ascii_uppercase)

# The start of the second half month in seconds. 372 hours is 15.5 days.
_HM2_BEGIN = 372 * 3600


@dataclass(frozen=True)
class _Kind:
    """A kind of code: what the codes are called, what the longest of them is
    called, and their places, by name, with the characters allowed in each.
    """

    name: str
    longest: str
    places: tuple[tuple[str, str], ...]


_TIMECODE = _Kind(
    name='TimeCodes',
    longest='TCX',
    places=(
        ('P1', _DECIMAL),
        ('P2', _DECIMAL),
        ('P3', _DECIMAL),
        ('P4', _DECIMAL),
        ('P5', _P5),
        ('P6', _P6),
        ('P7', _P7),
        ('P8', _P8),
        ('P9', _P9),
        ('PX', _DECIMAL),
    ),
)

# A bicentennial code writes the place of its year in the cycle in B1 and
# B2, where a TimeCode writes the year in P1 to P4.
_BICENTENNIAL = _Kind(
    name='Bicentennial codes',
    longest='BC8',
    places=(('B1', _B1), ('B2', _DECIMAL), *_TIMECODE.places[4:]),
)


@dataclass(frozen=True)
class _Components:
    """The components of a time in UTC, from the most significant to the
    least: the year, the half month, the block of 200 seconds within the half
    month and the second within the block; and the nanoseconds of the second.
    """

    year: int
    half_month: int
    block: int
    second: int
    nanoseconds: int


def encode(t: datetime, digits: int | None = None) -> str:
    """The TimeCode of a time in UTC, with a number of characters from 4 to
    20, or, without one, with the precision of the time: a TCX, followed by
    the digits of the fraction of the second up to the last that is not 0, if
    any. As in the specification, a TC11 is written as a TC12.

    A datetime without a time zone is taken to be in local time, as
    datetime.astimezone takes it.
    """
    _check_length(digits, 4, 20, _TIMECODE)
    c = _components_of(t)

    return _clip(f'{c.year:04d}' + _after_year(c), digits)


def tc5(t: datetime) -> str:
    """The TC5 of a time: its year and half month."""
    return encode(t, 5)


def tc8(t: datetime) -> str:
    """The TC8 of a time: its year, half month and block of 200 seconds."""
    return encode(t, 8)


def tcx(t: datetime, precision: int = 0) -> str:
    """The TCX of a time, which goes to the second, followed by a number of
    digits of the fraction of the second, from 0 to 9.
    """
    if not 0 <= operator.index(precision) <= 9:
        raise ValueError(
            'A TCX has from 0 to 9 digits of the fraction of the second, '
            f'not {precision}'
        )

    return encode(t, 10 if precision == 0 else 11 + precision)


def parse(code: str) -> datetime:
    """The time a TimeCode stands for, in UTC: the start of the time it
    covers, with the places that are not present counted as 0. A TimeCode has
    from 4 to 10 places, and a TCX may be followed by a point and from 1 to 9
    digits of the fraction of the second. A code past the end of its half
    month, like that of a leap second, stands for the last second of the half
    month.

    Raises a ValueError if the code is not well formed, or is of the year
    0000, which a datetime cannot hold.
    """
    d, nanoseconds = _read(code, _TIMECODE)
    year = (1000 * d[0]) + (100 * d[1]) + (10 * d[2]) + d[3]

    return _time_of(year, d[4:], nanoseconds)


def bc(t: datetime, digits: int | None = None) -> str:
    """The bicentennial code of a time in UTC, with a number of characters
    from 2 to 18, or, without one, with the precision of the time, as encode
    gives it. A BCn is the TC(n+2) of the time with the place of its year in
    the cycle written in B1 and B2, so a BC9 is written as a BC10.
    """
    _check_length(digits, 2, 18, _BICENTENNIAL)
    c = _components_of(t)

    # The place of the year in the cycle, from 0 to 199, for any year, as the
    # result of % has the sign of the divisor.
    years = c.year % 200

    return _clip(
        _B1[years // 10] + _DECIMAL[years % 10] + _after_year(c), digits
    )


def bc4(t: datetime) -> str:
    """The BC4 of a time: the place of its year in the cycle, its half month,
    and the first place of its block of 200 seconds.
    """
    return bc(t, 4)


def parse_bc(code: str, near: datetime | None = None) -> datetime:
    """The time a bicentennial code stands for, read near a time, by default
    the present. Of the years with its place in the cycle, the code stands
    for the one nearest the year of near in UTC: no more than 100 years
    before it, and less than 100 years after. Otherwise, it is parsed as
    parse parses a TimeCode, with from 2 to 8 places, and a fraction of the
    second only after a BC8.

    Raises a ValueError if the code is not well formed, or is read as a year
    past 9999, which a datetime cannot hold.
    """
    d, nanoseconds = _read(code, _BICENTENNIAL)
    years = (10 * d[0]) + d[1]

    # Of the years with this place in the cycle, the one nearest the year of
    # near: no more than 100 years before it, and less than 100 after.
    near_utc = datetime.now(UTC) if near is None else near.astimezone(UTC)
    earliest = near_utc.year - 100
    year = earliest + ((years - earliest) % 200)

    return _time_of(year, d[2:], nanoseconds)


def _check_length(
    digits: int | None, fewest: int, most: int, kind: _Kind
) -> None:
    """Raises an error unless the length asked for is None, for the precision
    of the time, or from fewest to most.
    """
    if digits is not None and not fewest <= operator.index(digits) <= most:
        raise ValueError(
            f'{kind.name} have from {fewest} to {most} characters, '
            f'not {digits}'
        )


def _components_of(t: datetime) -> _Components:
    utc = t.astimezone(UTC)
    loc_in_month = (
        ((utc.day - 1) * 24 * 3600)
        + (utc.hour * 3600)
        + (utc.minute * 60)
        + utc.second
    )

    # The half month, and the time since it began.
    half_month = 2 * (utc.month - 1)
    loc_in_half_month = loc_in_month

    if loc_in_month >= _HM2_BEGIN:
        half_month += 1
        loc_in_half_month -= _HM2_BEGIN

    return _Components(
        year=utc.year,
        half_month=half_month,
        block=loc_in_half_month // 200,
        second=loc_in_half_month % 200,
        nanoseconds=utc.microsecond * 1000,
    )


def _after_year(c: _Components) -> str:
    """The places of a code after the year, from P5 to PX, followed by a
    point and all nine digits of the fraction of the second.
    """
    return (
        _P5[c.half_month]
        + _P6[c.block // (19 * 19)]
        + _P7[(c.block // 19) % 19]
        + _P8[c.block % 19]
        + _P9[c.second // 10]
        + _DECIMAL[c.second % 10]
        + f'.{c.nanoseconds:09d}'
    )


def _clip(code: str, length: int | None) -> str:
    """A code cut off after a number of characters. A code is never cut off
    just after its point, but after the first digit of its fraction, as a
    TC11 is written as a TC12. For None, it is cut off after the last digit
    of its fraction that is not 0, or before its point if every digit is 0.
    """
    point = code.index('.')

    if length is None:
        return code.rstrip('0').removesuffix('.')

    if length == point + 1:
        return code[: point + 2]

    return code[:length]


def _read(code: str, kind: _Kind) -> tuple[list[int], int]:
    """The digits that the places of a code stand for, with 0 for those that
    are not present, and the nanoseconds of its fraction of the second. The
    code may be in capitals or in lowercase.
    """
    text, point, fraction = code.translate(_CAPITALS).partition('.')
    _check_form(text, point, fraction, kind)

    digits: list[int] = []

    for i, (name, chars) in enumerate(kind.places):
        digit = chars.find(text[i]) if i < len(text) else 0

        if digit < 0:
            raise ValueError(f'{text[i]!r} is not allowed in {name}')

        digits.append(digit)

    return digits, int(fraction.ljust(9, '0'))


def _check_form(text: str, point: str, fraction: str, kind: _Kind) -> None:
    """Raises a ValueError unless a code, split at its point, has at least the
    places of its year, and a fraction of the second only when it has every
    place.
    """
    most = len(kind.places)

    # After the places of the year come six more, P5 to PX.
    fewest = most - 6

    if not fewest <= len(text) <= most:
        raise ValueError(
            f'{kind.name} have from {fewest} to {most} places, not {len(text)}'
        )

    if '.' in fraction:
        raise ValueError(f'{kind.name} have at most one decimal point')

    if point and len(text) < most:
        raise ValueError(
            f'Only a {kind.longest} may have a fraction of the second'
        )

    if point and not re.fullmatch('[0-9]{1,9}', fraction):
        raise ValueError('Fractions of the second have 1 to 9 digits')


def _time_of(year: int, digits: list[int], nanoseconds: int) -> datetime:
    """The time that a year, and the digits of the places of a code from P5
    to PX, stand for: the start of the time they cover, and the nanoseconds
    of its fraction of the second, cut off after six digits.
    """
    half_month = digits[0]
    block = (19 * 19 * digits[1]) + (19 * digits[2]) + digits[3]
    second = (10 * digits[4]) + digits[5]

    whole_month = half_month // 2
    is_second_half = half_month % 2 == 1

    if not MINYEAR <= year <= MAXYEAR:
        raise ValueError(f'A datetime cannot hold the year {year:04d}')

    m_begin = datetime(year, whole_month + 1, 1, tzinfo=UTC)

    # The second half month ends with the month, so it is shorter in months
    # of fewer than 31 days.
    _, days_in_month = calendar.monthrange(year, whole_month + 1)
    hm_begin = _HM2_BEGIN if is_second_half else 0
    hm_length = (
        (days_in_month * 24 * 3600) - _HM2_BEGIN
        if is_second_half
        else _HM2_BEGIN
    )

    loc_in_half_month = (block * 200) + second

    # Codes past the end of the half month, like those of leap seconds, are
    # clipped to its last second. Temporal does the same with 23:59:60.
    loc_in_month = hm_begin + min(loc_in_half_month, hm_length - 1)

    return m_begin + timedelta(
        seconds=loc_in_month, microseconds=nanoseconds // 1000
    )
