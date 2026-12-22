import styles from './TelemetryOverlay.module.css';

/** Radius of the 1 g ring, which is also the edge of the plot. */
const RADIUS = 17;

interface GForceGaugeProps {
  /** Positive when speeding up. */
  longitudinalG: number;
  /** Positive when turning right. */
  lateralG: number;
}

/** Shows the force the occupants feel, which is opposite to the acceleration of the car. */
export function GForceGauge({ longitudinalG, lateralG }: GForceGaugeProps) {
  const total = Math.hypot(longitudinalG, lateralG);
  const scale = RADIUS / Math.max(total, 1);
  const reading = `${total.toFixed(2)} g`;

  return (
    <div className={styles.gauge} role="img" aria-label={`G-force ${reading}`}>
      <svg className={styles.dial} viewBox="-20 -20 40 40" fill="none">
        <g className={styles.rings}>
          <path d="M-17 0H17M0 -17V17" />
          <circle r={RADIUS / 2} />
          <circle r={RADIUS} />
        </g>
        <circle
          className={styles.gDot}
          r="3.5"
          transform={`translate(${-lateralG * scale} ${longitudinalG * scale})`}
        />
      </svg>
      <span className={`${styles.reading} ${styles.gReading}`}>{reading}</span>
    </div>
  );
}
