import {
  type CodeBlock,
  findCodeBlocks,
  findCodeBodySplitIndex,
  findProtectedTokenStarts,
  findSegmentSplitPointIndex,
  getLinePrefixEnd,
  getSuffixLength,
  isCodeBlockEnd,
  isWhitespace,
  splitTextToSegmentsArray,
  trimDocumentBounds,
  trimWhitespace,
} from './helpers.ts';

export interface SplitMessageOptions {
  numbering?: boolean;
}

interface RawChunk {
  text: string;
  endsWithCodeFence: boolean;
}

const skipWhitespacePreservingPrefix = (
    segments: string[],
    start: number,
    end: number,
): { nextCursor: number; crossedNewline: boolean } => {
  let nextCursor = start;
  let crossedNewline = false;
  let lineStart = start;

  while (nextCursor < end && isWhitespace(segments[nextCursor])) {
    if (segments[nextCursor] === '\n') {
      crossedNewline = true;
      lineStart = nextCursor + 1;
    }

    nextCursor += 1;
  }

  if (
      crossedNewline &&
      lineStart < nextCursor &&
      getLinePrefixEnd(segments, lineStart, end) !== -1
  ) {
    return {
      nextCursor: lineStart,
      crossedNewline: true,
    };
  }

  return {
    nextCursor,
    crossedNewline,
  };
};

const splitWithBudget = (
    segments: string[],
    start: number,
    end: number,
    codeBlocks: CodeBlock[],
    blockAt: Int32Array,
    tokenStart: Int32Array,
    maxChunkLength: number,
    totalDigits: number,
): RawChunk[] | null => {
  const chunks: RawChunk[] = [];
  const maxChunks = totalDigits > 0 ? 10 ** totalDigits - 1 : Infinity;

  let cursor = start;
  let activeBodyCursor = 0;
  let activeBlockIndex = -1;
  let carriedPrefix: string = '';

  while (activeBlockIndex !== -1 || cursor < end) {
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

    const startsOverflowingCodeBlock =
        activeBlockIndex === -1 &&
        carriedPrefix.length === 0 &&
        blockAt[cursor] !== -1 &&
        codeBlocks[blockAt[cursor]].start === cursor &&
        codeBlocks[blockAt[cursor]].end - cursor > budget;

    if (activeBlockIndex !== -1 || startsOverflowingCodeBlock) {
      if (activeBlockIndex === -1) {
        const blockIndex = blockAt[cursor];
        const block = codeBlocks[blockIndex];

        if (block.bodyEnd <= block.bodyStart) {
          throw new RangeError('maxChunkLength is too small to fit an empty fenced code block.');
        }

        activeBlockIndex = blockIndex;
        activeBodyCursor = block.bodyStart;
      }

      const block = codeBlocks[activeBlockIndex];
      const bodyBudget = budget - (block.openFenceLength + 5);

      if (bodyBudget < 1) {
        throw new RangeError('maxChunkLength is too small to split a fenced code block.');
      }

      if (block.bodyEnd - activeBodyCursor <= bodyBudget) {
        const bodySlice = segments.slice(activeBodyCursor, block.bodyEnd).join('');

        chunks.push({
          text: `${block.openFence}\n${bodySlice}\n\`\`\``,
          endsWithCodeFence: true,
        });

        const {nextCursor} = skipWhitespacePreservingPrefix(segments, block.end, end);

        carriedPrefix = '';
        cursor = nextCursor;
        activeBlockIndex = -1;
      } else {
        const split = findCodeBodySplitIndex(
            segments,
            activeBodyCursor,
            block.bodyEnd,
            bodyBudget,
        );
        const bodySlice = segments.slice(activeBodyCursor, split.index).join('');

        chunks.push({
          text: `${block.openFence}\n${bodySlice}\n\`\`\``,
          endsWithCodeFence: true,
        });

        activeBodyCursor = split.consumeNewline ? split.index + 1 : split.index;
      }

      continue;
    }

    const effectiveBudget = budget - carriedPrefix.length;

    if (effectiveBudget < 1) {
      throw new RangeError('maxChunkLength is too small to continue a block quote or list item.');
    }

    if (end - cursor <= effectiveBudget) {
      const content = segments.slice(cursor, end).join('');

      chunks.push({
        text: `${carriedPrefix}${content}`,
        endsWithCodeFence: isCodeBlockEnd(end, codeBlocks, blockAt),
      });
      break;
    }

    const isLineStart = cursor === start || segments[cursor - 1] === '\n';
    const initialPrefixEnd =
        carriedPrefix.length === 0 && isLineStart && blockAt[cursor] === -1
            ? getLinePrefixEnd(segments, cursor, end)
            : -1;
    const activePrefix: string =
        carriedPrefix.length > 0
            ? carriedPrefix
            : initialPrefixEnd !== -1
                ? segments.slice(cursor, initialPrefixEnd).join('')
                : '';

    let minContentIndex = cursor;

    if (initialPrefixEnd !== -1) {
      minContentIndex = initialPrefixEnd;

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
        blockAt,
        tokenStart,
        minContentIndex,
    );

    if (
        split.isMidLine &&
        initialPrefixEnd !== -1 &&
        split.index <= minContentIndex
    ) {
      throw new RangeError('maxChunkLength is too small to split a prefixed line.');
    }

    const [trimmedStart, leftEnd] = trimWhitespace(segments, cursor, split.index);
    const leftStart = initialPrefixEnd !== -1 ? cursor : trimmedStart;
    const content = segments.slice(leftStart, leftEnd).join('');

    chunks.push({
      text: `${carriedPrefix}${content}`,
      endsWithCodeFence: isCodeBlockEnd(leftEnd, codeBlocks, blockAt),
    });

    const {nextCursor, crossedNewline} = skipWhitespacePreservingPrefix(
        segments,
        split.index,
        end,
    );

    cursor = nextCursor;
    carriedPrefix = split.isMidLine && !crossedNewline ? activePrefix : '';
  }

  return chunks;
};

/**
 * Splits a message into chunks of at most `maxChunkLength` grapheme clusters,
 * preserving fenced code blocks, indivisible tokens, nested quote/list
 * prefixes, and optional chunk numbering within the length limit.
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
      throw new TypeError('Options must be a non-null object other than an array.');
    }

    if (options.numbering !== undefined && typeof options.numbering !== 'boolean') {
      throw new TypeError('Options.numbering must be a boolean.');
    }

    numbering = options.numbering ?? false;
  }

  // Normalize line endings
  const normalizedText = text
      .replaceAll('\r\n', '\n')
      .replaceAll('\r', '\n');

  // Split text into segments using Intl.Segmenter
  const segments = splitTextToSegmentsArray(normalizedText);
  const [start, end] = trimDocumentBounds(segments);

  if (start === end) {
    return [];
  }

  if (end - start <= maxChunkLength) {
    return [segments.slice(start, end).join('')];
  }

  const {blocks, blockAt} = findCodeBlocks(segments, start, end);
  const tokenStart = findProtectedTokenStarts(segments, start, end, blockAt);

  if (!numbering) {
    const rawChunks = splitWithBudget(
        segments,
        start,
        end,
        blocks,
        blockAt,
        tokenStart,
        maxChunkLength,
        0,
    );

    return rawChunks ? rawChunks.map((chunk) => chunk.text) : [];
  }

  for (let totalDigits = 1; ; totalDigits += 1) {
    const chunks = splitWithBudget(
        segments,
        start,
        end,
        blocks,
        blockAt,
        tokenStart,
        maxChunkLength,
        totalDigits,
    );

    if (chunks !== null) {
      const total = chunks.length;

      return chunks.map((chunk, index) => {
        const separator = chunk.endsWithCodeFence ? '\n' : ' ';

        return `${chunk.text}${separator}(${index + 1}/${total})`;
      });
    }
  }
}
