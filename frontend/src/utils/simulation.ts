import type { Car, LightState, TrafficLight } from '../types/simulation';

export interface InterpolatedPosition {
  lat: number;
  lng: number;
  heading: number;
  stopped: boolean;
  speed?: number;
}

function easeBySpeed(progress: number, speedAvg: number): number {
  const easeFactor = Math.max(0, 1 - speedAvg / 30);
  const easeProgress = easeOutCubic(progress);
  return easeProgress * easeFactor + progress * (1 - easeFactor);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function getCarPosition(car: Car, tick: number, tickProgress: number = 0): InterpolatedPosition | null {
  const { positions } = car;
  if (positions.length === 0) return null;

  const firstTick = positions[0][0];
  const lastTick = positions[positions.length - 1][0];
  if (tick < firstTick || tick > lastTick) return null;

  for (let i = 0; i < positions.length - 1; i++) {
    const a = positions[i];
    const b = positions[i + 1];
    const t1 = a[0];
    const t2 = b[0];
    if (tick >= t1 && tick < t2) {
      const lat1 = a[1];
      const lng1 = a[2];
      const heading = resolveHeading(positions, i);
      const lat2 = b[1];
      const lng2 = b[2];
      const speed1 = a.length > 3 ? (a[3] as number) : 0;
      const speed2 = b.length > 3 ? (b[3] as number) : 0;

      if (t2 === t1) {
        return { lat: lat1, lng: lng1, heading, stopped: true, speed: speed1 };
      }

      const linearProgress = (tick - t1 + tickProgress) / (t2 - t1);
      const stopped = lat1 === lat2 && lng1 === lng2;
      const avgSpeed = (speed1 + speed2) / 2;

      const easedProgress = stopped ? linearProgress : easeBySpeed(linearProgress, avgSpeed);

      return {
        lat: lat1 + (lat2 - lat1) * easedProgress,
        lng: lng1 + (lng2 - lng1) * easedProgress,
        heading,
        stopped,
        speed: avgSpeed,
      };
    }
  }

  const last = positions[positions.length - 1];
  const heading = resolveHeading(positions, positions.length - 2);
  return {
    lat: last[1],
    lng: last[2],
    heading,
    stopped: true,
    speed: last.length > 3 ? (last[3] as number) : 0,
  };
}

export function getLightState(light: TrafficLight, tick: number): LightState {
  const { schedule } = light;
  if (schedule.length === 0) return 'red';
  let current: LightState = schedule[0][1];
  for (const [fromTick, state] of schedule) {
    if (fromTick <= tick) current = state;
    else break;
  }
  return current;
}

function computeHeading(
  a: [number, number, number] | [number, number, number, number] | [number, number, number, number, number],
  b: [number, number, number] | [number, number, number, number] | [number, number, number, number, number],
): number {
  const dLat = b[1] - a[1];
  const dLng = b[2] - a[2];
  if (dLat === 0 && dLng === 0) return 0;
  const latAvg = (a[1] + b[1]) / 2;
  const lngScale = Math.cos((latAvg * Math.PI) / 180);
  const rad = Math.atan2(dLng * lngScale, dLat);
  return (rad * 180) / Math.PI;
}

function hasMovement(
  a: [number, number, number] | [number, number, number, number] | [number, number, number, number, number],
  b: [number, number, number] | [number, number, number, number] | [number, number, number, number, number],
): boolean {
  return a[1] !== b[1] || a[2] !== b[2];
}

function resolveHeading(
  positions: Array<[number, number, number] | [number, number, number, number] | [number, number, number, number, number]>,
  index: number,
): number {
  if (index < 0 || index >= positions.length - 1) return 0;
  const a = positions[index];
  const b = positions[index + 1];
  if (hasMovement(a, b)) return computeHeading(a, b);

  for (let i = index; i > 0; i--) {
    const prev = positions[i - 1];
    if (hasMovement(prev, a)) return computeHeading(prev, a);
  }
  return 0;
}

export function formatSimClock(
  startTime: string,
  currentTick: number,
  simSecondsPerTick: number,
): string {
  const parts = startTime.split(':').map(Number);
  const hh = parts[0] ?? 0;
  const mm = parts[1] ?? 0;
  const ss = parts[2] ?? 0;
  const startSec = hh * 3600 + mm * 60 + ss;
  const totalSec = Math.floor(startSec + currentTick * simSecondsPerTick);
  const h = Math.floor(totalSec / 3600) % 24;
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

export function formatCount(count: number, one: string, few: string, many: string): string {
  if (count === 1) return `1 ${one}`;
  const lastDigit = count % 10;
  const lastTwoDigits = count % 100;
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwoDigits < 10 || lastTwoDigits >= 20)) return `${count} ${few}`;
  return `${count} ${many}`;
}
