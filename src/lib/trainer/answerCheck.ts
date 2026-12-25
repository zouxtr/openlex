export type AccentPolicy = 'required' | 'optional'

export type TypedAnswerStatus =
  | 'exact'
  | 'unicode-normalized'
  | 'case-insensitive'
  | 'punctuation-insensitive'
  | 'accent-insensitive'
  | 'accent-mismatch'
  | 'incorrect'
  | 'empty'

export interface TypedAnswerResult {
  readonly status: TypedAnswerStatus
  readonly correct: boolean
  readonly exact: boolean
  readonly message: string
  readonly nearMiss: boolean
}

export interface TypedAnswerOptions {
  readonly accentPolicy?: AccentPolicy
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

export function normalizeAnswerKey(value: string): string {
  return collapseWhitespace(
    value
      .normalize('NFD')
      .replace(/\p{M}+/gu, '')
      .toLowerCase()
      .replace(/\p{P}+/gu, ' '),
  )
}

function stripPunctuation(value: string): string {
  return collapseWhitespace(value.replace(/\p{P}+/gu, ' ').toLowerCase())
}

function stripMarks(value: string): string {
  return collapseWhitespace(
    value
      .normalize('NFD')
      .replace(/\p{M}+/gu, '')
      .toLowerCase()
      .replace(/\p{P}+/gu, ' '),
  )
}

export function checkTypedAnswer(
  input: string,
  expected: string,
  options: TypedAnswerOptions = {},
): TypedAnswerResult {
  const accentPolicy = options.accentPolicy ?? 'required'
  const actualRaw = collapseWhitespace(input)
  const expectedRaw = collapseWhitespace(expected)
  if (!actualRaw) {
    return {
      status: 'empty',
      correct: false,
      exact: false,
      nearMiss: false,
      message: 'Type an answer before checking.',
    }
  }
  if (actualRaw === expectedRaw) {
    return {
      status: 'exact',
      correct: true,
      exact: true,
      nearMiss: false,
      message: 'Exact match.',
    }
  }

  const actualNfc = actualRaw.normalize('NFC')
  const expectedNfc = expectedRaw.normalize('NFC')
  if (actualNfc === expectedNfc) {
    return {
      status: 'unicode-normalized',
      correct: true,
      exact: false,
      nearMiss: false,
      message: 'Correct — matching Unicode letters after normalization.',
    }
  }

  if (actualNfc.toLowerCase() === expectedNfc.toLowerCase()) {
    return {
      status: 'case-insensitive',
      correct: true,
      exact: false,
      nearMiss: false,
      message: 'Correct — capitalization does not need to match.',
    }
  }

  if (stripPunctuation(actualNfc) === stripPunctuation(expectedNfc)) {
    return {
      status: 'punctuation-insensitive',
      correct: true,
      exact: false,
      nearMiss: false,
      message: 'Correct — punctuation differences are ignored.',
    }
  }

  if (stripMarks(actualNfc) === stripMarks(expectedNfc)) {
    if (accentPolicy === 'optional') {
      return {
        status: 'accent-insensitive',
        correct: true,
        exact: false,
        nearMiss: false,
        message: 'Accepted without accent marks — accent marks are optional in this mode.',
      }
    }
    return {
      status: 'accent-mismatch',
      correct: false,
      exact: false,
      nearMiss: true,
      message: 'Almost — check the accent marks or diacritics.',
    }
  }

  return {
    status: 'incorrect',
    correct: false,
    exact: false,
    nearMiss: false,
    message: 'Incorrect — the answer does not match.',
  }
}
