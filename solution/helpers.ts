const segmenter = new Intl.Segmenter('und', {granularity: 'grapheme'});

export const isWhitespace = (char: string) => char === ' ' || char === '\n' || char === '\t';

const isSentencePunctuation = (char: string): boolean =>
    char === '.' || char === '!' || char === '?';

export const removeEdgeCharacters = (chars: string[]): string[] => {
  let start = 0;
  let end = chars.length;

  while (start < end && isWhitespace(chars[start])) {
    start += 1;
  }

  while (end > start && isWhitespace(chars[end - 1])) {
    end -= 1;
  }

  return chars.slice(start, end);
};

export const splitTextToSegmentsArray = (text: string): string[] => {
  const segments = segmenter.segment(text);

  return Array.from(segments, (item) => item.segment);
};

export const findSegmentSplitPointIndex = (segments: string[], maxChunkLength: number): number => {
  // 1. Paragraph break
  for (let i = maxChunkLength; i >= 1; i -= 1) {
    if (
        i + 1 < segments.length &&
        segments[i] === '\n' &&
        segments[i + 1] === '\n'
    ) {
      return i;
    }
  }

  // 2. Single line break
  for (let i = maxChunkLength; i >= 1; i -= 1) {
    if (segments[i] === '\n') {
      return i;
    }
  }

  // 3. Sentence boundary ([.!?] followed by boundary whitespace)
  for (let p = maxChunkLength - 1; p >= 0; p -= 1) {
    if (
        p + 1 < segments.length &&
        isSentencePunctuation(segments[p]) &&
        isWhitespace(segments[p + 1])
    ) {
      return p + 1;
    }
  }

  // 4. Word boundary (space or tab)
  for (let i = maxChunkLength; i >= 1; i -= 1) {
    if (segments[i] === ' ' || segments[i] === '\t') {
      return i;
    }
  }

  // 5. Hard split (maxChunkLength)
  return maxChunkLength;
}
