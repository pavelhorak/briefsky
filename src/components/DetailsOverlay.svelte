<script lang="ts">
  import { setContext, type Snippet } from 'svelte';
  import Icon from '@iconify/svelte';

  interface Props {
    onClose: () => void;
    children: Snippet;
    center?: boolean;
    compact?: boolean;
    title?: string;
  }

  let { onClose, children, center = false, compact = false, title = '' }: Props = $props();

  setContext<() => void>('overlay-close', onClose);

  /* Swipe-down to close */
  let touchStartY = 0;
  let touchStartX = 0;
  let swiping = false;

  function onTouchStart(e: TouchEvent) {
    const el = e.currentTarget as HTMLElement;
    // Only enable swipe-to-close when scrolled to top
    if (el.scrollTop > 0) return;
    touchStartY = e.touches[0].clientY;
    touchStartX = e.touches[0].clientX;
    swiping = true;
  }

  function onTouchEnd(e: TouchEvent) {
    if (!swiping) return;
    swiping = false;
    const deltaY = e.changedTouches[0].clientY - touchStartY;
    const deltaX = Math.abs(e.changedTouches[0].clientX - touchStartX);
    // Swipe down > 80px and mostly vertical
    if (deltaY > 80 && deltaY > deltaX * 1.5) {
      onClose();
    }
  }
</script>

<!-- Tapping the backdrop or swiping down still closes, but neither is discoverable (least of
     all with a mouse), so every page also gets the same visible back bar. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<div
    class="fixed inset-0 z-50 bg-gray-50 dark:bg-gray-800 overflow-y-auto safe-area-pad flex flex-col"
    onclick={onClose}
    ontouchstart={onTouchStart}
    ontouchend={onTouchEnd}
>
    <div class="sticky top-0 z-10 flex items-center gap-2 px-2 md:px-4 py-1.5 bg-gray-50/90 dark:bg-gray-800/90 backdrop-blur text-gray-800 dark:text-gray-50">
        <button
            onclick={(e) => { e.stopPropagation(); onClose(); }}
            class="flex items-center gap-1 min-h-[2.75rem] pl-1 pr-4 rounded-full hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition"
            aria-label="Back to dashboard"
        >
            <Icon icon="mdi:chevron-left" class="text-3xl" />
            <span class="text-lg font-medium">{title || 'Back'}</span>
        </button>
    </div>
    <div class="{center ? 'flex-1 flex items-center justify-center' : ''}">
        <div class="{center ? 'w-full' : ''} {compact ? 'pb-2' : 'pb-2 md:pb-4'}">
            {@render children()}
        </div>
    </div>
</div>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onClose()} />
