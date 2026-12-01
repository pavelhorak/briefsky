<script lang="ts">
  import { onMount } from 'svelte';
  import { configuration } from './Configuration';
  import { connect, seedRetainedFromHistory } from './HomeAssistant';
  import { startAutoUpdate } from './AutoUpdate';

  import type { Provider, Weather } from './providers/Provider';
  import { Location } from './providers/Location';
  import { OpenMeteoProvider } from './providers/OpenMeteoProvider';

  import Dashboard from './components/Dashboard.svelte';
  import DetailsOverlay from './components/DetailsOverlay.svelte';
  import WeatherDetails from './components/WeatherDetails.svelte';
  import SettingsDetails from './components/SettingsDetails.svelte';
  import TeslaDetails from './components/TeslaDetails.svelte';
  import EnergyFlowDetails from './components/EnergyFlowDetails.svelte';
  import ClimateDetails from './components/ClimateDetails.svelte';
  import CameraDetails from './components/CameraDetails.svelte';
  import CallOverlay from './components/CallOverlay.svelte';
  import { Theme } from './Configuration';

  /* Capture PWA install prompt before browser dismisses it */
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    (window as any).__briefsky_deferred_prompt = e;
  });

  /* State */
  let provider: Provider;
  let location: Location | undefined;
  let weather: Weather | undefined = $state();
  let error: string | undefined = $state();
  let refreshTimeout: number | undefined;

  let activeDetails: string | null = $state(null);

  let inactivityTimeout: number | undefined;

  /* Detail pages fall back to the dashboard after 15 s without input — but only on a wall
     panel (touch screen, tablet-sized). On a phone or a desktop the timeout just interrupts
     reading. Settings never auto-closes: it would discard half-typed values. */
  const AUTO_CLOSE_MS = 15000;
  const panelQuery = window.matchMedia('(pointer: coarse) and (min-width: 500px) and (min-height: 500px)');

  function resetInactivityTimer() {
    clearTimeout(inactivityTimeout);
    if (activeDetails && activeDetails !== 'settings' && panelQuery.matches) {
      inactivityTimeout = setTimeout(() => {
        closeAllDetails();
      }, AUTO_CLOSE_MS);
    }
  }

  function closeAllDetails() {
    activeDetails = null;
    clearTimeout(inactivityTimeout);
  }

  function openDetails(name: string) {
    activeDetails = name;
    resetInactivityTimer();
  }

  function applyTheme(theme: Theme) {
    const isDark =
      theme === Theme.Dark || (theme === Theme.System && window.matchMedia('(prefers-color-scheme: dark)').matches);
    
    if (isDark) {
      document.documentElement.classList.add('dark');
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#1f2937');
    } else {
      document.documentElement.classList.remove('dark');
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#f9fafb');
    }
  }

  $effect(() => {
    applyTheme($configuration.theme);
  });

  /* Drives the stacked-dashboard root font size — see app.postcss */
  $effect(() => {
    document.documentElement.classList.toggle('on-dashboard', !activeDetails);
  });

  async function refresh() {
    clearTimeout(refreshTimeout);
    try {
      weather = await provider.fetch();
      error = undefined;
    } catch (err) {
      /* Keep showing the last good forecast — the dashboard marks it as stale via `error`. */
      error = err instanceof Error ? err.message : String(err);
    }
    refreshTimeout = setTimeout(refresh, $configuration.refreshInterval * 1000);
  }

  onMount(() => {
    // Pick up new deploys silently (HA's 31-day cache headers defeat the normal SW update)
    startAutoUpdate();

    // Listen for system theme changes
    const darkMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const onThemeChange = () => applyTheme($configuration.theme);
    darkMediaQuery.addEventListener('change', onThemeChange);

    // Inactivity listeners
    /* Capture phase: `scroll` does not bubble out of the overlay's own scroller. */
    const activities = ['mousemove', 'pointerdown', 'click', 'scroll', 'wheel', 'touchstart', 'keydown'];
    activities.forEach(event => {
      window.addEventListener(event, resetInactivityTimer, { capture: true, passive: true });
    });

    /* Home Assistant and weather start independently: a slow or unreachable HA must not
       hold the forecast back (and vice versa). */
    const initHomeAssistant = async () => {
      if (!$configuration.haUrl || !$configuration.haToken) {
        console.warn('App: HA URL or token missing from config');
      }
      await connect($configuration.haUrl, $configuration.haToken);
      /* Backfill last-known values so a sleeping car / offline inverter still shows its
         last reading on a cold load, instead of a blank tile. */
      const ids = $configuration.entityIds;
      void seedRetainedFromHistory([
        ids.teslaBattery, ids.teslaRange, ids.teslaInteriorTemp, ids.teslaOutsideTemp,
        ids.teslaCharging, ids.teslaChargingCable, ids.teslaLock, ids.teslaChargeLimit,
      ]);
    };

    const initWeather = async () => {
      try {
        location = ($configuration.providerFactory.requiresLocation && ($configuration.location || (await Location.fromGeolocation()))) || undefined;
        provider = $configuration.providerFactory.fromParams($configuration.providerParams, location) || new OpenMeteoProvider(location || $configuration.location!);
        refresh();
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
    };

    void initHomeAssistant();
    void initWeather();


    return () => {
      darkMediaQuery.removeEventListener('change', onThemeChange);
      activities.forEach(event => {
        window.removeEventListener(event, resetInactivityTimer, { capture: true });
      });
      clearTimeout(refreshTimeout);
    };
  });
</script>

<main class="text-gray-800 dark:text-gray-50 text-sm md:text-base min-h-app bg-gray-50 dark:bg-gray-800 font-sans">
  {#if !activeDetails}
    <Dashboard 
        {weather}
        weatherError={error}
        onWeatherClick={() => openDetails('weather')} 
        onSettingsClick={() => openDetails('settings')}
        onTeslaClick={() => openDetails('tesla')} 
        onSolarClick={() => openDetails('solar')}
        onClimateClick={() => openDetails('climate')}
        onCameraClick={() => openDetails('camera')}
        onCallDadClick={() => openDetails('call-dad')}
        onCallMomClick={() => openDetails('call-mom')}
    />
  {:else if activeDetails === 'weather'}
    <DetailsOverlay title="Weather" onClose={closeAllDetails}>
        <WeatherDetails {weather} {error} />
    </DetailsOverlay>
  {:else if activeDetails === 'tesla'}
    <DetailsOverlay title="Tesla" onClose={closeAllDetails}>
        <TeslaDetails />
    </DetailsOverlay>
  {:else if activeDetails === 'solar'}
    <DetailsOverlay title="Energy" onClose={closeAllDetails}>
        <EnergyFlowDetails />
    </DetailsOverlay>
  {:else if activeDetails === 'climate'}
    <DetailsOverlay title="Climate" onClose={closeAllDetails}>
        <ClimateDetails />
    </DetailsOverlay>
  {:else if activeDetails === 'camera'}
    <DetailsOverlay title="Camera" onClose={closeAllDetails} compact>
        <CameraDetails />
    </DetailsOverlay>
  {:else if activeDetails === 'settings'}
    <DetailsOverlay title="Settings" onClose={closeAllDetails} center>
        <SettingsDetails onSave={closeAllDetails} />
    </DetailsOverlay>
  {:else if activeDetails === 'call-dad'}
    <CallOverlay name={$configuration.dadName} url={$configuration.dadCallUrl} onClose={closeAllDetails} />
  {:else if activeDetails === 'call-mom'}
    <CallOverlay name={$configuration.momName} url={$configuration.momCallUrl} onClose={closeAllDetails} />
  {/if}
</main>