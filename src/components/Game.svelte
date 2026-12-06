<script lang="ts">
  import { afterUpdate, onMount, tick } from 'svelte';
  import { AeroShiftGame } from '../game/engine';
  import type { GameSnapshot } from '../game/types';
  import { formatScore } from '../game/utils';
  import Icon from './Icon.svelte';

  let canvas: HTMLCanvasElement;
  let game: AeroShiftGame | undefined;
  let muted = false;
  let dialog: HTMLDivElement | undefined;
  let previouslyFocused: HTMLElement | null = null;
  let handledModal: 'paused' | 'gameover' | null = null;
  let modalOpen = false;
  let snapshot: GameSnapshot = {
    status: 'menu',
    score: 0,
    best: 0,
    distance: 0,
    shards: 0,
    energy: 0,
    combo: 0,
    shield: false,
    chrono: 0,
    overdrive: 0,
    sector: 'NEON HARBOR',
    sectorIndex: 0,
    toast: '',
    newBest: false,
  };

  onMount(() => {
    game = new AeroShiftGame(canvas, {
      onSnapshot: (next) => {
        snapshot = next;
      },
    });
    muted = game.isMuted;

    return () => {
      game?.destroy();
      game = undefined;
    };
  });

  function toggleSound() {
    if (!game) return;
    muted = game.audio.toggleMuted();
    if (!muted && snapshot.status === 'playing') game.audio.unlock();
  }

  function trapModalFocus(event: KeyboardEvent) {
    if (event.key !== 'Tab' || !dialog) return;
    const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (!first || !last) return;

    const active = document.activeElement;
    if (!dialog.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  $: modalOpen = snapshot.status === 'paused' || snapshot.status === 'gameover';

  afterUpdate(() => {
    const currentModal = modalOpen ? snapshot.status as 'paused' | 'gameover' : null;
    if (currentModal === handledModal) return;

    if (currentModal) {
      previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      handledModal = currentModal;
      void tick().then(() => {
        dialog?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
      });
    } else {
      handledModal = null;
      if (previouslyFocused && document.activeElement === document.body) {
        previouslyFocused.focus({ preventScroll: true });
      }
      previouslyFocused = null;
    }
  });
</script>

<div
  class:flight-active={snapshot.status === 'playing'}
  class:menu-active={snapshot.status === 'menu'}
  class:overdrive-active={snapshot.overdrive > 0}
  class:chrono-active={snapshot.chrono > 0}
  class="game-interface"
>
  <canvas
    bind:this={canvas}
    class="game-canvas"
    tabindex="0"
    inert={modalOpen}
    aria-label="AEROSHIFT flying game. Hold Space, W, the up arrow, or the game screen to rise. Release to descend. Press X for an EMP pulse when charged."
  ></canvas>

  <div class="screen-effects" aria-hidden="true">
    <div class="scanlines"></div>
    <div class="vignette"></div>
    <div class="noise"></div>
  </div>

  <header class="topbar" inert={modalOpen}>
    <button class="mini-brand" aria-label="AEROSHIFT — return to main menu" disabled={!game} onclick={() => game?.goToMenu()}>
      <span class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 34 28" fill="none">
          <path d="M3 22 15 4h6l10 18h-8l-6-11-6 11Z" fill="currentColor" />
          <path d="m13 22 4-7 4 7Z" fill="#07101f" />
        </svg>
      </span>
      <span>AERO<span>SHIFT</span></span>
    </button>

    <div class="top-actions">
      {#if snapshot.status === 'playing' || snapshot.status === 'paused'}
        <button class="icon-button" aria-label={snapshot.status === 'paused' ? 'Resume flight' : 'Pause flight'} disabled={!game} onclick={() => game?.togglePause()}>
          <Icon name={snapshot.status === 'paused' ? 'play' : 'pause'} />
        </button>
      {/if}
      <button
        class="icon-button"
        aria-label={muted ? 'Enable sound' : 'Mute sound'}
        disabled={!game}
        onclick={toggleSound}
      >
        <Icon name={muted ? 'mute' : 'volume'} />
      </button>
    </div>
  </header>

  {#if snapshot.status === 'menu'}
    <main class="main-menu">
      <section class="menu-copy" aria-labelledby="game-title">
        <div class="eyebrow"><span></span> NEON FLIGHT PROTOCOL <b>01</b></div>
        <h1 id="game-title"><span>AERO</span><span>SHIFT</span></h1>
        <p class="tagline">The skyline is yours.</p>
        <p class="menu-description">Thread the gates. Harvest energy.<br />Outfly the city that never sleeps.</p>

        <button class="primary-button" disabled={!game} onclick={() => game?.start()}>
          <span class="button-icon"><Icon name="play" size={17} /></span>
          <span>INITIATE FLIGHT</span>
          <Icon name="arrow" size={21} />
        </button>

        <div class="menu-meta">
          <span><kbd>SPACE</kbd> / TAP TO FLY</span>
          {#if snapshot.best > 0}
            <span class="menu-best"><Icon name="trophy" size={14} /> BEST {formatScore(snapshot.best)}</span>
          {/if}
        </div>

        <div class="control-grid" id="flight-controls">
          <div class="control-item">
            <span class="control-icon cyan"><Icon name="hold" /></span>
            <div><strong>HOLD</strong><small>TO RISE</small></div>
          </div>
          <div class="control-item">
            <span class="control-icon violet"><Icon name="release" /></span>
            <div><strong>RELEASE</strong><small>TO GLIDE</small></div>
          </div>
          <div class="control-item">
            <span class="control-icon amber"><Icon name="pulse" /></span>
            <div><strong>X / TAP</strong><small>EMP AT 100%</small></div>
          </div>
        </div>
      </section>

      <div class="vehicle-label" aria-hidden="true">
        <span>AS–09</span>
        <small>HOVER CLASS<br />FLIGHT READY</small>
      </div>

      <section class="power-dock" aria-label="Available superpowers">
        <article class="power-card shield-card">
          <div class="power-icon"><Icon name="shield" size={24} /></div>
          <div><span>AEGIS</span><p>Absorbs one impact</p></div>
          <small>01</small>
        </article>
        <article class="power-card chrono-card">
          <div class="power-icon"><Icon name="chrono" size={24} /></div>
          <div><span>CHRONO</span><p>Slows the world</p></div>
          <small>02</small>
        </article>
        <article class="power-card overdrive-card">
          <div class="power-icon"><Icon name="overdrive" size={24} /></div>
          <div><span>OVERDRIVE</span><p>Smash through everything</p></div>
          <small>03</small>
        </article>
      </section>
    </main>
  {:else}
    <section class="flight-hud" aria-label="Flight status" inert={modalOpen}>
      <div class="sector-indicator">
        <span>SECTOR 0{snapshot.sectorIndex + 1}</span>
        <strong>{snapshot.sector}</strong>
        <div><i></i><i></i><i></i></div>
      </div>

      <div class="flight-status">
        <div class="score-block">
          <span>SCORE</span>
          <strong>{formatScore(snapshot.score)}</strong>
          <small>{snapshot.distance.toString().padStart(4, '0')} M <i>//</i> {snapshot.shards} SHARDS</small>
        </div>

        {#if snapshot.combo > 1}
          <div class="combo-indicator"><span>FLOW</span> ×{snapshot.combo}</div>
        {/if}

        <div class="active-powers">
          {#if snapshot.shield}
            <div class="active-power shield-power"><Icon name="shield" size={17} /><span>AEGIS</span><small>ARMED</small></div>
          {/if}
          {#if snapshot.chrono > 0}
            <div class="active-power chrono-power"><Icon name="chrono" size={17} /><span>CHRONO</span><small>{snapshot.chrono.toFixed(1)}S</small></div>
          {/if}
          {#if snapshot.overdrive > 0}
            <div class="active-power overdrive-power"><Icon name="overdrive" size={17} /><span>OVERDRIVE</span><small>{snapshot.overdrive.toFixed(1)}S</small></div>
          {/if}
        </div>
      </div>
    </section>

    {#if snapshot.status === 'playing'}
      <div class="energy-panel" class:ready={snapshot.energy >= 100}>
        <div><span>EMP CHARGE</span><strong>{snapshot.energy}%</strong></div>
        <div class="energy-track"><i style={`width: ${snapshot.energy}%`}></i></div>
      </div>

      <button
        class="pulse-button"
        class:ready={snapshot.energy >= 100}
        style={`--charge: ${snapshot.energy * 3.6}deg`}
        disabled={snapshot.energy < 100}
        aria-label={snapshot.energy >= 100 ? 'Discharge EMP pulse' : `EMP charge ${snapshot.energy}%`}
        onclick={() => game?.activatePulse()}
      >
        <span><Icon name="pulse" size={27} /></span>
        <strong>{snapshot.energy >= 100 ? 'PULSE' : `${snapshot.energy}%`}</strong>
        <small>{snapshot.energy >= 100 ? 'READY' : 'CHARGING'}</small>
      </button>

      {#if snapshot.distance < 100}
        <div class="flight-hint"><span></span> HOLD TO FLY · RELEASE TO GLIDE <span></span></div>
      {/if}
    {/if}
  {/if}

  {#if snapshot.toast && snapshot.status === 'playing'}
    <div class="game-toast" role="status" aria-live="polite"><span></span>{snapshot.toast}<span></span></div>
  {/if}

  {#if snapshot.status === 'paused'}
    <div class="modal-layer">
      <div bind:this={dialog} class="game-modal pause-modal" role="dialog" tabindex="-1" aria-modal="true" aria-labelledby="pause-title" onkeydown={trapModalFocus}>
        <div class="modal-symbol"><Icon name="pause" size={28} /></div>
        <div class="eyebrow centered">FLIGHT SUSPENDED</div>
        <h2 id="pause-title">PAUSED</h2>
        <p>Your flight path is holding.</p>
        <button class="primary-button compact" onclick={() => game?.togglePause()}>
          <Icon name="play" size={16} /><span>RESUME FLIGHT</span><Icon name="arrow" size={20} />
        </button>
        <div class="secondary-actions">
          <button onclick={() => game?.start()}><Icon name="restart" size={17} /> RESTART</button>
          <button onclick={() => game?.goToMenu()}><Icon name="home" size={17} /> MAIN MENU</button>
        </div>
        <small class="key-hint"><kbd>ESC</kbd> TO RESUME</small>
      </div>
    </div>
  {:else if snapshot.status === 'gameover'}
    <div class="modal-layer gameover-layer">
      <div bind:this={dialog} class="game-modal gameover-modal" role="dialog" tabindex="-1" aria-modal="true" aria-labelledby="gameover-title" onkeydown={trapModalFocus}>
        <div class="eyebrow centered danger"><span></span> CONNECTION TERMINATED <span></span></div>
        <h2 id="gameover-title">SIGNAL LOST</h2>
        {#if snapshot.newBest}
          <div class="new-best"><Icon name="trophy" size={15} /> NEW PERSONAL BEST</div>
        {/if}
        <div class="final-score"><span>FINAL SCORE</span><strong>{formatScore(snapshot.score)}</strong></div>
        <div class="run-stats">
          <div><Icon name="distance" size={18} /><span>DISTANCE</span><strong>{snapshot.distance} M</strong></div>
          <div><Icon name="shard" size={18} /><span>SHARDS</span><strong>{snapshot.shards}</strong></div>
          <div><Icon name="trophy" size={18} /><span>BEST</span><strong>{formatScore(snapshot.best)}</strong></div>
        </div>
        <button class="primary-button compact" onclick={() => game?.start()}>
          <Icon name="restart" size={17} /><span>FLY AGAIN</span><Icon name="arrow" size={20} />
        </button>
        <button class="text-action" onclick={() => game?.goToMenu()}>RETURN TO MAIN MENU</button>
        <small class="key-hint"><kbd>SPACE</kbd> FOR INSTANT RETRY</small>
      </div>
    </div>
  {/if}

  <footer class="system-footer" aria-hidden="true">
    <span><i></i> SYSTEM ONLINE</span>
    <span>AS // 1.0.0</span>
  </footer>
</div>
