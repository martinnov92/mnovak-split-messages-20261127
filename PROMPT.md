Implement the function `splitMessage(text, maxChunkLength, options?)` in the TypeScript ES module `split-message.ts` (TypeScript 5.8+, Node.js 22.18+, standard runtime only, no third-party dependencies).

Export the following public API:

```ts
export interface SplitMessageOptions {
  numbering?: boolean;
}

export function splitMessage(
  text: string,
  maxChunkLength: number,
  options?: SplitMessageOptions,
): string[];
```

The function cuts a long message into pieces with maximum message length. It should cut at a natural place (paragraph, line, sentence, word) and only cuts through a word when there is no other choice. It never splits a Unicode grapheme cluster (for example emoji), keeps inline code spans intact when an earlier break exists, carries `> ` block-quote prefixes across mid-line splits, and optionally numbers multi-chunk output within the length limit.

`maxChunkLength` is an upper bound in grapheme clusters, not a target size. Higher-priority boundaries may produce shorter chunks even when more text would fit.

1. Validation is checked in this order:
   - `text` is not a string, throw `TypeError`.
   - `maxChunkLength` is not a number, throw `TypeError`.
   - `maxChunkLength` is a number but not a safe integer that is at least 1, throw `RangeError`.
   - If `options` is provided (`options !== undefined`):
     - If `options` is `null`, not an object, or an array, throw `TypeError`.
     - If `options.numbering !== undefined` and `typeof options.numbering !== 'boolean'`, throw `TypeError`.
   - The `options` object is never modified.
2. After params validation, turn every `\r\n` and `\r` into `\n`.
3. Only a space (`" "`), a tab (`"\t"`), and a newline (`"\n"`) count as whitespace. A non-breaking space (`\u00A0`) or any other Unicode space is ordinary text. Trimming a piece of text means removing these three characters from its start and its end. Whitespace in the middle is left alone.
4. Length is counted in extended grapheme clusters using `new Intl.Segmenter('und', { granularity: 'grapheme' })`, not with UTF-16 `.length` and not with code points. A family emoji like `"👨‍👩‍👧‍👦"`, a flag like `"🇨🇿"`, and a letter with a combining accent count as 1 and are never torn apart. Every chunk you return is non-empty and has at most `maxChunkLength` graphemes.
5. Trim the text. If nothing is left, return `[]`. If what is left fits within `maxChunkLength`, return it as the only chunk with no numbering suffix (even if `options.numbering` is `true`).
6. Inline code spans: on each line of the normalized, trimmed text, scan left to right for backticks (`` ` ``). When a backtick has a later closing backtick on the same line, everything from the opening backtick through the closing backtick (inclusive) is an inline code span, and scanning continues right after the closing backtick. An unmatched backtick on a line is ordinary text. Sentence breaks and word breaks inside an inline code span are ignored so the span stays together whenever an earlier break exists.
7. Block-quote continuation: a line that starts at column 0 with literally `"> "` (`>` followed by a single ASCII space) is a quoted line. Only one level of `"> "` is carried.
   - When a quoted line is split mid-line (sentence break, word break, or hard cut) and trimming the leading whitespace of the remainder does not cross a `\n`, prepend `"> "` to the next chunk (consuming 2 graphemes of that chunk's budget). If trimming the remainder crosses a `\n`, the next chunk starts on a new line and does not carry `"> "`.
   - On an initial quoted line (not a carried continuation), the space in `"> "` and any immediately following spaces or tabs cannot be used as a word break, and sentence breaks only match from the first non-space/tab character after `"> "`.
   - If splitting a quoted line mid-line leaves no room for content (`budget < 3` on an initial quoted line, or `budget - 2 < 1` on a carried continuation), throw `RangeError`.
8. While the remaining text is longer than the chunk's content budget `B` (`budget` normally, or `budget - 2` on a carried quote continuation), cut one chunk off its start, then trim both the chunk and what remains. Try these options in order and use the first one that is available. If an option has several candidates, take the latest one that fits.
   1. A paragraph break (two newlines in a row).
   2. A line break (a single newline).
   3. The end of a sentence: a `.`, `!`, or `?` (not inside an inline code span) followed by a space, tab, or newline. The punctuation stays at the end of the chunk. A dot inside a token such as `v24.1` doesn't count, because nothing whitespace-like follows it.
   4. A word break (a space or tab not inside an inline code span).
   5. A hard cut after exactly `B` graphemes.
   For options 1, 2, and 4, the chunk is everything before the break and the break itself is thrown away. The break may start right after the first `B` graphemes, so a chunk of exactly `B` graphemes followed by a space is fine. For option 3, the punctuation has to be inside the first `B` graphemes, while the whitespace after it may be the first grapheme past `B`.
9. Chunk numbering: when `options?.numbering === true` and the message does not fit in 1 chunk:
   - Append `" (k/n)"` to chunk `k` of `n` (`1 <= k <= n`, `n >= 2`), counted inside `maxChunkLength` (length `4 + digits(k) + digits(n)`).
   - Try `totalDigits = 1, 2, 3, ...` in ascending order. For each `totalDigits`, split the message where chunk `k` has `budget = maxChunkLength - (4 + digits(k) + totalDigits)`. Stop at the first `totalDigits` that finishes with fewer than `10^totalDigits` chunks (`digits(n) <= totalDigits`). If any chunk's budget becomes `< 1` (or too small for a required quote prefix), throw `RangeError`.

Examples

```text
splitMessage("Hello world, how are you?", 10) -> ["Hello", "world, how", "are you?"]
splitMessage("First.\n\nSecond. Third", 16) -> ["First.", "Second. Third"]
splitMessage("Node v24.1 is out. Try it now!", 24) -> ["Node v24.1 is out.", "Try it now!"]
splitMessage("A `foo. bar` baz", 12) -> ["A `foo. bar`", "baz"]
splitMessage("> Run `npm test` now", 18, { numbering: true }) -> ["> Run (1/3)", "> `npm test` (2/3)", "> now (3/3)"]
splitMessage("aa bb cc dd ee ff gg hh ii jj", 9, { numbering: true })
-> ["aa (1/11)", "bb (2/11)", "cc (3/11)", "dd (4/11)", "ee (5/11)",
    "ff (6/11)", "gg (7/11)", "hh (8/11)", "ii (9/11)", "j (10/11)", "j (11/11)"]
splitMessage(42, 0) -> TypeError
```
