<script lang="ts">
  import Icon from '@iconify/svelte';
  import type { Weather } from '../providers/Provider';
  import ConditionsIcon from './primitives/ConditionsIcon.svelte';
  import { kphToMs } from './primitives/Wind.svelte';
  import { formatTemperature, formatWindSpeed } from '../Formatting';

  /* Dashboard weather card (no conditions text — the icon says it): read from across the room — how warm, how windy, will it rain.
     The hourly forecast and everything else lives in WeatherDetails. Living-room temperature
     is left out here: the Climate card already shows the room. */
  let { weather, error }: { weather: Weather | undefined; error?: string } = $props();

  const LABEL = 'text-xs kiosk:text-sm opacity-50 uppercase tracking-widest mb-1';
  const VALUE = 'text-4xl sm:text-5xl kiosk:text-6xl font-normal leading-none whitespace-nowrap';
  const UNIT = 'text-xl sm:text-2xl kiosk:text-3xl opacity-50 ml-1';
  /* Same value-dark / unit-grey-and-smaller treatment as the Climate card, at header size */
  const HEAD_UNIT = 'text-xs kiosk:text-base opacity-50 ml-0.5';

  let current = $derived(weather?.current);
  let today = $derived(weather?.daily[0]);
  let indoor = $derived(weather?.indoor_temperatures);
  let tempText = $derived(`${formatTemperature(current?.temperature)}°`);
</script>

<div class="w-full h-full p-6 flex flex-col">
  <div class="flex flex-wrap items-center justify-between gap-y-1 mb-2">
    <div class="text-xs font-semibold opacity-50 tracking-[0.2em] flex items-center gap-2">
      WEATHER
      {#if error && weather}
        <span class="flex items-center gap-1 normal-case tracking-normal font-medium" title={error}>
          <Icon icon="mdi:cloud-off-outline" class="text-sm" />not updating
        </span>
      {/if}
    </div>
    {#if current}
      <div class="flex flex-wrap justify-end items-baseline gap-x-4 min-w-0 ml-auto pl-4 text-base kiosk:text-2xl whitespace-nowrap">
        <span><span class="opacity-50 text-sm kiosk:text-lg">High</span> {formatTemperature(current.temperature_high)}<span class={HEAD_UNIT}>°C</span></span>
        <span><span class="opacity-50 text-sm kiosk:text-lg">Low</span> {formatTemperature(current.temperature_low)}<span class={HEAD_UNIT}>°C</span></span>
        <span><span class="opacity-50 text-sm kiosk:text-lg">Feels</span> {formatTemperature(current.feels_like_temperature)}<span class={HEAD_UNIT}>°C</span></span>
      </div>
    {/if}
  </div>

  {#if weather && current}
    <div class="flex-1 flex flex-col justify-between gap-4 min-h-0">
      <!-- Now: icon, temperature, wind — centred between the header and the bottom row -->
      <div class="flex-1 flex items-center gap-2 kiosk:gap-4 min-w-0">
        <div class="shrink-0 -ml-2 -mr-2 kiosk:-mr-6"><ConditionsIcon size="dashboard" value={current.conditions_icon} /></div>
        <!-- "-4.2°" is a character wider than "4.2°" — step down so it never spills out of the card -->
        <div class="{tempText.length > 4 ? 'text-[4.5rem] kiosk:text-[6rem]' : 'text-[5rem] kiosk:text-[7rem]'} font-normal leading-none whitespace-nowrap tracking-tight">
          {tempText}
        </div>
        <!-- Wind stacked (value over unit + direction) so it stays narrow next to the temperature -->
        <div class="ml-auto shrink-0 text-right">
          <div class={LABEL}>Wind</div>
          <div class={VALUE}>{formatWindSpeed(kphToMs(current.wind_speed))}<span class={UNIT}>m/s</span></div>
          <div class="flex justify-end mt-1">
            <Icon icon="wi:wind-deg" class="text-[3.375rem] kiosk:text-7xl opacity-60" style="transform: rotate({(current.wind_direction - 180).toFixed(0)}deg)" />
          </div>
        </div>
      </div>

      <!-- Secondary readings — same 3-column grid as the Climate card below, so the columns line up -->
      <div class="grid grid-cols-3 gap-4 kiosk:gap-6">
        {#if today?.precipitation_probability !== undefined}
          <div>
            <div class={LABEL}>Rain</div>
            <div class={VALUE}>{today.precipitation_probability}<span class={UNIT}>%</span></div>
          </div>
        {/if}
        {#if indoor?.garage !== undefined}
          <div>
            <div class={LABEL}>Garage</div>
            <div class={VALUE}>{formatTemperature(indoor.garage)}<span class={UNIT}>°C</span></div>
          </div>
        {/if}
        {#if indoor?.roof !== undefined}
          <div>
            <div class={LABEL}>Roof</div>
            <div class={VALUE}>{formatTemperature(indoor.roof)}<span class={UNIT}>°C</span></div>
          </div>
        {/if}
      </div>
    </div>
  {:else if error}
    <div class="flex-1 flex flex-col items-center justify-center gap-2 text-center py-8 opacity-70">
      <Icon icon="mdi:cloud-off-outline" class="text-5xl" />
      <div class="text-xl">Weather unavailable</div>
      <div class="text-sm opacity-70">Retrying automatically</div>
    </div>
  {:else}
    <div class="flex-1 flex items-center justify-center py-8 opacity-50 text-xl">Loading weather…</div>
  {/if}
</div>
