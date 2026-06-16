import { useCallback, useEffect, useRef, useState } from 'react';

export interface UsePlaybackOptions {
  totalTicks: number;
  tickDurationMs: number;
}

export interface PlaybackApi {
  currentTick: number;
  tickProgress: number;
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
  const [tickProgress, setTickProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const lastTsRef = useRef(0);
  const carryMsRef = useRef(0);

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
      carryMsRef.current += deltaMs;

      const effectiveTickMs = tickDurationMs / Math.max(speed * 2, 0.0001);
      const ticksToAdvance = Math.floor(carryMsRef.current / effectiveTickMs);
      carryMsRef.current -= ticksToAdvance * effectiveTickMs;

      if (ticksToAdvance > 0) {
        setCurrentTick(prev => Math.min(totalTicks, prev + ticksToAdvance));
      }

      // Calculate smooth fractional progress within current tick (0..1)
      const progress = carryMsRef.current / effectiveTickMs;
      setTickProgress(progress);

      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speed, totalTicks, tickDurationMs]);

  const play = useCallback(() => {
    setCurrentTick(prev => {
      if (prev >= totalTicks) {
        carryMsRef.current = 0;
        setTickProgress(0);
        return 0;
      }
      return prev;
    });
    setIsPlaying(true);
  }, [totalTicks]);

  const pause = useCallback(() => setIsPlaying(false), []);

  const reset = useCallback(() => {
    setIsPlaying(false);
    setCurrentTick(0);
    setTickProgress(0);
    carryMsRef.current = 0;
  }, []);

  const seek = useCallback(
    (tick: number) => {
      setCurrentTick(Math.max(0, Math.min(totalTicks, Math.round(tick))));
      setTickProgress(0);
      carryMsRef.current = 0;
    },
    [totalTicks],
  );

  return { currentTick, tickProgress, isPlaying, speed, play, pause, reset, seek, setSpeed };
}