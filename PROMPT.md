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

The function splits a message into non-empty chunks of at most `maxChunkLength` extended grapheme clusters while preserving natural boundaries, Markdown fenced code blocks, indivisible tokens, nested block-quote and list prefixes, and optional chunk numbering.

`maxChunkLength` is an upper bound in grapheme clusters, not a target size. Higher-priority boundaries may produce shorter chunks even when more text would fit.

1. **Validation** (checked in this exact order):
   - `text` is not a string -> throw `TypeError`.
   - `maxChunkLength` is not a number -> throw `TypeError`.
   - `maxChunkLength` is not a safe integer `>= 1` -> throw `RangeError`.
   - If `options !== undefined`:
     - `options` is `null`, not an object, or an array -> throw `TypeError`.
     - `options.numbering !== undefined` and not a boolean -> throw `TypeError`.
   - The `options` object must never be mutated.
2. **Line endings.** Convert all `\r\n` and `\r` sequences to `\n`.
3. **Whitespace and trimming.** Only ASCII space (`" "`), tab (`"\t"`), and newline (`"\n"`) are whitespace; non-breaking space (`\u00A0`) and other Unicode spaces are ordinary text. Trimming removes leading and trailing whitespace except that leading spaces/tabs on a line starting with a structured prefix (rule 7) are preserved. Internal whitespace is left untouched.
4. **Grapheme clusters.** Measure all lengths in extended grapheme clusters using `new Intl.Segmenter('und', { granularity: 'grapheme' })` (never UTF-16 code units or code points). Emoji sequences (families, flags, skin tones) and base letters with combining marks count as 1 and are never split.
5. **Empty and single-chunk fast path.** After trimming the message, return `[]` if nothing remains. If the entire trimmed message fits within `maxChunkLength`, return it as a single chunk without any numbering suffix (even when `options.numbering` is `true`).
6. **Fenced code blocks.** On the normalized, trimmed text, a line starting at column 0 with `` ``` `` and containing no other `` ` `` character opens a fenced code block; the first later line whose entire content is `` ``` `` closes it. An unclosed opening fence is ordinary text.
   - Inside a fenced code block, indivisible token rules, quote/list prefixes, sentence/word splits, and whitespace trimming do not apply.
   - A fenced code block is never split if it fits whole in a chunk; when preceding text prevents it from fitting in the current chunk, the preceding line or paragraph break ends the prose chunk and the code block starts the next chunk.
   - If a fenced code block exceeds the available chunk capacity on its own, split its body across multiple valid fenced chunks, each wrapped with the original opening fence line and a closing `` ``` `` line (both counted within `maxChunkLength`). Prefer splitting the body at the latest `\n` that leaves at least one grapheme of body remaining (consuming only that single `\n` so indentation and blank lines stay intact), falling back to a hard cut with no characters dropped. Any text following a split code block starts in the next chunk.
   - If an oversized fenced code block has an empty body or leaves no room for even 1 grapheme of body inside the fences, throw `RangeError`.
7. **Nested block quotes and list items.** Outside fenced code blocks, a line has a *structured prefix* if it begins with optional leading indentation (spaces/tabs) followed by:
   - one or more consecutive `"> "` quote markers (for example `"> "`, `"> > "`, `"  > > "`), optionally followed by spaces/tabs and a bullet marker (`"- "`, `"* "`, or `"+ "`, for example `"> - "`), or
   - a single bullet marker (`"- "`, `"* "`, or `"+ "`, for example `"- "`, `"  - "`, `"\t* "`).
   - When a line with a structured prefix is split mid-line and the next chunk continues on the same line (skipping whitespace does not cross a `\n`), the next chunk carries that full structured prefix including its indentation (counted within `maxChunkLength`).
   - Spaces/tabs within or immediately after the initial structured prefix are not word-break positions, and sentence breaks only apply after the prefix and any immediately following spaces/tabs.
   - If splitting a prefixed line mid-line cannot include at least 1 non-whitespace grapheme after the prefix and any immediately following spaces/tabs, throw `RangeError`.
8. **Indivisible tokens.** Outside fenced code blocks, the following single-line tokens are indivisible (checked left to right in this priority):
   - Inline code spans: `` `...` `` paired on the same line (an unmatched `` ` `` is ordinary text).
   - Markdown links: `[text](url)` on a single line where `text` is non-empty without `[`, `]`, or `\n`, and `url` is non-empty without whitespace, `(`, or `)`.
   - Bare URLs: starting with `http://` or `https://` through the next whitespace, excluding any trailing `.`, `!`, `?`, `,`, `;`, or `:` (must have at least one character remaining after `://`).
   - Sentence and word breaks inside an indivisible token are ignored. If no earlier break exists and a hard cut would land inside an indivisible token that does not start at the beginning of the chunk's content, break immediately before the token so it moves whole to the next chunk. Only when a single indivisible token exceeds the chunk's capacity on its own does it fall back to a hard cut.
9. **Prose boundary priority.** When remaining text outside code-block splitting exceeds the available chunk capacity, choose the first available option below (taking the latest valid position for that option, never inside a fenced code block):
   1. Paragraph break (`\n\n`).
   2. Line break (`\n`).
   3. Sentence end: `.`, `!`, or `?` (outside indivisible tokens) followed by space, tab, or newline; the punctuation remains at the end of the chunk (while the following whitespace may sit immediately past the limit).
   4. Word break: space or tab (outside indivisible tokens).
   5. Boundary immediately before an indivisible token that straddles the limit (when preceded by content in the chunk).
   6. Hard cut at the chunk capacity.
   For options 1, 2, and 4, the break itself is discarded and may sit immediately after a full chunk.
10. **Chunk numbering.** When `options?.numbering === true` and the message requires multiple chunks:
    - Append `(k/n)` to each chunk `k` of `n` (`1 <= k <= n`, `n >= 2`), separated by `"\n"` if the chunk ends with a fenced code block's closing `` ``` `` line and by `" "` otherwise.
    - The separator and `(k/n)` tag count toward `maxChunkLength`. Use the smallest number of digits for `n` under which the entire split fits.
    - If `maxChunkLength` leaves too little room to make progress with the required numbering tag (including alongside any required quote/list prefix or code fences), throw `RangeError`.

### Examples

```text
splitMessage("Hello world, how are you?", 10) -> ["Hello", "world, how", "are you?"]
splitMessage("List:\n  - first very long item", 17) -> ["List:", "  - first very", "  - long item"]
splitMessage("Check [Go! Now](https://a.co) ok", 24) -> ["Check", "[Go! Now](https://a.co)", "ok"]
splitMessage("URL:https://example.com", 19) -> ["URL:", "https://example.com"]
splitMessage("Intro\n```js\nx = 1\n```", 19, { numbering: true }) -> ["Intro (1/3)", "```js\nx =\n```\n(2/3)", "```js\n 1\n```\n(3/3)"]
splitMessage("aa bb cc dd ee ff gg hh ii jj", 9, { numbering: true })
-> ["aa (1/11)", "bb (2/11)", "cc (3/11)", "dd (4/11)", "ee (5/11)",
    "ff (6/11)", "gg (7/11)", "hh (8/11)", "ii (9/11)", "j (10/11)", "j (11/11)"]
splitMessage(42, 0) -> TypeError
```
