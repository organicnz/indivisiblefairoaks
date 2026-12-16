/**
 * Stub the Web Share and Clipboard APIs for jsdom component tests.
 *
 * Each test file restores the original descriptors in `afterEach` so one
 * test's navigator shape cannot leak into the next.
 */
let installed = false;
let originalShare: PropertyDescriptor | undefined;
let originalClipboard: PropertyDescriptor | undefined;

export function stubNavigator(overrides: { share?: unknown; clipboard?: unknown }) {
  if (!installed) {
    originalShare = Object.getOwnPropertyDescriptor(window.navigator, 'share');
    originalClipboard = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard');
    installed = true;
  }
  Object.defineProperty(window.navigator, 'share', {
    value: overrides.share,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(window.navigator, 'clipboard', {
    value: overrides.clipboard,
    configurable: true,
    writable: true,
  });
}

export function restoreNavigatorStub() {
  if (!installed) return;
  if (originalShare) {
    Object.defineProperty(window.navigator, 'share', originalShare);
  } else {
    Reflect.deleteProperty(window.navigator, 'share');
  }
  if (originalClipboard) {
    Object.defineProperty(window.navigator, 'clipboard', originalClipboard);
  } else {
    Reflect.deleteProperty(window.navigator, 'clipboard');
  }
  installed = false;
}
