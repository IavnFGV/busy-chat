<script>
  // Приглашение для одного. Ссылка создаётся сразу, как открыли раздел.
  import { onMount } from 'svelte';
  import { closeInvite, createInvite } from '../api.js';
  import { words } from '../garden.js';
  import { feel } from '../mood.svelte.js';
  import { share } from '../telegram.js';
  import Trouble from '../Trouble.svelte';

  let invite = $state(null), closed = $state(false), copied = $state(false), busy = $state(false), trouble = $state(null);
  let field = $state(), key = crypto.randomUUID();

  // Одно дело за раз: пока ждём ответа, второе нажатие ничего не делает.
  async function work(action, retry) {
    if (busy) return;
    busy = true; trouble = null; feel('wait');
    try { await action(); } catch (error) { trouble = { kind: error.kind, retry }; feel('shake'); } finally { busy = false; }
  }
  const create = () => work(async () => {
    invite = await createInvite(key);
    key = crypto.randomUUID();   // следующая ссылка – новая попытка
    closed = copied = false;
    feel('news');
  }, create);
  const another = () => { invite = null; create(); };
  const close = () => work(async () => { await closeInvite(invite.code); closed = true; feel('rest'); }, close);
  onMount(create);

  async function copy() {
    try { await navigator.clipboard.writeText(invite.link); } catch {   // в части телефонов буфер закрыт: по-старому
      field.focus(); field.select();
      if (!document.execCommand('copy')) return;   // ссылка выделена, скопировать можно рукой
    }
    copied = true;
  }
  const until = (end) => new Date(end * 1000).toLocaleString('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).replace(' в ', ', ');
  // Появился новый экран – программа чтения с экрана услышит заголовок.
  const focused = (node) => node.focus({ preventScroll: true });
</script>

{#if invite}
  {#key closed}
    <h2 tabindex="-1" in:words {@attach focused}>{closed ? 'Ссылка отключена' : 'Ссылка готова'}</h2>
    <p in:words>{closed ? 'Создать по ней аккаунт уже нельзя.' : `Ссылка ${invite.about}, до ${until(invite.end)}.`}</p>
  {/key}
  {#if !closed}
    <textarea bind:this={field} readonly rows="3" aria-label="Ссылка-приглашение" value={invite.link}></textarea>
    <button class={{ primary: !trouble }} onclick={() => share(invite.link, invite.share)}>Отправить</button>
    <button onclick={copy}>{#key copied}<span in:words>{copied ? 'Скопировано' : 'Скопировать'}</span>{/key}</button>
    <span class="unseen" role="status">{copied ? 'Ссылка скопирована' : ''}</span>
  {/if}
  {#if trouble}<Trouble {...trouble} />{/if}
  <button class={{ primary: closed }} onclick={another} disabled={busy}>Пригласить ещё</button>
  {#if !closed && !trouble}<button class="danger" onclick={close} disabled={busy}>Отключить ссылку</button>{/if}
{:else if trouble}
  <Trouble {...trouble} />
{:else}
  <p role="status" in:words>Создаю ссылку…</p>
{/if}
