import { ArrowBigLeft, ArrowBigRight, type LucideIcon } from 'lucide-react';
import { displaySpeed, otherSpeedUnit, SPEED_UNIT_LABELS, type SpeedUnit } from './speed.ts';
import styles from './TelemetryOverlay.module.css';

interface SpeedometerProps {
  /** Metres per second. */
  speed: number;
  unit: SpeedUnit;
  onUnitChange(unit: SpeedUnit): void;
  blinkerLeft: boolean;
  blinkerRight: boolean;
}

export function Speedometer({
  speed,
  unit,
  onUnitChange,
  blinkerLeft,
  blinkerRight,
}: SpeedometerProps) {
  const value = displaySpeed(speed, unit);
  const label = SPEED_UNIT_LABELS[unit];
  const otherUnit = otherSpeedUnit(unit);
  const switchLabel = `Switch to ${SPEED_UNIT_LABELS[otherUnit]}`;

  return (
    <div className={styles.speedometer}>
      <Blinker icon={ArrowBigLeft} label="Left blinker" on={blinkerLeft} />
      <button
        type="button"
        className={styles.speed}
        title={switchLabel}
        aria-label={`${value} ${label}. ${switchLabel}`}
        onClick={() => onUnitChange(otherUnit)}
      >
        <span className={styles.speedValue}>{value}</span>
        <span className={styles.speedUnit}>{label}</span>
      </button>
      <Blinker icon={ArrowBigRight} label="Right blinker" on={blinkerRight} />
    </div>
  );
}

function Blinker({ icon: Icon, label, on }: { icon: LucideIcon; label: string; on: boolean }) {
  return (
    <span
      className={styles.blinker}
      role="img"
      aria-label={`${label} ${on ? 'on' : 'off'}`}
      data-on={on}
    >
      <Icon aria-hidden fill="currentColor" />
    </span>
  );
}
