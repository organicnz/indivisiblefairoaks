// @vitest-environment jsdom-same-realm
import { beforeEach, describe, expect, it } from 'vitest';
import {
  type Block,
  inlineHtmlFromClipboard,
  inlineHtmlFromElement,
  inlineHtmlFromStored,
  looksLikeMarkdown,
  MAX_PASTED_BLOCKS,
  pasteBlocksFromClipboard,
  resetBlockIds,
  serializeBlocks,
} from '@/lib/blocks';

beforeEach(() => resetBlockIds());

const htmlOf = (blocks: Block[]): string[] =>
  blocks.map((block) =>
    block.type === 'paragraph' || block.type === 'heading' || block.type === 'quote'
      ? block.html
      : block.type
  );

describe('pasteBlocksFromClipboard', () => {
  it('splits stored paragraphs into blocks and keeps inline marks', () => {
    const blocks = pasteBlocksFromClipboard(
      '<p>First <strong>bold</strong></p><p>Second <a href="/events">events</a></p>',
      'First bold\n\nSecond events'
    );

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      type: 'paragraph',
      html: 'First <strong>bold</strong>',
    });
    expect(blocks[1]).toMatchObject({
      type: 'paragraph',
      html: 'Second <a href="/events">events</a>',
    });
  });

  it('keeps the paragraphs inside a Google Docs wrapper', () => {
    // The wrapper is an inline tag (a `<b>` with normal weight) around block
    // children. Treating it as an inline run merged the whole paste into one
    // paragraph.
    const blocks = pasteBlocksFromClipboard(
      '<b style="font-weight:normal;" id="docs-internal-guid-1">' +
        '<p dir="ltr"><span style="font-size:11pt;">One</span></p>' +
        '<p><span style="color:#ff0000;">Two</span></p></b>',
      ''
    );

    expect(htmlOf(blocks)).toEqual(['One', 'Two']);
    expect(serializeBlocks(blocks)).not.toContain('style');
    expect(serializeBlocks(blocks)).not.toContain('docs-internal-guid');
  });

  it('clamps pasted heading levels to the editor range', () => {
    const blocks = pasteBlocksFromClipboard('<h1>Page</h1><h3>Section</h3><h6>Small</h6>', '');

    expect(blocks.map((block) => (block.type === 'heading' ? block.level : null))).toEqual([
      2, 3, 4,
    ]);
  });

  it('turns pasted lists into list blocks with inline item marks', () => {
    const blocks = pasteBlocksFromClipboard(
      '<ul><li>One</li><li><b>Two</b></li></ul><ol><li>Step</li></ol>',
      ''
    );

    expect(blocks[0]).toMatchObject({
      type: 'bulletList',
      items: ['One', '<strong>Two</strong>'],
    });
    expect(blocks[1]).toMatchObject({ type: 'orderedList', items: ['Step'] });
  });

  it('maps quote, code, divider and image markup to their blocks', () => {
    const blocks = pasteBlocksFromClipboard(
      '<blockquote><p>Quoted</p><p>More</p></blockquote>' +
        '<pre><code>const x = 1;</code></pre>' +
        '<hr>' +
        '<figure><img src="https://i0.wp.com/rally.png" alt="Rally" width="640" height="480">' +
        '<figcaption>At the capitol</figcaption></figure>',
      ''
    );

    expect(blocks[0]).toMatchObject({ type: 'quote', html: 'Quoted<br><br>More' });
    expect(blocks[1]).toMatchObject({ type: 'code', text: 'const x = 1;' });
    expect(blocks[2]).toMatchObject({ type: 'divider' });
    expect(blocks[3]).toMatchObject({
      type: 'image',
      src: 'https://i0.wp.com/rally.png',
      alt: 'Rally',
      caption: 'At the capitol',
      width: 640,
      height: 480,
    });
  });

  it('splits an image inside a paragraph into its own block', () => {
    const blocks = pasteBlocksFromClipboard(
      '<p>Before <span><img src="https://i0.wp.com/rally.png" alt="Rally"></span> after</p>',
      ''
    );

    expect(blocks.map((block) => block.type)).toEqual(['paragraph', 'image', 'paragraph']);
    expect(blocks[0]).toMatchObject({ type: 'paragraph', html: 'Before ' });
    expect(blocks[1]).toMatchObject({
      type: 'image',
      src: 'https://i0.wp.com/rally.png',
      alt: 'Rally',
    });
    expect(blocks[2]).toMatchObject({ type: 'paragraph', html: ' after' });
  });

  it('uses the first table row as the header and keeps direct cells', () => {
    const withHead = pasteBlocksFromClipboard(
      '<table><thead><tr><th>Name</th><th>Role</th></tr></thead>' +
        '<tbody><tr><td>Erin</td><td>Lead</td></tr></tbody></table>',
      ''
    );
    expect(withHead[0]).toMatchObject({
      type: 'table',
      head: ['Name', 'Role'],
      rows: [['Erin', 'Lead']],
    });

    const withoutHead = pasteBlocksFromClipboard(
      '<table><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table>',
      ''
    );
    expect(withoutHead[0]).toMatchObject({
      type: 'table',
      head: ['A', 'B'],
      rows: [['C', 'D']],
    });
  });

  it('caps a pathological table at 100 rows and 20 columns', () => {
    const wide = `<table><tr>${Array.from(
      { length: 25 },
      (_, index) => `<td>Cell ${index}</td>`
    ).join('')}</tr></table>`;
    const [wideBlock] = pasteBlocksFromClipboard(wide, '');
    expect(wideBlock?.type).toBe('table');
    if (wideBlock?.type !== 'table') throw new Error('expected a table');
    expect(wideBlock.head).toHaveLength(20);

    const tall = `<table>${Array.from(
      { length: 110 },
      (_, index) => `<tr><td>Row ${index}</td></tr>`
    ).join('')}</table>`;
    const [tallBlock] = pasteBlocksFromClipboard(tall, '');
    expect(tallBlock?.type).toBe('table');
    if (tallBlock?.type !== 'table') throw new Error('expected a table');
    expect(tallBlock.rows).toHaveLength(99);
  });

  it('drops scripts, styles, classes and event attributes', () => {
    const blocks = pasteBlocksFromClipboard(
      '<p onclick="steal()" style="color:red" class="leak">Hello ' +
        '<span style="font-size:99px">world</span>' +
        '<script>alert(1)</script>' +
        '<img src="https://example.com/x.png" onerror="alert(1)">' +
        '</p><style>p{display:none}</style>',
      ''
    );

    // The image is content, so it becomes an image block; its handlers are gone.
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: 'paragraph', html: 'Hello world' });
    expect(blocks[1]).toMatchObject({
      type: 'image',
      src: 'https://example.com/x.png',
      alt: '',
    });
    const saved = serializeBlocks(blocks);
    for (const forbidden of ['script', 'style', 'onclick', 'onerror', 'font-size', 'leak']) {
      expect(saved).not.toContain(forbidden);
    }
  });

  it('keeps trusted links and reduces every other link to its text', () => {
    const blocks = pasteBlocksFromClipboard(
      '<p><a href="https://indivisible.org/next">National</a> ' +
        '<a href="https://example.org/x">Other site</a> ' +
        '<a href="javascript:alert(1)">Bad</a> ' +
        '<a href="/events" class="x" target="_blank">Local</a></p>',
      ''
    );

    expect(blocks[0]).toMatchObject({
      type: 'paragraph',
      html:
        '<a href="https://indivisible.org/next">National</a> Other site Bad ' +
        '<a href="/events">Local</a>',
    });
  });

  it('splits plain text on blank lines and escapes its markup', () => {
    const blocks = pasteBlocksFromClipboard('', 'One\ncontinued\n\nTwo <tag>');

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: 'paragraph', html: 'One<br>continued' });
    expect(blocks[1]).toMatchObject({ type: 'paragraph', html: 'Two &lt;tag&gt;' });
  });

  it('returns no blocks for an empty clipboard', () => {
    expect(pasteBlocksFromClipboard('', '')).toEqual([]);
    expect(pasteBlocksFromClipboard('<p> </p>', '   ')).toEqual([]);
  });

  it('caps a huge paste and keeps the tail as one paragraph', () => {
    const html = Array.from({ length: 150 }, (_, index) => `<p>Line ${index}</p>`).join('');
    const blocks = pasteBlocksFromClipboard(html, '');

    expect(blocks).toHaveLength(MAX_PASTED_BLOCKS);
    const last = blocks.at(-1);
    expect(last?.type).toBe('paragraph');
    if (last?.type !== 'paragraph') throw new Error('expected a trailing paragraph');
    expect(last.html).toContain('Line 149');
    expect(last.html).toContain('Line 99');
  });
});

describe('Markdown in a plain-text paste', () => {
  it('reads headings, lists, quotes, fenced code and dividers as blocks', () => {
    const blocks = pasteBlocksFromClipboard(
      '',
      [
        '# Page title',
        '',
        'Intro with **bold**, *italic* and `code`.',
        '',
        '### Section',
        '',
        '- One',
        '- [Two](/news)',
        '',
        '> Quoted',
        '',
        '```ts',
        'const x = 1;',
        '```',
        '',
        '---',
      ].join('\n')
    );

    expect(blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
      'heading',
      'bulletList',
      'quote',
      'code',
      'divider',
    ]);
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 2, html: 'Page title' });
    expect(blocks[1]).toMatchObject({
      type: 'paragraph',
      html: 'Intro with <strong>bold</strong>, <em>italic</em> and <code>code</code>.',
    });
    expect(blocks[2]).toMatchObject({ type: 'heading', level: 3 });
    expect(blocks[3]).toMatchObject({
      type: 'bulletList',
      items: ['One', '<a href="/news">Two</a>'],
    });
    expect(blocks[4]).toMatchObject({ type: 'quote', html: 'Quoted' });
    expect(blocks[5]).toMatchObject({ type: 'code', text: 'const x = 1;' });
  });

  it('keeps an ordered list and drops an untrusted destination', () => {
    const blocks = pasteBlocksFromClipboard(
      '',
      '1. First\n2. [Other](https://example.org/x)\n3. ~~Gone~~'
    );

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: 'orderedList',
      items: ['First', 'Other', '<s>Gone</s>'],
    });
  });

  it('clamps a heading deeper than the editor range', () => {
    const blocks = pasteBlocksFromClipboard('', '###### Small');
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 4 });
  });

  it('escapes markup inside a heading instead of reading it as HTML', () => {
    const blocks = pasteBlocksFromClipboard('', '## <img src=x onerror=alert(1)>');

    expect(blocks[0]).toMatchObject({ type: 'heading' });
    const saved = serializeBlocks(blocks);
    expect(saved).toContain('&lt;img');
    expect(saved).not.toContain('<img');
  });

  it('leaves prose that merely holds a hash or a star alone', () => {
    const text = 'Plain text with a #hashtag and 2 * 3 stars\n\nSecond paragraph';
    const blocks = pasteBlocksFromClipboard('', text);

    expect(looksLikeMarkdown(text)).toBe(false);
    expect(blocks.map((block) => (block.type === 'paragraph' ? block.html : block.type))).toEqual([
      'Plain text with a #hashtag and 2 * 3 stars',
      'Second paragraph',
    ]);
  });

  it('still caps a huge Markdown paste', () => {
    const text = Array.from({ length: 150 }, (_, index) => `Paragraph ${index}`).join('\n\n');
    const blocks = pasteBlocksFromClipboard('', text);

    expect(blocks).toHaveLength(MAX_PASTED_BLOCKS);
    expect(blocks[0]?.type).toBe('paragraph');
    const last = blocks.at(-1);
    expect(last?.type).toBe('paragraph');
    if (last?.type !== 'paragraph') throw new Error('expected a trailing paragraph');
    expect(last.html).toContain('Paragraph 149');
  });
});

describe('looksLikeMarkdown', () => {
  it('recognizes block and inline markers', () => {
    expect(looksLikeMarkdown('# Title')).toBe(true);
    expect(looksLikeMarkdown('- item')).toBe(true);
    expect(looksLikeMarkdown('> quote')).toBe(true);
    expect(looksLikeMarkdown('**bold** words')).toBe(true);
    expect(looksLikeMarkdown('[news](/news)')).toBe(true);
  });

  it('does not claim ordinary prose', () => {
    expect(looksLikeMarkdown('')).toBe(false);
    expect(looksLikeMarkdown('A sentence. Another sentence.')).toBe(false);
    expect(looksLikeMarkdown('C# and F# are languages')).toBe(false);
    expect(looksLikeMarkdown('2 * 3 = 6')).toBe(false);
  });
});

describe('inlineHtmlFromClipboard', () => {
  it('keeps inline marks and turns block boundaries into blank lines', () => {
    expect(inlineHtmlFromClipboard('<p>One <em>line</em></p><p>Two</p>', '')).toBe(
      'One <em>line</em><br><br>Two'
    );
  });

  it('uses the trusted-link rule and drops an untrusted destination', () => {
    expect(
      inlineHtmlFromClipboard(
        '<p><a href="https://indivisible.org/x">Keep</a> ' +
          '<a href="https://example.org/y">Drop</a></p>',
        ''
      )
    ).toBe('<a href="https://indivisible.org/x">Keep</a> Drop');
  });

  it('falls back to escaped plain text when the HTML has no visible copy', () => {
    expect(inlineHtmlFromClipboard('', 'a\nb')).toBe('a<br>b');
    expect(inlineHtmlFromClipboard('', '<b>raw</b>')).toBe('&lt;b&gt;raw&lt;/b&gt;');
    expect(inlineHtmlFromClipboard('<p> </p>', '')).toBe('');
  });

  it('keeps the points of a Markdown paste and drops its block markers', () => {
    expect(inlineHtmlFromClipboard('', '**Bold** and [news](/news)')).toBe(
      '<strong>Bold</strong> and <a href="/news">news</a>'
    );
    expect(inlineHtmlFromClipboard('', '## Heading\n\n- One\n- Two')).toBe(
      'Heading<br><br>One<br>Two'
    );
  });

  it('drops a Markdown destination when the caret is inside an anchor', () => {
    expect(inlineHtmlFromClipboard('', '**Bold** and [news](/news)', { links: false })).toBe(
      '<strong>Bold</strong> and news'
    );
  });

  it('keeps a separator between the items of a nested list', () => {
    expect(inlineHtmlFromClipboard('<ul><li>One</li><li>Two</li></ul><p>After</p>', '')).toBe(
      'One<br><br>Two<br><br>After'
    );
  });

  it('keeps table cells and rows apart in one inline run', () => {
    expect(
      inlineHtmlFromClipboard(
        '<table><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table>',
        ''
      )
    ).toBe('A<br><br>B<br><br>C<br><br>D');
  });

  it('keeps a highlight mark in pasted and stored inline HTML', () => {
    expect(inlineHtmlFromClipboard('<p>One <mark>key</mark> line</p>', '')).toBe(
      'One <mark>key</mark> line'
    );
    expect(inlineHtmlFromStored('<mark>key</mark>')).toBe('<mark>key</mark>');
  });

  it('normalizes a stored table cell for the cell editor without losing its marks', () => {
    // The inline table editor shows this value in a contentEditable. A cell that
    // held formatting used to be flattened to text before the writer could see
    // it, so the save wrote the flattened version back.
    expect(inlineHtmlFromStored('<b>Bold</b> <i>italic</i> <a href="/news">news</a>')).toBe(
      '<strong>Bold</strong> <em>italic</em> <a href="/news">news</a>'
    );
  });

  it('drops attributes and untrusted destinations from a stored cell', () => {
    expect(inlineHtmlFromStored('<span style="color:red" onclick="x()">red</span>')).toBe('red');
    expect(inlineHtmlFromStored('<a href="https://example.org">Other</a>')).toBe('Other');
    expect(inlineHtmlFromStored('<a href="/events" target="_blank">Local</a>')).toBe(
      '<a href="/events">Local</a>'
    );
  });

  it('escapes stored cell text once and treats empty copy as empty', () => {
    expect(inlineHtmlFromStored('&lt;b&gt;')).toBe('&lt;b&gt;');
    expect(inlineHtmlFromStored('Erin &amp; Ada')).toBe('Erin &amp; Ada');
    expect(inlineHtmlFromStored('')).toBe('');
    expect(inlineHtmlFromStored('<br>')).toBe('');
  });

  it('reads an edited cell through the same allowlist', () => {
    const cell = document.createElement('div');
    cell.innerHTML = '<strong>Erin</strong> and <a href="/news">news</a>';
    expect(inlineHtmlFromElement(cell)).toBe('<strong>Erin</strong> and <a href="/news">news</a>');
  });

  it('keeps the words of every link when links are not allowed', () => {
    // The in-page overlay edits inside an existing anchor; another <a> there
    // would be invalid markup, so the destination goes and the words stay.
    expect(
      inlineHtmlFromClipboard(
        '<p><a href="/guide">Guide</a> and ' + '<a href="https://indivisible.org">National</a></p>',
        '',
        { links: false }
      )
    ).toBe('Guide and National');
  });
});
