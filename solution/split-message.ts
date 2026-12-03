import {
  findInlineCodeMask,
  findSegmentSplitPointIndex,
  getSuffixLength,
  isWhitespace,
  splitTextToSegmentsArray,
  trimWhitespace,
} from './helpers.ts';

export interface SplitMessageOptions {
  numbering?: boolean;
}

const skipLeadingWhitespace = (
    segments: string[],
    start: number,
    end: number,
): { nextCursor: number; crossedNewline: boolean } => {
  let nextCursor = start;
  let crossedNewline = false;

  while (nextCursor < end && isWhitespace(segments[nextCursor])) {
    if (segments[nextCursor] === '\n') {
      crossedNewline = true;
    }

    nextCursor += 1;
  }

  return {nextCursor, crossedNewline};
};

const splitWithBudget = (
    segments: string[],
    start: number,
    end: number,
    inlineCodeMask: Uint8Array,
    maxChunkLength: number,
    totalDigits: number,
): string[] | null => {
  const chunks: string[] = [];
  const maxChunks = totalDigits > 0 ? 10 ** totalDigits - 1 : Infinity;

  let cursor = start;
  let carriedQuote: boolean = false;

  while (cursor < end) {
    if (chunks.length >= maxChunks) {
      return null;
    }

    const budget =
        totalDigits > 0
            ? maxChunkLength - getSuffixLength(chunks.length + 1, totalDigits)
            : maxChunkLength;

    if (budget < 1) {
      throw new RangeError('maxChunkLength is too small to fit the numbering suffix.');
    }

    const effectiveBudget = carriedQuote ? budget - 2 : budget;

    if (effectiveBudget < 1) {
      throw new RangeError('maxChunkLength is too small to continue a block quote.');
    }

    if (end - cursor <= effectiveBudget) {
      const content = segments.slice(cursor, end).join('');

      chunks.push(carriedQuote ? `> ${content}` : content);

      break;
    }

    const isLineStart = cursor === start || segments[cursor - 1] === '\n';
    const isInitialQuote: boolean =
        !carriedQuote &&
        isLineStart &&
        cursor + 1 < end &&
        segments[cursor] === '>' &&
        segments[cursor + 1].startsWith(' ');
    const currentLineIsQuoted: boolean = carriedQuote || isInitialQuote;

    let minContentIndex = cursor;

    if (isInitialQuote) {
      minContentIndex = cursor + 2;

      while (
          minContentIndex < end &&
          (segments[minContentIndex] === ' ' || segments[minContentIndex] === '\t')
          ) {
        minContentIndex += 1;
      }
    }

    const split = findSegmentSplitPointIndex(
        segments,
        cursor,
        end,
        effectiveBudget,
        inlineCodeMask,
        minContentIndex,
    );

    if (split.isMidLine && isInitialQuote && effectiveBudget < 3) {
      throw new RangeError('maxChunkLength is too small to split a block quote line.');
    }

    const [leftStart, leftEnd] = trimWhitespace(segments, cursor, split.index);
    const content = segments.slice(leftStart, leftEnd).join('');

    chunks.push(carriedQuote ? `> ${content}` : content);

    const {nextCursor, crossedNewline} = skipLeadingWhitespace(segments, split.index, end);

    cursor = nextCursor;
    carriedQuote = split.isMidLine && currentLineIsQuoted && !crossedNewline;
  }

  return chunks;
};

/**
 * Splits a message into chunks of at most `maxChunkLength` grapheme clusters,
 * preserving inline code spans, carrying `> ` quote prefixes across mid-line
 * splits, and optionally numbering multi-chunk output within the length limit.
 */
export function splitMessage(
    text: string,
    maxChunkLength: number,
    options?: SplitMessageOptions,
): string[] {
  if (typeof text !== 'string') {
    throw new TypeError('Text must be a string.');
  }

  if (typeof maxChunkLength !== 'number') {
    throw new TypeError('MaxChunkLength must be a number.');
  }

  if (maxChunkLength <= 0 || !Number.isSafeInteger(maxChunkLength)) {
    throw new RangeError('MaxChunkLength must be a positive integer >= 1.');
  }

  let numbering = false;

  if (options !== undefined) {
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('Options must be a plain object.');
    }

    if (options.numbering !== undefined && typeof options.numbering !== 'boolean') {
      throw new TypeError('Options.numbering must be a boolean.');
    }

    numbering = options.numbering ?? false;
  }

  // Normalize line text break
  const normalizedText = text
      .replaceAll('\r\n', '\n')
      .replaceAll('\r', '\n');

  // Split text into segments using Intl.Segmenter
  const segments = splitTextToSegmentsArray(normalizedText);
  const [start, end] = trimWhitespace(segments);

  if (start === end) {
    return [];
  }

  if (end - start <= maxChunkLength) {
    return [segments.slice(start, end).join('')];
  }

  const inlineCodeMask = findInlineCodeMask(segments, start, end);

  if (!numbering) {
    return splitWithBudget(segments, start, end, inlineCodeMask, maxChunkLength, 0)!;
  }

  for (let totalDigits = 1; ; totalDigits += 1) {
    const chunks = splitWithBudget(
        segments,
        start,
        end,
        inlineCodeMask,
        maxChunkLength,
        totalDigits,
    );

    if (chunks !== null) {
      const total = chunks.length;

      return chunks.map((chunk, index) => `${chunk} (${index + 1}/${total})`);
    }
  }
}
