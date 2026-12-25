<script>
  // Приглашение для одного. Ссылка создаётся сразу, как открыли раздел.
  import { onMount } from 'svelte';
  import { closeInvite, createInvite } from '../api.js';
  import { words } from '../garden.js';
  import { feel } from '../mood.svelte.js';
  import { share } from '../telegram.js';
  import Trouble from '../Trouble.svelte';
  import { focused, moment, worker } from '../work.svelte.js';

  let invite = $state(null), closed = $state(false), copied = $state(false);
  const job = worker();
  let field = $state(), key = crypto.randomUUID();

  const create = () => job.run(async () => {
    invite = await createInvite(key);
    key = crypto.randomUUID();   // следующая ссылка – новая попытка
    closed = copied = false;
    feel('news');
  });
  const another = () => { invite = null; create(); };
  const close = () => job.run(async () => { await closeInvite(invite.code); closed = true; feel('rest'); });
  onMount(create);

  async function copy() {
    try { await navigator.clipboard.writeText(invite.link); } catch {   // в части телефонов буфер закрыт: по-старому
      field.focus(); field.select();
      if (!document.execCommand('copy')) return;   // ссылка выделена, скопировать можно рукой
    }
    copied = true;
  }
</script>

{#if invite}
  {#key closed}
    <h2 tabindex="-1" in:words {@attach focused}>{closed ? 'Ссылка отключена' : 'Ссылка готова'}</h2>
    <p in:words>{closed ? 'Создать по ней аккаунт уже нельзя.' : `Ссылка ${invite.about}, до ${moment(invite.end)}.`}</p>
  {/key}
  {#if !closed}
    <textarea bind:this={field} readonly rows="3" aria-label="Ссылка-приглашение" value={invite.link}></textarea>
    <button class={{ primary: !job.trouble }} onclick={() => share(invite.link, invite.share)}>Отправить</button>
    <button onclick={copy}>{#key copied}<span in:words>{copied ? 'Скопировано' : 'Скопировать'}</span>{/key}</button>
    <span class="unseen" role="status">{copied ? 'Ссылка скопирована' : ''}</span>
  {/if}
  {#if job.trouble}<Trouble {...job.trouble} />{/if}
  <button class={{ primary: closed }} onclick={another} disabled={job.busy}>Пригласить ещё</button>
  {#if !closed && !job.trouble}<button class="danger" onclick={close} disabled={job.busy}>Отключить ссылку</button>{/if}
{:else if job.trouble}
  <Trouble {...job.trouble} />
{:else}
  <p role="status" in:words>Создаю ссылку…</p>
{/if}
