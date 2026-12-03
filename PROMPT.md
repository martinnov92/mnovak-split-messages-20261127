Implement the function `splitMessage(text, maxChunkLength)` in the TypeScript ES module `split-message.ts` (TypeScript 5.8+, Node.js 22.18+, standard runtime only, no third-party dependencies). It is exported as `export function splitMessage(text: string, maxChunkLength: number): string[]`.

The function cuts a long message into pieces with maximum message length. It should cut at a natural place (paragraph, line, sentence, word) and only cuts through a word when there is no other choice. It never splits a Unicode grapheme cluster (for example emoji).
`maxChunkLength` is an upper bound in grapheme clusters, not a target size. Higher-priority boundaries may produce shorter chunks even when more text would fit.

1. Validation is checked in this order:
   - `text` is not a string, throw `TypeError`
   - `maxChunkLength` is not a number, throw `TypeError`
   - `maxChunkLength` is a number but not a safe integer that is at least 1 throw `RangeError`.
2. Before anything else, turn every `\r\n` and `\r` into `\n`.
3. Only a space, a tab and a newline count as whitespace. A non-breaking space (`\u00A0`) or any other Unicode space is ordinary text. Trimming a piece of text means removing these three characters from its start and its end. Whitespace in the middle is left alone.
4. Length is counted in extended grapheme clusters using `Intl.Segmenter` (`granularity: "grapheme"`), not with UTF-16 `.length` and not with code points. A family emoji like "👨‍👩‍👧‍👦", a flag like "🇨🇿" and a letter with a combining accent count as 1 and are never torn apart. Every chunk you return is non-empty and has at most `maxChunkLength` graphemes.
5. Trim the text, if nothing is left, return `[]`. If what is left fits within `maxChunkLength`, return it as the only chunk.
6. While the remaining text is longer than `maxChunkLength`, cut one chunk off its start, then trim both the chunk and what remains. Try these options in order and use the first one that is available. If an option has several candidates, take the latest one that fits.
   1. A paragraph break (two newlines in a row).
   2. A line break (a single newline).
   3. The end of a sentence: a `.`, `!` or `?` followed by a space, tab or newline. The punctuation stays at the end of the chunk. A dot inside a token such as `v24.1` doesn't count, because nothing whitespace-like follows it.
   4. A word break (a space or tab).
   5. A hard cut after exactly `maxChunkLength` graphemes.
   For options 1, 2 and 4, the chunk is everything before the break and the break itself is thrown away. The break may start right after the first `maxChunkLength` graphemes, so a chunk of exactly `maxChunkLength` graphemes followed by a space is fine. For option 3, the punctuation has to be inside the first `maxChunkLength` graphemes, while the whitespace after it may be the first grapheme past the maxChunkLength.

Examples
splitMessage("Hello world, how are you?", 10) -> ["Hello", "world, how", "are you?"]
(the second cut is a space right after a chunk of exactly 10)
splitMessage("First.\n\nSecond. Third", 16) -> ["First.", "Second. Third"]
(the paragraph break wins over the later sentence and word breaks)
splitMessage("Node v24.1 is out. Try it now!", 24) -> ["Node v24.1 is out.", "Try it now!"]
(the sentence end wins over a later word break, the dot in v24.1 is ignored)
splitMessage("A👨‍👩‍👧‍👦B🇨🇿C", 2) -> ["A👨‍👩‍👧‍👦", "B🇨🇿", "C"]
(the family emoji and the flag count as 1 each and are never cut)
splitMessage(42, 0) -> TypeError
(text is checked before maxChunkLength)
