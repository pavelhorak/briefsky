<script lang="ts">
  import type { Weather } from '../providers/Provider';
  import WeatherSummaryTile from './WeatherSummaryTile.svelte';
  import { entities, lastKnown, retained, isUsableState, callService, teslaSleep, haStatus } from '../HomeAssistant';
  import { configuration, loadConfiguration, storeConfiguration } from '../Configuration';
  import Icon from '@iconify/svelte';
  import SwitchPill from './primitives/SwitchPill.svelte';
  import EnergyFlowDiagram from './EnergyFlowDiagram.svelte';
  import { formatPercentage, formatTemperature } from '../Formatting';
  import { virtualBattery } from '../VirtualBattery';
  import { isInverterOffline } from '../EnergyState';
  import { onMount, onDestroy } from 'svelte';

  export let weather: Weather | undefined;
  export let weatherError: string | undefined = undefined;

  /* Clock - updates every second */
  let now = new Date();
  let clockInterval: number;
  onMount(() => { clockInterval = setInterval(() => { now = new Date(); }, 1000); });
  onDestroy(() => { clearInterval(clockInterval); });
  $: dayOfMonth = now.getDate();
  $: weekDay = now.toLocaleDateString('en-US', { weekday: 'long' });
  $: monthName = now.toLocaleDateString('en-US', { month: 'long' });
  $: timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  export let onWeatherClick: () => void;
  export let onSettingsClick: () => void;
  export let onTeslaClick: () => void;
  export let onSolarClick: () => void;
  export let onClimateClick: () => void;
  export let onCameraClick: () => void;
  export let onCallDadClick: () => void;
  export let onCallMomClick: () => void;

  $: ids = $configuration.entityIds;

  const toggleEntity = async (entity_id: string) => {
    const domain = entity_id.split('.')[0];
    await callService(domain, 'toggle', { entity_id });
  };

  /* Climate entities report a HVAC mode ('off' | 'heat_cool' | ...), not on/off, so
     `climate.toggle` is unreliable here — pick the explicit service instead. Deliberately
     reads the LIVE state, not the retained one: a stale "on" on a control would invite a
     press that turns climate off when it was already off. Unknown (asleep) counts as off,
     so the press sends turn_on, which also wakes the car. */
  const climateIsOn = (state: string | undefined) => !!state && state !== 'off' && isUsableState(state);

  /* While asleep the climate entity is frozen at its pre-sleep mode (often `heat_cool` from
     preconditioning), so it must read as off — the car is not conditioning anything. */
  const teslaClimateIsOn = (state: string | undefined) => !teslaAsleep && climateIsOn(state);

  const toggleTeslaClimate = async () => {
    const on = teslaClimateIsOn($entities[ids.teslaClimate]?.state);
    await callService('climate', on ? 'turn_off' : 'turn_on', { entity_id: ids.teslaClimate });
  };

  /* DHW boost is a momentary action (comfort setpoint for 30 min), not a toggle — the
     boiler owns the timer. So the button always presses, and the lit state instead
     reflects whether the tank is actually heating right now (see the strip's isOn). */
  const boostHotWater = async () => {
    await callService('button', 'press', { entity_id: ids.dhwBoost });
  };

  /* Tesla state is read through `retained` so a sleeping car keeps showing its last
     known charge/cabin readings instead of blanking to '--'. See HomeAssistant.ts. */
  $: teslaState = (id: string) => retained($entities, $lastKnown, id).state;
  $: teslaSleepInfo = teslaSleep($entities, $lastKnown, ids.teslaOnline, ids.teslaBattery);
  $: teslaAsleep = teslaSleepInfo.asleep;
  /* "as of HH:mm" for readings that froze when the car fell asleep. */
  $: teslaAsOf = teslaAsleep && teslaSleepInfo.since
    ? new Date(teslaSleepInfo.since).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
    : '';

  $: cablePlugged = teslaState(ids.teslaChargingCable) === 'on';
  $: isCharging = teslaState(ids.teslaCharging).toLowerCase() === 'charging';
  $: chargeIcon = !cablePlugged
    ? 'mdi:power-plug-off'
    : isCharging
      ? 'mdi:battery-charging'
      : 'mdi:power-plug';
  $: chargeTooltip = !cablePlugged
    ? 'Cable Unplugged'
    : isCharging
      ? 'Charging'
      : 'Plugged In — Not Charging';


  /* Stale-but-looks-live is the worst failure for a wall panel: when the HA link is down,
     say so and dim everything that came from it. */
  $: haOffline = $haStatus === 'offline';

  /* Climate tile: what the room IS, then what it is heading for. */
  $: hvac = $entities[ids.hvacClimate];
  $: roomTemp = parseFloat(hvac?.attributes?.current_temperature ?? 'x');
  $: targetTemp = parseFloat(hvac?.attributes?.temperature ?? $entities[ids.scheduleSetpoint]?.state ?? 'x');
  $: heatingActive = $entities[ids.hvacActive]?.state === 'on';
  /* Water pressure barely moves — only surface it when it needs attention. */
  $: pressure = parseFloat($entities[ids.waterPressure]?.state ?? 'x');
  $: pressureUnit = $entities[ids.waterPressure]?.attributes?.unit_of_measurement || 'bar';
  $: pressureWarn = Number.isFinite(pressure) && (pressure < 1.0 || pressure > 2.5);

  const cycleTheme = () => {
    const nextTheme = ($configuration.theme + 1) % 3;
    storeConfiguration({ ...loadConfiguration(), theme: nextTheme });
  };

  /* `hold`: press-and-hold for anything that physically moves. `watch` is the raw entity
     state — the pill spins until it changes. */
  $: switches = [
    { entity: ids.garageDoor, label: 'Garage door', onIcon: 'mdi:garage-open-variant', offIcon: 'mdi:garage-variant', hold: true,
      action: () => toggleEntity(ids.garageDoor) },
    { entity: ids.gateOpen, label: 'Gate', onIcon: 'mdi:gate-open', offIcon: 'mdi:gate', hold: true,
      action: () => toggleEntity($entities[ids.gateOpen]?.state === 'on' ? ids.gateClose : ids.gateOpen) },
    { entity: ids.garageLight, label: 'Garage light', onIcon: 'mdi:lightbulb-on', offIcon: 'mdi:lightbulb-outline',
      action: () => toggleEntity(ids.garageLight) },
    { entity: ids.outdoorLight, label: 'Outdoor light', onIcon: 'mdi:outdoor-lamp', offIcon: 'mdi:outdoor-lamp',
      action: () => toggleEntity(ids.outdoorLight) },
    { entity: ids.fireplaceSwitch, label: 'Fireplace', onIcon: 'mdi:fireplace', offIcon: 'mdi:fireplace-off',
      action: () => toggleEntity(ids.fireplaceSwitch) },
    { entity: ids.dhwStatus, label: 'Hot water', onIcon: 'mdi:water-boiler', offIcon: 'mdi:water-boiler',
      isOn: (st: string | undefined) => st === 'ProducingHeat', action: () => boostHotWater() },
    { entity: ids.teslaClimate, label: 'Car climate', onIcon: 'mdi:air-conditioner', offIcon: 'mdi:air-conditioner',
      isOn: (st: string | undefined) => teslaClimateIsOn(st), action: () => toggleTeslaClimate() },
  ] as { entity: string; label: string; onIcon: string; offIcon: string; hold?: boolean; isOn?: (st: string | undefined) => boolean; action: () => void | Promise<void> }[];

  const CARD = 'bg-white dark:bg-gray-900 rounded-3xl cursor-pointer active:scale-[0.99] transition flex flex-col';
  const LABEL = 'text-xs kiosk:text-sm opacity-50 uppercase tracking-widest mb-1';
  const VALUE = 'text-6xl kiosk:text-7xl font-normal leading-none whitespace-nowrap';
  const UNIT = 'text-3xl kiosk:text-4xl opacity-50 ml-1';
</script>

<!-- One set of cards, two arrangements:
     kiosk   — fixed 16x10 grid filling the screen (wall tablet, desktop). Root font size is
               fluid there (app.postcss), so the whole layout scales with the viewport.
     stacked — single scrolling column (phones, portrait tablets), switches first. -->
<div class="w-full min-h-app kiosk:h-app kiosk:overflow-hidden bg-gray-100 dark:bg-black text-gray-900 dark:text-gray-50 safe-area-pad">
  <div class="grid grid-cols-1 gap-3 p-3 w-full max-w-4xl mx-auto kiosk:max-w-none kiosk:h-full kiosk:grid-cols-16 kiosk:grid-rows-10">

    <!-- Header: clock + date, link status, call / camera / settings / theme -->
    <div class="kiosk:col-span-full kiosk:row-start-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-2 kiosk:px-4">
      <div class="flex items-baseline flex-wrap gap-x-5 gap-y-1 whitespace-nowrap">
        <span class="text-5xl font-medium tracking-tight tabular-nums">{timeStr}</span>
        <span class="text-2xl font-light opacity-70">{weekDay}, {dayOfMonth} {monthName}</span>
        {#if haOffline}
          <span class="self-center flex items-center gap-1.5 text-sm font-medium px-3 py-1 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100" role="status">
            <Icon icon="mdi:lan-disconnect" class="text-base" />Home Assistant offline
          </span>
        {/if}
      </div>

      <div class="ml-auto flex items-center gap-2 bg-white dark:bg-gray-900 rounded-2xl px-2 py-1 shadow-sm">
        <!-- Mom / Dad call buttons — color-coded round avatars so a 6-year-old can recognize them at a glance -->
        <button onclick={onCallMomClick} aria-label="Call {$configuration.momName}"
          class="w-12 h-12 rounded-full bg-pink-500 flex items-center justify-center text-white active:scale-95 transition shadow-sm">
          <span class="text-xl font-medium">{($configuration.momName || 'M').charAt(0).toUpperCase()}</span>
        </button>
        <button onclick={onCallDadClick} aria-label="Call {$configuration.dadName}"
          class="w-12 h-12 rounded-full bg-sky-500 flex items-center justify-center text-white active:scale-95 transition shadow-sm">
          <span class="text-xl font-medium">{($configuration.dadName || 'D').charAt(0).toUpperCase()}</span>
        </button>
        <div class="w-px h-8 bg-gray-200 dark:bg-gray-700 mx-1"></div>
        <button onclick={onCameraClick} aria-label="Camera"
          class="w-12 h-12 flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition">
          <Icon icon="mdi:cctv" class="text-3xl" />
        </button>
        <button onclick={onSettingsClick} aria-label="Settings"
          class="w-12 h-12 flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition">
          <Icon icon="radix-icons:gear" class="text-3xl" />
        </button>
        <button aria-label="Theme" onclick={cycleTheme}
          class="w-12 h-12 flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition">
          <Icon icon={$configuration.theme === 0 ? 'radix-icons:sun' : $configuration.theme === 1 ? 'radix-icons:moon' : 'radix-icons:laptop'} class="text-3xl" />
        </button>
      </div>
    </div>

    <!-- Switches. Second in the DOM so they sit right under the header when stacked (the gate
         is what a phone is usually opened for); pinned to the bottom row in kiosk. -->
    <div class="kiosk:col-span-full kiosk:row-start-10 grid grid-cols-2 md:grid-cols-4 kiosk:grid-cols-7 gap-2 kiosk:gap-3 items-center transition-opacity" class:opacity-50={haOffline}>
      {#each switches as sw (sw.label)}
        {@const state = $entities[sw.entity]?.state}
        <SwitchPill label={sw.label} icon={sw.onIcon} offIcon={sw.offIcon} hold={sw.hold} watch={state}
          on={sw.isOn ? sw.isOn(state) : state === 'on'} action={sw.action} />
      {/each}
    </div>

    <!-- Weather -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div role="button" tabindex="0"
      class="{CARD} kiosk:col-start-1 kiosk:col-span-8 kiosk:row-start-2 kiosk:row-span-5 overflow-hidden"
      onclick={onWeatherClick}
      onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && onWeatherClick()}>
      <WeatherSummaryTile {weather} error={weatherError} />
    </div>

    <!-- Energy flow diagram — direction shown by animated dots, no need for separate arrows -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div role="button" tabindex="0"
      class="{CARD} kiosk:col-start-9 kiosk:col-span-8 kiosk:row-start-2 kiosk:row-span-5 p-6"
      onclick={onSolarClick}
      onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && onSolarClick()}>
      <div class="flex items-center justify-between mb-2">
        <div class="text-xs font-semibold opacity-50 tracking-[0.2em] flex items-center gap-2">
          ENERGY
          {#if $isInverterOffline && !haOffline}
            <span class="flex items-center gap-1 normal-case tracking-normal font-medium" title="Solarman logger unreachable">
              <Icon icon="mdi:lan-disconnect" class="text-sm" />inverter offline
            </span>
          {/if}
        </div>
        <div class="flex items-center gap-4">
          {#if $virtualBattery.balance !== null}
            <div class="flex items-center gap-2 whitespace-nowrap" title="Virtual battery balance">
              <Icon icon="mdi:battery-plus-variant" class="text-2xl opacity-60" />
              <span class="text-xl font-medium">{Math.round($virtualBattery.balance)}<span class="text-sm opacity-50 ml-1">kWh</span></span>
            </div>
          {/if}
          <Icon icon="mdi:lightning-bolt-outline" class="text-3xl opacity-60" />
        </div>
      </div>
      <div class="flex-1 flex items-center justify-center min-h-0 transition-opacity" class:opacity-40={haOffline || $isInverterOffline}>
        <EnergyFlowDiagram wide />
      </div>
    </div>

    <!-- Climate -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div role="button" tabindex="0"
      class="{CARD} kiosk:col-start-1 kiosk:col-span-8 kiosk:row-start-7 kiosk:row-span-3 p-6"
      onclick={onClimateClick}
      onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && onClimateClick()}>
      <div class="flex items-center justify-between mb-2">
        <div class="text-xs font-semibold opacity-50 tracking-[0.2em] flex items-center gap-2">
          CLIMATE
          {#if heatingActive}
            <span class="flex items-center gap-1 normal-case tracking-normal font-medium"><Icon icon="mdi:fire" class="text-sm" />heating</span>
          {/if}
        </div>
        <div class="flex items-center gap-3">
          {#if pressureWarn}
            <span class="flex items-center gap-1.5 text-sm font-medium px-3 py-1 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100" title="Heating circuit water pressure out of range">
              <Icon icon="mdi:gauge" class="text-base" />{pressure.toFixed(1)} {pressureUnit}
            </span>
          {/if}
          <Icon icon="mdi:home-thermometer-outline" class="text-3xl opacity-60" />
        </div>
      </div>
      <div class="flex-1 grid grid-cols-3 gap-4 kiosk:gap-6 content-center py-2 transition-opacity" class:opacity-40={haOffline}>
        <div>
          <div class={LABEL}>Room</div>
          <div class={VALUE}>{formatTemperature(roomTemp)}<span class={UNIT}>°C</span></div>
        </div>
        <div>
          <div class={LABEL}>Target</div>
          <div class={VALUE}>{formatTemperature(targetTemp)}<span class={UNIT}>°C</span></div>
        </div>
        <div>
          <div class={LABEL}>Hot water</div>
          <div class={VALUE}>{formatTemperature(parseFloat($entities[ids.dhwTemp]?.state ?? 'x'))}<span class={UNIT}>°C</span></div>
        </div>
      </div>
    </div>

    <!-- Tesla -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div role="button" tabindex="0"
      class="{CARD} kiosk:col-start-9 kiosk:col-span-8 kiosk:row-start-7 kiosk:row-span-3 p-6"
      onclick={onTeslaClick}
      onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && onTeslaClick()}>
      <div class="flex items-center justify-between mb-2">
        <div class="text-xs font-semibold opacity-50 tracking-[0.2em] flex items-center gap-2">
          TESLA
          {#if teslaAsleep}
            <span class="flex items-center gap-1 normal-case tracking-normal font-medium"><Icon icon="mdi:sleep" class="text-sm" />asleep{#if teslaAsOf}&nbsp;since {teslaAsOf}{/if}</span>
          {/if}
        </div>
        <Icon icon="simple-icons:tesla" class="text-3xl opacity-60" />
      </div>
      <div class="flex-1 grid grid-cols-3 gap-4 kiosk:gap-6 content-center py-2 transition-opacity" class:opacity-40={haOffline}>
        <div>
          <div class={LABEL}>Charge</div>
          <div class={VALUE}>{formatPercentage(parseFloat(teslaState(ids.teslaBattery) || 'x'))}<span class={UNIT}>%</span></div>
        </div>
        <div>
          <div class={LABEL}>Cabin</div>
          <div class={VALUE}>{formatTemperature(parseFloat(teslaState(ids.teslaInteriorTemp) || 'x'))}<span class={UNIT}>°C</span></div>
        </div>
        <div class="min-w-0">
          <div class={LABEL}>Status</div>
          <div class="flex items-center flex-wrap sm:flex-nowrap gap-x-2 leading-none" title={chargeTooltip}>
            <Icon icon={chargeIcon} class="text-6xl kiosk:text-7xl opacity-90 shrink-0" />
            <span class="text-base kiosk:text-xl opacity-70 whitespace-nowrap">{!cablePlugged ? 'Unplugged' : isCharging ? 'Charging' : 'Plugged'}</span>
          </div>
        </div>
      </div>
    </div>

  </div>
</div>
