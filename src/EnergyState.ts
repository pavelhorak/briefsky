import { derived } from 'svelte/store';
import { entities } from './HomeAssistant';
import { configuration } from './Configuration';

function isUnusable(state: string | undefined): boolean {
  return !state || state === '0' || state === 'unknown' || state === 'unavailable' || isNaN(parseFloat(state));
}

function num(state: string | undefined): number {
  const v = parseFloat(state ?? '');
  return Number.isFinite(v) ? v : 0;
}

export const isBackupMode = derived([entities, configuration], ([$entities, $configuration]) => {
  return isUnusable($entities[$configuration.entityIds.loadPower]?.state);
});

/**
 * True when the inverter's own sensors are reporting nothing at all — i.e. the Solarman
 * logger is unreachable, not merely idle. Distinguished from a genuine zero: `num()`
 * coerces `unavailable` to 0, which renders as a plausible "0 W" and hides an outage.
 * Note `isUnusable` treats '0' as unusable, so we check the raw HA state here instead.
 */
export const isInverterOffline = derived([entities, configuration], ([$entities, $configuration]) => {
  const probes = [$configuration.entityIds.pvPower, $configuration.entityIds.solarPower, $configuration.entityIds.gridPower];
  return probes.every((id) => {
    const s = $entities[id]?.state;
    return !s || s === 'unknown' || s === 'unavailable';
  });
});

export const consumptionEntityId = derived([isBackupMode, configuration], ([$backup, $configuration]) =>
  $backup ? $configuration.entityIds.backupMeter : $configuration.entityIds.loadPower,
);

export const gridEntityId = derived([isBackupMode, configuration], ([$backup, $configuration]) =>
  $backup ? $configuration.entityIds.backupMeter : $configuration.entityIds.gridPower,
);

export const solarWatts = derived([entities, configuration], ([$entities, $configuration]) => num($entities[$configuration.entityIds.solarPower]?.state));

export const consumptionWatts = derived([entities, consumptionEntityId], ([$entities, $id]) => num($entities[$id]?.state));

export const gridWatts = derived([entities, gridEntityId], ([$entities, $id]) => num($entities[$id]?.state));

export const gridIcon = derived([isBackupMode, gridWatts], ([$backup, $grid]) => {
  if ($backup) return 'mdi:power-from-grid';
  return $grid > 0 ? 'mdi:power-from-grid' : 'mdi:power-to-grid';
});

/* PV (DC, direct from panels) — preferred for "solar production" in the flow diagram */
export const pvWatts = derived([entities, configuration], ([$entities, $configuration]) => num($entities[$configuration.entityIds.pvPower]?.state));

/* Battery */
export const batterySoc = derived([entities, configuration], ([$entities, $configuration]) => num($entities[$configuration.entityIds.batterySoc]?.state));

/* Battery power magnitude (W). Charging or discharging — sign convention varies, so we
   rely on batteryState for direction and use absolute value for magnitude. */
export const batteryWatts = derived([entities, configuration], ([$entities, $configuration]) =>
  Math.abs(num($entities[$configuration.entityIds.batteryPower]?.state)),
);

export const batteryState = derived([entities, configuration], ([$entities, $configuration]) => {
  const s = ($entities[$configuration.entityIds.batteryState]?.state || '').toLowerCase();
  if (s.startsWith('charg')) return 'charging' as const;
  if (s.startsWith('disch')) return 'discharging' as const;
  return 'idle' as const;
});

/* Battery switched off (e.g. stored for winter, Deye set to "No Batt"). The inverter keeps
   replaying the last SOC/temperature, so detect it from the terminal voltage instead: a 48 V
   LFP pack never sits below ~44 V, a disconnected input reads ~12 V. Unknown voltage → assume connected. */
const BATTERY_PRESENT_MIN_V = 40;
export const isBatteryDisconnected = derived([entities, configuration], ([$entities, $configuration]) => {
  const v = parseFloat($entities[$configuration.entityIds.batteryVoltage]?.state ?? '');
  return Number.isFinite(v) && v < BATTERY_PRESENT_MIN_V;
});

export const isBatteryCharging = derived(batteryState, ($s) => $s === 'charging');
export const isBatteryDischarging = derived(batteryState, ($s) => $s === 'discharging');

/* Grid direction: positive watts → importing FROM grid (per existing gridIcon logic). */
export const isGridImporting = derived(gridWatts, ($g) => $g > 0);
