### Key idea

Validate the arguments, normalize line endings, split the text into grapheme segments once, and track trimmed bounds with indices instead of copying the remaining array on every chunk (keeping runtime linear even at `maxChunkLength = 1`). Mark single-line inline code spans in one pass so sentence and word breaks inside backticks are ignored. While advancing the cursor, apply paragraph, line, sentence, word, or hard cuts, carry `> ` across mid-line splits of quoted lines, and when `options.numbering` is enabled solve the digit-width fixed point `totalDigits = 1, 2, ...` so each `" (k/n)"` suffix fits inside `maxChunkLength`.

### Order of operations

1. Validate `text`, then `maxChunkLength`, then `options` (`numbering`)
2. Normalize `\r\n` and `\r` to `\n`
3. Segment into graphemes and compute trimmed `[start, end)` bounds (return `[]` or single unnumbered chunk if it fits)
4. Mark single-line inline code spans (`findInlineCodeMask`)
5. Split with a forward cursor (iterating `totalDigits = 1, 2, ...` when `numbering: true`) while carrying `> ` across mid-line quote splits

### Three places where a mistake is most likely

1. Using a fixed numbering suffix width for all chunks instead of accounting for `digits(k)` increasing from 1 to 2 at chunk 10.
   Caught by: `numbering across 9 to 10 accounts for two-digit chunk index k`
2. Carrying `> ` onto the next chunk even when skipping trailing spaces crosses a `\n` into a non-quoted line.
   Caught by: `quote continuation resets when skipped trailing whitespace crosses a newline`
3. Treating punctuation or spaces inside inline code spans as sentence or word breaks.
   Caught by: `inline code span is kept intact instead of splitting on internal space`, `sentence punctuation inside inline code is not sentence end`

### Injected bugs (8 mutants)

Each change is applied separately to the original solution.

1. In `splitTextToSegmentsArray`, return `[...text]` instead of `Intl.Segmenter` grapheme segments.
   Caught by: `family emoji and flag count as one each`, `skin tone stays with its emoji`, `letters with combining accents stay whole`
2. In `findSegmentSplitPointIndex`, start the paragraph, line, and word loops at `endLimit - 1` instead of `endLimit`.
   Caught by: `word ending exactly at the maxChunkLength`, `paragraph break right at the maxChunkLength`
3. In `findSegmentSplitPointIndex`, move the word-boundary loop before the sentence-boundary loop.
   Caught by: `sentence end wins over a later space`
4. In `splitMessage`, replace the normalization expression with `const normalizedText = text;`.
   Caught by: `Windows line endings behave like plain newlines`, `old Mac line endings are newlines too`
5. In `findSegmentSplitPointIndex`, remove the `inlineCodeMask[p] === 0` and `inlineCodeMask[i] === 0` checks.
   Caught by: `inline code span is kept intact instead of splitting on internal space`, `sentence punctuation inside inline code is not a sentence end`
6. In `splitWithBudget`, set `carriedQuote = split.isMidLine && currentLineIsQuoted;` without checking `!crossedNewline`.
   Caught by: `quote continuation resets when skipped trailing whitespace crosses a newline`
7. In `splitWithBudget`, remove the `if (isInitialQuote)` block that advances `minContentIndex` past `> ` and trailing spaces/tabs.
   Caught by: `does not split at the space inside the > prefix`
8. In `getSuffixLength`, return `4 + 1 + totalDigits` instead of `4 + digitCount(chunkNumber) + totalDigits`.
   Caught by: `numbering across 9 to 10 accounts for two-digit chunk index k`
