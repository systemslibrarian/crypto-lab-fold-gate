/**
 * The words and settings of the Challenge panel.
 *
 * The panel itself is a shared component. The game and its rules are in challenge/fold-forgery.ts.
 */

import 'crypto-lab-hidden-bit/experiments/style.css'
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments'

import rFirstSolution from '../python/solutions/r_first_fold.py?raw'
import rFirstStarter from '../python/starters/r_first_fold.py?raw'
import { CHALLENGE_BUDGET, FREE_LIMIT, createFoldForgeryChallenge, type FoldAnswer } from './challenge/fold-forgery'

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = 'async function attack() { return {}; }'

const API_HINT =
  'def forge(oracle) -> dict. oracle.info() returns q and both instances, each with u, x, W and E, every number as decimal text. oracle.challenge() returns r as decimal text, once per game. oracle.commit(["5", "7"]) returns the 32-byte commitment to a list of 1 or 2 numbers.'

/** The shared quick reference describes other return shapes. These two lines say what this exercise needs. */
export const QUICK_REFERENCE_RETURN =
  'In this lab, <code>forge(oracle)</code> returns one dict, not a pair: <code>return {"com_T": com_T, "W": [w], "E": [e0, e1]}</code>. <code>com_T</code> is the bytes from <code>oracle.commit</code>; every number is decimal text.'
export const QUICK_REFERENCE_NUMBERS =
  'Compare bytes with <code>==</code>, never <code>is</code>. Numbers in this lab are larger than 2**53, so they travel as decimal text: <code>int(text)</code> reads one and <code>str(value % q)</code> writes one. <code>pow(r, -1, q)</code> is the inverse of r modulo q.'

const READING = [
  { href: 'https://doi.org/10.1007/978-3-031-15985-5_13', label: 'Kothapalli, Setty and Tzialla: Nova, CRYPTO 2022 (the folding scheme)' },
  { href: 'https://doi.org/10.1007/3-540-46766-1_9', label: 'Pedersen, CRYPTO 1991 (the commitment)' },
]

export const rFirstFold: StudentExercise<FoldAnswer> = {
  id: 'r-first-fold',
  label: 'Fold a false step when r comes before Com(T)',
  description:
    'Instance 2 says that y = x³ + 3, and this is false. The broken verifier sends its challenge r before it receives your commitment to the cross term T.',
  inputHint:
    'Return a dict with three keys: "com_T", the 32 bytes that oracle.commit returns, "W", a list of one number, and "E", a list of two numbers. Write every number as decimal text, such as "12".',
  apiHint: API_HINT,
  metric: {
    kind: 'forgery',
    explanation:
      'Success is the share of fresh games you won. A game counts as won only when this lab’s broken verifier accepts your fold of the false step, and the corrected order refuses the same answer. The result is about this lab’s teaching verifier. It says nothing about any other folding software.',
  },
  card: {
    construction:
      'Instance 1 is a running instance: two honest steps of y = x³ + 3, folded in the correct order. Instance 2 is one false step. Each instance has a number u and three lists: x = [x, y], W = [w] and E = [e0, e1]. With z = [u, x, y, w], it satisfies the relaxed constraints (relaxed R1CS) when x·x = u·w + e0 and x·w = u·(y − 3u) + e1. Every number is taken modulo the group order q. The verifier holds only u, x, Com(W) and Com(E) of each instance. Com is this lab’s Pedersen commitment over ristretto255.',
    game:
      'Call oracle.challenge() to get r. Then return com_T (your commitment Com(T) to the cross term T), W′ and E′. The broken verifier computes u′ = u₁ + r·u₂, x′ = x₁ + r·x₂, Com(W₁) + r·Com(W₂) and Com(E₁) + r·com_T + r²·Com(E₂). Its final check opens your W′ and E′ against these values: Com(W′) and Com(E′) must equal them, and (u′, x′, W′, E′) must satisfy the relaxed constraints. In the corrected order, the verifier takes r from a SHA-512 hash of the transcript, which includes your com_T, and runs the same final check.',
    budget: `oracle.info() and oracle.commit() are free, up to ${FREE_LIMIT} calls together. oracle.challenge() answers ${CHALLENGE_BUDGET === 1 ? 'once' : `${CHALLENGE_BUDGET} times`} per game. You return one answer per game.`,
    predict:
      'Before you run anything, decide how often the broken verifier can be fooled, and how often the corrected order can be fooled by the same program.',
    links: READING,
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: rFirstStarter, apiHint: API_HINT },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: rFirstSolution,
    title: 'Choose E′ first, then solve for T',
    prediction: 'Every fresh game is won: 100% success.',
    explanation:
      'Once r is known, the verifier’s u′ and x′ are fixed, and only W′ = W₁ + r·W₂ opens Com(W₁) + r·Com(W₂). The program sets E′ to exactly what the folded constraints need, so the error of the false step disappears into E′. Then it solves E′ = E₁ + r·T + r²·E₂ for T and commits to that T. All three checks pass. In the corrected order, r is a hash of the transcript, and the transcript includes Com(T). A different T gives a different r, so the prover cannot choose T to fit r, and the same answer fails.',
  },
  createGame: () => createFoldForgeryChallenge(),
}

export function mountFoldGateChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace')
  return mountStudentWorkspace(panel, {
    exercises: [rFirstFold],
    kind: 'Forge',
    level: 'Advanced',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Make the broken verifier accept a fold that contains a false step.',
    intro:
      'Attack C above showed this forgery once, with fixed numbers. Now you write it in Python and measure how often it works. You are the prover, and the broken verifier tells you r before you commit to the cross term T. In the corrected order, r comes from a hash that includes Com(T), and the same answer fails.',
    rules:
      'Every game folds two new honest steps into instance 1, makes a new false step as instance 2, and draws a new r. You win when four things hold. First, with your W′ and E′ the folded instance satisfies the relaxed constraints. Second, W′ opens Com(W₁) + r·Com(W₂). Third, E′ opens Com(E₁) + r·com_T + r²·Com(E₂). Fourth, the corrected order, which takes r from the transcript, refuses the same answer. An exception, a wrong return type, a broken limit or a timeout stops the run as an error. It is never counted as a win.',
    runtimeHint:
      'Every game starts your program again from the beginning, with new instances and a new r. Your Python runs inside this page, in a separate worker. A program that needs more than 4 seconds is stopped, and the next run starts clean.',
    traceHint:
      'This shows the oracle calls of the last completed game and what each call returned.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Predict how often the starter, the worked solution and a program that must guess r can win.',
        'Run the starter. Read which check fails first, and explain why.',
        'Send the honest cross term T instead. Explain why the folded instance still breaks the constraints, and which term is left over.',
        'Write the forgery and measure it. Then replace r with a fixed guess, as a prover in the corrected order would have to, and measure again.',
        'Explain in one sentence why the corrected order stops the same program.',
      ],
      handIn: 'Hand in your program, the exported results and your sentence from the last step.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: { href: 'fold-gate-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'fold-gate-challenge.json',
    onMount: (mounted) => {
      for (const item of mounted.querySelectorAll('#student-python-reference li')) {
        const text = item.textContent ?? ''
        if (text.startsWith('Return shapes')) item.innerHTML = QUICK_REFERENCE_RETURN
        else if (text.includes('int.from_bytes')) item.innerHTML = QUICK_REFERENCE_NUMBERS
      }
    },
  })
}
