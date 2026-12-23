# Fold Gate

An inspectable browser lab for Nova's non-interactive folding scheme, relaxed R1CS, and homomorphic Pedersen commitments over ristretto255.

[Live demo](https://systemslibrarian.github.io/crypto-lab-fold-gate/) · [Nova paper](https://eprint.iacr.org/2021/370) · [MIT license](LICENSE)

## What It Is

Fold Gate shows why a random linear combination of two satisfying quadratic constraint systems is not generally satisfying, then computes the exact cross term that Nova's relaxed R1CS absorbs. It implements a two-row R1CS for $y = x^3 + 3$, Nova's NIFS cross term, SHA-512 Fiat-Shamir transcripts, and homomorphic Pedersen vector commitments over ristretto255 using generators derived by RFC 9380 hash-to-group.

A Python Challenge at the end of the page lets students write the "r first" forgery themselves: the broken verifier reveals its challenge before the prover commits to the cross term, and the student's program makes it accept a fold that contains a false step. The program runs in the page, and the lab measures how often it wins.

The arithmetic and group operations are real. The lab deliberately uses one curve instead of Nova's curve cycle and opens the final folded witness instead of proving it recursively. It is not production crypto, an audited prover, a recursive SNARK, or a zero-knowledge system.

## Exhibits

1. **Fold walkthrough** starts with two satisfying R1CS instances, demonstrates the failed plain combination, reveals $T$, derives $r$, and shows $E' = E_1 + rT + r^2E_2$ restoring satisfaction.
2. **Verifier lane** exposes only $u$, public inputs, and commitments to $E$, $W$, and $T$. Private witness and error vectors do not cross the NIFS verifier boundary.
3. **Multi-step fold** executes and folds 2, 4, 8, 16, 32, or 64 real $x^3 + 3$ steps, measuring the verifier's group-operation cost at each individual fold and reporting the measured per-fold figure, whether it stayed constant across the chain, and what the whole chain cost.
4. **Final opening** recomputes the folded residual and re-derives $Com(W')$ and $Com(E')$ from the values it prints, against the commitments the verifier accumulated with `foldPublic` and never saw a witness for. Because those printed values alone reopen both commitments, nothing is withheld: this NIFS alone is neither zero-knowledge nor a succinct final proof.
5. **Break it yourself** catches witness tampering and post-transcript $T$ tampering, then demonstrates a successful forgery when a broken verifier reveals $r$ before $T$ is committed.
6. **Inspectable internals** publish the matrices, witness layout, transcript order, generator DST, edge-case policy, and extension boundaries.
7. **Challenge** asks students to write the r-first forgery in Python and measures it against fresh games; the corrected order must refuse the same answer.

## Challenge: fold a false step when r comes before Com(T)

The panel after the exhibits (open it with the 🎯 link under the title, or at `#challenge`) runs a
student's Python program against fresh games. Every game folds two new honest steps of
$y = x^3 + 3$ into a running instance with the lab's own `proveFold`, makes one new false step
($y \ne x^3 + 3$), and draws a new challenge $r$. The student is the prover.

- **What the program receives.** `oracle.info()` returns $q$ and both instances ($u$, $x$, $W$, $E$),
  every number as decimal text. `oracle.challenge()` returns $r$ once per game: this is the broken
  order, where the verifier reveals $r$ before it has seen $Com(T)$. `oracle.commit([...])` returns
  the lab's Pedersen commitment to 1 or 2 numbers. `info()` and `commit()` together are free up to 16 calls.
- **What it must return.** `def forge(oracle) -> dict` returns
  `{"com_T": <32 bytes>, "W": [w], "E": [e0, e1]}`, every number as decimal text below $q$.
- **How a game is won.** The lab's own `foldPublic` and `finalCheck` judge the answer with the broken
  $r$: the folded instance must satisfy relaxed R1CS with the student's $W'$ and $E'$, $W'$ must open
  $Com(W_1) + r \cdot Com(W_2)$, and $E'$ must open $Com(E_1) + r \cdot Com(T) + r^2 \cdot Com(E_2)$.
  The same answer is then judged in the corrected order, with $r$ from `deriveChallenge` over the
  transcript that includes $Com(T)$, and that check must refuse it. Each of the four conditions is
  tested on its own and explained to the student on its own.
- **Predicted results.** The worked solution sets $W' = W_1 + rW_2$, chooses $E'$ so that the folded
  constraints hold, and solves $E' = E_1 + rT + r^2E_2$ for $T$: it wins every game. The starter, and the
  same solution with $r$ guessed before the challenge (what a prover in the corrected order must do),
  win with probability below $2^{-250}$ per game, because the answer fixes $r$ up to a few roots of a
  polynomial. The honest cross term always loses: the false step leaves $r^2(0, -\delta)$ in the residual.
- **The kit.** `fold-gate-python-kit.zip` (the `python/` folder) plays the same game offline with the
  standard library and a plain-Python ristretto255 (`labkit/ristretto.py`) checked against RFC 9496 and
  RFC 9380 vectors. `python/fixtures/fold-forgery.json` holds those published vectors and one fixed game
  computed with libsodium and Python's `hashlib`; the page's tests and the kit's tests both reproduce it.

## When to Use It

Use this lab to learn relaxed R1CS folding, review the algebra behind Nova NIFS, or test an explanation of commitment-first Fiat-Shamir ordering. It is also a compact reference for separating public verifier inputs from the witness opened by a final check.

Do **not** use this code to prove production computations, benchmark production provers, claim zero knowledge, or replace a recursive verifier circuit and compressing SNARK.

## Live Demo

Open [Fold Gate on GitHub Pages](https://systemslibrarian.github.io/crypto-lab-fold-gate/). Step through the failed plain fold, run up to 64 folds, open the result, and launch each tampering mode against the real implementation.

## What Can Go Wrong

- Revealing the Fiat-Shamir challenge before committing $T$ lets a dishonest prover solve backward for a correction that hides an unsatisfying step.
- Changing $W'$ after folding breaks both the witness commitment and the relaxed constraints.
- Changing $Com(T)$ after deriving $r$ changes the transcript challenge and is rejected.
- A zero challenge is rejected and re-derived under a domain-separated retry byte.
- Instances with $u = 0$, malformed vectors, and mismatched witness sizes fail closed.
- The UI caps histories at 64 steps; that cap is a teaching and responsiveness choice, not a cryptographic bound.

## Real-World Usage

Folding schemes are a foundation for incrementally verifiable computation and recursive proof systems. Nova combines a folding scheme with an augmented step circuit and later compression; production descendants and related systems add curve-cycle engineering, recursive verification, zero knowledge, and efficient final proofs. This lab isolates the NIFS mechanism rather than claiming those surrounding properties.

## How to Run Locally

Requires Node.js 22 or newer.

```bash
npm ci
npm run dev
```

Vite prints the local URL. For the exact production bundle:

```bash
npm run build
npm run preview
```

## Build & Verify

```bash
npm test               # 12 Python kit tests, then 28 unit/property tests
npm run test:coverage  # V8 statement/branch/function/line coverage
npm run build          # strict TypeScript + Vite production build
npm run test:a11y      # 33 Playwright tests: 31 production-browser verdict, claims,
                       # Challenge and accessibility tests, then 2 coverage-replay checks
npm run test:challenge-mutations  # 59 deliberate mistakes in the Challenge rules,
                                  # each caught by a named unit test
```

Of the 28 unit tests, 18 cover exact cross-term absorption, 64 deterministic field samples, repeated folds, malformed vectors, commitment homomorphism, generator derivation, transcript binding, verifier isolation, final opening, tampering, the challenge-first forgery, and the verifier cost instrumentation; the other 10 cover the Challenge game: the fixture, each win condition on its own, fresh games, every explanation, wrong answers and limits, and the record. Coverage is gated at 95% statements/lines, 85% branches, and 85% functions across the cryptographic modules. The Playwright tests independently recompute displayed R1CS claims with `BigInt`, compare the rendered folded error commitment against a re-commitment of the opened values, count the real `foldPublic` group operations with a stand-in written for the test alone, exercise verdict retirement and its no-op guard, check real UI states with axe, compute text and control contrast, and check mobile overflow. Thirteen of them cover the Challenge in the real page: the worked solution wins 10 of 10 games, the starter and the control win none, broken rules are errors, and the finished and the stopped panel pass axe and the lab's contrast audits on desktop and phone screens. The verdict-coverage tests judge the lab's own markers; the shared Challenge panel carries markers of its own and is tested by `e2e/challenge.spec.ts`.

**KAT count: 0.** The supplied Nova construction does not publish a standardized NIFS known-answer vector for this toy R1CS. The lab does not invent one; it uses algebraic property tests, independent browser re-derivation, and deterministic RFC 9380 generator checks instead.

The accessibility gate runs against `vite preview` on the committed unique port `4695`. It is a real-state gate with reduced-motion emulation, axe A/AA plus incomplete-result rejection, arithmetic contrast oracles, and a `[hidden]` paint probe.

## Every Rendered Verdict And Every Rendered Number Is Computed, And Proved So

Each outcome this lab paints carries a `data-verdict` marker and each measurement carries a
`data-claim` marker, and every one of them branches on a value the page computed — nothing is
printed unconditionally. `e2e/verdict-mutations.ts` records, per marker of either family, the
mutation that makes it go red, the verbatim passing baseline from the unmutated run, and the
verbatim failure. `e2e/verdicts.spec.ts` derives coverage from the rendered page rather than from
any list, and fails if a marker has no recorded mutation, if a recorded mutation names a marker
that no longer renders, or if verdict words, verdict styling, or a bare rendered number are
painted in a result region outside any marker. That job — `verdict-coverage` — is a required check
and `deploy` depends on it, so it blocks a direct push to `main` as well as a pull request.

Five things make that a real gate rather than a shape:

- **A marker's words, its `data-result` and its styling are ONE claim**, asserted together by
  `expectVerdict()` in `e2e/markers.ts` (or `expectClaim()` for a measurement), so a mutation that
  flips the sentence while the marker keeps saying pass in every way a reader can see is a build
  failure, not a recorded kill.
- **The record is held against what RAN, not against what the spec says.** Both helpers append the
  `(test title, marker)` pair they are executing to a run-scoped sink, cleared in `globalSetup`,
  and `e2e/coverage-replay.spec.ts` — a second Playwright project that `dependencies:` on the
  first, so the ordering is declared rather than incidental — fails unless every recorded
  mutation's pair turns up in it. This replaced a scan of the spec's source text, which a comment,
  a branch that never runs, and a call belonging to another test all satisfied: under the first of
  those, a live flip of the chain verdict's `data-result` shipped green, the page reading
  `FOLDED 8 → 1, VALID` while its machine-readable result said `fail`. The source scan is still
  run, because it names a mistyped marker id at the line it was typed, but nothing rests on it.
- **A marker's oracle may not be the marker.** An assertion handed the marker's own rendered value
  executes, names the right helper, and passes on every page including a mutated one — so neither
  rule above can see it. `oracleDependenceFailures()` in `e2e/coverage-rules.ts` follows each local
  variable back to where it was assigned and fails a record whose expectation traces to a read of
  its own marker. It is per marker rather than per test, which is what lets this lab's deliberate
  cross-derivations stand: `r`'s oracle is built from the rendered `plain-residual` and
  `plain-residual`'s from the rendered `r`, and each opened vector predicts the other's challenge.
- **A number is a claim too, and an easier one to ship unchecked**, because a number does not look
  like a claim. Marking the measurements found four numbers the page painted with nothing behind
  them, one of which — the FINAL OPEN meter — was a hand-written `1 W + 1 E` that disagreed with
  the page's own opened length of one W and two E.
- **The walk is the denominator.** `driveEveryState` visits every option of every control that
  changes what renders — all six step counts, not just the default — each control on its own
  rather than the cross-product. A marker that renders only at 64 steps is outside the set the
  coverage rules judge unless the walk reaches it, however carefully those rules are written.

Two things this replaced are worth naming. The chain, final-opening and three attack verdicts used
to be fixed strings: forcing `finalCheck` to return `valid: false` left every browser test green
and the page still read "FOLDED 8 → 1, VALID". And the final check compared `commit(W')` against a
commitment derived from that same `W'`, so its commitment half could not fail; the verifier now
accumulates $Com(W')$ and $Com(E')$ homomorphically through the chain and the final check compares
against those.

## Performance

The verifier performs **six** ristretto255 group operations per fold in this teaching construction — three scalar multiplications and three point additions — measured by running the real `foldPublic` over instrumented points, not asserted by a constant. Earlier versions of this file said five; that figure was hard-coded and wrong, and the page now renders the measurement.

Per-fold cost is what stays constant. Total verifier work is not: this lab builds the NIFS only, so the verifier performs every fold itself, and folding eight steps means seven folds — 42 group operations — plus one final check. Collapsing a whole chain into a single verifier step is IVC's property, which needs the augmented recursive circuit this lab deliberately does not build. The final check commits and opens one step-width witness plus the error vector; that cost does not grow with the number of folded steps, but it is not a succinct proof. No comparison with production Nova implementations is claimed.

## References

- Kothapalli, Setty, and Tzialla, [Nova: Recursive Zero-Knowledge Arguments from Folding Schemes](https://eprint.iacr.org/2021/370), CRYPTO 2022.
- Valiant, [Incrementally Verifiable Computation or Proofs of Knowledge Imply Time/Space Efficiency](https://doi.org/10.1007/978-3-540-78524-8_1), TCC 2008.
- Pedersen, [Non-Interactive and Information-Theoretic Secure Verifiable Secret Sharing](https://doi.org/10.1007/3-540-46766-1_9), CRYPTO 1991.
- [RFC 9380: Hashing to Elliptic Curves](https://www.rfc-editor.org/rfc/rfc9380).

**Sources reviewed 15 November 2026:** every link above was resolved and its title and authors checked against the publisher's record. The Valiant DOI was corrected: `10.1007/978-3-540-92600-6_1` is not a registered DOI and returns 404 at doi.org. The paper is `10.1007/978-3-540-78524-8_1`, TCC 2008, pp. 1–18. The citation text was already right.

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Original Nova paper.** A. Kothapalli, S. Setty, I. Tzialla. Nova: Recursive Zero-Knowledge Arguments from Folding Schemes. Advances in Cryptology – CRYPTO 2022, pp. 359–388, Springer, 2022. [doi:10.1007/978-3-031-15985-5_13](https://doi.org/10.1007/978-3-031-15985-5_13). Introduces Nova, a recursive proof system built from a folding scheme for relaxed R1CS over a single group; Exhibits 1 to 4 implement its non-interactive folding step, with the cross term T and the error vector E, and leave out the recursive circuit and the final compressing proof.
- **Pedersen commitment paper.** T. P. Pedersen. Non-Interactive and Information-Theoretic Secure Verifiable Secret Sharing. Advances in Cryptology – CRYPTO ’91, pp. 129–140, Springer, 1992. [doi:10.1007/3-540-46766-1_9](https://doi.org/10.1007/3-540-46766-1_9). The verifiable secret-sharing paper that this lab and its Challenge card cite for the commitment Com; here the prover commits to W, E and T with Pedersen vector commitments over ristretto255, and the verifier folds those commitments with the same r that folds the vectors.
- **Weak Fiat-Shamir attacks on proof systems.** Q. Dao, J. Miller, O. Wright, P. Grubbs. Weak Fiat-Shamir Attacks on Modern Proof Systems. 2023 IEEE Symposium on Security and Privacy (SP), pp. 199–216, IEEE, 2023. [doi:10.1109/sp46215.2023.10179408](https://doi.org/10.1109/sp46215.2023.10179408). Finds 30 implementations, across 12 modern proof systems, that apply the Fiat-Shamir transformation in its weak form, and gives knowledge-soundness attacks on Bulletproofs, Plonk, Spartan and Wesolowski’s VDF; Exhibit 5 (Break it yourself) and the Challenge show a related mistake, a verifier that fixes r before Com(T) is in the transcript and so accepts a fold of a false step, while the lab’s own transcript hashes both instances and Com(T) before deriving r.
- **Soundness break in Nova’s curve-cycle implementation.** W. Nguyen, D. Boneh, S. Setty. Revisiting the Nova Proof System on a Cycle of Curves. Advances in Financial Technologies (AFT 2023), LIPIcs 282, pp. 18:1–18:22, Schloss Dagstuhl, 2023. [doi:10.4230/LIPIcs.AFT.2023.18](https://doi.org/10.4230/LIPIcs.AFT.2023.18). Points out a soundness vulnerability in the original implementation of Nova on a 2-cycle of elliptic curves, shown with a convincing proof of 2^75 rounds of the Minroot VDF made in 116 milliseconds, proves a modified 2-cycle scheme secure, and shows that Nova’s folding is malleable; this lab keeps to the single group of the original paper and does not build the curve cycle.
- **Hash-to-curve component.** A. Faz-Hernandez, S. Scott, N. Sullivan, R. S. Wahby, C. A. Wood. Hashing to Elliptic Curves. RFC 9380, RFC Editor, 2023. [doi:10.17487/RFC9380](https://doi.org/10.17487/RFC9380). The mapping specification used by the group commitment component.
- **ristretto255 component.** H. de Valence, J. Grigg, M. Hamburg, I. Lovecruft, G. Tankersley, F. Valsorda. The ristretto255 and decaf448 Groups. RFC 9496, RFC Editor, 2023. [doi:10.17487/RFC9496](https://doi.org/10.17487/RFC9496). The prime-order group encoding specification for the commitment component.

<!-- END GENERATED FURTHER READING -->

The page and this list share `src/reading.json`, and Related demos below comes from `src/related.json`. Run `npm run reading:write` in the application directory after editing either; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [SNARK Arena](https://systemslibrarian.github.io/crypto-lab-snark-arena/)
- [Polynomial Forge](https://systemslibrarian.github.io/crypto-lab-polynomial-forge/)
- [STARK Tower](https://systemslibrarian.github.io/crypto-lab-stark-tower/)

<!-- END GENERATED RELATED DEMOS -->

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
