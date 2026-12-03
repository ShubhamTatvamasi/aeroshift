<script lang="ts">
  export let name: string;
  export let size = 20;
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === 'play'}
    <path d="m8 5 11 7-11 7Z" fill="currentColor" stroke="none" />
  {:else if name === 'pause'}
    <path d="M8 5v14M16 5v14" stroke-width="3" />
  {:else if name === 'volume'}
    <path d="M11 5 6 9H3v6h3l5 4Z" />
    <path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12" />
  {:else if name === 'mute'}
    <path d="M11 5 6 9H3v6h3l5 4Z" />
    <path d="m16 9 5 6m0-6-5 6" />
  {:else if name === 'arrow'}
    <path d="M5 12h14m-5-5 5 5-5 5" />
  {:else if name === 'hold'}
    <path d="M12 20V5m-5 5 5-5 5 5" />
    <path d="M5 21h14" opacity=".45" />
  {:else if name === 'release'}
    <path d="M12 4v15m-5-5 5 5 5-5" />
    <path d="M5 3h14" opacity=".45" />
  {:else if name === 'pulse'}
    <path d="M3 12h4l2-6 4 12 2-6h6" />
  {:else if name === 'shield'}
    <path d="m12 3 8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z" />
    <path d="m8 12 3 3 5-6" />
  {:else if name === 'chrono'}
    <circle cx="12" cy="12" r="8" />
    <path d="M12 7v5l4 3M9 2h6" />
  {:else if name === 'overdrive'}
    <path d="m13 2-9 12h7l-1 8 10-13h-7Z" fill="currentColor" stroke="none" />
  {:else if name === 'restart'}
    <path d="M20 7v5h-5" />
    <path d="M19 12a7 7 0 1 0-1.5 5" />
  {:else if name === 'home'}
    <path d="m3 11 9-8 9 8" />
    <path d="M5 10v10h14V10M9 20v-6h6v6" />
  {:else if name === 'trophy'}
    <path d="M8 4h8v5a4 4 0 0 1-8 0Z" />
    <path d="M8 6H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4M12 13v4m-4 3h8m-6-3h4" />
  {:else if name === 'distance'}
    <path d="M4 18 18 4m-8 0h8v8" />
    <path d="M4 4v5m0 6v5h5m6 0h5v-5" opacity=".45" />
  {:else if name === 'shard'}
    <path d="m12 2 7 10-7 10-7-10Z" />
    <path d="m12 2 0 20M5 12h14" opacity=".45" />
  {:else if name === 'close'}
    <path d="m6 6 12 12M18 6 6 18" />
  {/if}
</svg>
