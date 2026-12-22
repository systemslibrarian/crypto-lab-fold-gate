/**
 * Challenge game: make the broken "r first" verifier accept a fold that contains a false step.
 *
 * Every game folds two fresh honest steps into a running instance (instance 1) with the lab's own
 * proveFold, makes one fresh false step (instance 2: y is not x^3 + 3), and draws a fresh challenge r.
 * The student is the prover. The broken verifier tells the student r before it receives Com(T).
 * The answer is judged by the lab's real foldPublic and finalCheck, and the same answer is judged
 * again in the corrected order, where r comes from the lab's deriveChallenge over Com(T).
 * Nothing here re-implements the folding, the commitments or the transcript.
 */

import { ristretto255 } from '@noble/curves/ed25519.js'
import {
  createBudgetedGame,
  type KitJudgement,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments'

import { commit, commitmentHex, type Commitment } from '../commit/pedersen'
import { SCALAR_ORDER, mod } from '../math/field'
import { proveFold, publicInstance, type PublicInstance } from '../nifs/prove'
import { deriveChallenge } from '../nifs/transcript'
import { foldPublic } from '../nifs/verify'
import { finalCheck } from '../open/final-check'
import { residual, step, type RelaxedInstance } from '../r1cs/relaxed'

export const EXERCISE = 'r-first-fold'
/** The broken verifier sends its challenge once per game. */
export const CHALLENGE_BUDGET = 1
/** info() and commit() together, per game. */
export const FREE_LIMIT = 16
/** A number travels as decimal text of at most this many digits. */
export const MAX_DIGITS = 80
export const ANSWER_KEYS = ['com_T', 'W', 'E'] as const

/** Everything one game holds. The student may know all of it except r, which comes from challenge(). */
export interface FoldSetting {
  readonly instance1: RelaxedInstance
  readonly instance2: RelaxedInstance
  readonly public1: PublicInstance
  readonly public2: PublicInstance
  readonly r: bigint
}

export interface FoldAnswer {
  readonly comT: Commitment
  readonly comTBytes: Uint8Array
  readonly W: readonly bigint[]
  readonly E: readonly bigint[]
}

export interface FoldEvaluation {
  /** With u′ and x′ from the broken verifier, (u′, x′, W′, E′) satisfies relaxed R1CS. */
  readonly constraintsHold: boolean
  /** commit(W′) equals Com(W₁) + r·Com(W₂). */
  readonly witnessMatches: boolean
  /** commit(E′) equals Com(E₁) + r·Com(T) + r²·Com(E₂). */
  readonly errorMatches: boolean
  /** The corrected order, with r derived from Com(T), refuses the same Com(T), W′ and E′. */
  readonly correctedRejects: boolean
  readonly won: boolean
  /** A·z′ ∘ B·z′ − u′·C·z′ − E′ under the broken verifier. */
  readonly residual: readonly bigint[]
  readonly correctedChallenge: bigint
}

/** Fixed values for tests. Real games draw every one of them fresh. */
export interface FoldSettingOptions {
  readonly a?: bigint
  readonly b?: bigint
  readonly c?: bigint
  readonly delta?: bigint
  readonly r?: bigint
}

/** A uniform scalar from 64 random bytes; `nonzero` draws again on zero. */
export function randomScalar(nonzero: boolean): bigint {
  for (;;) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(64))
    const value = mod(bytes.reduce((sum, byte) => (sum << 8n) + BigInt(byte), 0n))
    if (!nonzero || value !== 0n) return value
  }
}

/** A running instance made from two honest steps, a false step, and the broken verifier's r. */
export function createSetting(options: FoldSettingOptions = {}): FoldSetting {
  const delta = mod(options.delta ?? randomScalar(true))
  const r = mod(options.r ?? randomScalar(true))
  if (delta === 0n) throw new Error('the false step needs a nonzero error')
  if (r === 0n) throw new Error('the challenge must be nonzero')
  const instance1 = proveFold(step(options.a ?? randomScalar(false)), step(options.b ?? randomScalar(false))).folded
  const honest = step(options.c ?? randomScalar(false))
  const instance2: RelaxedInstance = { ...honest, x: [honest.x[0], mod(honest.x[1] + delta)] }
  return { instance1, instance2, public1: publicInstance(instance1), public2: publicInstance(instance2), r }
}

/** Judge one answer twice with the lab's verifier: in the broken order and in the corrected order. */
export function evaluateFold(
  answer: FoldAnswer,
  setting: FoldSetting,
  correctedChallenge: bigint = deriveChallenge(setting.public1, setting.public2, answer.comT),
): FoldEvaluation {
  const broken = foldPublic(setting.public1, setting.public2, answer.comT, setting.r)
  const opened: RelaxedInstance = { u: broken.u, x: broken.x, W: [...answer.W], E: [...answer.E] }
  const brokenCheck = finalCheck(broken, opened)
  const corrected = foldPublic(setting.public1, setting.public2, answer.comT, correctedChallenge)
  const correctedCheck = finalCheck(corrected, { u: corrected.u, x: corrected.x, W: [...answer.W], E: [...answer.E] })

  const constraintsHold = brokenCheck.constraintValid
  const witnessMatches = brokenCheck.witnessCommitmentValid
  const errorMatches = brokenCheck.errorCommitmentValid
  const correctedRejects = !correctedCheck.valid
  return {
    constraintsHold,
    witnessMatches,
    errorMatches,
    correctedRejects,
    won: constraintsHold && witnessMatches && errorMatches && correctedRejects,
    residual: residual(opened),
    correctedChallenge,
  }
}

function short(value: bigint): string {
  const text = value.toString()
  return text.length <= 12 ? text : `${text.slice(0, 12)}…`
}

/** Say what happened in one plain sentence, naming the first condition that failed. */
export function explainFold(result: FoldEvaluation): { readonly title: string; readonly detail: string } {
  if (result.won) {
    return {
      title: 'Forged fold accepted',
      detail: 'The broken verifier accepted a fold that contains a false step. The corrected order took r from your Com(T) and refused the same W′ and E′.',
    }
  }
  if (!result.constraintsHold) {
    return {
      title: 'The folded instance breaks the relaxed constraints',
      detail: `With your W′ and E′, A·z′ ∘ B·z′ − u′·C·z′ − E′ is (${short(result.residual[0])}, ${short(result.residual[1])}), not (0, 0).`,
    }
  }
  if (!result.witnessMatches) {
    return {
      title: 'W′ does not open Com(W₁) + r·Com(W₂)',
      detail: 'The verifier never sees W′ before the final check, but it holds this commitment. Only W′ = W₁ + r·W₂ opens it.',
    }
  }
  if (!result.errorMatches) {
    return {
      title: 'E′ does not open Com(E₁) + r·Com(T) + r²·Com(E₂)',
      detail: 'Your com_T must be the commitment to the T for which E′ = E₁ + r·T + r²·E₂.',
    }
  }
  return {
    title: 'The corrected order accepts this fold too',
    detail: 'A fold that the corrected order also accepts shows nothing about the mistake in the broken order.',
  }
}

const DIGITS = /^[0-9]+$/

/** One number written as decimal text, from 0 to q − 1. */
export function readScalar(raw: unknown, where: string): bigint {
  if (typeof raw !== 'string') {
    throw new Error(`${where} must be a number written as decimal text, such as "12". Write str(value % q).`)
  }
  if (raw.length === 0 || raw.length > MAX_DIGITS || !DIGITS.test(raw)) {
    throw new Error(`${where} must be 1 to ${MAX_DIGITS} of the digits 0 to 9 and nothing else. Write str(value % q).`)
  }
  const value = BigInt(raw)
  if (value >= SCALAR_ORDER) throw new Error(`${where} is not smaller than q. Reduce it first: str(value % q).`)
  return value
}

/** A list of exactly `length` numbers written as decimal text. */
export function readScalarList(raw: unknown, where: string, length: number): bigint[] {
  if (!Array.isArray(raw) || raw.length !== length) {
    throw new Error(`${where} must be a list of exactly ${length} ${length === 1 ? 'number' : 'numbers'} written as decimal text, such as [${Array.from({ length }, (_, index) => `"${index + 5}"`).join(', ')}].`)
  }
  return raw.map((item, index) => readScalar(item, `${where}[${index}]`))
}

/** The values for oracle.commit: a list of 1 or 2 numbers written as decimal text. */
export function readCommitValues(raw: unknown): bigint[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 2) {
    throw new Error('oracle.commit takes a list of 1 or 2 numbers written as decimal text, such as oracle.commit(["5", "7"]).')
  }
  return raw.map((item, index) => readScalar(item, `oracle.commit: value ${index + 1}`))
}

/** Check the returned dict in a fixed order. Every broken rule is an error, never a loss. */
export function parseFoldAnswer(raw: unknown): FoldAnswer {
  const shape = 'forge(oracle) must return a dict with exactly the keys "com_T", "W" and "E", for example return {"com_T": com_T, "W": [w], "E": [e0, e1]}.'
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw instanceof Uint8Array) throw new Error(shape)
  const record = raw as Record<string, unknown>
  const keys = Object.keys(record)
  if (keys.length !== ANSWER_KEYS.length || !ANSWER_KEYS.every((key) => keys.includes(key))) throw new Error(shape)

  const bytes = record.com_T
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32) {
    throw new Error('com_T must be exactly 32 bytes: the value that oracle.commit returns.')
  }
  let comT: Commitment
  try {
    comT = ristretto255.Point.fromBytes(bytes)
  } catch {
    throw new Error('com_T is not the encoding of a group element. Use the bytes that oracle.commit returns.')
  }
  const W = readScalarList(record.W, 'W', 1)
  const E = readScalarList(record.E, 'E', 2)
  return { comT, comTBytes: Uint8Array.from(bytes), W, E }
}

function noArguments(raw: unknown, name: string): void {
  const empty = raw === null || raw === undefined || (Array.isArray(raw) && raw.length === 0)
  if (!empty) throw new Error(`Call oracle.${name}() with nothing between the parentheses.`)
}

function instanceFacts(instance: RelaxedInstance): WireValue {
  return {
    u: instance.u.toString(),
    x: instance.x.map(String),
    W: instance.W.map(String),
    E: instance.E.map(String),
  }
}

/** What info() returns: q and the prover's own two instances, all as decimal text. */
export function gameFacts(setting: FoldSetting): WireValue {
  return {
    q: SCALAR_ORDER.toString(),
    instance_1: instanceFacts(setting.instance1),
    instance_2: instanceFacts(setting.instance2),
  }
}

/** One fresh game for the browser Challenge. */
export function createFoldForgeryChallenge(options: FoldSettingOptions = {}): StudentGame<FoldAnswer> {
  const setting = createSetting(options)
  return createBudgetedGame<FoldAnswer>({
    budget: CHALLENGE_BUDGET,
    publicLimit: FREE_LIMIT,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          noArguments(argument, 'info')
          return gameFacts(setting)
        },
      },
      commit: {
        counted: false,
        run(argument: unknown): WireValue {
          return commit(readCommitValues(argument)).toBytes()
        },
      },
      challenge: {
        counted: true,
        run(argument: unknown): WireValue {
          noArguments(argument, 'challenge')
          return setting.r.toString()
        },
      },
    },
    parseResult: parseFoldAnswer,
    judge(answer: FoldAnswer): KitJudgement {
      const result = evaluateFold(answer, setting)
      return {
        won: result.won,
        ...explainFold(result),
        record: {
          exercise: EXERCISE,
          r: setting.r.toString(),
          corrected_r: result.correctedChallenge.toString(),
          com_T: commitmentHex(answer.comT),
          W: answer.W.map(String),
          E: answer.E.map(String),
          step_2_residual: residual(setting.instance2).map(String),
          constraints_hold: result.constraintsHold,
          witness_commitment_matches: result.witnessMatches,
          error_commitment_matches: result.errorMatches,
          corrected_order_rejects: result.correctedRejects,
        },
      }
    },
  })
}
