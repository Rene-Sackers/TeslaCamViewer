import styles from './TelemetryOverlay.module.css';

interface PedalGaugeProps {
  brake: boolean;
  /** 0 to 100. */
  accelerator: number;
}

export function PedalGauge({ brake, accelerator }: PedalGaugeProps) {
  const pressed = Math.min(Math.max(accelerator, 0), 100);

  return (
    <div className={styles.pedals}>
      <span
        className={styles.brake}
        role="img"
        aria-label={brake ? 'Brake pressed' : 'Brake released'}
        data-on={brake}
      >
        Brake
      </span>
      <span
        className={styles.accelerator}
        role="meter"
        aria-label="Accelerator"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pressed)}
      >
        <span style={{ transform: `scaleX(${pressed / 100})` }} />
      </span>
    </div>
  );
}
