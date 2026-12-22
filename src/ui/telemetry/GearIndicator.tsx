import type { Gear } from '../../domain/telemetry.ts';
import styles from './TelemetryOverlay.module.css';

const GEARS: readonly Gear[] = ['P', 'R', 'N', 'D'];

export function GearIndicator({ gear }: { gear: Gear }) {
  return (
    <div className={styles.gears} role="img" aria-label={`Gear ${gear}`}>
      {GEARS.map((option) => (
        <span key={option} data-active={option === gear}>
          {option}
        </span>
      ))}
    </div>
  );
}
