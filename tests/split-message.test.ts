import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

const impl = process.env.IMPL ?? 'solution';

if (impl !== 'starter' && impl !== 'solution') {
  throw new Error(`IMPL has to be "starter" or "solution", got "${impl}"`);
}

const {splitMessage} =
    impl === 'starter'
        ? await import('../starter/split-message.ts')
        : await import('../solution/split-message.ts');

// Allow invalid argument types in validation tests.
const looseSplitMessage = splitMessage as (
    text: unknown,
    maxChunkLength: unknown,
    options?: unknown,
) => string[];

const segmenter = new Intl.Segmenter('und', {granularity: 'grapheme'});
const segmentLength = (s: string) => [...segmenter.segment(s)].length;

// escaped so editors don't strip the joiners
const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}'; // 👨‍👩‍👧‍👦
const flag = '\u{1F1E8}\u{1F1FF}'; // 🇨🇿
const wave = '\u{1F44B}\u{1F3FD}'; // 👋🏽
const thumb = '\u{1F44D}\u{1F3FF}'; // 👍🏿

describe('arguments', () => {
  it('text has to be string', () => {
    assert.throws(() => looseSplitMessage(null, 10), TypeError);
    assert.throws(() => looseSplitMessage(undefined, 10), TypeError);
    assert.throws(() => looseSplitMessage(123, 10), TypeError);
    assert.throws(() => looseSplitMessage(['hello'], 10), TypeError);
  });

  it('maxChunkLength has to be number', () => {
    assert.throws(() => looseSplitMessage('Hello', '10'), TypeError);
    assert.throws(() => looseSplitMessage('Hello', null), TypeError);
    assert.throws(() => looseSplitMessage('Hello', undefined), TypeError);
    assert.throws(() => looseSplitMessage('Hello', true), TypeError);
  });

  it('maxChunkLength has to be a positive safe integer', () => {
    for (const invalidMaxChunkLength of [
      0,
      -1,
      2.5,
      NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      assert.throws(
          () => splitMessage('Hello', invalidMaxChunkLength),
          RangeError,
          `maxChunkLength ${invalidMaxChunkLength}`,
      );
    }
  });

  it('rejects invalid options and numbering values', () => {
    assert.throws(() => looseSplitMessage('Hello', 10, null), TypeError);
    assert.throws(() => looseSplitMessage('Hello', 10, 'numbering'), TypeError);
    assert.throws(() => looseSplitMessage('Hello', 10, []), TypeError);
    assert.throws(() => looseSplitMessage('Hello', 10, {numbering: 'true'}), TypeError);
    assert.throws(() => looseSplitMessage('Hello', 10, {numbering: 1}), TypeError);
  });

  it('wrong text parameter is reported before wrong maxChunkLength and options', () => {
    assert.throws(() => looseSplitMessage(42, 0, null), TypeError);
    assert.throws(() => looseSplitMessage('Hello', 0, null), RangeError);
  });

  it('options object is not modified', () => {
    const options = {numbering: true};
    splitMessage('alpha beta gamma', 14, options);
    assert.deepEqual(options, {numbering: true});
  });

  it('huge maxChunkLength is fine', () => {
    assert.deepEqual(splitMessage('hi there', Number.MAX_SAFE_INTEGER), ['hi there']);
  });
});

describe('trimming, normalizing and short input', () => {
  it('blank input gives an empty array', () => {
    assert.deepEqual(splitMessage('', 10), []);
    assert.deepEqual(splitMessage('   ', 10), []);
    assert.deepEqual(splitMessage('\n\n', 10), []);
    assert.deepEqual(splitMessage(' \t\r\n \r\t ', 10), []);
  });

  it('trims spaces, tabs and newlines around the message', () => {
    assert.deepEqual(splitMessage('  Hello world \n\t ', 20), ['Hello world']);
    assert.deepEqual(splitMessage('\n\nhi\n', 5), ['hi']);
  });

  it('keeps whitespace inside the message', () => {
    assert.deepEqual(splitMessage('  a   b\t\tc\n\nd  ', 20), ['a   b\t\tc\n\nd']);
  });

  it('non-breaking space is just a character', () => {
    assert.deepEqual(splitMessage('\u00A0abc\u00A0', 10), ['\u00A0abc\u00A0']);
    assert.deepEqual(splitMessage('\u00A0', 3), ['\u00A0']);
  });

  it('text exactly as long as the maxChunkLength is kept together', () => {
    assert.deepEqual(splitMessage('ahoj světe', 10), ['ahoj světe']);
    assert.deepEqual(splitMessage('ab\ncd', 5), ['ab\ncd']);
  });
});

describe('paragraphs and lines', () => {
  it('paragraph break wins over later sentence and word breaks', () => {
    assert.deepEqual(splitMessage('First.\n\nSecond. Third', 16), ['First.', 'Second. Third']);
  });

  it('paragraph break wins over a later line break', () => {
    assert.deepEqual(splitMessage('Para 1\n\nLine 2\nLine 3', 16), ['Para 1', 'Line 2\nLine 3']);
  });

  it('last paragraph break inside the maxChunkLength is used', () => {
    assert.deepEqual(splitMessage('A\n\nB\n\nCdefghij', 8), ['A\n\nB', 'Cdefghij']);
  });

  it('paragraph break right at the maxChunkLength', () => {
    assert.deepEqual(splitMessage('a\n\nb\n\nc', 4), ['a\n\nb', 'c']);
  });

  it('extra blank lines between paragraphs disappear', () => {
    assert.deepEqual(splitMessage('Top\n\n\n\nBottom', 8), ['Top', 'Bottom']);
  });

  it('line break wins over a later sentence end', () => {
    assert.deepEqual(splitMessage('Line 1\nNext. End here', 16), ['Line 1', 'Next. End here']);
  });

  it('bullet list is cut between items, as late as possible', () => {
    assert.deepEqual(splitMessage('- milk\n- eggs\n- bread\n- coffee', 14), [
      '- milk\n- eggs',
      '- bread',
      '- coffee',
    ]);
  });
});

describe('line endings', () => {
  it('Windows line endings behave like plain newlines', () => {
    assert.deepEqual(splitMessage('First.\r\n\r\nSecond. Third', 16), ['First.', 'Second. Third']);
  });

  it('old Mac line endings are newlines too', () => {
    assert.deepEqual(splitMessage('Line one\rLine two\rLine three', 15), [
      'Line one',
      'Line two',
      'Line three',
    ]);
  });
});

describe('sentences', () => {
  it('sentence end wins over a later space', () => {
    assert.deepEqual(splitMessage('Hello! How are you', 14), ['Hello!', 'How are you']);
    assert.deepEqual(splitMessage('One. Two three', 10), ['One.', 'Two three']);
  });

  it('dots in versions and decimals are not sentence ends', () => {
    assert.deepEqual(splitMessage('Node v24.1 is out. Try it now!', 24), [
      'Node v24.1 is out.',
      'Try it now!',
    ]);
    assert.deepEqual(splitMessage('Pay 3.14 USD now', 12), ['Pay 3.14 USD', 'now']);
  });

  it('punctuation stays with its sentence', () => {
    assert.deepEqual(splitMessage('Why? Because ok', 12), ['Why?', 'Because ok']);
  });

  it('sentence ending right at the maxChunkLength', () => {
    assert.deepEqual(splitMessage('Done! Next', 5), ['Done!', 'Next']);
  });

  it('punctuation just past the maxChunkLength is not used', () => {
    assert.deepEqual(splitMessage('Hello! World', 5), ['Hello', '!', 'World']);
  });

  it('latest sentence end inside the maxChunkLength is used', () => {
    assert.deepEqual(splitMessage('A. B. C. Defgh', 10), ['A. B. C.', 'Defgh']);
  });

  it('tab after punctuation counts as whitespace', () => {
    assert.deepEqual(splitMessage('Go!\tNext part', 10), ['Go!', 'Next part']);
  });
});

describe('words', () => {
  it('word ending exactly at the maxChunkLength', () => {
    assert.deepEqual(splitMessage('Hello world, how are you?', 10), [
      'Hello',
      'world, how',
      'are you?',
    ]);
  });

  it('tab is a word separator too', () => {
    assert.deepEqual(splitMessage('hello\tworld', 5), ['hello', 'world']);
    assert.deepEqual(splitMessage('foo\tbar   baz', 7), ['foo\tbar', 'baz']);
  });

  it('runs of spaces between words are dropped', () => {
    assert.deepEqual(splitMessage('a      b', 4), ['a', 'b']);
  });

  it('non-breaking space does not separate words', () => {
    assert.deepEqual(splitMessage('foo\u00A0bar baz', 5), ['foo\u00A0b', 'ar', 'baz']);
  });
});

describe('maxChunkLength cuts', () => {
  it('URL without spaces is cut hard', () => {
    assert.deepEqual(splitMessage('https://example.com/docs', 10), [
      'https://ex',
      'ample.com/',
      'docs',
    ]);
  });

  it('long word is cut and the rest carries on', () => {
    assert.deepEqual(splitMessage('hi superlongword ok', 5), ['hi', 'super', 'longw', 'ord', 'ok']);
  });

  it('maxChunkLength of 1 still works', () => {
    assert.deepEqual(splitMessage('a b\nc', 1), ['a', 'b', 'c']);
    assert.deepEqual(splitMessage('ab', 1), ['a', 'b']);
    assert.deepEqual(splitMessage('. x', 1), ['.', 'x']);
  });
});

describe('unicode', () => {
  it('emoji is not cut in half', () => {
    assert.deepEqual(splitMessage('A😀B', 2), ['A😀', 'B']);
    assert.deepEqual(splitMessage('😀😁😂😃', 2), ['😀😁', '😂😃']);
  });

  it('family emoji and flag count as one each', () => {
    assert.deepEqual(splitMessage(`A${family}B${flag}C`, 2), [`A${family}`, `B${flag}`, 'C']);
  });

  it('skin tone stays with its emoji', () => {
    assert.deepEqual(splitMessage(`${wave}${thumb}`, 1), [wave, thumb]);
  });

  it('letters with combining accents stay whole', () => {
    assert.deepEqual(splitMessage('e\u0301a\u0301c\u030C', 2), ['e\u0301a\u0301', 'c\u030C']);
  });

  it('Czech text with emoji', () => {
    assert.deepEqual(splitMessage(`Ahoj světe ${wave}, jak se máš?`, 12), [
      'Ahoj světe',
      `${wave}, jak se`,
      'máš?',
    ]);
  });
});

describe('indivisible tokens (inline code, URLs, Markdown links)', () => {
  it('inline code span is kept intact instead of splitting on internal space', () => {
    assert.deepEqual(splitMessage('Run `npm test` now', 12), ['Run', '`npm test`', 'now']);
  });

  it('sentence punctuation inside inline code is not a sentence end', () => {
    assert.deepEqual(splitMessage('A `foo. bar` baz', 12), ['A `foo. bar`', 'baz']);
  });

  it('oversized inline code span falls back to hard cut', () => {
    assert.deepEqual(splitMessage('`super long`', 6), ['`super', 'long`']);
  });

  it('unmatched backtick on a line is ordinary text', () => {
    assert.deepEqual(splitMessage('Say `hi there now', 10), ['Say `hi', 'there now']);
  });

  it('markdown link with spaces and punctuation stays intact', () => {
    assert.deepEqual(splitMessage('See [click here](https://a.co) now', 26), [
      'See',
      '[click here](https://a.co)',
      'now',
    ]);
    assert.deepEqual(splitMessage('Check [Go! Now](https://a.co) ok', 24), [
      'Check',
      '[Go! Now](https://a.co)',
      'ok',
    ]);
  });

  it('oversized markdown link falls back to hard cut without breaking on internal spaces', () => {
    assert.deepEqual(splitMessage('[long label](https://a.co)', 10), [
      '[long labe',
      'l](https:/',
      '/a.co)',
    ]);
  });

  it('combining accents in markdown links preserve the token and its graphemes', () => {
    assert.deepEqual(splitMessage('X[\u0301a b](u)Z', 9), ['X[\u0301a b](u)', 'Z']);
    assert.deepEqual(splitMessage('XX[\u0301](u)Z', 5), ['XX', '[\u0301](u)', 'Z']);
    assert.deepEqual(splitMessage('X[a b](\u0301)Z', 8), ['X[a b](\u0301)', 'Z']);
    assert.deepEqual(splitMessage('X[a b](u)\u0301Z', 9), ['X[a b](u)\u0301', 'Z']);
  });

  it('combining accent between link delimiters makes the link ordinary text', () => {
    assert.deepEqual(splitMessage('X[a b]\u0301(u)Z', 9), ['X[a', 'b]\u0301(u)Z']);
  });

  it('URL without preceding space breaks before the URL when it fits', () => {
    assert.deepEqual(splitMessage('URL:https://example.com', 19), [
      'URL:',
      'https://example.com',
    ]);
  });

  it('trailing sentence punctuation after a bare URL still ends the sentence', () => {
    assert.deepEqual(splitMessage('Visit https://example.com. Next words', 32), [
      'Visit https://example.com.',
      'Next words',
    ]);
  });
});

describe('nested block quotes and list prefixes', () => {
  it('carries > prefix onto continuation chunk on mid-line split', () => {
    assert.deepEqual(splitMessage('> Hello world, how are you?', 15), [
      '> Hello world,',
      '> how are you?',
    ]);
  });

  it('carries nested > > quote prefix onto continuation chunk', () => {
    assert.deepEqual(splitMessage('> > Hello world, how are you?', 17), [
      '> > Hello world,',
      '> > how are you?',
    ]);
  });

  it('carries indented bullet prefix and preserves indentation after newline', () => {
    assert.deepEqual(splitMessage('List:\n  - first very long item', 17), [
      'List:',
      '  - first very',
      '  - long item',
    ]);
    assert.deepEqual(splitMessage('* one two three', 10), ['* one two', '* three']);
  });

  it('carries combined indented quote and bullet prefix', () => {
    assert.deepEqual(splitMessage('  > - alpha beta gamma', 14), [
      '  > - alpha',
      '  > - beta',
      '  > - gamma',
    ]);
  });

  it('does not split at the space inside the > prefix', () => {
    assert.deepEqual(splitMessage('> superlongword', 7), ['> super', '> longw', '> ord']);
  });

  it('does not double-prefix multi-line quotes separated by newline', () => {
    assert.deepEqual(splitMessage('> First line\n> Second line', 15), [
      '> First line',
      '> Second line',
    ]);
  });

  it('quote continuation resets when skipped trailing whitespace crosses a newline', () => {
    assert.deepEqual(splitMessage('> Hi.   \nWorld', 7), ['> Hi.', 'World']);
  });

  it('only literal "> " starts a quoted line', () => {
    assert.deepEqual(splitMessage('>hello world', 8), ['>hello', 'world']);
    assert.deepEqual(splitMessage('>\thello world', 8), ['>\thello', 'world']);
    assert.deepEqual(splitMessage('>\u00A0hello world', 8), ['>\u00A0hello', 'world']);
  });

  it('throws RangeError when maxChunkLength cannot fit a prefixed line split', () => {
    assert.throws(() => splitMessage('> hello', 2), RangeError);
    assert.throws(() => splitMessage('  - alpha', 4), RangeError);
    assert.deepEqual(splitMessage('> a', 3), ['> a']);
    assert.deepEqual(splitMessage('> ab', 3), ['> a', '> b']);
    assert.deepEqual(splitMessage('  - ab', 5), ['  - a', '  - b']);
  });

  it('requires content after spaces and tabs following the initial prefix', () => {
    assert.throws(() => splitMessage('>    abc', 3), RangeError);
    assert.throws(() => splitMessage('>    abc', 5), RangeError);
    assert.deepEqual(splitMessage('>    abc', 6), ['>    a', '> bc']);
    assert.throws(() => splitMessage('  - \t abc', 6), RangeError);
    assert.deepEqual(splitMessage('  - \t abc', 7), ['  - \t a', '  - bc']);
  });
});

describe('fenced code blocks', () => {
  it('fenced code block stays intact and moves to next chunk when it does not fit with preceding prose', () => {
    assert.deepEqual(splitMessage('Intro\n```js\nlet a = 1;\n```', 22), [
      'Intro',
      '```js\nlet a = 1;\n```',
    ]);
  });

  it('fenced code block that fits with prose stays whole', () => {
    assert.deepEqual(splitMessage('Hi\n```js\nx\n```\nBye', 14), ['Hi\n```js\nx\n```', 'Bye']);
  });

  it('splits oversized code block by lines while preserving language tag and indentation', () => {
    assert.deepEqual(splitMessage('```py\n  a = 1\n  b = 2\n  c = 3\n```', 25), [
      '```py\n  a = 1\n  b = 2\n```',
      '```py\n  c = 3\n```',
    ]);
  });

  it('does not apply sentence breaks or quote prefixes inside fenced code blocks', () => {
    assert.deepEqual(splitMessage('```\n> a. b\n> c. d\n```', 13), [
      '```\n> a. \n```',
      '```\nb\n```',
      '```\n> c. \n```',
      '```\nd\n```',
    ]);
  });

  it('starts text after a split code block in a new chunk', () => {
    assert.deepEqual(splitMessage('```js\nline1\nline2\n```\nDone', 20), [
      '```js\nline1\n```',
      '```js\nline2\n```',
      'Done',
    ]);
  });

  it('treats unclosed fence and inline triple backticks as ordinary text', () => {
    assert.deepEqual(splitMessage('```js\nHello world. Next sentence', 20), [
      '```js',
      'Hello world.',
      'Next sentence',
    ]);
    assert.deepEqual(splitMessage('```code```\nHello world', 12), ['```code```', 'Hello world']);
  });

  it('extra backtick with a combining accent prevents a fence from opening', () => {
    assert.deepEqual(splitMessage('``` x`\u0301\na b c d\n```', 11), [
      '``` x`\u0301',
      'a b c d\n```',
    ]);
  });

  it('combining accent after the opening fence is preserved when the block splits', () => {
    assert.deepEqual(splitMessage('```\u0301\nabcd\n```', 10), [
      '```\u0301\nab\n```',
      '```\u0301\ncd\n```',
    ]);
  });

  it('throws RangeError when a code block cannot fit within maxChunkLength', () => {
    assert.deepEqual(splitMessage('```ts\n```', 9), ['```ts\n```']);
    assert.throws(() => splitMessage('```ts\n```', 8), RangeError);
    assert.throws(() => splitMessage('```js\nabc\n```', 10), RangeError);
    assert.deepEqual(splitMessage('```js\nabc\n```', 11), [
      '```js\na\n```',
      '```js\nb\n```',
      '```js\nc\n```',
    ]);
  });
});

describe('numbering and interacting rules', () => {
  it('omits numbering suffix when the message fits in a single chunk', () => {
    assert.deepEqual(splitMessage('hello', 5, {numbering: true}), ['hello']);
    assert.deepEqual(splitMessage('a', 1, {numbering: true}), ['a']);
  });

  it('counts numbering suffix inside maxChunkLength', () => {
    assert.deepEqual(splitMessage('alpha beta gamma', 14, {numbering: true}), [
      'alpha (1/3)',
      'beta (2/3)',
      'gamma (3/3)',
    ]);
  });

  it('numbering leaves room for content after the initial prefix and its spaces', () => {
    assert.throws(() => splitMessage('>    abcdefghij', 11, {numbering: true}), RangeError);
    assert.deepEqual(splitMessage('>    abcdefghij', 12, {numbering: true}), [
      '>    a (1/4)',
      '> bcde (2/4)',
      '> fghi (3/4)',
      '> j (4/4)',
    ]);
  });

  it('numbering across 9 to 10 accounts for two-digit chunk index k', () => {
    assert.deepEqual(splitMessage('aa bb cc dd ee ff gg hh ii jj', 9, {numbering: true}), [
      'aa (1/11)',
      'bb (2/11)',
      'cc (3/11)',
      'dd (4/11)',
      'ee (5/11)',
      'ff (6/11)',
      'gg (7/11)',
      'hh (8/11)',
      'ii (9/11)',
      'j (10/11)',
      'j (11/11)',
    ]);
  });

  it('crossing 9 to 10 throws RangeError if two-digit total leaves no room', () => {
    assert.deepEqual(splitMessage('abcdefghi', 7, {numbering: true}), [
      'a (1/9)',
      'b (2/9)',
      'c (3/9)',
      'd (4/9)',
      'e (5/9)',
      'f (6/9)',
      'g (7/9)',
      'h (8/9)',
      'i (9/9)',
    ]);
    assert.throws(() => splitMessage('abcdefghij', 7, {numbering: true}), RangeError);
    assert.throws(() => splitMessage('abcdefg', 6, {numbering: true}), RangeError);
  });

  it('numbered fenced code block uses newline before the counter tag', () => {
    assert.deepEqual(splitMessage('```js\nx = 1\n```\nDone here!', 22, {numbering: true}), [
      '```js\nx = 1\n```\n(1/2)',
      'Done here! (2/2)',
    ]);
  });

  it('numbering forces a code block to split and formats both prose and code tags', () => {
    assert.deepEqual(splitMessage('Intro\n```js\nx = 1\n```', 19, {numbering: true}), [
      'Intro (1/3)',
      '```js\nx =\n```\n(2/3)',
      '```js\n 1\n```\n(3/3)',
    ]);
  });

  it('combines indented list, link, quote continuation, and numbering', () => {
    assert.deepEqual(splitMessage('> Run `npm test` now', 18, {numbering: true}), [
      '> Run (1/3)',
      '> `npm test` (2/3)',
      '> now (3/3)',
    ]);
    assert.deepEqual(splitMessage('  - See [Go! Now](https://a.co)', 27), [
      '  - See',
      '  - [Go! Now](https://a.co)',
    ]);
    assert.throws(() => splitMessage('> hi there', 8, {numbering: true}), RangeError);
  });
});

describe('performance and answers from a shop bot', () => {
  it('handles 20,000 characters with maxChunkLength 1', () => {
    const chunks = splitMessage('a'.repeat(20_000), 1);

    assert.equal(chunks.length, 20_000);
    assert.equal(chunks[0], 'a');
    assert.equal(chunks[19_999], 'a');
  });

  it('short Czech answer', () => {
    const answer = 'Objednávka je na cestě. Doručení do 2 dnů, SMS přijde ráno.';

    assert.deepEqual(splitMessage(answer, 30), [
      'Objednávka je na cestě.',
      'Doručení do 2 dnů, SMS přijde',
      'ráno.',
    ]);
  });

  it('longer answer: nothing lost, nothing too long', () => {
    const answer = [
      'Dobrý den, vaše objednávka č. 48213 byla dnes ráno odeslána přes Zásilkovnu.',
      'Balíček byste měli dostat do dvou pracovních dnů. Jakmile dorazí na výdejní místo, přijde vám SMS s kódem pro vyzvednutí.',
      '',
      'Pokud chcete změnit výdejní místo, napište mi prosím nové město. Případně mi dejte vědět, jestli vám můžu pomoct s něčím dalším!',
      'Hezký den 🙂',
    ].join('\n');
    const squash = (s: string) =>
        s.replace(/[ \t\n]+/g, ' ').replace(/^ | $/g, '');

    for (const maxChunkLength of [30, 55, 120]) {
      const chunks = splitMessage(answer, maxChunkLength);

      for (const chunk of chunks) {
        assert.ok(chunk.length > 0, `empty chunk at maxChunkLength ${maxChunkLength}`);
        assert.ok(
            segmentLength(chunk) <= maxChunkLength,
            `"${chunk}" is longer than ${maxChunkLength}`,
        );
        assert.equal(chunk, chunk.replace(/^[ \t\n]+|[ \t\n]+$/g, ''), 'chunk was not trimmed');
      }
      assert.equal(squash(chunks.join(' ')), squash(answer), `maxChunkLength ${maxChunkLength}`);
    }
  });
});
