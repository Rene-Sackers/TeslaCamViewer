export type SpeedUnit = 'kmh' | 'mph';

const PER_METRE_PER_SECOND: Record<SpeedUnit, number> = { kmh: 3.6, mph: 2.236936 };

export const SPEED_UNIT_LABELS: Record<SpeedUnit, string> = { kmh: 'km/h', mph: 'mph' };

/** Speed as shown on a dashboard: whole units, without the minus sign of reversing. */
export function displaySpeed(metresPerSecond: number, unit: SpeedUnit): number {
  return Math.round(Math.abs(metresPerSecond) * PER_METRE_PER_SECOND[unit]);
}

export function otherSpeedUnit(unit: SpeedUnit): SpeedUnit {
  return unit === 'kmh' ? 'mph' : 'kmh';
}
