import { readFileSync } from 'node:fs'
import { ristretto255 } from '@noble/curves/ed25519.js'
import type { StudentGame } from 'crypto-lab-hidden-bit/experiments'
import { describe, expect, it } from 'vitest'

import { commit, commitmentHex, generator } from '../commit/pedersen'
import { SCALAR_ORDER } from '../math/field'
import { proveFold, publicInstance } from '../nifs/prove'
import { residual, step } from '../r1cs/relaxed'
import {
  ANSWER_KEYS,
  CHALLENGE_BUDGET,
  EXERCISE,
  FREE_LIMIT,
  MAX_DIGITS,
  createFoldForgeryChallenge,
  createSetting,
  evaluateFold,
  explainFold,
  gameFacts,
  parseFoldAnswer,
  type FoldAnswer,
  type FoldSetting,
  type FoldSettingOptions,
} from './fold-forgery'

/** Values computed with libsodium 1.0.18 and Python's hashlib, see the fixture's computed_with. */
const fixture = JSON.parse(readFileSync(new URL('../../python/fixtures/fold-forgery.json', import.meta.url), 'utf8'))
const Q = SCALAR_ORDER

type Instance = { u: string; x: string[]; W: string[]; E: string[] }
type Facts = { q: string; instance_1: Instance; instance_2: Instance }
type Opening = { T: bigint[]; W: bigint[]; E: bigint[] }

const fixed: FoldSettingOptions = {
  a: BigInt(fixture.game.a),
  b: BigInt(fixture.game.b),
  c: BigInt(fixture.game.c),
  delta: BigInt(fixture.game.delta),
  r: BigInt(fixture.game.r),
}
const m = (value: bigint): bigint => ((value % Q) + Q) % Q
const big = (values: string[]): bigint[] => values.map(BigInt)
const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
const fromHex = (text: string): Uint8Array => Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16))
const inverse = (value: bigint): bigint => {
  let [low, high, a, b] = [m(value), Q, 1n, 0n]
  while (low > 1n) {
    const ratio = high / low
    ;[low, high, a, b] = [high - ratio * low, low, b - ratio * a, a]
  }
  return m(a)
}

/** A·z ∘ B·z − u·C·z − E for z = [u, x, y, w], written out row by row. */
function rows(u: bigint, x: bigint, y: bigint, w: bigint, E: bigint[]): bigint[] {
  return [m(x * x - u * w - E[0]), m(x * w - u * (y - 3n * u) - E[1])]
}

/** The attack: fold with the revealed r, read off the E′ the constraints need, then solve for T. */
function forged(facts: Facts, r: bigint): Opening {
  const [one, two] = [facts.instance_1, facts.instance_2]
  const u = m(BigInt(one.u) + r * BigInt(two.u))
  const [x, y] = [0, 1].map((index) => m(BigInt(one.x[index]) + r * BigInt(two.x[index])))
  const W = [m(BigInt(one.W[0]) + r * BigInt(two.W[0]))]
  const E = rows(u, x, y, W[0], [0n, 0n])
  const T = [0, 1].map((index) => m((E[index] - BigInt(one.E[index]) - r * r * BigInt(two.E[index])) * inverse(r)))
  return { T, W, E }
}

/** What an honest prover sends: the real cross term, so the false step's error stays in the fold. */
function honest(facts: Facts, r: bigint): Opening {
  const [one, two] = [facts.instance_1, facts.instance_2]
  const z = (instance: Instance): bigint[] => [BigInt(instance.u), ...big(instance.x), BigInt(instance.W[0])]
  const [u1, x1, y1, w1] = z(one)
  const [u2, x2, y2, w2] = z(two)
  const T = [m(2n * x1 * x2 - u1 * w2 - u2 * w1), m(x1 * w2 + x2 * w1 - u1 * (y2 - 3n * u2) - u2 * (y1 - 3n * u1))]
  const W = [m(w1 + r * w2)]
  const E = [0, 1].map((index) => m(BigInt(one.E[index]) + r * T[index] + r * r * BigInt(two.E[index])))
  return { T, W, E }
}

const facts = async (game: StudentGame<FoldAnswer>): Promise<Facts> => await game.oracles.info(null) as unknown as Facts
const committed = async (game: StudentGame<FoldAnswer>, values: bigint[]): Promise<Uint8Array> =>
  await game.oracles.commit(values.map(String)) as Uint8Array

async function play(game: StudentGame<FoldAnswer>, attack: (facts: Facts, r: bigint) => Opening, guess?: bigint) {
  const given = await facts(game)
  const r = guess ?? BigInt(await game.oracles.challenge(null) as string)
  const opening = attack(given, r)
  const answer = { com_T: await committed(game, opening.T), W: opening.W.map(String), E: opening.E.map(String) }
  return game.finish(game.parseResult(answer))
}

const answerOf = (opening: Opening): FoldAnswer => {
  const comT = commit(opening.T)
  return { comT, comTBytes: comT.toBytes(), W: opening.W, E: opening.E }
}
const conditions = (answer: FoldAnswer, setting: FoldSetting, corrected?: bigint) => {
  const { constraintsHold, witnessMatches, errorMatches, correctedRejects, won } = corrected === undefined
    ? evaluateFold(answer, setting)
    : evaluateFold(answer, setting, corrected)
  return { constraintsHold, witnessMatches, errorMatches, correctedRejects, won }
}
const all = { constraintsHold: true, witnessMatches: true, errorMatches: true, correctedRejects: true, won: true }
const goodAnswer = { com_T: fromHex(fixture.game.forgery.com_T), W: fixture.game.forgery.W, E: fixture.game.forgery.E }

describe('Fold forgery Challenge', () => {
  it('pins the budget, the free calls, the answer and what info() discloses', async () => {
    expect([EXERCISE, CHALLENGE_BUDGET, FREE_LIMIT, MAX_DIGITS]).toEqual(['r-first-fold', 1, 16, 80])
    expect(ANSWER_KEYS).toEqual(['com_T', 'W', 'E'])
    const given = await facts(createFoldForgeryChallenge(fixed))
    expect(given).toEqual({ q: fixture.q, instance_1: fixture.game.instance_1, instance_2: fixture.game.instance_2 })
    expect(JSON.stringify(given)).not.toContain(fixture.game.r)
    expect(gameFacts(createSetting(fixed))).toEqual(given)
  })

  it('reproduces the fixture: generators, commitments, the honest fold and the forgery', async () => {
    expect([0, 1].map((index) => commitmentHex(generator(index)))).toEqual(fixture.generators)
    const game = createFoldForgeryChallenge(fixed)
    for (const example of fixture.commit_examples) {
      expect(hex(await game.oracles.commit(example.values) as Uint8Array)).toBe(example.commitment)
    }
    const fold = proveFold(step(fixed.a!), step(fixed.b!))
    expect(fold.proof.challenge.toString()).toBe(fixture.game.fold_challenge)

    const setting = createSetting(fixed)
    const { commitments, forgery } = fixture.game
    expect([setting.public1.commitmentE, setting.public1.commitmentW, setting.public2.commitmentE, setting.public2.commitmentW].map(commitmentHex))
      .toEqual([commitments.E1, commitments.W1, commitments.E2, commitments.W2])
    expect(residual(setting.instance2).map(String)).toEqual(fixture.game.step_2_residual)
    expect(forged(gameFacts(setting) as Facts, setting.r)).toEqual({ T: big(forgery.T), W: big(forgery.W), E: big(forgery.E) })

    const result = evaluateFold(parseFoldAnswer(goodAnswer), setting)
    expect(result).toMatchObject(all)
    expect(result.correctedChallenge.toString()).toBe(forgery.corrected_r)
    const control = evaluateFold(answerOf(honest(gameFacts(setting) as Facts, setting.r)), setting)
    expect(commitmentHex(commit(big(fixture.game.honest_cross_term.T)))).toBe(fixture.game.honest_cross_term.com_T)
    expect(control.residual.map(String)).toEqual(fixture.game.honest_cross_term.residual)
    expect(control.constraintsHold).toBe(false)
  })

  it('accepts the published group elements and refuses the published invalid encodings', () => {
    for (const encoding of fixture.rfc9496.generator_multiples) {
      expect(commitmentHex(parseFoldAnswer({ ...goodAnswer, com_T: fromHex(encoding) }).comT)).toBe(encoding)
    }
    expect(fixture.rfc9496.invalid_encodings).toHaveLength(29)
    for (const encoding of fixture.rfc9496.invalid_encodings) {
      expect(() => parseFoldAnswer({ ...goodAnswer, com_T: fromHex(encoding) }), encoding).toThrow(/not the encoding of a group element/)
    }
  })

  it('is won by the forgery in fresh games, and lost by a guessed r and by the honest cross term', async () => {
    for (let trial = 0; trial < 3; trial += 1) {
      expect(await play(createFoldForgeryChallenge(), forged)).toMatchObject({ won: true, title: 'Forged fold accepted' })
      const guessed = await play(createFoldForgeryChallenge(), forged, 2n)
      expect(guessed).toMatchObject({ won: false, title: 'The folded instance breaks the relaxed constraints' })
      const lost = await play(createFoldForgeryChallenge(), honest)
      expect(lost).toMatchObject({ won: false, title: 'The folded instance breaks the relaxed constraints' })
    }
  })

  it('draws fresh instances, a fresh false step and a fresh r for every game', () => {
    const [first, second] = [createSetting(), createSetting()]
    for (const setting of [first, second]) {
      expect(residual(setting.instance1)).toEqual([0n, 0n])
      expect(setting.instance1.u).not.toBe(1n)
      expect(setting.instance1.E).not.toEqual([0n, 0n])
      expect(setting.instance2.u).toBe(1n)
      expect(setting.instance2.E).toEqual([0n, 0n])
      expect(setting.instance2.W).toEqual([m(setting.instance2.x[0] ** 2n)])
      expect(residual(setting.instance2)[0]).toBe(0n)
      expect(residual(setting.instance2)[1]).not.toBe(0n)
      expect(setting.r).not.toBe(0n)
    }
    expect(first.instance1.x).not.toEqual(second.instance1.x)
    expect(first.instance1.u).not.toBe(second.instance1.u)
    expect(first.instance2.x[0]).not.toBe(second.instance2.x[0])
    expect(residual(first.instance2)).not.toEqual(residual(second.instance2))
    expect(first.r).not.toBe(second.r)
    // A forgery made for one game does not open the next one.
    expect(evaluateFold(answerOf(forged(gameFacts(first) as Facts, first.r)), second).won).toBe(false)
    expect(() => createSetting({ delta: 0n })).toThrow(/nonzero error/)
    expect(() => createSetting({ r: Q })).toThrow(/nonzero/)
  })

  it('cannot wait for a good draw: r is drawn once and challenge() answers once', async () => {
    const game = createFoldForgeryChallenge()
    expect(await game.oracles.challenge(null)).toMatch(/^[0-9]+$/)
    await expect(game.oracles.challenge(null)).rejects.toThrow(/Over budget: this game allows 1 oracle call/)
    await expect(game.oracles.info(null)).rejects.toThrow(/ended/)
  })

  it('needs the constraints, both commitments and the corrected refusal, each on its own', () => {
    const setting = createSetting(fixed)
    const given = gameFacts(setting) as Facts
    const good = forged(given, setting.r)
    expect(conditions(answerOf(good), setting)).toEqual(all)
    expect(conditions(answerOf(honest(given, setting.r)), setting)).toEqual({ ...all, constraintsHold: false, won: false })

    // Another W′ with an E′ and a T that fit it: only the witness commitment can tell.
    const W = [m(good.W[0] + 1n)]
    const u = m(setting.instance1.u + setting.r)
    const [x, y] = [0, 1].map((index) => m(setting.instance1.x[index] + setting.r * setting.instance2.x[index]))
    const E = rows(u, x, y, W[0], [0n, 0n])
    const T = [0, 1].map((index) => m((E[index] - setting.instance1.E[index]) * inverse(setting.r)))
    expect(conditions(answerOf({ T, W, E }), setting)).toEqual({ ...all, witnessMatches: false, won: false })
    expect(conditions(answerOf({ T: [m(T[0] + 1n), T[1]], W, E }), setting)).toEqual({ ...all, witnessMatches: false, errorMatches: false, won: false })

    expect(conditions(answerOf({ ...good, T: [m(good.T[0] + 1n), good.T[1]] }), setting))
      .toEqual({ ...all, errorMatches: false, won: false })
    // If the transcript of the corrected order gave the same r, it would accept the same answer.
    expect(conditions(answerOf(good), setting, setting.r)).toEqual({ ...all, correctedRejects: false, won: false })
  })

  it('names the first thing that went wrong in plain words', () => {
    const setting = createSetting(fixed)
    const given = gameFacts(setting) as Facts
    const good = forged(given, setting.r)
    const explain = (opening: Opening, corrected?: bigint): string => {
      const result = corrected === undefined ? evaluateFold(answerOf(opening), setting) : evaluateFold(answerOf(opening), setting, corrected)
      const { title, detail } = explainFold(result)
      return `${title}: ${detail}`
    }
    expect(explain(good)).toBe('Forged fold accepted: The broken verifier accepted a fold that contains a false step. The corrected order took r from your Com(T) and refused the same W′ and E′.')
    const residualText = fixture.game.honest_cross_term.residual[1].slice(0, 12)
    expect(explain(honest(given, setting.r))).toBe(`The folded instance breaks the relaxed constraints: With your W′ and E′, A·z′ ∘ B·z′ − u′·C·z′ − E′ is (0, ${residualText}…), not (0, 0).`)
    const W = [m(good.W[0] + 1n)]
    const u = m(setting.instance1.u + setting.r)
    const [x, y] = [0, 1].map((index) => m(setting.instance1.x[index] + setting.r * setting.instance2.x[index]))
    const E = rows(u, x, y, W[0], [0n, 0n])
    const T = [0, 1].map((index) => m((E[index] - setting.instance1.E[index]) * inverse(setting.r)))
    expect(explain({ T, W, E })).toBe('W′ does not open Com(W₁) + r·Com(W₂): The verifier never sees W′ before the final check, but it holds this commitment. Only W′ = W₁ + r·W₂ opens it.')
    // When both commitments are wrong, the witness is named first, as in the kit.
    expect(explain({ T: [m(T[0] + 1n), T[1]], W, E })).toMatch(/^W′ does not open Com\(W₁\) \+ r·Com\(W₂\):/)
    expect(explain({ ...good, T: [good.T[1], good.T[0]] })).toBe('E′ does not open Com(E₁) + r·Com(T) + r²·Com(E₂): Your com_T must be the commitment to the T for which E′ = E₁ + r·T + r²·E₂.')
    expect(explain(good, setting.r)).toBe('The corrected order accepts this fold too: A fold that the corrected order also accepts shows nothing about the mistake in the broken order.')
  })

  it('stops the game on a wrong answer, a wrong argument or too many calls', async () => {
    const shape = /must return a dict with exactly the keys "com_T", "W" and "E"/
    for (const wrong of [null, 7, 'proof', [goodAnswer.com_T, goodAnswer.W, goodAnswer.E], goodAnswer.com_T,
      { com_T: goodAnswer.com_T, W: goodAnswer.W }, { ...goodAnswer, T: ['1', '2'] }, { ...goodAnswer, E: undefined, e: goodAnswer.E }]) {
      expect(() => parseFoldAnswer(wrong), JSON.stringify(wrong)).toThrow(shape)
    }
    for (const com_T of [goodAnswer.com_T.slice(0, 31), new Uint8Array(33), fixture.game.forgery.com_T, Array.from(goodAnswer.com_T)]) {
      expect(() => parseFoldAnswer({ ...goodAnswer, com_T })).toThrow(/com_T must be exactly 32 bytes/)
    }
    expect(() => parseFoldAnswer({ ...goodAnswer, com_T: new Uint8Array(32).fill(255) })).toThrow(/not the encoding/)
    expect(parseFoldAnswer({ ...goodAnswer, com_T: new Uint8Array(32) }).comT.equals(ristretto255.Point.ZERO)).toBe(true)

    for (const W of [[], ['1', '2'], '5', null]) expect(() => parseFoldAnswer({ ...goodAnswer, W })).toThrow(/W must be a list of exactly 1 number/)
    for (const E of [['1'], ['1', '2', '3'], { 0: '1', 1: '2' }]) expect(() => parseFoldAnswer({ ...goodAnswer, E })).toThrow(/E must be a list of exactly 2 numbers/)
    for (const item of [5, 5n, true, null, ['5']]) expect(() => parseFoldAnswer({ ...goodAnswer, W: [item] })).toThrow(/W\[0\] must be a number written as decimal text/)
    for (const item of ['', '-5', '+5', ' 12', '12 ', '1_000', '0x1f', '١٢', '5.0', '1'.repeat(MAX_DIGITS + 1)]) {
      expect(() => parseFoldAnswer({ ...goodAnswer, E: ['1', item] }), item).toThrow(/E\[1\] must be 1 to 80 of the digits 0 to 9/)
    }
    expect(() => parseFoldAnswer({ ...goodAnswer, W: [Q.toString()] })).toThrow(/W\[0\] is not smaller than q/)
    expect(parseFoldAnswer({ ...goodAnswer, W: [`000${(Q - 1n).toString()}`] }).W).toEqual([Q - 1n])
    expect(parseFoldAnswer({ ...goodAnswer, E: ['0'.repeat(MAX_DIGITS), '0'] }).E).toEqual([0n, 0n])
    // The checks run in a fixed order, as in the kit: the commitment before W, and W before E.
    expect(() => parseFoldAnswer({ com_T: new Uint8Array(0), W: null, E: null })).toThrow(/com_T must be exactly 32 bytes/)
    expect(() => parseFoldAnswer({ ...goodAnswer, W: null, E: null })).toThrow(/W must be a list/)

    const game = createFoldForgeryChallenge(fixed)
    await expect(game.oracles.info([])).resolves.toMatchObject({ q: fixture.q })
    await expect(game.oracles.info(5)).rejects.toThrow('Call oracle.info() with nothing between the parentheses.')
    await expect(game.oracles.info(null)).rejects.toThrow(/ended/)
    const asked = createFoldForgeryChallenge(fixed)
    await expect(asked.oracles.challenge('please')).rejects.toThrow('Call oracle.challenge() with nothing between the parentheses.')
    for (const values of [5, '5', [], ['1', '2', '3'], [5], ['5', 7], [Q.toString()], null]) {
      await expect(createFoldForgeryChallenge(fixed).oracles.commit(values), JSON.stringify(values)).rejects.toThrow(/oracle\.commit/)
    }
    await expect(createFoldForgeryChallenge(fixed).oracles.commit([5])).rejects.toThrow('oracle.commit: value 1 must be a number written as decimal text')
    await expect(createFoldForgeryChallenge(fixed).oracles.commit(['1', '-1'])).rejects.toThrow('oracle.commit: value 2 must be 1 to 80 of the digits')

    const busy = createFoldForgeryChallenge(fixed)
    for (let call = 0; call < FREE_LIMIT / 2; call += 1) {
      await busy.oracles.info(null)
      await busy.oracles.commit(['1'])
    }
    await expect(busy.oracles.commit(['1'])).rejects.toThrow(/at most 16 calls/)
  })

  it('records both verifiers with the result', async () => {
    const game = createFoldForgeryChallenge(fixed)
    const outcome = await game.finish(game.parseResult(goodAnswer))
    expect(outcome).toMatchObject({ won: true, title: 'Forged fold accepted' })
    expect(outcome.record).toEqual({
      exercise: 'r-first-fold',
      r: fixture.game.r,
      corrected_r: fixture.game.forgery.corrected_r,
      com_T: fixture.game.forgery.com_T,
      W: fixture.game.forgery.W,
      E: fixture.game.forgery.E,
      step_2_residual: fixture.game.step_2_residual,
      constraints_hold: true,
      witness_commitment_matches: true,
      error_commitment_matches: true,
      corrected_order_rejects: true,
    })
    expect(publicInstance(createSetting(fixed).instance2).commitmentE.equals(ristretto255.Point.ZERO)).toBe(true)
  })
})
