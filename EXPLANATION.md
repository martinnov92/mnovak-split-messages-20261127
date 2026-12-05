### Key idea

Validate arguments in order, normalize line endings, segment into grapheme clusters once, and track trimmed document bounds with indices (preserving leading indentation on structured quote/list lines) so runtime stays linear even at `maxChunkLength = 1`. Pre-scan closed fenced code blocks into an `Int32Array` lookup table (`blockAt`) and single-line indivisible tokens (inline code, Markdown links, bare URLs) into `tokenStart`. Advance with a forward cursor, handling fenced code splitting (closing/reopening fences), carrying nested quote and indented list prefixes across mid-line splits, and solving the chunk-numbering digit-width fixed point when `options.numbering` is enabled.

### Order of operations

1. Validate `text`, then `maxChunkLength`, then `options` (`numbering`)
2. Normalize `\r\n` and `\r` to `\n`
3. Segment into graphemes and compute trimmed bounds (`trimDocumentBounds`), fast-returning `[]` or a single unnumbered chunk
4. Scan fenced code blocks (`findCodeBlocks`) and indivisible tokens (`findProtectedTokenStarts`) in linear time
5. Split with a forward cursor (`splitWithBudget`), solving the smallest digit width for `n` when `numbering: true` and using `"\n(k/n)"` after code fences vs `" (k/n)"` otherwise

### Three places where a mistake is most likely

1. Using a constant numbering suffix width across all chunks instead of accounting for `digits(k)` growing from 1 to 2 at chunk 10 (and feeding back into the total chunk count).
   Caught by: `numbering across 9 to 10 accounts for two-digit chunk index k`
2. Stripping leading indentation after a newline on indented bullet items or nested quotes, or carrying a quote prefix across a skipped newline.
   Caught by: `carries indented bullet prefix and preserves indentation after newline`, `quote continuation resets when skipped trailing whitespace crosses a newline`
3. Allowing prose split rules to cut inside a fenced code block or indivisible Markdown link/URL, or appending `" (k/n)"` on the same line as a closing `` ``` `` fence.
   Caught by: `fenced code block stays intact and moves to next chunk when it does not fit with preceding prose`, `markdown link with spaces and punctuation stays intact`, `numbered fenced code block uses newline before the counter tag`

### Injected bugs (8 mutants)

Each patch in `mutants/` applies a single isolated mutation to `solution/` and is verified by `RUN.md`.

1. `mutants/01-code-points.patch` — In `splitTextToSegmentsArray`, return `[...text]` instead of `Intl.Segmenter` grapheme segments.
   Caught by: `family emoji and flag count as one each`, `skin tone stays with its emoji`, `letters with combining accents stay whole`
2. `mutants/02-off-by-one-limit.patch` — In `findSegmentSplitPointIndex`, start paragraph, line, and word loops at `endLimit - 1` instead of `endLimit`.
   Caught by: `word ending exactly at the maxChunkLength`, `paragraph break right at the maxChunkLength`
3. `mutants/03-word-before-sentence.patch` — In `findSegmentSplitPointIndex`, move the word-boundary loop before the sentence-boundary loop.
   Caught by: `sentence end wins over a later space`
4. `mutants/04-ignore-protected-tokens.patch` — In `findSegmentSplitPointIndex`, remove `tokenStart` protection checks for sentences, words, and straddling tokens.
   Caught by: `inline code span is kept intact instead of splitting on internal space`, `markdown link with spaces and punctuation stays intact`, `URL without preceding space breaks before the URL when it fits`
5. `mutants/05-no-newline-quote-reset.patch` — In `splitWithBudget`, keep `carriedPrefix = split.isMidLine ? activePrefix : ''` without checking `!crossedNewline`.
   Caught by: `quote continuation resets when skipped trailing whitespace crosses a newline`
6. `mutants/06-drop-indented-prefix.patch` — In `skipWhitespacePreservingPrefix`, always return `{ nextCursor, crossedNewline }` without preserving `lineStart` for indented structured prefixes.
   Caught by: `carries indented bullet prefix and preserves indentation after newline`
7. `mutants/07-fixed-chunk-digits.patch` — In `getSuffixLength`, return `4 + 1 + totalDigits` instead of `4 + digitCount(chunkNumber) + totalDigits`.
   Caught by: `numbering across 9 to 10 accounts for two-digit chunk index k`
8. `mutants/08-space-tag-after-fence.patch` — In `splitMessage`, always use `' '` before `(k/n)` instead of `chunk.endsWithCodeFence ? '\n' : ' '`.
   Caught by: `numbered fenced code block uses newline before the counter tag`, `numbering forces a code block to split and formats both prose and code tags`
