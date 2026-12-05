const segmenter = new Intl.Segmenter('und', {granularity: 'grapheme'});

export interface SplitPoint {
  index: number;
  isMidLine: boolean;
}

export interface CodeBlock {
  start: number;
  end: number;
  openFence: string;
  openFenceLength: number;
  bodyStart: number;
  bodyEnd: number;
}

export const isWhitespace = (char: string): boolean =>
    char === ' ' || char === '\n' || char === '\t';

const isHorizontalSpace = (char: string): boolean =>
    char === ' ' || char === '\t';

const isSentencePunctuation = (char: string): boolean =>
    char === '.' || char === '!' || char === '?';

const isBulletChar = (char: string): boolean =>
    char === '-' || char === '*' || char === '+';

const isTrailingUrlPunctuation = (char: string): boolean =>
    char === '.' ||
    char === '!' ||
    char === '?' ||
    char === ',' ||
    char === ';' ||
    char === ':';

export const digitCount = (value: number): number => String(value).length;

export const getSuffixLength = (chunkNumber: number, totalDigits: number): number =>
    4 + digitCount(chunkNumber) + totalDigits;

export const splitTextToSegmentsArray = (text: string): string[] => {
  const segments = segmenter.segment(text);

  return Array.from(segments, (item) => item.segment);
};

export const trimWhitespace = (
    chars: string[],
    start = 0,
    end = chars.length,
): [number, number] => {
  let left = start;
  let right = end;

  while (left < right && isWhitespace(chars[left])) {
    left += 1;
  }

  while (right > left && isWhitespace(chars[right - 1])) {
    right -= 1;
  }

  return [left, right];
};

/**
 * Returns the exclusive end index of a structured line prefix (optional
 * indentation + nested `> ` quotes and/or `- ` / `* ` / `+ ` bullet marker),
 * or `-1` if the line at `lineStart` has no structured prefix.
 */
export const getLinePrefixEnd = (
    segments: string[],
    lineStart: number,
    end: number,
): number => {
  let pos = lineStart;

  while (pos < end && isHorizontalSpace(segments[pos])) {
    pos += 1;
  }

  let prefixEnd = -1;

  while (pos + 1 < end && segments[pos] === '>' && segments[pos + 1] === ' ') {
    pos += 2;
    prefixEnd = pos;
  }

  let bulletPos = pos;

  if (prefixEnd !== -1) {
    while (bulletPos < end && isHorizontalSpace(segments[bulletPos])) {
      bulletPos += 1;
    }
  }

  if (
      bulletPos + 1 < end &&
      isBulletChar(segments[bulletPos]) &&
      segments[bulletPos + 1] === ' '
  ) {
    prefixEnd = bulletPos + 2;
  }

  return prefixEnd;
};

/**
 * Trims leading and trailing whitespace while preserving indentation on the
 * first non-blank line when it begins with a structured quote or list prefix.
 */
export const trimDocumentBounds = (segments: string[]): [number, number] => {
  let right = segments.length;

  while (right > 0 && isWhitespace(segments[right - 1])) {
    right -= 1;
  }

  let left = 0;
  let lineStart = 0;

  while (left < right && isWhitespace(segments[left])) {
    if (segments[left] === '\n') {
      lineStart = left + 1;
    }

    left += 1;
  }

  if (lineStart < left && getLinePrefixEnd(segments, lineStart, right) !== -1) {
    left = lineStart;
  }

  return [left, right];
};

const isOpeningFenceLine = (
    segments: string[],
    lineStart: number,
    lineEnd: number,
): boolean => {
  const line = segments.slice(lineStart, lineEnd).join('');

  return line.startsWith('```') && !line.slice(3).includes('`');
};

const isClosingFenceLine = (
    segments: string[],
    lineStart: number,
    lineEnd: number,
): boolean =>
    lineEnd - lineStart === 3 &&
    segments[lineStart] === '`' &&
    segments[lineStart + 1] === '`' &&
    segments[lineStart + 2] === '`';

export const findCodeBlocks = (
    segments: string[],
    start: number,
    end: number,
): { blocks: CodeBlock[]; blockAt: Int32Array } => {
  let lineStart = start;

  const blocks: CodeBlock[] = [];
  const blockAt = new Int32Array(segments.length).fill(-1);

  while (lineStart < end) {
    let lineEnd = lineStart;

    while (lineEnd < end && segments[lineEnd] !== '\n') {
      lineEnd += 1;
    }

    if (isOpeningFenceLine(segments, lineStart, lineEnd)) {
      let closed = false;
      let scanStart = lineEnd + 1;

      while (scanStart < end) {
        let scanEnd = scanStart;

        while (scanEnd < end && segments[scanEnd] !== '\n') {
          scanEnd += 1;
        }

        if (isClosingFenceLine(segments, scanStart, scanEnd)) {
          const blockIndex = blocks.length;

          blocks.push({
            start: lineStart,
            end: scanEnd,
            openFence: segments.slice(lineStart, lineEnd).join(''),
            openFenceLength: lineEnd - lineStart,
            bodyStart: lineEnd + 1,
            bodyEnd: scanStart - 1,
          });

          blockAt.fill(blockIndex, lineStart, scanEnd);
          lineStart = scanEnd + 1;
          closed = true;

          break;
        }

        scanStart = scanEnd + 1;
      }

      if (!closed) {
        break;
      }
    } else {
      lineStart = lineEnd + 1;
    }
  }

  return {
    blocks,
    blockAt,
  };
};

export const isCodeBlockEnd = (
    exclusiveEnd: number,
    blocks: CodeBlock[],
    blockAt: Int32Array,
): boolean => {
  if (exclusiveEnd <= 0) {
    return false;
  }

  const blockIndex = blockAt[exclusiveEnd - 1];

  return blockIndex !== -1 && blocks[blockIndex].end === exclusiveEnd;
};

const matchMarkdownLinkEnd = (
    segments: string[],
    i: number,
    end: number,
): number => {
  const openBracket = segments[i].indexOf('[');

  if (openBracket === -1) {
    return -1;
  }

  let hasContent = false;
  let state: 'label' | 'url-open' | 'url' = 'label';

  for (let pos = i; pos < end; pos += 1) {
    const segment = segments[pos];

    // Read literal syntax within each grapheme without splitting the grapheme.
    for (let charIndex = pos === i ? openBracket + 1 : 0; charIndex < segment.length; charIndex += 1) {
      const char = segment[charIndex];

      if (state === 'url-open') {
        if (char !== '(') {
          return -1;
        }

        state = 'url';
        hasContent = false;
      } else if (char === (state === 'label' ? ']' : ')')) {
        if (!hasContent) {
          return -1;
        }

        if (state === 'url') {
          return pos + 1;
        }

        state = 'url-open';
      } else if (
          state === 'label'
              ? char === '[' || char === '\n'
              : isWhitespace(char) || char === '('
      ) {
        return -1;
      } else {
        hasContent = true;
      }
    }
  }

  return -1;
};

const matchUrlSchemeLength = (
    segments: string[],
    i: number,
    end: number,
): number => {
  if (
      i + 7 > end ||
      segments[i] !== 'h' ||
      segments[i + 1] !== 't' ||
      segments[i + 2] !== 't' ||
      segments[i + 3] !== 'p'
  ) {
    return 0;
  }

  if (
      segments[i + 4] === ':' &&
      segments[i + 5] === '/' &&
      segments[i + 6] === '/'
  ) {
    return 7;
  }

  if (
      i + 8 <= end &&
      segments[i + 4] === 's' &&
      segments[i + 5] === ':' &&
      segments[i + 6] === '/' &&
      segments[i + 7] === '/'
  ) {
    return 8;
  }

  return 0;
};

/**
 * Marks single-line indivisible tokens (inline code, Markdown links, bare URLs)
 * outside fenced code blocks by storing each token's start index (`-1` if none).
 */
export const findProtectedTokenStarts = (
    segments: string[],
    start: number,
    end: number,
    blockAt: Int32Array,
): Int32Array => {
  let i = start;
  const tokenStart = new Int32Array(segments.length).fill(-1);

  while (i < end) {
    if (blockAt[i] !== -1) {
      i += 1;

      continue;
    }

    // 1. Inline code span (`...`)
    if (segments[i].includes('`')) {
      let close = i + 1;
      while (
          close < end &&
          blockAt[close] === -1 &&
          segments[close] !== '\n' &&
          !segments[close].includes('`')
          ) {
        close += 1;
      }

      if (close < end && blockAt[close] === -1 && segments[close].includes('`')) {
        tokenStart.fill(i, i, close + 1);
        i = close + 1;

        continue;
      }
    }

    // 2. Markdown link ([text](url))
    const linkEnd = matchMarkdownLinkEnd(segments, i, end);

    if (linkEnd !== -1) {
      tokenStart.fill(i, i, linkEnd);
      i = linkEnd;

      continue;
    }

    // 3. Bare URL (http://... or https://...)
    const schemeLength = matchUrlSchemeLength(segments, i, end);

    if (schemeLength > 0) {
      let urlEnd = i + schemeLength;

      while (urlEnd < end && blockAt[urlEnd] === -1 && !isWhitespace(segments[urlEnd])) {
        urlEnd += 1;
      }

      while (
          urlEnd > i + schemeLength &&
          isTrailingUrlPunctuation(segments[urlEnd - 1])
          ) {
        urlEnd -= 1;
      }

      if (urlEnd > i + schemeLength) {
        tokenStart.fill(i, i, urlEnd);
        i = urlEnd;

        continue;
      }
    }

    i += 1;
  }

  return tokenStart;
};

export const findSegmentSplitPointIndex = (
    segments: string[],
    cursor: number,
    end: number,
    budget: number,
    blockAt: Int32Array,
    tokenStart: Int32Array,
    minContentIndex: number,
): SplitPoint => {
  const endLimit = cursor + budget;

  // 1. Paragraph break
  for (let i = endLimit; i >= cursor + 1; i -= 1) {
    if (
        blockAt[i] === -1 &&
        i + 1 < end &&
        segments[i] === '\n' &&
        segments[i + 1] === '\n'
    ) {
      return {
        index: i,
        isMidLine: false,
      };
    }
  }

  // 2. Single line break
  for (let i = endLimit; i >= cursor + 1; i -= 1) {
    if (blockAt[i] === -1 && segments[i] === '\n') {
      return {
        index: i,
        isMidLine: false,
      };
    }
  }

  // 3. Sentence boundary ([.!?] followed by whitespace, outside protected tokens)
  for (let p = endLimit - 1; p >= minContentIndex; p -= 1) {
    if (
        p + 1 < end &&
        blockAt[p] === -1 &&
        tokenStart[p] === -1 &&
        isSentencePunctuation(segments[p]) &&
        isWhitespace(segments[p + 1])
    ) {
      return {
        index: p + 1,
        isMidLine: true,
      };
    }
  }

  // 4. Word boundary (space or tab, outside protected tokens)
  for (let i = endLimit; i >= minContentIndex + 1; i -= 1) {
    if (
        blockAt[i] === -1 &&
        tokenStart[i] === -1 &&
        isHorizontalSpace(segments[i])
    ) {
      return {
        index: i,
        isMidLine: true,
      };
    }
  }

  // 5. Boundary right before a straddling indivisible token
  if (
      endLimit < end &&
      blockAt[endLimit] === -1 &&
      tokenStart[endLimit] !== -1 &&
      tokenStart[endLimit] > minContentIndex
  ) {
    return {
      index: tokenStart[endLimit],
      isMidLine: true,
    };
  }

  // 6. Hard split
  return {
    index: endLimit,
    isMidLine: true,
  };
};

export const findCodeBodySplitIndex = (
    segments: string[],
    bodyCursor: number,
    bodyEnd: number,
    bodyBudget: number,
): { index: number; consumeNewline: boolean } => {
  const endLimit = bodyCursor + bodyBudget;

  for (let i = endLimit; i >= bodyCursor + 1; i -= 1) {
    if (i + 1 < bodyEnd && segments[i] === '\n') {
      return {index: i, consumeNewline: true};
    }
  }

  return {
    index: endLimit,
    consumeNewline: false,
  };
};
