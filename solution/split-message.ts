import {removeEdgeCharacters, splitTextToSegmentsArray, findSegmentSplitPointIndex} from './helpers.ts';

export function splitMessage(text: string, maxChunkLength: number): string[] {
  if (typeof text !== 'string') {
    throw new TypeError('Text must be a string.');
  }

  if (typeof maxChunkLength !== 'number') {
    throw new TypeError('MaxChunkLength must be a number.');
  }

  if (maxChunkLength <= 0 || !Number.isSafeInteger(maxChunkLength)) {
    throw new RangeError('MaxChunkLength must be a positive integer >= 1.');
  }

  // Normalize line text break
  const chunks: string[] = [];
  const normalizedText = text
      .replaceAll('\r\n', '\n')
      .replaceAll('\r', '\n');

  // Split text into segments using Intl.Segmenter
  let segments = removeEdgeCharacters(splitTextToSegmentsArray(normalizedText));

  if (segments.length === 0) {
    return [];
  }

  while (segments.length > maxChunkLength) {
    const segmentIndexSplit = findSegmentSplitPointIndex(segments, maxChunkLength);
    const leftChunk = removeEdgeCharacters(segments.slice(0, segmentIndexSplit));

    if (leftChunk.length > 0) {
      chunks.push(leftChunk.join(''));
    }

    segments = removeEdgeCharacters(segments.slice(segmentIndexSplit));
  }

  if (segments.length > 0) {
    chunks.push(segments.join(''));
  }

  return chunks;
}
