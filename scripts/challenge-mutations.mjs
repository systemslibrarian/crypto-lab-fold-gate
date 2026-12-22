/**
 * One deliberate mistake per entry, in the code that decides who wins the Challenge.
 * check-challenge-mutations.mjs applies them one at a time and requires the named test to fail.
 */
export const sourceFile = 'src/challenge/fold-forgery.ts';
export const testFile = 'src/challenge/fold-forgery.test.ts';

const contract = 'pins the budget, the free calls, the answer and what info() discloses';
const fixture = 'reproduces the fixture: generators, commitments, the honest fold and the forgery';
const published = 'accepts the published group elements and refuses the published invalid encodings';
const fresh = 'is won by the forgery in fresh games, and lost by a guessed r and by the honest cross term';
const newGame = 'draws fresh instances, a fresh false step and a fresh r for every game';
const draw = 'cannot wait for a good draw: r is drawn once and challenge() answers once';
const conditions = 'needs the constraints, both commitments and the corrected refusal, each on its own';
const words = 'names the first thing that went wrong in plain words';
const errors = 'stops the game on a wrong answer, a wrong argument or too many calls';
const record = 'records both verifiers with the result';

const WON = 'won: constraintsHold && witnessMatches && errorMatches && correctedRejects,';

export const mutations = [
  // The four win conditions, each removed or loosened on its own.
  { name: 'the relaxed constraints are not checked', owner: conditions,
    before: 'const constraintsHold = brokenCheck.constraintValid', after: 'const constraintsHold = true' },
  { name: 'the witness commitment is not checked', owner: conditions,
    before: 'const witnessMatches = brokenCheck.witnessCommitmentValid', after: 'const witnessMatches = true' },
  { name: 'the error commitment is not checked', owner: conditions,
    before: 'const errorMatches = brokenCheck.errorCommitmentValid', after: 'const errorMatches = true' },
  { name: 'the corrected order is not asked', owner: conditions,
    before: 'const correctedRejects = !correctedCheck.valid', after: 'const correctedRejects = true' },
  { name: 'the constraints are dropped from the win', owner: conditions,
    before: WON, after: 'won: witnessMatches && errorMatches && correctedRejects,' },
  { name: 'the witness commitment is dropped from the win', owner: conditions,
    before: WON, after: 'won: constraintsHold && errorMatches && correctedRejects,' },
  { name: 'the error commitment is dropped from the win', owner: conditions,
    before: WON, after: 'won: constraintsHold && witnessMatches && correctedRejects,' },
  { name: 'the corrected refusal is dropped from the win', owner: conditions,
    before: WON, after: 'won: constraintsHold && witnessMatches && errorMatches,' },

  // The two verifiers use the lab's functions with the right values.
  { name: 'the corrected order reuses the broken r', owner: fixture,
    before: 'correctedChallenge: bigint = deriveChallenge(setting.public1, setting.public2, answer.comT),',
    after: 'correctedChallenge: bigint = setting.r,' },
  { name: 'the broken verifier folds with the corrected r', owner: fresh,
    before: 'const broken = foldPublic(setting.public1, setting.public2, answer.comT, setting.r)',
    after: 'const broken = foldPublic(setting.public1, setting.public2, answer.comT, correctedChallenge)' },
  { name: 'the opened instance keeps u = 1', owner: conditions,
    before: 'const opened: RelaxedInstance = { u: broken.u, x: broken.x, W: [...answer.W], E: [...answer.E] }',
    after: 'const opened: RelaxedInstance = { u: 1n, x: broken.x, W: [...answer.W], E: [...answer.E] }' },
  { name: 'the opened E is read in the wrong order', owner: conditions,
    before: 'const opened: RelaxedInstance = { u: broken.u, x: broken.x, W: [...answer.W], E: [...answer.E] }',
    after: 'const opened: RelaxedInstance = { u: broken.u, x: broken.x, W: [...answer.W], E: [...answer.E].reverse() }' },
  { name: 'the residual shown is the false step and not the fold', owner: fixture,
    before: 'residual: residual(opened),', after: 'residual: residual(setting.instance2),' },

  // What each game draws fresh.
  { name: 'every game has the same r', owner: newGame,
    before: 'const r = mod(options.r ?? randomScalar(true))', after: 'const r = mod(options.r ?? 5n)' },
  { name: 'every false step has the same error', owner: newGame,
    before: 'const delta = mod(options.delta ?? randomScalar(true))', after: 'const delta = mod(options.delta ?? 9n)' },
  { name: 'the false step is true', owner: newGame,
    before: 'const instance2: RelaxedInstance = { ...honest, x: [honest.x[0], mod(honest.x[1] + delta)] }',
    after: 'const instance2: RelaxedInstance = { ...honest }' },
  { name: 'every running instance is the same', owner: newGame,
    before: 'proveFold(step(options.a ?? randomScalar(false)), step(options.b ?? randomScalar(false))).folded',
    after: 'proveFold(step(options.a ?? 2n), step(options.b ?? 5n)).folded' },
  { name: 'the running instance is a plain step with u = 1', owner: newGame,
    before: 'proveFold(step(options.a ?? randomScalar(false)), step(options.b ?? randomScalar(false))).folded',
    after: 'step(options.a ?? randomScalar(false))' },
  { name: 'every false step has the same x', owner: newGame,
    before: 'const honest = step(options.c ?? randomScalar(false))', after: 'const honest = step(options.c ?? 5n)' },
  { name: 'a zero error is allowed', owner: newGame,
    before: "if (delta === 0n) throw new Error('the false step needs a nonzero error')",
    after: "if (delta === -1n) throw new Error('the false step needs a nonzero error')" },
  { name: 'a zero challenge is allowed', owner: newGame,
    before: "if (r === 0n) throw new Error('the challenge must be nonzero')",
    after: "if (r === -1n) throw new Error('the challenge must be nonzero')" },

  // What info() and the other methods disclose.
  { name: 'info() gives a wrong q', owner: contract,
    before: 'q: SCALAR_ORDER.toString(),', after: 'q: (SCALAR_ORDER - 1n).toString(),' },
  { name: 'info() gives instance 2 twice', owner: contract,
    before: 'instance_1: instanceFacts(setting.instance1),', after: 'instance_1: instanceFacts(setting.instance2),' },
  { name: 'info() discloses r', owner: contract,
    before: 'instance_2: instanceFacts(setting.instance2),', after: 'instance_2: instanceFacts(setting.instance2), r: setting.r.toString(),' },
  { name: 'info() withholds E', owner: contract,
    before: 'E: instance.E.map(String),', after: "E: instance.E.map(() => '0')," },
  { name: 'challenge() answers with another r', owner: fresh,
    before: 'return setting.r.toString()', after: 'return (setting.r + 1n).toString()' },
  { name: 'commit() commits to an extra value', owner: fixture,
    before: 'return commit(readCommitValues(argument)).toBytes()', after: 'return commit([...readCommitValues(argument), 1n]).toBytes()' },

  // The limits.
  { name: 'two challenges per game on the page', owner: contract,
    before: 'export const CHALLENGE_BUDGET = 1', after: 'export const CHALLENGE_BUDGET = 2' },
  { name: 'the challenge budget is not enforced', owner: draw,
    before: 'budget: CHALLENGE_BUDGET,', after: 'budget: CHALLENGE_BUDGET + 1,' },
  { name: 'info() counts against the budget', owner: fresh,
    before: "      info: {\n        counted: false,", after: "      info: {\n        counted: true," },
  { name: 'commit() counts against the budget', owner: fresh,
    before: "      commit: {\n        counted: false,", after: "      commit: {\n        counted: true," },
  { name: 'challenge() is free', owner: draw,
    before: "      challenge: {\n        counted: true,", after: "      challenge: {\n        counted: false," },
  { name: 'more free calls than the page says', owner: contract,
    before: 'export const FREE_LIMIT = 16', after: 'export const FREE_LIMIT = 17' },
  { name: 'the free-call limit is not enforced', owner: errors,
    before: 'publicLimit: FREE_LIMIT,', after: 'publicLimit: FREE_LIMIT + 1,' },
  { name: 'longer numbers than the page says', owner: contract,
    before: 'export const MAX_DIGITS = 80', after: 'export const MAX_DIGITS = 81' },

  // Wrong answers and wrong arguments must be errors, never losses or wins.
  { name: 'an extra key is accepted', owner: errors,
    before: 'if (keys.length !== ANSWER_KEYS.length || !ANSWER_KEYS.every((key) => keys.includes(key))) throw new Error(shape)',
    after: 'if (!ANSWER_KEYS.every((key) => keys.includes(key))) throw new Error(shape)' },
  { name: 'a longer com_T is accepted', owner: errors,
    before: 'if (!(bytes instanceof Uint8Array) || bytes.length !== 32) {', after: 'if (!(bytes instanceof Uint8Array) || bytes.length < 32) {' },
  { name: 'an invalid encoding counts as the zero point', owner: published,
    before: "throw new Error('com_T is not the encoding of a group element. Use the bytes that oracle.commit returns.')",
    after: 'comT = ristretto255.Point.ZERO' },
  { name: 'W and E are checked before com_T', owner: errors,
    before: "  const bytes = record.com_T\n",
    after: "  readScalarList(record.W, 'W', 1)\n  readScalarList(record.E, 'E', 2)\n  const bytes = record.com_T\n" },
  { name: 'W may hold two numbers', owner: errors,
    before: "const W = readScalarList(record.W, 'W', 1)", after: "const W = readScalarList(record.W, 'W', Array.isArray(record.W) && record.W.length === 2 ? 2 : 1)" },
  { name: 'a number may be sent as a number', owner: errors,
    before: "if (typeof raw !== 'string') {", after: "if (typeof raw !== 'string' && typeof raw !== 'number') {" },
  { name: 'signs, spaces and underscores are allowed', owner: errors,
    before: 'const DIGITS = /^[0-9]+$/', after: 'const DIGITS = /^[0-9 +_-]+$/' },
  { name: 'the length of a number is not checked', owner: errors,
    before: 'raw.length === 0 || raw.length > MAX_DIGITS || !DIGITS.test(raw)', after: 'raw.length === 0 || !DIGITS.test(raw)' },
  { name: 'q itself is accepted', owner: errors,
    before: 'if (value >= SCALAR_ORDER) throw', after: 'if (value > SCALAR_ORDER) throw' },
  { name: 'commit() takes three values', owner: errors,
    before: 'raw.length < 1 || raw.length > 2', after: 'raw.length < 1 || raw.length > 3' },
  { name: 'commit() takes no values', owner: errors,
    before: 'raw.length < 1 || raw.length > 2', after: 'raw.length < 0 || raw.length > 2' },
  { name: 'E may hold one number', owner: errors,
    before: "const E = readScalarList(record.E, 'E', 2)", after: "const E = readScalarList(record.E, 'E', Array.isArray(record.E) && record.E.length === 1 ? 1 : 2)" },
  { name: 'info() takes an argument', owner: errors,
    before: "noArguments(argument, 'info')", after: 'void argument' },
  { name: 'challenge() takes an argument', owner: errors,
    before: "noArguments(argument, 'challenge')", after: 'void argument' },
  { name: 'any argument counts as none', owner: errors,
    before: 'if (!empty) throw', after: 'if (false && !empty) throw' },

  // The words the student reads, and the record.
  { name: 'the win has another title', owner: words,
    before: "title: 'Forged fold accepted',", after: "title: 'Fold accepted'," },
  { name: 'a missing witness is reported as a constraint problem', owner: fresh,
    before: 'if (!result.constraintsHold) {', after: 'if (!result.constraintsHold && result.witnessMatches) {' },
  { name: 'a wrong error commitment is named before a wrong witness', owner: words,
    before: 'if (!result.witnessMatches) {', after: 'if (!result.witnessMatches && result.errorMatches) {' },
  { name: 'the residual is printed in the wrong order', owner: words,
    before: '(${short(result.residual[0])}, ${short(result.residual[1])})', after: '(${short(result.residual[1])}, ${short(result.residual[0])})' },
  { name: 'long numbers are cut elsewhere', owner: words,
    before: 'text.slice(0, 12)', after: 'text.slice(0, 10)' },
  { name: 'the record names the broken r as the corrected one', owner: record,
    before: 'corrected_r: result.correctedChallenge.toString(),', after: 'corrected_r: setting.r.toString(),' },
  { name: 'the record shows the wrong residual', owner: record,
    before: 'step_2_residual: residual(setting.instance2).map(String),', after: 'step_2_residual: residual(setting.instance1).map(String),' },
  { name: 'the record shows another commitment', owner: record,
    before: 'com_T: commitmentHex(answer.comT),', after: 'com_T: commitmentHex(setting.public2.commitmentW),' },
  { name: 'the record flips the constraint check', owner: record,
    before: 'constraints_hold: result.constraintsHold,', after: 'constraints_hold: !result.constraintsHold,' },
];
