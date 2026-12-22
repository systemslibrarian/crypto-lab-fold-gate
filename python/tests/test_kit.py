"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import contextlib
import io
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402
from labkit import ristretto  # noqa: E402

FIXTURE = json.loads((ROOT / "fixtures" / "fold-forgery.json").read_text(encoding="utf-8"))
GAME = FIXTURE["game"]
Q = oracle.Q
SOLUTION = (ROOT / "solutions" / "r_first_fold.py").read_text(encoding="utf-8")
GUESS = "    r = int(oracle.challenge())\n"


def fixture_setting():
    return oracle.create_setting(*(int(GAME[name]) for name in ("a", "b", "c", "delta", "r")))


def forged(setting, r=None):
    """The attack, written out: fold with r, read off the E′ the constraints need, solve for T."""
    one, two = setting.instance_1, setting.instance_2
    r = setting.r if r is None else r
    w = ((one.W[0] + r * two.W[0]) % Q,)
    e = oracle.residual(oracle.Instance((one.u + r * two.u) % Q, tuple((one.x[i] + r * two.x[i]) % Q for i in range(2)), w, (0, 0)))
    t = tuple((e[i] - one.E[i] - r * r * two.E[i]) * pow(r, -1, Q) % Q for i in range(2))
    return t, w, e


def answer(t, w, e):
    return {"com_T": ristretto.encode(oracle.commit(t)), "W": [str(v) for v in w], "E": [str(v) for v in e]}


def other_witness(setting):
    """Another W′, with the E′ and T that fit it: only the witness commitment can tell."""
    one, two, r = setting.instance_1, setting.instance_2, setting.r
    w = ((one.W[0] + r * two.W[0] + 1) % Q,)
    e = oracle.residual(oracle.Instance((one.u + r) % Q, tuple((one.x[i] + r * two.x[i]) % Q for i in range(2)), w, (0, 0)))
    t = tuple((e[i] - one.E[i]) * pow(r, -1, Q) % Q for i in range(2))
    return t, w, e


def run_source(source, exercise="r-first-fold"):
    """Play one game with a program given as text, as run_game.py does with a file."""
    namespace = {"__name__": "__student__"}
    exec(compile(source, "<program>", "exec"), namespace)
    return run_game.play(namespace["forge"], exercise)


class RistrettoTests(unittest.TestCase):
    def test_rfc_9496_and_rfc_9380_vectors(self):
        vectors = FIXTURE["rfc9496"]
        base = ristretto.decode(bytes.fromhex(vectors["generator_multiples"][1]))
        for k, expected in enumerate(vectors["generator_multiples"]):
            self.assertEqual(ristretto.encode(ristretto.multiply(k, base)).hex(), expected)
        self.assertEqual(len(vectors["invalid_encodings"]), 29)
        for encoding in vectors["invalid_encodings"]:
            self.assertIsNone(ristretto.decode(bytes.fromhex(encoding)), encoding)
        for row in vectors["element_derivation"]:
            self.assertEqual(ristretto.encode(ristretto.from_uniform_bytes(bytes.fromhex(row["input"]))).hex(), row["output"])
        xmd = FIXTURE["rfc9380_expand_message_xmd_sha512"]
        for row in xmd["vectors"]:
            got = ristretto.expand_message_xmd(row["msg"].encode(), xmd["dst"].encode(), row["len_in_bytes"])
            self.assertEqual(got.hex(), row["uniform_bytes"])

    def test_generators_and_commitments_match_the_fixture(self):
        self.assertEqual([ristretto.encode(oracle.generator(i)).hex() for i in range(2)], FIXTURE["generators"])
        self.assertEqual(str(Q), FIXTURE["q"])
        game = oracle.Game("r-first-fold", fixture_setting())
        for row in FIXTURE["commit_examples"]:
            self.assertEqual(game.commit(row["values"]).hex(), row["commitment"])


class GameTests(unittest.TestCase):
    def test_the_fixture_game_is_reproduced(self):
        setting = fixture_setting()
        _, fold_r = oracle.honest_fold(oracle.step(int(GAME["a"])), oracle.step(int(GAME["b"])))
        self.assertEqual(str(fold_r), GAME["fold_challenge"])
        info = oracle.Game("r-first-fold", setting).info()
        self.assertEqual(info, {"q": FIXTURE["q"], "instance_1": GAME["instance_1"], "instance_2": GAME["instance_2"]})
        points = [setting.public_1.com_E, setting.public_1.com_W, setting.public_2.com_E, setting.public_2.com_W]
        self.assertEqual([ristretto.encode(p).hex() for p in points], [GAME["commitments"][k] for k in ("E1", "W1", "E2", "W2")])
        self.assertEqual([str(v) for v in oracle.residual(setting.instance_2)], GAME["step_2_residual"])

        t, w, e = forged(setting)
        forgery = GAME["forgery"]
        self.assertEqual(([str(v) for v in t], [str(v) for v in w], [str(v) for v in e]), (forgery["T"], forgery["W"], forgery["E"]))
        result = oracle.evaluate(oracle.parse_answer(answer(t, w, e)), setting)
        self.assertTrue(result.won)
        self.assertEqual(str(result.corrected_r), forgery["corrected_r"])
        folded = oracle.fold_public(setting.public_1, setting.public_2, oracle.commit(t), setting.r)
        self.assertEqual((ristretto.encode(folded.com_W).hex(), ristretto.encode(folded.com_E).hex()), (forgery["folded_com_W"], forgery["folded_com_E"]))

        honest = GAME["honest_cross_term"]
        self.assertEqual([str(v) for v in oracle.cross_term(setting.instance_1, setting.instance_2)], honest["T"])
        lost = oracle.evaluate(oracle.parse_answer({"com_T": bytes.fromhex(honest["com_T"]), "W": honest["W"], "E": honest["E"]}), setting)
        self.assertEqual([str(v) for v in lost.residual], honest["residual"])
        self.assertFalse(lost.constraints_hold)

    def test_each_win_condition_matters_on_its_own(self):
        setting = fixture_setting()
        t, w, e = forged(setting)

        def conditions(t, w, e, corrected_r=None):
            result = oracle.evaluate(oracle.parse_answer(answer(t, w, e)), setting, corrected_r)
            return result.constraints_hold, result.witness_matches, result.error_matches, result.corrected_rejects, result.won

        self.assertEqual(conditions(t, w, e), (True, True, True, True, True))
        honest_t = oracle.cross_term(setting.instance_1, setting.instance_2)
        honest = oracle.fold(setting.instance_1, setting.instance_2, setting.r, honest_t)
        self.assertEqual(conditions(honest_t, honest.W, honest.E), (False, True, True, True, False))
        self.assertEqual(conditions(*other_witness(setting)), (True, False, True, True, False))
        t2, w2, e2 = other_witness(setting)
        self.assertEqual(conditions(((t2[0] + 1) % Q, t2[1]), w2, e2), (True, False, False, True, False))
        self.assertEqual(conditions(((t[0] + 1) % Q, t[1]), w, e), (True, True, False, True, False))
        self.assertEqual(conditions(t, w, e, corrected_r=setting.r), (True, True, True, False, False))

    def test_the_first_failed_condition_is_named_as_on_the_page(self):
        setting = fixture_setting()
        t, w, e = forged(setting)

        def title(t, w, e, corrected_r=None):
            return oracle.explain(oracle.evaluate(oracle.parse_answer(answer(t, w, e)), setting, corrected_r))

        self.assertEqual(title(t, w, e)[0], "Forged fold accepted")
        honest_t = oracle.cross_term(setting.instance_1, setting.instance_2)
        honest = oracle.fold(setting.instance_1, setting.instance_2, setting.r, honest_t)
        residual = GAME["honest_cross_term"]["residual"][1][:12]
        self.assertEqual(title(honest_t, honest.W, honest.E), (
            "The folded instance breaks the relaxed constraints",
            f"With your W′ and E′, A·z′ ∘ B·z′ − u′·C·z′ − E′ is (0, {residual}…), not (0, 0).",
        ))
        self.assertEqual(title(*other_witness(setting))[0], "W′ does not open Com(W₁) + r·Com(W₂)")
        t2, w2, e2 = other_witness(setting)  # both commitments wrong: the witness is named first, as on the page
        self.assertEqual(title(((t2[0] + 1) % Q, t2[1]), w2, e2)[0], "W′ does not open Com(W₁) + r·Com(W₂)")
        self.assertEqual(title((t[1], t[0]), w, e)[0], "E′ does not open Com(E₁) + r·Com(T) + r²·Com(E₂)")
        self.assertEqual(title(t, w, e, setting.r)[0], "The corrected order accepts this fold too")

    def test_info_gives_the_prover_its_own_instances_and_every_game_is_new(self):
        first, second = oracle.create_game("r-first-fold"), oracle.create_game("r-first-fold")
        facts = first.info()
        self.assertEqual(set(facts), {"q", "instance_1", "instance_2"})
        self.assertEqual(set(facts["instance_1"]), {"u", "x", "W", "E"})
        self.assertNotIn(first.challenge(), json.dumps(facts))
        self.assertNotEqual(facts, second.info())
        self.assertNotEqual(first._setting.r, second._setting.r)
        self.assertNotEqual(oracle.residual(first._setting.instance_2), oracle.residual(second._setting.instance_2))
        for setting in (first._setting, second._setting):
            self.assertEqual(oracle.residual(setting.instance_1), (0, 0))
            self.assertNotEqual(setting.instance_1.u, 1)
            self.assertEqual(oracle.residual(setting.instance_2)[0], 0)
            self.assertNotEqual(oracle.residual(setting.instance_2)[1], 0)
        # A forgery made for one game does not open the next one.
        self.assertFalse(oracle.evaluate(oracle.parse_answer(answer(*forged(first._setting))), second._setting).won)
        with self.assertRaises(ValueError):
            oracle.create_setting(delta=Q)
        with self.assertRaises(ValueError):
            oracle.create_setting(r=0)

    def test_wrong_answers_are_refused_in_the_page_order(self):
        good = answer(*forged(fixture_setting()))
        for wrong in (None, 7, "proof", (good["com_T"], good["W"], good["E"]), {"com_T": good["com_T"], "W": good["W"]}, {**good, "T": ["1"]}):
            with self.assertRaisesRegex(TypeError, 'exactly the keys "com_T", "W" and "E"'):
                oracle.parse_answer(wrong)
        for com_t in (good["com_T"][:31], bytes(33), good["com_T"].hex(), list(good["com_T"])):
            with self.assertRaisesRegex(TypeError, "com_T must be exactly 32 bytes"):
                oracle.parse_answer({**good, "com_T": com_t})
        with self.assertRaisesRegex(ValueError, "not the encoding of a group element"):
            oracle.parse_answer({**good, "com_T": b"\xff" * 32})
        self.assertEqual(oracle.parse_answer({**good, "com_T": bytes(32)}).com_T, bytes(32))
        for w in ([], ["1", "2"], "5", None, {"0": "1"}):
            with self.assertRaisesRegex(TypeError, "W must be a list of exactly 1 number"):
                oracle.parse_answer({**good, "W": w})
        for e in (["1"], ["1", "2", "3"]):
            with self.assertRaisesRegex(TypeError, "E must be a list of exactly 2 numbers"):
                oracle.parse_answer({**good, "E": e})
        for item in (5, True, None, ["5"], b"5"):
            with self.assertRaisesRegex(TypeError, r"W\[0\] must be a number written as decimal text"):
                oracle.parse_answer({**good, "W": [item]})
        for item in ("", "-5", "+5", " 12", "12 ", "12\n", "1_000", "0x1f", "١٢", "5.0", "1" * 81):
            with self.assertRaisesRegex(ValueError, r"E\[1\] must be 1 to 80 of the digits 0 to 9"):
                oracle.parse_answer({**good, "E": ["1", item]})
        with self.assertRaisesRegex(ValueError, r"W\[0\] is not smaller than q"):
            oracle.parse_answer({**good, "W": [str(Q)]})
        self.assertEqual(oracle.parse_answer({**good, "W": ("000" + str(Q - 1),)}).W, (Q - 1,))
        # The checks run in a fixed order: the commitment before W, W before E.
        with self.assertRaisesRegex(TypeError, "com_T"):
            oracle.parse_answer({"com_T": b"", "W": None, "E": None})
        with self.assertRaisesRegex(TypeError, "W must"):
            oracle.parse_answer({**good, "W": None, "E": None})

    def test_wrong_arguments_and_extra_calls_stop_the_game(self):
        game = oracle.Game("r-first-fold", fixture_setting())
        self.assertEqual(game.info([])["q"], FIXTURE["q"])
        self.assertEqual(game.info(None)["q"], FIXTURE["q"])
        with self.assertRaisesRegex(TypeError, r"Call oracle\.info\(\) with nothing between the parentheses\."):
            game.info(5)
        with self.assertRaisesRegex(TypeError, r"Call oracle\.challenge\(\) with nothing"):
            oracle.Game("r-first-fold", fixture_setting()).challenge("please")
        self.assertEqual(game.commit("5", "7").hex(), FIXTURE["commit_examples"][0]["commitment"])
        for arguments in ((5,), ("5",), ([],), (), (["1", "2", "3"],), ("1", "2", "3"), (None,)):
            with self.assertRaisesRegex(TypeError, r"oracle\.commit takes a list of 1 or 2 numbers"):
                oracle.Game("r-first-fold", fixture_setting()).commit(*arguments)
        with self.assertRaisesRegex(TypeError, "oracle.commit: value 1 must be a number written as decimal text"):
            oracle.Game("r-first-fold", fixture_setting()).commit([5])
        with self.assertRaisesRegex(ValueError, "oracle.commit: value 2 is not smaller than q"):
            oracle.Game("r-first-fold", fixture_setting()).commit(["1", str(Q)])

        busy = oracle.Game("r-first-fold", fixture_setting())
        for _ in range(oracle.FREE_LIMIT // 2):
            busy.info()
            busy.commit(["1"])
        with self.assertRaisesRegex(RuntimeError, "at most 16 calls"):
            busy.info()
        once = oracle.Game("r-first-fold", fixture_setting())
        self.assertEqual(once.challenge(), GAME["r"])
        with self.assertRaisesRegex(RuntimeError, "Over budget: this game allows 1 oracle call"):
            once.challenge()

    def test_the_record_holds_both_verifiers(self):
        result = oracle.Game("r-first-fold", fixture_setting()).finish(answer(*forged(fixture_setting())))
        forgery = GAME["forgery"]
        self.assertEqual(result.record, {
            "exercise": "r-first-fold", "r": GAME["r"], "corrected_r": forgery["corrected_r"], "com_T": forgery["com_T"],
            "W": forgery["W"], "E": forgery["E"], "step_2_residual": GAME["step_2_residual"],
            "constraints_hold": True, "witness_commitment_matches": True, "error_commitment_matches": True,
            "corrected_order_rejects": True,
        })


class ProgramTests(unittest.TestCase):
    def test_the_solution_wins_and_a_guessed_r_and_the_starter_lose(self):
        start = run_game.load_program(ROOT / "solutions" / "r_first_fold.py")
        for _ in range(2):
            self.assertTrue(run_game.play(start(), "r-first-fold").won)
        self.assertIn(GUESS, SOLUTION)
        guessed = run_source(SOLUTION.replace(GUESS, "    r = 2  # a guess: in the correct order, T is fixed before r exists\n"))
        self.assertEqual((guessed.won, guessed.title), (False, "The folded instance breaks the relaxed constraints"))
        with contextlib.redirect_stdout(io.StringIO()):
            starter = run_game.play(run_game.load_program(ROOT / "starters" / "r_first_fold.py")(), "r-first-fold")
        self.assertEqual((starter.won, starter.title), (False, "The folded instance breaks the relaxed constraints"))

    def test_a_program_cannot_wait_for_a_good_draw(self):
        source = "def forge(oracle) -> dict:\n    while True:\n        oracle.challenge()\n"
        with self.assertRaisesRegex(RuntimeError, "Over budget"):
            run_source(source)

    def test_the_command_line_counts_the_wins(self):
        for folder, line in (("solutions", "r-first-fold: 1/1 wins"), ("starters", "r-first-fold: 0/1 wins")):
            command = [sys.executable, "-B", str(ROOT / "run_game.py"), str(ROOT / folder / "r_first_fold.py"), "--trials", "1"]
            done = subprocess.run(command, capture_output=True, text=True, check=True)
            self.assertIn(line, done.stdout)


if __name__ == "__main__":
    unittest.main()
