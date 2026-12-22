"""The Fold Gate game: fold a false step, and make the "r first" verifier accept it.

Every game folds two new honest steps of y = x^3 + 3 into a running instance (instance 1), makes
one new false step (instance 2: y is not x^3 + 3), and draws a new challenge r. You are the prover.
The broken verifier tells you r before it receives your commitment to the cross term T. You win
when its final check accepts your fold and the corrected order, where r comes from a hash of the
transcript that includes Com(T), refuses the same answer.

This file is a separate Python version of the lab's folding, commitments, transcript and checks.
It uses the Python standard library and labkit/ristretto.py.
"""

import hashlib
import re
import secrets
from collections import namedtuple

from labkit import ristretto

EXERCISES = ("r-first-fold",)
Q = ristretto.L  # the order of the group; every number in the game is taken modulo q
CHALLENGE_BUDGET = 1
FREE_LIMIT = 16
MAX_DIGITS = 80
ANSWER_KEYS = ("com_T", "W", "E")
GENERATOR_DST = b"FOLD-GATE-RISTRETTO255_XMD:SHA-512_RFC9380_V1"
TRANSCRIPT_DST = b"FoldGate/NovaNIFS/Transcript/v1"

Instance = namedtuple("Instance", "u x W E")  # x is (x, y), W is (x squared,), E has two entries
Public = namedtuple("Public", "u x com_E com_W")  # what the verifier holds of an instance
Setting = namedtuple("Setting", "instance_1 instance_2 public_1 public_2 r")
Answer = namedtuple("Answer", "com_T W E")
Evaluation = namedtuple("Evaluation", "constraints_hold witness_matches error_matches corrected_rejects won residual corrected_r")
Result = namedtuple("Result", "won title detail record")

_GENERATORS = {}


def generator(index):
    """The index-th Pedersen generator, derived by hash-to-group as on the page."""
    if index not in _GENERATORS:
        _GENERATORS[index] = ristretto.hash_to_group(f"FoldGate/Pedersen/G/{index}".encode(), GENERATOR_DST)
    return _GENERATORS[index]


def commit(values):
    """Pedersen vector commitment: values[0] times G0 plus values[1] times G1."""
    total = ristretto.ZERO
    for index, value in enumerate(values):
        if value % Q:
            total = ristretto.add(total, ristretto.multiply(value, generator(index)))
    return total


def step(x):
    """One honest step of y = x^3 + 3, with z = [u, x, y, x^2]."""
    return Instance(1, (x % Q, (x**3 + 3) % Q), (x * x % Q,), (0, 0))


def _abc(instance):
    """The three products A·z, B·z and C·z for z = [u, x, y, w]."""
    (x, y), (w,) = instance.x, instance.W
    return (x, x), (x, w), (w, (y - 3 * instance.u) % Q)


def residual(instance):
    """A·z ∘ B·z − u·C·z − E. Relaxed R1CS holds exactly when this is (0, 0)."""
    a, b, c = _abc(instance)
    return tuple((a[i] * b[i] - instance.u * c[i] - instance.E[i]) % Q for i in range(2))


def cross_term(one, two):
    """Nova's cross term T for folding `one` with `two`."""
    a1, b1, c1 = _abc(one)
    a2, b2, c2 = _abc(two)
    return tuple((a1[i] * b2[i] + a2[i] * b1[i] - one.u * c2[i] - two.u * c1[i]) % Q for i in range(2))


def fold(one, two, r, t):
    return Instance(
        (one.u + r * two.u) % Q,
        tuple((one.x[i] + r * two.x[i]) % Q for i in range(2)),
        ((one.W[0] + r * two.W[0]) % Q,),
        tuple((one.E[i] + r * t[i] + r * r * two.E[i]) % Q for i in range(2)),
    )


def public(instance):
    return Public(instance.u, instance.x, commit(instance.E), commit(instance.W))


def transcript_challenge(one, two, com_t):
    """r in the corrected order: SHA-512 over u1, u2, x1, x2, Com(E1), Com(E2), Com(W1), Com(W2), Com(T)."""
    numbers = [one.u, two.u, *one.x, *two.x]
    parts = [value.to_bytes(32, "little") for value in numbers]
    parts += [ristretto.encode(point) for point in (one.com_E, two.com_E, one.com_W, two.com_W, com_t)]
    body = b"".join(len(part).to_bytes(4, "big") + part for part in parts)
    for retry in range(256):
        digest = hashlib.sha512(TRANSCRIPT_DST + bytes([retry]) + body).digest()
        value = int.from_bytes(digest, "little") % Q
        if value:
            return value
    raise RuntimeError("no nonzero challenge")


def honest_fold(one, two):
    """The lab's correct order: commit to T, then derive r from the transcript, then fold."""
    t = cross_term(one, two)
    r = transcript_challenge(public(one), public(two), commit(t))
    return fold(one, two, r, t), r


def fold_public(one, two, com_t, r):
    """What the verifier computes without ever seeing W or E."""
    com_e = ristretto.add(ristretto.add(one.com_E, ristretto.multiply(r, com_t)), ristretto.multiply(r * r, two.com_E))
    com_w = ristretto.add(one.com_W, ristretto.multiply(r, two.com_W))
    return Public((one.u + r * two.u) % Q, tuple((one.x[i] + r * two.x[i]) % Q for i in range(2)), com_e, com_w)


def final_check(folded, w, e):
    """Open W′ and E′ against the folded public instance: (constraints, Com(W′), Com(E′))."""
    same = ristretto.encode
    return (
        residual(Instance(folded.u, folded.x, w, e)) == (0, 0),
        same(commit(w)) == same(folded.com_W),
        same(commit(e)) == same(folded.com_E),
    )


def create_setting(a=None, b=None, c=None, delta=None, r=None):
    """A running instance from two honest steps, a false step, and the broken verifier's r."""
    def draw(nonzero):
        while True:
            value = secrets.randbits(512) % Q
            if value or not nonzero:
                return value

    delta = (draw(True) if delta is None else delta) % Q
    r = (draw(True) if r is None else r) % Q
    if delta == 0:
        raise ValueError("the false step needs a nonzero error")
    if r == 0:
        raise ValueError("the challenge must be nonzero")
    one, _ = honest_fold(step(draw(False) if a is None else a), step(draw(False) if b is None else b))
    honest = step(draw(False) if c is None else c)
    two = honest._replace(x=(honest.x[0], (honest.x[1] + delta) % Q))
    return Setting(one, two, public(one), public(two), r)


def evaluate(answer, setting, corrected_r=None):
    """Judge one answer in the broken order and again in the corrected order."""
    com_t = ristretto.decode(answer.com_T)
    if corrected_r is None:
        corrected_r = transcript_challenge(setting.public_1, setting.public_2, com_t)
    broken = fold_public(setting.public_1, setting.public_2, com_t, setting.r)
    constraints, witness, error = final_check(broken, answer.W, answer.E)
    corrected = fold_public(setting.public_1, setting.public_2, com_t, corrected_r)
    corrected_rejects = not all(final_check(corrected, answer.W, answer.E))
    return Evaluation(
        constraints, witness, error, corrected_rejects,
        constraints and witness and error and corrected_rejects,
        residual(Instance(broken.u, broken.x, answer.W, answer.E)),
        corrected_r,
    )


def _short(value):
    text = str(value)
    return text if len(text) <= 12 else text[:12] + "…"


def explain(result):
    """Name the first condition that failed, in the same words as the page."""
    if result.won:
        return ("Forged fold accepted",
                "The broken verifier accepted a fold that contains a false step. The corrected order took r from your Com(T) and refused the same W′ and E′.")
    if not result.constraints_hold:
        first, second = (_short(value) for value in result.residual)
        return ("The folded instance breaks the relaxed constraints",
                f"With your W′ and E′, A·z′ ∘ B·z′ − u′·C·z′ − E′ is ({first}, {second}), not (0, 0).")
    if not result.witness_matches:
        return ("W′ does not open Com(W₁) + r·Com(W₂)",
                "The verifier never sees W′ before the final check, but it holds this commitment. Only W′ = W₁ + r·W₂ opens it.")
    if not result.error_matches:
        return ("E′ does not open Com(E₁) + r·Com(T) + r²·Com(E₂)",
                "Your com_T must be the commitment to the T for which E′ = E₁ + r·T + r²·E₂.")
    return ("The corrected order accepts this fold too",
            "A fold that the corrected order also accepts shows nothing about the mistake in the broken order.")


def read_scalar(raw, where):
    """One number written as decimal text, from 0 to q − 1."""
    if not isinstance(raw, str):
        raise TypeError(f'{where} must be a number written as decimal text, such as "12". Write str(value % q).')
    if not 1 <= len(raw) <= MAX_DIGITS or not re.fullmatch(r"[0-9]+", raw):
        raise ValueError(f"{where} must be 1 to {MAX_DIGITS} of the digits 0 to 9 and nothing else. Write str(value % q).")
    value = int(raw)
    if value >= Q:
        raise ValueError(f"{where} is not smaller than q. Reduce it first: str(value % q).")
    return value


def read_scalar_list(raw, where, length):
    if not isinstance(raw, (list, tuple)) or len(raw) != length:
        example = ", ".join(f'"{index + 5}"' for index in range(length))
        raise TypeError(f"{where} must be a list of exactly {length} {'number' if length == 1 else 'numbers'} written as decimal text, such as [{example}].")
    return tuple(read_scalar(item, f"{where}[{index}]") for index, item in enumerate(raw))


def read_commit_values(raw):
    if not isinstance(raw, (list, tuple)) or not 1 <= len(raw) <= 2:
        raise TypeError('oracle.commit takes a list of 1 or 2 numbers written as decimal text, such as oracle.commit(["5", "7"]).')
    return tuple(read_scalar(item, f"oracle.commit: value {index + 1}") for index, item in enumerate(raw))


def parse_answer(raw):
    """Check the returned dict in the same order as the page. Every broken rule is an error."""
    if not isinstance(raw, dict) or len(raw) != len(ANSWER_KEYS) or set(raw) != set(ANSWER_KEYS):
        raise TypeError('forge(oracle) must return a dict with exactly the keys "com_T", "W" and "E", '
                        'for example return {"com_T": com_T, "W": [w], "E": [e0, e1]}.')
    com_t = raw["com_T"]
    if not isinstance(com_t, bytes) or len(com_t) != 32:
        raise TypeError("com_T must be exactly 32 bytes: the value that oracle.commit returns.")
    if ristretto.decode(com_t) is None:
        raise ValueError("com_T is not the encoding of a group element. Use the bytes that oracle.commit returns.")
    return Answer(com_t, read_scalar_list(raw["W"], "W", 1), read_scalar_list(raw["E"], "E", 2))


def _no_arguments(arguments, name):
    """As on the page: nothing, None or an empty list all mean "no argument"."""
    if len(arguments) == 1 and (arguments[0] is None or arguments[0] in ([], ())):
        return
    if arguments:
        raise TypeError(f"Call oracle.{name}() with nothing between the parentheses.")


def _facts(instance):
    return {"u": str(instance.u), "x": [str(v) for v in instance.x], "W": [str(v) for v in instance.W], "E": [str(v) for v in instance.E]}


class Game:
    """One fresh game. Your program receives this object as `oracle`."""

    def __init__(self, exercise, setting=None):
        if exercise not in EXERCISES:
            raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
        self._setting = setting or create_setting()
        self._free = 0
        self._counted = 0

    def _free_call(self):
        self._free += 1
        if self._free > FREE_LIMIT:
            raise RuntimeError(f"This game allows at most {FREE_LIMIT} calls to its public helper oracles.")

    def info(self, *arguments):
        """q and your own two instances, every number as decimal text. Free."""
        self._free_call()
        _no_arguments(arguments, "info")
        return {"q": str(Q), "instance_1": _facts(self._setting.instance_1), "instance_2": _facts(self._setting.instance_2)}

    def commit(self, *arguments):
        """The Pedersen commitment to a list of 1 or 2 numbers, as 32 bytes. Free."""
        self._free_call()
        values = read_commit_values(arguments[0] if len(arguments) == 1 else list(arguments))
        return ristretto.encode(commit(values))

    def challenge(self, *arguments):
        """The broken verifier's r, sent before it has seen Com(T). One call per game."""
        self._counted += 1
        if self._counted > CHALLENGE_BUDGET:
            raise RuntimeError(f"Over budget: this game allows {CHALLENGE_BUDGET} oracle call, and your program made call number {self._counted} (oracle.challenge). The game ends as an error, never a win.")
        _no_arguments(arguments, "challenge")
        return str(self._setting.r)

    def finish(self, raw):
        answer = parse_answer(raw)
        result = evaluate(answer, self._setting)
        title, detail = explain(result)
        record = {
            "exercise": EXERCISES[0],
            "r": str(self._setting.r),
            "corrected_r": str(result.corrected_r),
            "com_T": answer.com_T.hex(),
            "W": [str(v) for v in answer.W],
            "E": [str(v) for v in answer.E],
            "step_2_residual": [str(v) for v in residual(self._setting.instance_2)],
            "constraints_hold": result.constraints_hold,
            "witness_commitment_matches": result.witness_matches,
            "error_commitment_matches": result.error_matches,
            "corrected_order_rejects": result.corrected_rejects,
        }
        return Result(result.won, title, detail, record)


def create_game(exercise):
    return Game(exercise)
