### Key idea

Validate the arguments, normalize line endings, split the text into segments and trim the edges. When the remainder segment is too long, choose the latest paragraph, line, sentence or word break (in that priority). If none fits, cut at the `maxChunkLength`.

### Order of operations

1. validate `text`, then `maxChunkLength`
2. normalize line endings
3. segment into graphemes and trim
4. split while too long
5. append the final non-empty remainder

### Three places where a mistake is most likely

1. Searching only up to `maxChunkLength - 1`, so a break immediately after a full chunk is missed.
   Caught by: `word ending exactly at the maxChunkLength`
2. Counting UTF-16 units or code points instead of graphemes, so emoji or combining sequences get split.
   Caught by: `emoji is not cut in half`, `family emoji and flag count as one each`, `letters with combining accents stay whole`
3. Treating punctuation inside a token as a sentence end, without checking the following whitespace.
   Caught by: `dots in versions and decimals are not sentence ends`

### Injected bugs (8 mutants)

Each change is applied separately to the original solution.

1. In `splitTextToSegmentsArray`, return `text.split('')` instead of grapheme segments.
   Caught by: `emoji is not cut in half`
2. In `splitTextToSegmentsArray`, return `[...text]` instead of grapheme segments.
   Caught by: `family emoji and flag count as one each`, `skin tone stays with its emoji`
3. Change `while (segments.length > maxChunkLength)` to `while (segments.length >= maxChunkLength)`, so an exact-length message with an internal break gets split.
   Caught by: `text exactly as long as the maxChunkLength is kept together`
4. In `findSegmentSplitPointIndex`, start all three `i` loops at `maxChunkLength - 1` instead of `maxChunkLength`.
   Caught by: `word ending exactly at the maxChunkLength`
5. Move the word-boundary loop before the sentence-boundary loop, keeping paragraph and line searches first.
   Caught by: `sentence end wins over a later space`
6. In the sentence-boundary loop, return `p` instead of `p + 1`, leaving punctuation in the remainder.
   Caught by: `punctuation stays with its sentence`
7. Replace the normalization expression with `const normalizedText = text;`, removing both `replaceAll` calls.
   Caught by: `Windows line endings behave like plain newlines`
8. In the initial empty-input branch, return `['']` instead of `[]`.
   Caught by: `blank input gives an empty array`
