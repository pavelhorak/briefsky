import { writable, get } from 'svelte/store';

import { connection, entities, fetchStatistics, callService } from './HomeAssistant';
import { loadConfiguration } from './Configuration';

/**
 * Virtual battery (utility net-metering account) tracking.
 *
 * The distributor keeps a running balance: balance = previous balance + grid export - grid import,
 * settled per calendar month. We reproduce it from the inverter's cumulative grid meters via HA
 * long-term statistics (monthly change), seeded with the balance from the latest utility statement.
 * Validated against the June 2026 statement: inverter meters read ~1-2% above the distribution
 * meter, leaving the computed balance within ~0.5% after a full month.
 *
 * The seed (statement date + balance) lives in two Home Assistant helpers so every device shares
 * it. The per-device config values are only a fallback for when the helpers don't exist yet.
 */

export const VB_SEED_BALANCE_ENTITY = 'input_number.briefsky_vb_seed_balance';
export const VB_SEED_DATE_ENTITY = 'input_datetime.briefsky_vb_seed_date';

export interface VirtualBatterySeed {
  date: string;
  balance: number;
  /** 'server' = read from the HA helpers, 'device' = local config fallback */
  source: 'server' | 'device';
}

/** Seed from the HA helpers when both hold usable values, otherwise from this device's config */
export function resolveSeed(): VirtualBatterySeed {
  const all = get(entities);
  const balance = parseFloat(all[VB_SEED_BALANCE_ENTITY]?.state ?? '');
  const date = all[VB_SEED_DATE_ENTITY]?.state ?? '';
  if (Number.isFinite(balance) && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { date, balance, source: 'server' };
  }
  const config = loadConfiguration();
  return { date: config.vbSeedDate, balance: config.vbSeedBalance, source: 'device' };
}

/**
 * Write the seed to the HA helpers, creating them first if they don't exist.
 * Creating helpers needs an admin user's token; setting values does not.
 */
export async function saveSeedToServer(date: string, balance: number): Promise<void> {
  const conn = get(connection);
  if (!conn) throw new Error('Home Assistant is not connected');
  const all = get(entities);

  if (!all[VB_SEED_BALANCE_ENTITY]) {
    await conn.sendMessagePromise({
      type: 'input_number/create',
      name: 'Briefsky VB Seed Balance',
      min: -100000,
      max: 100000,
      step: 0.001,
      mode: 'box',
      unit_of_measurement: 'kWh',
      icon: 'mdi:battery-plus-variant',
    });
  }
  if (!all[VB_SEED_DATE_ENTITY]) {
    await conn.sendMessagePromise({
      type: 'input_datetime/create',
      name: 'Briefsky VB Seed Date',
      has_date: true,
      has_time: false,
      icon: 'mdi:calendar-check',
    });
  }

  await callService('input_number', 'set_value', { entity_id: VB_SEED_BALANCE_ENTITY, value: balance });
  await callService('input_datetime', 'set_datetime', { entity_id: VB_SEED_DATE_ENTITY, date });
}

export interface VirtualBatteryState {
  /** Statement date the balance is counted from (YYYY-MM-DD) */
  seedDate: string | null;
  /** Current balance in kWh (seed balance + export - import since seed date) */
  balance: number | null;
  /** kWh sent to the grid this calendar month */
  monthExport: number | null;
  /** kWh drawn from the grid this calendar month */
  monthImport: number | null;
  /** monthExport - monthImport; resets each calendar month */
  monthNet: number | null;
  updatedAt: Date | null;
}

const EMPTY: VirtualBatteryState = { seedDate: null, balance: null, monthExport: null, monthImport: null, monthNet: null, updatedAt: null };

export const virtualBattery = writable<VirtualBatteryState>(EMPTY);

/** Parse 'YYYY-MM-DD' as local midnight (Date.parse would give UTC midnight) */
function parseLocalDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

let refreshing = false;
let rerun = false;

export async function refreshVirtualBattery(): Promise<void> {
  if (!get(connection)) return;
  if (refreshing) {
    rerun = true; // inputs changed mid-flight (e.g. seed helpers arrived) — recompute once done
    return;
  }
  refreshing = true;
  try {
    const config = loadConfiguration();
    const seed = resolveSeed();
    const importId = config.entityIds.totalGridImport;
    const exportId = config.entityIds.totalGridExport;
    const seedStart = parseLocalDate(seed.date);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const queryStart = seedStart < monthStart ? seedStart : monthStart;

    // Daily rows so a seed date in the middle of a month is counted correctly (monthly rows start on the 1st)
    const stats = await fetchStatistics([importId, exportId], queryStart, now, 'day');
    if (!stats[importId]?.length && !stats[exportId]?.length) {
      virtualBattery.set(EMPTY);
      return;
    }

    const tally = (entityId: string) => {
      let sinceSeed = 0;
      let thisMonth = 0;
      const rows = stats[entityId] ?? [];
      for (const row of rows) {
        const change = row.change ?? 0;
        const rowStart = new Date(row.start);
        if (rowStart >= seedStart) sinceSeed += change;
        if (rowStart >= monthStart) thisMonth += change;
      }
      // Long-term statistics are compiled hourly; top up with the live cumulative meter reading
      const lastState = rows.length ? rows[rows.length - 1].state : undefined;
      const live = parseFloat(get(entities)[entityId]?.state ?? '');
      const topUp = lastState !== null && lastState !== undefined && Number.isFinite(live) && live > lastState ? live - lastState : 0;
      return { sinceSeed: sinceSeed + topUp, thisMonth: thisMonth + topUp };
    };

    const imported = tally(importId);
    const exported = tally(exportId);

    virtualBattery.set({
      seedDate: seed.date,
      balance: seed.balance + exported.sinceSeed - imported.sinceSeed,
      monthExport: exported.thisMonth,
      monthImport: imported.thisMonth,
      monthNet: exported.thisMonth - imported.thisMonth,
      updatedAt: now,
    });
  } catch (err) {
    console.error('Virtual battery refresh failed', err);
  } finally {
    refreshing = false;
    if (rerun) {
      rerun = false;
      void refreshVirtualBattery();
    }
  }
}

/* Refresh whenever HA (re)connects, then every 5 minutes while the app is open */
connection.subscribe((conn) => {
  if (conn) void refreshVirtualBattery();
});

/* Recompute as soon as the seed changes on the server (edited on another device or in HA) */
let lastSeedKey = '';
entities.subscribe((all) => {
  const key = `${all[VB_SEED_DATE_ENTITY]?.state ?? ''}|${all[VB_SEED_BALANCE_ENTITY]?.state ?? ''}`;
  if (key === lastSeedKey) return;
  const first = lastSeedKey === '';
  lastSeedKey = key;
  if (!first) void refreshVirtualBattery();
});
if (typeof window !== 'undefined') {
  setInterval(() => void refreshVirtualBattery(), 5 * 60 * 1000);
}
