<script lang="ts">
  import { ConditionsIcon } from '../../providers/Provider';
  import Icon from '@iconify/svelte';

  export let value: ConditionsIcon;
  export let size: string = 'small';

  const ICON_MAP: { [key: number]: string } = {
    [ConditionsIcon.Clear]: 'wi:day-sunny',
    [ConditionsIcon.PartlyCloudy]: 'wi:day-cloudy',
    [ConditionsIcon.MostlyCloudy]: 'wi:cloudy',
    [ConditionsIcon.Overcast]: 'wi:cloudy',
    [ConditionsIcon.Fog]: 'wi:fog',
    [ConditionsIcon.LightRain]: 'wi:showers',
    [ConditionsIcon.Rain]: 'wi:rain',
    [ConditionsIcon.LightSleet]: 'wi:sleet',
    [ConditionsIcon.Sleet]: 'wi:sleet',
    [ConditionsIcon.LightSnow]: 'wi:snow',
    [ConditionsIcon.Snow]: 'wi:snow',
    [ConditionsIcon.Thunderstorm]: 'wi:thunderstorm',
    [ConditionsIcon.Unknown]: 'wi:na',
  };

  const ICON_ADJUSTMENT_MAP: { [key: string]: string } = {
    'wi:day-cloudy': size === 'small' ? 'top-0.5' : size === 'large' ? 'top-2' : 'top-4',
    'wi:fog': size === 'small' ? '-top-0.5' : size === 'large' ? '-top-2' : '-top-4',
    'wi:showers': size === 'small' ? '-top-0.5' : size === 'large' ? '-top-2' : '-top-4',
    'wi:rain': size === 'small' ? '-top-0.5' : size === 'large' ? '-top-2' : '-top-4',
    'wi:sleet': size === 'small' ? '-top-0.5' : size === 'large' ? '-top-2' : '-top-4',
    'wi:snow': size === 'small' ? '-top-0.5' : size === 'large' ? '-top-2' : '-top-4',
    'wi:thunderstorm': size === 'small' ? '-top-0.5' : size === 'large' ? '-top-2' : '-top-4',
  };

  /* Icon state */
  let icon: string;

  $: icon = ICON_MAP[value] ?? ICON_MAP[ConditionsIcon.Unknown];
</script>

<Icon
  {icon}
  class={`relative ${ICON_ADJUSTMENT_MAP[icon] ?? ''} ` +
    (size === 'small'
      ? 'text-[1.875rem] sm:text-[2.25rem] -my-1.5'
      : size === 'large'
        ? 'text-[6rem] sm:text-[7rem] -my-6'
        : size === 'dashboard'
          ? 'text-[7rem] kiosk:text-[14rem] -my-8 kiosk:-my-14'
          : 'text-[9.625rem] sm:text-[11.25rem] -my-10')}
/>
