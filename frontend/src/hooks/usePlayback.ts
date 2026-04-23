import { useCallback, useEffect, useRef, useState } from 'react';

export interface UsePlaybackOptions {
  totalTicks: number;
  tickDurationMs: number;
}

export interface PlaybackApi {
  currentTick: number;
  isPlaying: boolean;
  speed: number;
  play: () => void;
  pause: () => void;
  reset: () => void;
  seek: (tick: number) => void;
  setSpeed: (speed: number) => void;
}

export function usePlayback({ totalTicks, tickDurationMs }: UsePlaybackOptions): PlaybackApi {
  const [currentTick, setCurrentTick] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);

  const lastTsRef = useRef(0);

  useEffect(() => {
    if (!isPlaying) {
      lastTsRef.current = 0;
      return;
    }
    let rafId = 0;
    const step = (ts: number) => {
      if (lastTsRef.current === 0) lastTsRef.current = ts;
      const deltaMs = ts - lastTsRef.current;
      lastTsRef.current = ts;

      setCurrentTick(prev => {
        const next = prev + (deltaMs / tickDurationMs) * speed;
        return next >= totalTicks ? totalTicks : next;
      });

      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speed, totalTicks, tickDurationMs]);

  useEffect(() => {
    if (currentTick >= totalTicks && isPlaying) {
      setIsPlaying(false);
    }
  }, [currentTick, totalTicks, isPlaying]);

  const play = useCallback(() => {
    setCurrentTick(prev => (prev >= totalTicks ? 0 : prev));
    setIsPlaying(true);
  }, [totalTicks]);

  const pause = useCallback(() => setIsPlaying(false), []);

  const reset = useCallback(() => {
    setIsPlaying(false);
    setCurrentTick(0);
  }, []);

  const seek = useCallback(
    (tick: number) => {
      setCurrentTick(Math.max(0, Math.min(totalTicks, tick)));
    },
    [totalTicks],
  );

  return { currentTick, isPlaying, speed, play, pause, reset, seek, setSpeed };
}