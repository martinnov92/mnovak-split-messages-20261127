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
const looseSplitMessage = splitMessage as (text: unknown, maxChunkLength: unknown) => string[];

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
    for (const invalidMaxChunkLenght of [0, -1, 2.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => splitMessage('Hello', invalidMaxChunkLenght), RangeError, `maxChunkLength ${invalidMaxChunkLenght}`);
    }
  });

  it('wrong text parameter is reported before wrong maxChunkLength', () => {
    assert.throws(() => looseSplitMessage(42, 0), TypeError);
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
    assert.deepEqual(splitMessage(' abc ', 10), [' abc ']);
    assert.deepEqual(splitMessage(' ', 3), [' ']);
  });

  it('text exactly as long as the maxChunkLength is kept together', () => {
    // there's a space/newline in the middle on purpose, a check that is off by one would be searching for a split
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
    assert.deepEqual(splitMessage('12345\n\n67890', 5), ['12345', '67890']);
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
    // the "!" is the 6th character, so "Hello" is cut hard and "!" is left behind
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
    // "world, how" is exactly 10 and the space after it is the 11th character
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
    assert.deepEqual(splitMessage('foo bar baz', 5), ['foo b', 'ar', 'baz']);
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
    assert.deepEqual(splitMessage('éáč', 2), ['éá', 'č']);
  });

  it('Czech text with emoji', () => {
    assert.deepEqual(splitMessage(`Ahoj světe ${wave}, jak se máš?`, 12), [
      'Ahoj světe',
      `${wave}, jak se`,
      'máš?',
    ]);
  });
});

describe('answers from a shop bot', () => {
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
    const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

    for (const maxChunkLength of [30, 55, 120]) {
      const chunks = splitMessage(answer, maxChunkLength);

      for (const chunk of chunks) {
        assert.ok(chunk.length > 0, `empty chunk at maxChunkLength ${maxChunkLength}`);
        assert.ok(segmentLength(chunk) <= maxChunkLength, `"${chunk}" is longer than ${maxChunkLength}`);
        assert.equal(chunk, chunk.replace(/^[ \t\n]+|[ \t\n]+$/g, ''), 'chunk was not trimmed');
      }
      // no word is longer than the smallest maxChunkLength, so only whitespace may go missing
      assert.equal(squash(chunks.join(' ')), squash(answer), `maxChunkLength ${maxChunkLength}`);
    }
  });
});
