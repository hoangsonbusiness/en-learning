export interface SpeakOptions {
  lang?: string;
  rate?: number;
  onEnd?: () => void;
  onError?: () => void;
}

const DEFAULT_LANGUAGE = 'en-US';
const DEFAULT_RATE = 0.9;

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function cancelSpeech(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}

function preferredVoice(language: string): SpeechSynthesisVoice | undefined {
  const normalizedLanguage = language.toLowerCase();
  const voices = window.speechSynthesis.getVoices();

  return (
    voices.find((voice) => voice.lang.toLowerCase() === normalizedLanguage) ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith('en-'))
  );
}

export function speak(text: string, options: SpeakOptions = {}): boolean {
  if (!isSpeechSynthesisSupported() || !text.trim()) return false;

  const language = options.lang ?? DEFAULT_LANGUAGE;
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = preferredVoice(language);

  utterance.lang = language;
  utterance.rate = options.rate ?? DEFAULT_RATE;
  if (voice) utterance.voice = voice;
  utterance.onend = () => options.onEnd?.();
  utterance.onerror = () => options.onError?.();

  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return true;
}
