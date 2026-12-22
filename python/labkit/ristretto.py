"""The ristretto255 group and its hash-to-group, written to be read. For this classroom game only.

The page makes its Pedersen commitments in this group. This file does the same in plain Python,
following RFC 9496 (sections 4.2 to 4.3.4) and RFC 9380 (section 5.3.1 and Appendix B). It is
slow, it does not protect secrets, and it is not a library for real use. The kit's tests compare it
with the published vectors of both RFCs.

A point is kept as (X, Y, Z, T): extended coordinates on the Edwards curve behind ristretto255.
Two such tuples can stand for the same group element, so compare encodings, never tuples.
"""

import hashlib

P = 2**255 - 19  # coordinates are numbers modulo P
L = 2**252 + 27742317777372353535851937790883648493  # the group order, called q in the game

# The constants of RFC 9496, section 4.1.
D = 37095705934669439343138083508754565189542113879843219016388785533085940283555
SQRT_M1 = 19681161376707505956807079304988542015446066515923890162744021073123829784752
SQRT_AD_MINUS_ONE = 25063068953384623474111414158702152701244531502492656460079210482610430750235
INVSQRT_A_MINUS_D = 54469307008909316920995813868745141605393597292927456921205312896311721017578
ONE_MINUS_D_SQ = 1159843021668779879193775521855586647937357759715417654439879720876111806838
D_MINUS_ONE_SQ = 40440834346308536858101042469323190826248399146238708352240133220865137265952

ZERO = (0, 1, 1, 0)  # the identity element: adding it changes nothing


def _is_negative(value):
    return value % P & 1 == 1


def _abs(value):
    value %= P
    return P - value if value & 1 else value


def sqrt_ratio_m1(u, v):
    """RFC 9496 section 4.2: (True, sqrt(u/v)) when u/v is a square, else (False, a related root)."""
    u, v = u % P, v % P
    r = u * pow(v, 3, P) * pow(u * pow(v, 7, P), (P - 5) // 8, P) % P
    check = v * r * r % P
    correct = check == u
    flipped = check == -u % P
    flipped_i = check == -u * SQRT_M1 % P
    if flipped or flipped_i:
        r = r * SQRT_M1 % P
    return correct or flipped, _abs(r)


def decode(data):
    """RFC 9496 section 4.3.1: 32 bytes to a point, or None if they encode no group element."""
    if not isinstance(data, (bytes, bytearray)) or len(data) != 32:
        return None
    s = int.from_bytes(data, "little")
    if s >= P or _is_negative(s):
        return None
    ss = s * s % P
    u1, u2 = (1 - ss) % P, (1 + ss) % P
    u2_sqr = u2 * u2 % P
    v = (-(D * u1 * u1) - u2_sqr) % P
    was_square, invsqrt = sqrt_ratio_m1(1, v * u2_sqr)
    den_x = invsqrt * u2 % P
    den_y = invsqrt * den_x * v % P
    x = _abs(2 * s * den_x)
    y = u1 * den_y % P
    t = x * y % P
    if not was_square or _is_negative(t) or y == 0:
        return None
    return (x, y, 1, t)


def encode(point):
    """RFC 9496 section 4.3.2: the one 32-byte encoding of a group element."""
    x0, y0, z0, t0 = point
    u1 = (z0 + y0) * (z0 - y0) % P
    u2 = x0 * y0 % P
    _, invsqrt = sqrt_ratio_m1(1, u1 * u2 * u2)
    den1, den2 = invsqrt * u1 % P, invsqrt * u2 % P
    z_inv = den1 * den2 * t0 % P
    if _is_negative(t0 * z_inv):
        x, y, den_inv = y0 * SQRT_M1 % P, x0 * SQRT_M1 % P, den1 * INVSQRT_A_MINUS_D % P
    else:
        x, y, den_inv = x0, y0, den2
    if _is_negative(x * z_inv):
        y = -y % P
    return _abs(den_inv * (z0 - y)).to_bytes(32, "little")


def add(one, two):
    """Add two points (the formula of RFC 8032, section 5.1.4)."""
    x1, y1, z1, t1 = one
    x2, y2, z2, t2 = two
    a = (y1 - x1) * (y2 - x2) % P
    b = (y1 + x1) * (y2 + x2) % P
    c = t1 * 2 * D * t2 % P
    d = z1 * 2 * z2 % P
    e, f, g, h = b - a, d - c, d + c, b + a
    return (e * f % P, g * h % P, f * g % P, e * h % P)


def double(point):
    x1, y1, z1, _ = point
    a, b, c = x1 * x1 % P, y1 * y1 % P, 2 * z1 * z1 % P
    h = a + b
    e = h - (x1 + y1) ** 2
    g = a - b
    f = c + g
    return (e * f % P, g * h % P, f * g % P, e * h % P)


def multiply(number, point):
    """number times point, by doubling and adding from the highest bit."""
    total = ZERO
    for bit in bin(number % L)[2:]:
        total = double(total)
        if bit == "1":
            total = add(total, point)
    return total


def _map(data):
    """RFC 9496 section 4.3.4: the MAP function on 32 bytes."""
    t = int.from_bytes(data, "little") % 2**255 % P
    r = SQRT_M1 * t * t % P
    u = (r + 1) * ONE_MINUS_D_SQ % P
    v = (-1 - r * D) * (r + D) % P
    was_square, s = sqrt_ratio_m1(u, v)
    if not was_square:
        s = -_abs(s * t) % P
    c = P - 1 if was_square else r
    n = (c * (r - 1) * D_MINUS_ONE_SQ - v) % P
    w0, w1 = 2 * s * v % P, n * SQRT_AD_MINUS_ONE % P
    w2, w3 = (1 - s * s) % P, (1 + s * s) % P
    return (w0 * w3 % P, w2 * w1 % P, w1 * w3 % P, w0 * w2 % P)


def from_uniform_bytes(data):
    """RFC 9496 section 4.3.4: element derivation from 64 bytes."""
    if len(data) != 64:
        raise ValueError("element derivation needs exactly 64 bytes")
    return add(_map(data[:32]), _map(data[32:]))


def expand_message_xmd(message, dst, length):
    """RFC 9380 section 5.3.1 with SHA-512."""
    blocks = -(-length // 64)
    if blocks > 255 or length > 65535 or len(dst) > 255:
        raise ValueError("expand_message_xmd: the request is too long")
    dst_prime = dst + bytes([len(dst)])
    b0 = hashlib.sha512(bytes(128) + message + length.to_bytes(2, "big") + b"\0" + dst_prime).digest()
    output = previous = hashlib.sha512(b0 + b"\1" + dst_prime).digest()
    for index in range(2, blocks + 1):
        mixed = bytes(left ^ right for left, right in zip(b0, previous))
        previous = hashlib.sha512(mixed + bytes([index]) + dst_prime).digest()
        output += previous
    return output[:length]


def hash_to_group(message, dst):
    """RFC 9380 Appendix B: hash_to_ristretto255 with expand_message_xmd and SHA-512."""
    return from_uniform_bytes(expand_message_xmd(message, dst, 64))
