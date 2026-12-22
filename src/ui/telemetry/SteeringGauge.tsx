import styles from './TelemetryOverlay.module.css';

/** `angle` is in degrees, positive to the right. */
export function SteeringGauge({ angle }: { angle: number }) {
  const degrees = `${Math.round(angle)}°`;

  return (
    <div className={styles.gauge} role="img" aria-label={`Steering wheel at ${degrees}`}>
      <svg
        className={styles.dial}
        viewBox="0 0 40 40"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        style={{ transform: `rotate(${angle}deg)` }}
      >
        <circle cx="20" cy="20" r="17" />
        <path d="M3.5 18H36.5M20 20V37" />
        <circle cx="20" cy="20" r="4" fill="currentColor" />
        {/* Marks the top of the wheel, so that a turn of more than half a circle stays readable. */}
        <path className={styles.wheelTop} d="M16 3.5A17 17 0 0 1 24 3.5" />
      </svg>
      <span className={`${styles.reading} ${styles.steeringReading}`}>{degrees}</span>
    </div>
  );
}
