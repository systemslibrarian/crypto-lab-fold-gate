# Fold Gate Python kit

This kit plays the same game as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-fold-gate/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

## Start here

1. Open `starters/r_first_fold.py` and read it. It already reads both instances and checks the
   relaxed constraints for you.
2. Run it. It sends T = [0, 0] and the running instance's own W and E, so it wins no games yet.

   ```sh
   python3 run_game.py starters/r_first_fold.py
   ```

3. Change the program until it wins.

On Windows, type `py` instead of `python3`.

## The exercise: fold a false step when r comes before Com(T)

**Instance 1** is a running instance: two honest steps of y = x³ + 3, folded in the correct order.
**Instance 2** is one false step: it says that y = x³ + 3, and this is false.

Each instance has a number `u` and three lists: `x = [x, y]`, `W = [w]` and `E = [e0, e1]`. With
z = [u, x, y, w], an instance satisfies the relaxed constraints (relaxed R1CS) when

    x·x = u·w + e0
    x·w = u·(y − 3u) + e1

Every number is taken modulo the group order `q`. The verifier holds only `u`, `x`, `Com(W)` and
`Com(E)` of each instance. `Com` is the lab's Pedersen commitment over ristretto255.

You are the prover. The **broken verifier** sends its challenge `r` before it receives your
commitment `com_T` to the cross term T. Then it computes, from public values only,

    u′ = u₁ + r·u₂        x′ = x₁ + r·x₂
    Com(W₁) + r·Com(W₂)   Com(E₁) + r·com_T + r²·Com(E₂)

and its final check opens your W′ and E′ against these values: Com(W′) and Com(E′) must equal them,
and (u′, x′, W′, E′) must satisfy the relaxed constraints. In the **corrected order**, the
verifier takes r from a SHA-512 hash of the transcript, which includes your `com_T`, and runs the
same final check.

| Method | Cost | What it returns |
| --- | --- | --- |
| `oracle.info()` | free | a dict: `"q"`, `"instance_1"` and `"instance_2"`, each instance with `"u"`, `"x"`, `"W"`, `"E"`; every number is decimal text |
| `oracle.commit(["5", "7"])` | free | the 32-byte commitment to a list of 1 or 2 numbers written as decimal text |
| `oracle.challenge()` | once per game | r as decimal text |

`info()` and `commit()` together may be called up to 16 times per game. A second call to
`challenge()` ends the game as an error.

Your function is `def forge(oracle) -> dict:` and it returns one dict, not a pair:

```python
return {"com_T": com_T, "W": [w], "E": [e0, e1]}
```

`com_T` is the 32 bytes that `oracle.commit` returns. `W` holds one number and `E` holds two.
Write every number as decimal text from 0 to q − 1: `str(value % q)`. The numbers are larger than
2**53, so they cannot travel as Python integers. `int(text)` reads one back.

### How a game is won

Every game folds two new honest steps into instance 1, makes a new false step, and draws a new r.
You win when all four hold:

1. with your W′ and E′, the folded instance (u′, x′, W′, E′) satisfies the relaxed constraints;
2. W′ opens Com(W₁) + r·Com(W₂);
3. E′ opens Com(E₁) + r·com_T + r²·Com(E₂);
4. the corrected order refuses the same `com_T`, W′ and E′.

A wrong return type, a number that is not decimal text, a broken limit or an exception ends the
game as an error. It never counts as a win.

`run_game.py` prints what happened in each game, then your success rate with a 95% interval.
Add `--trials 20` to play more games.

As on the page, your program runs in its own Python process and gets only the methods of the oracle.
The secret values stay in the other process. Your program may use 4 seconds for each game. An error, a
broken rule or more time than that ends the whole run, and the stopped game is not a win and not a loss.

## What is in the kit

- `starters/`: the program for you to finish.
- `solutions/`: one worked answer. Try it yourself first.
- `oracle.py`: the instances, the commitments, the transcript, both verifiers and the rules of the game.
- `run_game.py`: plays the games and counts the wins.
- `labkit/separate_process.py`: runs your program in its own process.
- `labkit/`: the ristretto255 group in plain Python and small helper functions. You do not need to read it.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`.

The verifiers here are small teaching programs. The broken one shows a mistake in the order of
messages. It is not how Nova works, and it says nothing about any real folding software.
