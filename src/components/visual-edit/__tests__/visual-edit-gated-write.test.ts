// @vitest-environment node

import { describe, expect, it, vi } from 'vitest';
import { runVisualEditGatedWrite } from '@/components/visual-edit/visual-edit-gated-write';

function makeGate() {
  return {
    busy: vi.fn(() => false),
    clear: vi.fn(),
    request: vi.fn(async () => {}),
  };
}

describe('runVisualEditGatedWrite', () => {
  it('returns before resolving the intent or writing while the gate is busy', () => {
    const gate = makeGate();
    gate.busy.mockReturnValue(true);
    const resolveIntent = vi.fn(() => 'publish' as const);
    const write = vi.fn();
    const writeWithOverride = vi.fn();

    runVisualEditGatedWrite({
      linkGate: gate,
      resolveIntent,
      write,
      writeWithOverride,
    });

    expect(gate.busy).toHaveBeenCalledTimes(1);
    expect(resolveIntent).not.toHaveBeenCalled();
    expect(gate.clear).not.toHaveBeenCalled();
    expect(gate.request).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(writeWithOverride).not.toHaveBeenCalled();
  });

  it('clears the gate and writes immediately when the policy returns no intent', () => {
    const gate = makeGate();
    const resolveIntent = vi.fn(() => null);
    const write = vi.fn();
    const writeWithOverride = vi.fn();

    runVisualEditGatedWrite({
      linkGate: gate,
      resolveIntent,
      write,
      writeWithOverride,
    });

    expect(resolveIntent).toHaveBeenCalledTimes(1);
    expect(gate.clear).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(1);
    expect(gate.request).not.toHaveBeenCalled();
    expect(writeWithOverride).not.toHaveBeenCalled();
    expect(gate.busy.mock.invocationCallOrder[0]).toBeLessThan(
      resolveIntent.mock.invocationCallOrder[0]
    );
    expect(resolveIntent.mock.invocationCallOrder[0]).toBeLessThan(
      gate.clear.mock.invocationCallOrder[0]
    );
    expect(gate.clear.mock.invocationCallOrder[0]).toBeLessThan(write.mock.invocationCallOrder[0]);
  });

  it('requests the gate with the resolved intent and both write paths', () => {
    const gate = makeGate();
    const resolveIntent = vi.fn(() => 'save' as const);
    const write = vi.fn();
    const writeWithOverride = vi.fn();

    runVisualEditGatedWrite({
      linkGate: gate,
      resolveIntent,
      write,
      writeWithOverride,
    });

    expect(resolveIntent).toHaveBeenCalledTimes(1);
    expect(gate.request).toHaveBeenCalledWith('save', write, writeWithOverride);
    expect(gate.clear).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(writeWithOverride).not.toHaveBeenCalled();
  });

  it('passes an absent override through as undefined', () => {
    const gate = makeGate();
    const resolveIntent = vi.fn(() => 'publish' as const);
    const write = vi.fn();

    runVisualEditGatedWrite({
      linkGate: gate,
      resolveIntent,
      write,
    });

    expect(gate.request).toHaveBeenCalledWith('publish', write, undefined);
  });
});
