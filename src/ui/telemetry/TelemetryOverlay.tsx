import type { TelemetrySample } from '../../domain/telemetry.ts';
import { AutopilotBadge } from './AutopilotBadge.tsx';
import { GearIndicator } from './GearIndicator.tsx';
import { GForceGauge } from './GForceGauge.tsx';
import { PedalGauge } from './PedalGauge.tsx';
import type { SpeedUnit } from './speed.ts';
import { Speedometer } from './Speedometer.tsx';
import { SteeringGauge } from './SteeringGauge.tsx';
import styles from './TelemetryOverlay.module.css';

interface TelemetryOverlayProps {
  /** Driving data at the current moment, or undefined when the footage has none here. */
  sample: TelemetrySample | undefined;
  unit: SpeedUnit;
  onUnitChange(unit: SpeedUnit): void;
}

export function TelemetryOverlay({ sample, unit, onUnitChange }: TelemetryOverlayProps) {
  if (!sample) return null;

  return (
    <div className={styles.container} role="group" aria-label="Driving data">
      <div className={styles.panel}>
        <GearIndicator gear={sample.gear} />
        <SteeringGauge angle={sample.steeringAngle} />
        <Speedometer
          speed={sample.speed}
          unit={unit}
          onUnitChange={onUnitChange}
          blinkerLeft={sample.blinkerLeft}
          blinkerRight={sample.blinkerRight}
        />
        <PedalGauge brake={sample.brake} accelerator={sample.accelerator} />
        <GForceGauge longitudinalG={sample.longitudinalG} lateralG={sample.lateralG} />
        <AutopilotBadge state={sample.autopilot} />
      </div>
    </div>
  );
}
