import type { Locator } from '@playwright/test';

/**
 * A genuine clipboard paste through the page, not a call to the converter.
 *
 * A spec that called `inlineHtmlFromClipboard` directly would prove the
 * converter, not the surface: it would skip the browser event dispatch, the
 * React or native listener, the live selection and the DOM insertion. This
 * helper builds a real `DataTransfer`, dispatches the `ClipboardEvent` at the
 * editable and returns whether a handler consumed it.
 */
export async function pasteClipboard(
  locator: Locator,
  html: string,
  text: string
): Promise<boolean> {
  return locator.evaluate(
    (element, payload) => {
      const data = new DataTransfer();
      data.setData('text/html', payload.html);
      data.setData('text/plain', payload.text);
      const event = new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    },
    { html, text }
  );
}

/**
 * Put a collapsed caret inside the first link whose text contains `needle`.
 *
 * The point of the paste tests is a caret that starts inside an existing
 * anchor; a caret at the end of the editable would pass the same one-anchor
 * assertion without exercising the nested-anchor rule.
 */
export async function placeCaretInsideLink(locator: Locator, needle: string): Promise<void> {
  await locator.evaluate((element, text) => {
    const anchor = [...element.querySelectorAll('a')].find((candidate) =>
      candidate.textContent?.includes(text)
    );
    const node = anchor?.firstChild;
    if (!node) throw new Error(`No link text ${text}`);
    const range = document.createRange();
    range.setStart(node, 2);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, needle);
}

/**
 * Put a range in the first text node that holds `needle`, then select it or
 * collapse to its end.
 *
 * A collapsed range set on the host lands at offset 0 of the first text node,
 * which types before the word rather than after it. Walking to the matching
 * node keeps the caret inside the formatted run.
 */
async function rangeInEditable(
  editable: Locator,
  needle: string,
  collapseAfter: boolean
): Promise<void> {
  await editable.evaluate(
    (element, payload) => {
      const host = element as HTMLElement;
      host.focus();
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const index = node.textContent?.indexOf(payload.needle) ?? -1;
        if (index < 0) continue;
        const range = document.createRange();
        if (payload.collapseAfter) {
          range.setStart(node, index + payload.needle.length);
          range.collapse(true);
        } else {
          range.setStart(node, index);
          range.setEnd(node, index + payload.needle.length);
        }
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        return;
      }
      throw new Error(`No text ${payload.needle}`);
    },
    { needle, collapseAfter }
  );
}

/** Select the first occurrence of `needle` inside one editable. */
export async function selectEditableText(editable: Locator, needle: string): Promise<void> {
  await rangeInEditable(editable, needle, false);
}

/** Put a collapsed caret after `needle` inside the text node that holds it. */
export async function placeCaretAfterText(locator: Locator, needle: string): Promise<void> {
  await rangeInEditable(locator, needle, true);
}

/** Put the caret at the end of one editable region, away from any link. */
export async function placeCaretAtEnd(locator: Locator): Promise<void> {
  await locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
}
