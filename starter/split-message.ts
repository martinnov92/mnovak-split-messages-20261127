export interface SplitMessageOptions {
  numbering?: boolean;
}

/**
 * Splits a message into chunks of at most `maxChunkLength` grapheme clusters,
 * preserving fenced code blocks, indivisible tokens, nested quote/list
 * prefixes, and optional chunk numbering within the length limit.
 */
export function splitMessage(
    _text: string,
    _maxChunkLength: number,
    _options?: SplitMessageOptions,
): string[] {
  throw new Error('Not implemented');
}
