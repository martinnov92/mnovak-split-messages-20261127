export interface SplitMessageOptions {
  numbering?: boolean;
}

/**
 * Splits a message into chunks of at most `maxChunkLength` grapheme clusters,
 * preserving inline code spans, carrying `> ` quote prefixes across mid-line
 * splits, and optionally numbering multi-chunk output within the length limit.
 */
export function splitMessage(
    _text: string,
    _maxChunkLength: number,
    _options?: SplitMessageOptions,
): string[] {
  throw new Error('Not implemented');
}

