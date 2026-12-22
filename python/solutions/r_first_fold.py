def numbers(texts: list) -> list:
    return [int(text) for text in texts]


def forge(oracle) -> dict:
    info = oracle.info()
    q = int(info["q"])
    one, two = info["instance_1"], info["instance_2"]
    u1, (x1, y1), (w1,), E1 = int(one["u"]), numbers(one["x"]), numbers(one["W"]), numbers(one["E"])
    u2, (x2, y2), (w2,), E2 = int(two["u"]), numbers(two["x"]), numbers(two["W"]), numbers(two["E"])

    # The broken verifier sends r now, before it has seen Com(T).
    r = int(oracle.challenge())

    # The verifier folds the public values itself, so these are fixed by r.
    u = (u1 + r * u2) % q
    x = (x1 + r * x2) % q
    y = (y1 + r * y2) % q
    # Com(W′) must equal Com(W1) + r·Com(W2), and only this W′ opens it.
    w = (w1 + r * w2) % q

    # Choose E′ so that the folded constraints hold exactly: E′ = A·z′ ∘ B·z′ − u′·C·z′.
    E = [(x * x - u * w) % q, (x * w - u * (y - 3 * u)) % q]

    # The verifier will check Com(E′) = Com(E1) + r·Com(T) + r²·Com(E2).
    # Because r is already known, solve E′ = E1 + r·T + r²·E2 for T.
    r_inverse = pow(r, -1, q)
    T = [(E[i] - E1[i] - r * r * E2[i]) * r_inverse % q for i in range(2)]

    com_T = oracle.commit([str(t) for t in T])
    return {"com_T": com_T, "W": [str(w)], "E": [str(e) for e in E]}
