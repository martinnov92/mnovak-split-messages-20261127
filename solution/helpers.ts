const segmenter = new Intl.Segmenter('und', {granularity: 'grapheme'});

export interface SplitPoint {
  index: number;
  isMidLine: boolean;
}

export const isWhitespace = (char: string): boolean =>
    char === ' ' || char === '\n' || char === '\t';

const isSentencePunctuation = (char: string): boolean =>
    char === '.' || char === '!' || char === '?';

export const digitCount = (value: number): number => {
  let count = 1;
  let current = value;

  while (current >= 10) {
    current = Math.floor(current / 10);
    count += 1;
  }

  return count;
};

export const getSuffixLength = (chunkNumber: number, totalDigits: number): number =>
    4 + digitCount(chunkNumber) + totalDigits;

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

export const splitTextToSegmentsArray = (text: string): string[] => {
  const segments = segmenter.segment(text);

  return Array.from(segments, (item) => item.segment);
};

export const findInlineCodeMask = (
    segments: string[],
    start: number,
    end: number,
): Uint8Array => {
  let i = start;
  const mask = new Uint8Array(segments.length);

  while (i < end) {
    // A backtick can share its grapheme with combining or prepend characters.
    if (segments[i].includes('`')) {
      let close = i + 1;

      while (
          close < end &&
          segments[close] !== '\n' &&
          !segments[close].includes('`')
          ) {
        close += 1;
      }

      if (close < end && segments[close].includes('`')) {
        for (let k = i; k <= close; k += 1) {
          mask[k] = 1;
        }

        i = close + 1;
        continue;
      }
    }

    i += 1;
  }

  return mask;
};

export const findSegmentSplitPointIndex = (
    segments: string[],
    cursor: number,
    end: number,
    budget: number,
    inlineCodeMask: Uint8Array,
    minContentIndex: number,
): SplitPoint => {
  const endLimit = cursor + budget;

  // 1. Paragraph break
  for (let i = endLimit; i >= cursor + 1; i -= 1) {
    if (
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
    if (segments[i] === '\n') {
      return {
        index: i,
        isMidLine: false,
      };
    }
  }

  // 3. Sentence boundary ([.!?] followed by whitespace, outside inline code)
  for (let p = endLimit - 1; p >= minContentIndex; p -= 1) {
    if (
        p + 1 < end &&
        inlineCodeMask[p] === 0 &&
        isSentencePunctuation(segments[p]) &&
        isWhitespace(segments[p + 1])
    ) {
      return {
        index: p + 1,
        isMidLine: true,
      };
    }
  }

  // 4. Word boundary (space or tab, outside inline code)
  for (let i = endLimit; i >= minContentIndex + 1; i -= 1) {
    if (
        inlineCodeMask[i] === 0 &&
        (segments[i] === ' ' || segments[i] === '\t')
    ) {
      return {
        index: i,
        isMidLine: true,
      };
    }
  }

  // 5. Hard split
  return {
    index: endLimit,
    isMidLine: true,
  };
};
