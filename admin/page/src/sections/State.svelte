<script>
  // Всё ли работает: части чата, место на диске, последняя копия.
  import { onMount } from 'svelte';
  import { state as load } from '../api.js';
  import { words } from '../garden.js';
  import { feel } from '../mood.svelte.js';
  import Trouble from '../Trouble.svelte';
  import { focused, moment, worker } from '../work.svelte.js';

  const job = worker();
  let rows = $state(null), bad = $derived(rows?.filter((r) => !r.ok).length);
  const NAMES = { chat: 'Сообщения', web: 'Чат в браузере', calls: 'Звонки', passes: 'Вход в звонок' };
  const gb = (bytes) => `${Math.round(bytes / 1e9)} ГБ`;
  const size = (bytes) => bytes < 1e6 ? 'меньше 1 МБ' : bytes < 1e9 ? `${Math.round(bytes / 1e6)} МБ` : gb(bytes);
  const look = () => job.run(async () => {
    const { parts, disk, backup, now } = await load();
    rows = [
      ...Object.entries(parts).map(([id, ok]) => ({ name: NAMES[id] ?? id, ok, text: ok ? 'Работает' : 'Не отвечает' })),
      // Меньше десятой части или 5 ГБ – пора чистить: базе и файлам нужно место.
      { name: 'Место на сервере', ok: disk.free > Math.max(disk.total / 10, 5e9), text: `Свободно ${gb(disk.free)} из ${gb(disk.total)}` },
      // Копия делается каждую ночь; полтора дня – значит, одну пропустили.
      { name: 'Копия базы', ok: !!backup && now - backup.time < 36 * 3600, text: backup ? `${moment(backup.time)}, ${size(backup.bytes)}` : 'Пока не знаю: запись появится после ночной копии' },
    ];
    feel(rows.every((r) => r.ok) ? 'news' : 'shake');
  });
  onMount(look);
</script>

{#if rows}
  {#key rows}
    <h2 tabindex="-1" in:words {@attach focused}>{bad ? 'Нужно посмотреть' : 'Всё работает'}</h2>
    <ul in:words>
      {#each rows as row (row.name)}
        <li class={{ bad: !row.ok }}><div>{row.name}<p class="note">{row.text}</p></div><span aria-hidden="true">{row.ok ? '✓' : '!'}</span></li>
      {/each}
    </ul>
  {/key}
  {#if job.trouble}<Trouble {...job.trouble} />{/if}
  <button onclick={look} disabled={job.busy}>Проверить ещё раз</button>
{:else if job.trouble}
  <Trouble {...job.trouble} />
{:else}
  <p role="status" in:words>Проверяю…</p>
{/if}
