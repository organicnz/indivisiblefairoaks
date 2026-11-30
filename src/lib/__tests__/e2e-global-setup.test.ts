// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readUntilIdentified } from '../../../e2e/global-setup';

const BUILD_ID = 'Abcdefgh12345678';
const encoder = new TextEncoder();

describe('e2e build-id probe', () => {
  it('drains the PPR stream after identifying the build instead of cancelling the render', async () => {
    let pulls = 0;
    let cancelled = false;

    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        pulls += 1;
        if (pulls === 1) {
          controller.enqueue(
            encoder.encode(`<script>self.__next_f.push([1,"{\\"b\\":\\"${BUILD_ID}\\"}"])</script>`)
          );
          return;
        }
        if (pulls === 2) {
          // The dynamic holes are still streaming after the build id arrives.
          await Bun.sleep(10);
          controller.enqueue(encoder.encode('<main>streamed later</main>'));
          return;
        }
        controller.close();
      },
      cancel() {
        cancelled = true;
      },
    });

    const result = await readUntilIdentified(new Response(stream));

    expect(result.stalled).toBe(false);
    expect(result.html).toContain(BUILD_ID);

    // The probe returns as soon as the id is known, but the body must finish
    // being read so Next can settle the render it is still streaming.
    await Bun.sleep(40);
    expect(cancelled).toBe(false);
    expect(pulls).toBeGreaterThanOrEqual(3);
  });

  it('cancels a probe that never identifies the build', async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('<html>not this build</html>'));
      },
      cancel() {
        cancelled = true;
      },
    });

    const result = await readUntilIdentified(new Response(stream), 10);

    expect(result.stalled).toBe(true);
    expect(cancelled).toBe(true);
  });
});
