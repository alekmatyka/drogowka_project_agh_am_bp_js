import {
  getPhaseDirections,
  MAX_LIGHT_CYCLE,
  type LightDirections,
  type LightGroupDraft,
  type LightPhaseDraft,
} from './trafficLights';

export const SATURATION_FLOW = 0.35;
export const LOST_TIME_PER_PHASE = 2;
export const MIN_GREEN = 5;
const MAX_LOAD = 0.9;

export type LightArrivals = Map<string, Map<number, number>>;

export interface ArrivalWindow {
  start: number;
  at: number;
  arrivals: LightArrivals;
}

export interface WebsterPlan {
  durations: number[];
  cycle: number;
  load: number;
  saturated: boolean;
}

export function parseLightArrivals(raw: unknown): LightArrivals {
  const result: LightArrivals = new Map();
  if (!Array.isArray(raw)) return result;
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { id, arrivals } = item as { id?: unknown; arrivals?: unknown };
    if (typeof id !== 'string' || !arrivals || typeof arrivals !== 'object') continue;
    const byDirection = new Map<number, number>();
    for (const [dirId, count] of Object.entries(arrivals)) {
      if (Number.isFinite(Number(count))) byDirection.set(Number(dirId), Number(count));
    }
    result.set(id, byDirection);
  }
  return result;
}

export function getDefaultPhases(light: LightDirections): { pass: number[]; to: number[] }[] {
  const incoming = light.directions.filter(direction => direction.incoming).map(direction => direction.id);
  if (light.kind === 'single') return [{ pass: incoming, to: [] }, { pass: [], to: [] }];
  return incoming.map(id => ({ pass: [id], to: [] }));
}

export function getPhaseFlow(
  lightId: string,
  light: LightDirections,
  phase: { pass: number[]; to: number[] },
  arrivals: LightArrivals,
  ticks: number,
): number {
  const counts = arrivals.get(lightId);
  if (!counts) return 0;
  const { pass } = getPhaseDirections(phase, light.directions);
  const green = light.kind === 'single' && pass.length > 0
    ? light.directions.filter(direction => direction.incoming).map(direction => direction.id)
    : pass;
  return Math.max(0, ...green.map(id => (counts.get(id) ?? 0) / ticks));
}

export function computeWebsterPlan(phaseFlows: number[]): WebsterPlan {
  const phaseCount = phaseFlows.length;
  const lostTime = phaseCount * LOST_TIME_PER_PHASE;
  const ratios = phaseFlows.map(flow => flow / SATURATION_FLOW);
  const load = ratios.reduce((sum, ratio) => sum + ratio, 0);
  const saturated = load >= MAX_LOAD;
  const webster = saturated ? MAX_LIGHT_CYCLE : Math.min(MAX_LIGHT_CYCLE, (1.5 * lostTime + 5) / (1 - load));
  const effectiveGreen = webster - lostTime;
  const minGreens = phaseFlows.map((flow): number => (flow > 0 ? MIN_GREEN : 0));
  const greens = ratios.map((ratio, index) => Math.max(minGreens[index], load > 0 ? effectiveGreen * ratio / load : effectiveGreen / phaseCount));

  const aboveMin = greens.reduce((sum, green, index) => sum + green - minGreens[index], 0);
  const room = Math.max(0, MAX_LIGHT_CYCLE - lostTime - minGreens.reduce((sum, green) => sum + green, 0));
  const scale = aboveMin > room ? room / aboveMin : 1;
  const durations = greens.map((green, index) => minGreens[index] + Math.floor((green - minGreens[index]) * scale) + LOST_TIME_PER_PHASE);

  return { durations, cycle: durations.reduce((sum, duration) => sum + duration, 0), load, saturated };
}

export function planLightPhases(
  lightId: string,
  light: LightDirections,
  phases: LightPhaseDraft[],
  arrivals: LightArrivals,
  ticks: number,
): WebsterPlan {
  const moves = phases.length > 0 ? phases : getDefaultPhases(light);
  return computeWebsterPlan(moves.map(phase => getPhaseFlow(lightId, light, phase, arrivals, ticks)));
}

export function planGroupPhases(
  group: LightGroupDraft,
  lightDirections: Map<string, LightDirections>,
  arrivals: LightArrivals,
  ticks: number,
): WebsterPlan {
  return computeWebsterPlan(group.phases.map(phase => Math.max(0, ...group.lightIds.map(lightId => getPhaseFlow(
    lightId,
    lightDirections.get(lightId)!,
    phase.lights[lightId] ?? { pass: [], to: [] },
    arrivals,
    ticks,
  )))));
}

export function unrollPhases<T extends { duration: string }>(windows: { start: number; phases: T[] }[], ticks: number): T[] {
  const result: T[] = [];
  let time = 0;
  windows.forEach((window, index) => {
    const end = windows[index + 1]?.start ?? ticks;
    const cycle = window.phases.reduce((sum, phase) => sum + Number(phase.duration) + 1, 0);
    while (cycle > 0 && time < end) {
      result.push(...window.phases);
      time += cycle;
    }
  });
  return result;
}
