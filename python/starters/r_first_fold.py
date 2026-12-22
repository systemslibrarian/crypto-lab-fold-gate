def numbers(texts: list) -> list:
    """Turn a list of numbers written as decimal text into Python integers."""
    return [int(text) for text in texts]


def relaxed_residual(u: int, x: int, y: int, w: int, E: list, q: int) -> list:
    """A·z ∘ B·z − u·C·z − E for z = [u, x, y, w], modulo q.

    Row 1 checks x·x = u·w + E[0]. Row 2 checks x·w = u·(y − 3u) + E[1].
    The result is [0, 0] exactly when the instance satisfies relaxed R1CS.
    """
    return [(x * x - u * w - E[0]) % q, (x * w - u * (y - 3 * u) - E[1]) % q]


def forge(oracle) -> dict:
    info = oracle.info()
    q = int(info["q"])
    one, two = info["instance_1"], info["instance_2"]
    u1, (x1, y1), (w1,), E1 = int(one["u"]), numbers(one["x"]), numbers(one["W"]), numbers(one["E"])
    u2, (x2, y2), (w2,), E2 = int(two["u"]), numbers(two["x"]), numbers(two["W"]), numbers(two["E"])
    print("instance 1:", relaxed_residual(u1, x1, y1, w1, E1, q))
    print("instance 2:", relaxed_residual(u2, x2, y2, w2, E2, q))

    r = int(oracle.challenge())  # the broken verifier sends r before it has seen Com(T)
    print("r =", r)

    # TODO: choose T, W′ and E′ so that the verifier accepts the fold of both instances with this r.
    # The verifier computes u′ = u1 + r·u2, x′ = x1 + r·x2 and y′ = y1 + r·y2 itself. Then it checks
    #   1. relaxed_residual(u′, x′, y′, w′, E′, q) is [0, 0]
    #   2. Com(W′) is Com(W1) + r·Com(W2)
    #   3. Com(E′) is Com(E1) + r·Com(T) + r²·Com(E2)
    # Return a dict: com_T is 32 bytes from oracle.commit, W and E are lists of decimal text.
    # For now this sends T = [0, 0] and the running instance's own W and E, so it loses.
    com_T = oracle.commit(["0", "0"])
    return {"com_T": com_T, "W": [str(w1)], "E": [str(e) for e in E1]}
