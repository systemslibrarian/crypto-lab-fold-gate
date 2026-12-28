import { describe, expect, it } from 'vitest'
import { commit } from '../commit/pedersen'
import { mod } from '../math/field'
import { finalCheck } from '../open/final-check'
import { step } from '../r1cs/relaxed'
import { proveFold, publicInstance, tamperCommitment } from './prove'
import { deriveChallenge } from './transcript'
import { verifyChallenge } from './verify'

describe('Nova-style NIFS', () => {
  it('binds T before deriving r and opens the folded instance', () => {
    const left = step(2n)
    const right = step(5n)
    const result = proveFold(left, right)
    expect(verifyChallenge(publicInstance(left), publicInstance(right), result.proof.commitmentT, result.proof.challenge)).toBe(true)
    expect(finalCheck(result.publicFolded, result.folded).valid).toBe(true)
  })

  it('rejects witness and T-commitment tampering independently', () => {
    const left = step(2n)
    const right = step(5n)
    const result = proveFold(left, right)
    const badWitness = { ...result.folded, W: [...result.folded.W] }
    badWitness.W[0] = mod(badWitness.W[0] + 1n)
    expect(finalCheck(result.publicFolded, badWitness).valid).toBe(false)
    expect(verifyChallenge(publicInstance(left), publicInstance(right), tamperCommitment(result.proof.commitmentT), result.proof.challenge)).toBe(false)
  })

  it('changes the challenge when transcript order changes', () => {
    const left = publicInstance(step(2n))
    const right = publicInstance(step(5n))
    const commitmentT = commit([4n, 9n])
    const challenge = deriveChallenge(left, right, commitmentT)
    expect(challenge).not.toBe(deriveChallenge(right, left, commitmentT))
    // The page lists nine hashed values under the attacks. Changing any one of them changes r.
    const other = commit([1n, 2n])
    const change = (instance: typeof left) => [
      { ...instance, u: instance.u + 1n },
      { ...instance, x: [instance.x[0], instance.x[1] + 1n] },
      { ...instance, commitmentE: other },
      { ...instance, commitmentW: other },
    ]
    const changed = [
      ...change(left).map((instance) => deriveChallenge(instance, right, commitmentT)),
      ...change(right).map((instance) => deriveChallenge(left, instance, commitmentT)),
      deriveChallenge(left, right, other),
    ]
    expect(new Set([challenge, ...changed]).size).toBe(10)
  })

  it('keeps private witness and error vectors outside verifier inputs', () => {
    const publicKeys = Object.keys(publicInstance(step(3n))).sort()
    expect(publicKeys).toEqual(['commitmentE', 'commitmentW', 'u', 'x'])
  })

  it('refuses the u = 0 edge case', () => {
    expect(() => proveFold({ ...step(1n), u: 0n }, step(2n))).toThrow('u = 0')
  })
})