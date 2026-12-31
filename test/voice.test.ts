import { afterEach, describe, expect, it, vi } from 'vitest';
import { unnamedRows } from '../src/lib/rx';
import { appendText, startSpeech } from '../src/lib/speech';

class Fake {
  static all: Fake[] = [];
  onresult = null;
  onerror = null;
  onend: (() => void) | null = null;
  aborted = false;
  constructor() { Fake.all.push(this); }
  start() {}
  stop() { this.onend?.(); }
  abort() { this.aborted = true; }
}
const handlers = () => ({ text: vi.fn(), error: vi.fn(), end: vi.fn() });
afterEach(() => vi.unstubAllGlobals());

describe('voice input', () => {
  it('appends without erasing and respects the limit', () => {
    expect(appendText('a', 'b', 10)).toBe('a b');
    expect(appendText('abc', 'def', 5)).toBe('abc d');
  });
  it('finds drug rows without a name', () => {
    const empty = { name: '', dose: '', frequency: '', duration: '' };
    expect(unnamedRows([empty, { ...empty, dose: '1' }, { ...empty, name: 'x' }])).toEqual([2]);
  });
  it('keeps one microphone active and reports silence', () => {
    vi.stubGlobal('SpeechRecognition', Fake);
    const first = handlers();
    const second = handlers();
    startSpeech('ar-EG', first);
    const handle = startSpeech('en-US', second);
    expect(Fake.all[0]?.aborted).toBe(true);
    expect(first.end).toHaveBeenCalledOnce();
    Fake.all[1]?.onend?.();
    expect(second.error).toHaveBeenCalledWith('no-speech');
    handle.stop();
    expect(second.end).toHaveBeenCalledOnce();
  });
});
