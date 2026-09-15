import { afterEach, describe, expect, it, vi } from 'vitest';
import { cancelSpeech, isSpeechSynthesisSupported, speak } from './speech';

class MockUtterance {
  lang = '';
  rate = 1;
  voice: SpeechSynthesisVoice | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(public text: string) {}
}

const speechSynthesis = {
  cancel: vi.fn(),
  getVoices: vi.fn(() => [] as SpeechSynthesisVoice[]),
  speak: vi.fn(),
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function installSpeechSynthesis() {
  vi.stubGlobal('window', { speechSynthesis });
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
}

describe('speech', () => {
  it('reports unsupported when the browser does not expose Web Speech', () => {
    expect(isSpeechSynthesisSupported()).toBe(false);
    expect(speak('hello')).toBe(false);
  });

  it('creates an en-US utterance and cancels an earlier utterance', () => {
    installSpeechSynthesis();

    expect(speak('sustainable')).toBe(true);

    expect(speechSynthesis.cancel).toHaveBeenCalledOnce();
    expect(speechSynthesis.speak).toHaveBeenCalledOnce();
    const utterance = speechSynthesis.speak.mock.calls[0][0] as MockUtterance;
    expect(utterance.text).toBe('sustainable');
    expect(utterance.lang).toBe('en-US');
    expect(utterance.rate).toBe(0.9);
  });

  it('prefers an exact matching voice when one is available', () => {
    const voice = { lang: 'en-US', name: 'American voice' } as SpeechSynthesisVoice;
    speechSynthesis.getVoices.mockReturnValue([voice]);
    installSpeechSynthesis();

    speak('pronunciation');

    const utterance = speechSynthesis.speak.mock.calls[0][0] as MockUtterance;
    expect(utterance.voice).toBe(voice);
  });

  it('cancels safely when the browser supports speech', () => {
    installSpeechSynthesis();

    cancelSpeech();

    expect(speechSynthesis.cancel).toHaveBeenCalledOnce();
  });
});
