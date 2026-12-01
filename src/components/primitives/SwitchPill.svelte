<script lang="ts">
  import Icon from '@iconify/svelte';

  interface Props {
    label: string;
    icon: string;
    /** Shown while off; defaults to `icon` */
    offIcon?: string;
    on?: boolean;
    /** Require press-and-hold. For anything that moves something physical (door, gate). */
    hold?: boolean;
    /** Raw entity state. Any change clears the pending spinner. */
    watch?: string;
    action: () => void | Promise<void>;
  }

  let { label, icon, offIcon, on = false, hold = false, watch, action }: Props = $props();

  const HOLD_MS = 700;
  const PENDING_TIMEOUT_MS = 6000;

  let pending = $state(false);
  let holding = $state(false);
  let hint = $state(false);
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;
  let hintTimer: ReturnType<typeof setTimeout> | undefined;

  /* Home Assistant confirmed something — stop spinning. */
  let lastWatch: string | undefined;
  $effect(() => {
    if (watch !== lastWatch) {
      lastWatch = watch;
      pending = false;
      clearTimeout(pendingTimer);
    }
  });

  function fire() {
    pending = true;
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => (pending = false), PENDING_TIMEOUT_MS);
    navigator.vibrate?.(30);
    void action();
  }

  function startHold(e: PointerEvent) {
    if (!hold || e.button !== 0) return;
    holding = true;
    hint = false;
    holdTimer = setTimeout(() => {
      holding = false;
      fire();
    }, HOLD_MS);
  }

  function cancelHold() {
    if (!holding) return;
    holding = false;
    clearTimeout(holdTimer);
    /* Released too early: say what to do instead of silently ignoring the tap. */
    hint = true;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => (hint = false), 1800);
  }

  function onclick(e: MouseEvent) {
    (e.currentTarget as HTMLElement).blur();
    /* Hold pills act on the hold timer; a keyboard "click" (detail 0) still works directly. */
    if (!hold || e.detail === 0) fire();
  }
</script>

<button
  {onclick}
  onpointerdown={startHold}
  onpointerup={cancelHold}
  onpointerleave={cancelHold}
  onpointercancel={cancelHold}
  oncontextmenu={(e) => e.preventDefault()}
  aria-pressed={on}
  aria-label={hold ? `${label} (press and hold)` : label}
  class="relative overflow-hidden flex items-center justify-center gap-2.5 min-h-[3.5rem] px-3 rounded-2xl whitespace-nowrap transition
    active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400
    {on
    ? 'bg-gray-900 text-white dark:bg-gray-50 dark:text-gray-900'
    : 'bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-50 hover:bg-gray-50 dark:hover:bg-gray-800'}"
>
  {#if hold}
    <!-- Fills left-to-right while held; the action fires when it reaches the end -->
    <span
      class="absolute inset-0 origin-left {on ? 'bg-white/25 dark:bg-black/20' : 'bg-black/10 dark:bg-white/20'}"
      style="transform: scaleX({holding ? 1 : 0}); transition: transform {holding ? HOLD_MS : 150}ms linear;"
    ></span>
  {/if}
  <Icon
    icon={pending ? 'mdi:loading' : on ? icon : (offIcon ?? icon)}
    class="relative shrink-0 text-[1.75rem] {pending ? 'animate-spin' : ''} {on || pending ? '' : 'opacity-50'}"
  />
  <span class="relative text-base font-medium leading-tight {on ? '' : 'opacity-70'}">{hint ? 'Hold to activate' : label}</span>
  {#if hold && !hint}
    <Icon icon="mdi:gesture-tap-hold" class="relative shrink-0 text-lg opacity-40" />
  {/if}
</button>
