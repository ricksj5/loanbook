import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildApiUrl,
  getApiFetchCredentials,
  isStaticHostWithoutApi,
} from '../utils/apiUrl';

export function useSpeechBriefing(getIdToken?: (forceRefresh?: boolean) => Promise<string | null>) {
  const [isLoading, setIsLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setIsLoading(false);
    setActiveId(null);
  }, []);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  const speakWithWebSpeech = useCallback((text: string, id: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setIsLoading(false);
      setIsPlaying(false);
      setActiveId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    utterance.rate = 1.0;
    utterance.onend = () => {
      setIsPlaying(false);
      setActiveId(null);
    };
    utterance.onerror = () => {
      setIsPlaying(false);
      setActiveId(null);
    };
    setSourceLabel('Device Voice (Offline)');
    setIsLoading(false);
    setIsPlaying(true);
    setActiveId(id);
    window.speechSynthesis.speak(utterance);
  }, []);

  const speak = useCallback(
    async (text: string, id = 'briefing') => {
      if (isPlaying && activeId === id) {
        stop();
        return;
      }
      stop();
      setIsLoading(true);
      setActiveId(id);

      // If offline or hosted statically without an API proxy, immediately use browser speech synthesis
      if ((typeof navigator !== 'undefined' && !navigator.onLine) || isStaticHostWithoutApi()) {
        speakWithWebSpeech(text, id);
        return;
      }

      const idToken = getIdToken ? await getIdToken() : null;
      if (!idToken) {
        speakWithWebSpeech(text, id);
        return;
      }

      try {
        const res = await fetch(buildApiUrl('/api/tts'), {
          method: 'POST',
          credentials: getApiFetchCredentials(),
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ text, voiceName: 'Kore' }),
        });

        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          throw new Error(`TTS server status ${res.status}`);
        }

        const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
        if (!data.audioBase64) {
          throw new Error('Empty audio payload');
        }

        const mime = data.mimeType || 'audio/wav';
        const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
        audioRef.current = audio;

        audio.onended = () => {
          setIsPlaying(false);
          setActiveId(null);
          audioRef.current = null;
        };
        audio.onerror = () => {
          speakWithWebSpeech(text, id);
        };

        setSourceLabel('Gemini 3.8 TTS (Free)');
        setIsLoading(false);
        setIsPlaying(true);
        await audio.play();
      } catch {
        // Automatic seamless fallback to free offline Web Speech API
        speakWithWebSpeech(text, id);
      }
    },
    [activeId, getIdToken, isPlaying, speakWithWebSpeech, stop]
  );

  return {
    speak,
    stop,
    isLoading,
    isPlaying,
    activeId,
    sourceLabel,
  };
}
