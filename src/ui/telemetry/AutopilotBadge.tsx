import { CircleGauge, LifeBuoy, Sparkles, type LucideIcon } from 'lucide-react';
import type { AutopilotState } from '../../domain/telemetry.ts';
import styles from './TelemetryOverlay.module.css';

const BADGES: Record<Exclude<AutopilotState, 'off'>, { label: string; icon: LucideIcon }> = {
  'self-driving': { label: 'Self-driving', icon: Sparkles },
  autosteer: { label: 'Autosteer', icon: LifeBuoy },
  cruise: { label: 'Cruise', icon: CircleGauge },
};

/** Keeps its space while Autopilot is off, so that the other gauges stay in place. */
export function AutopilotBadge({ state }: { state: AutopilotState }) {
  if (state === 'off') return <div className={styles.autopilot} />;

  const { label, icon: Icon } = BADGES[state];
  return (
    <div className={styles.autopilot}>
      <span className={styles.badge} role="img" aria-label={label} title={label}>
        <Icon aria-hidden size={14} />
        <span className={styles.badgeLabel}>{label}</span>
      </span>
    </div>
  );
}
