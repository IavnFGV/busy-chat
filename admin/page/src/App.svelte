<script>
  import { onMount } from 'svelte';
  import { me } from './api.js';
  import Flower from './Flower.svelte';
  import { page, words } from './garden.js';
  import { feel } from './mood.svelte.js';
  import { sections } from './sections.js';
  import { backButton, missing } from './telegram.js';
  import Trouble from './Trouble.svelte';

  let ready = $state(false), trouble = $state(missing()), section = $state(null), last = null;

  async function enter() {
    trouble = null;
    feel('wait');
    try { await me(); ready = true; feel('rest'); } catch (error) { trouble = error.kind; feel('shake'); }
  }
  onMount(() => { if (!trouble) enter(); });
  $effect(() => section && backButton(home));

  function home() { last = section?.id; section = null; feel('rest'); }
  // Вернулись – фокус на той же кнопке, с которой ушли.
  const focus = (id) => (button) => { if (id === last) button.focus(); };
</script>

<main>
  <header>
    <Flower />
    <div><h1>Forget-me-not</h1><p class="note">Управление чатом</p></div>
  </header>
  {#if trouble}
    <Trouble kind={trouble} retry={enter} />
  {:else if !ready}
    <p role="status" in:words>Открываю…</p>
  {:else}
    {#key section}
      <section in:page>
        {#if section}
          <section.component />
        {:else}
          {#each sections as item, i (item.id)}
            <button class={{ primary: i === 0 }} onclick={() => { section = item; }} {@attach focus(item.id)}>{item.button}</button>
          {/each}
        {/if}
      </section>
    {/key}
  {/if}
</main>
