export type Gear = 'P' | 'D' | 'R' | 'N';
export type AutopilotState = 'off' | 'self-driving' | 'autosteer' | 'cruise';

/** Driving data stored with a single video frame. */
export interface TelemetrySample {
  /** Seconds since the start of the video file. */
  time: number;
  gear: Gear;
  /** Metres per second, negative while reversing. */
  speed: number;
  /** Accelerator pedal position, 0 to 100. */
  accelerator: number;
  brake: boolean;
  /** Steering wheel angle in degrees, positive to the right. */
  steeringAngle: number;
  blinkerLeft: boolean;
  blinkerRight: boolean;
  autopilot: AutopilotState;
  latitude: number;
  longitude: number;
  /** Degrees clockwise from north. */
  heading: number;
  /** Acceleration in g, positive when speeding up. */
  longitudinalG: number;
  /** Acceleration in g, positive when turning right. */
  lateralG: number;
}

/** Beyond this distance from the nearest frame with data, the data is considered missing. */
const MAX_SAMPLE_AGE = 0.5;

/** Latest sample at or before `time`, in a list ordered by time. */
export function sampleAt(
  samples: readonly TelemetrySample[],
  time: number,
): TelemetrySample | undefined {
  let low = 0;
  let high = samples.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (samples[middle]!.time <= time) low = middle + 1;
    else high = middle;
  }
  const sample = samples[low - 1];
  return sample && time - sample.time <= MAX_SAMPLE_AGE ? sample : undefined;
}
