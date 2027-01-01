/** Think-aloud transcription through the browser's speech recognition. Only final text is kept, never audio. */
type Recognition = { continuous: boolean; interimResults: boolean; lang: string; start(): void; stop(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string }>> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };
const Impl = (window as unknown as Record<string, new () => Recognition>).SpeechRecognition ?? (window as unknown as Record<string, new () => Recognition>).webkitSpeechRecognition;
export const voiceSupported = !!Impl;

export function startVoice(clock: () => number, onText: (text: string, t: number) => void, onStatus: (s: string) => void) {
  const rec = new Impl();
  let stopped = false;
  let began: number | null = null;
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = navigator.language || 'en-US';
  rec.onresult = (e) => {
    began ??= clock();
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) {
        const text = e.results[i][0].transcript.trim();
        if (text) onText(text.slice(0, 500), began ?? clock());
        began = null;
      }
    }
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    stopped = true;
    onStatus(e.error === 'not-allowed' ? 'Microphone access was declined' : 'Transcription is unavailable');
  };
  rec.onend = () => { if (!stopped) rec.start(); };
  rec.start();
  onStatus('Transcribing');
  return () => { stopped = true; rec.stop(); };
}
