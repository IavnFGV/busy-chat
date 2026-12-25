<script>
  // Кто в чате, на чём сидит, и три действия. Каждое спрашивает ещё раз: словами, что будет.
  import { onMount } from 'svelte';
  import { closeAccount, dropDevice, newPassword, people as load } from '../api.js';
  import { page, words } from '../garden.js';
  import { feel } from '../mood.svelte.js';
  import { backButton } from '../telegram.js';
  import Trouble from '../Trouble.svelte';
  import { focused, moment, worker } from '../work.svelte.js';

  const job = worker();
  let people = $state(null), name = $state(null), ask = $state(null), done = $state(null);
  let person = $derived(people?.find((p) => p.name === name));
  const refresh = async () => { people = (await load()).people; };
  const open = () => job.run(async () => { await refresh(); feel('rest'); });
  onMount(open);

  const title = (p) => p.shown || p.name;
  const seen = (p) => { const last = p.devices[0]?.seen; return last ? `Заходили: ${moment(last)}` : p.devices.length ? 'Когда заходили, неизвестно' : 'Сейчас нигде не вошли'; };
  const label = (device) => device.name || 'Устройство без названия';

  const QUESTIONS = {
    password: () => ({ title: 'Придумать новый пароль?', button: 'Придумать пароль',
      text: 'Старый пароль перестанет подходить. Где уже вошли, там чат останется открыт.',
      act: async () => { const { password } = await newPassword(name); return { title: 'Новый пароль', password, text: 'Передайте его человеку. Второй раз он не покажется.' }; } }),
    device: (device) => ({ title: `Отключить «${label(device)}»?`, button: 'Отключить', danger: true,
      text: 'Чат там закроется, войти можно будет заново по паролю. Если других устройств нет, старые сообщения вернёт только ключ восстановления.',
      act: async () => { await dropDevice(name, device.id); return { title: 'Устройство отключено', text: 'Телефон потерян или украден – придумайте ещё и новый пароль.' }; } }),
    close: () => ({ title: 'Закрыть аккаунт навсегда?', button: 'Закрыть навсегда', danger: true,
      text: `Вход для «${name}» пропадёт, занять это имя снова будет нельзя. Сообщения у собеседников останутся. Отменить это нельзя.`,
      act: async () => { await closeAccount(name); return { title: 'Аккаунт закрыт', text: 'Войти под этим именем больше нельзя.', gone: true }; } }),
  };
  const choose = (kind, device) => { ask = QUESTIONS[kind](device); feel('rest'); };
  // Повтора у действий нет: после обрыва неясно, дошло ли. Человек видит вопрос и решает сам.
  const act = () => job.run(async () => { done = await ask.act(); ask = null; feel('news'); await refresh().catch(() => {}); }, null);

  function back() {
    job.forget(); feel('rest');
    if (done) { if (done.gone) name = null; done = null; } else if (ask) ask = null; else name = null;
  }
  $effect(() => (name && !job.busy ? backButton(back) : undefined));
</script>

{#key `${name} ${ask?.title} ${done?.title}`}
  <section in:page>
    {#if done}
      <h2 tabindex="-1" {@attach focused}>{done.title}</h2>
      {#if done.password}<output class="secret">{done.password}</output>{/if}
      <p>{done.text}</p>
      <button class="primary" onclick={back}>Готово</button>
    {:else if ask}
      <h2 tabindex="-1" {@attach focused}>{ask.title}</h2>
      <p>{ask.text}</p>
      {#if job.trouble}<Trouble {...job.trouble} />{/if}
      <button class={ask.danger ? 'danger' : 'primary'} onclick={act} disabled={job.busy}>{ask.button}</button>
      <button onclick={back} disabled={job.busy}>Не надо</button>
    {:else if person}
      <h2 tabindex="-1" {@attach focused}>{title(person)}</h2>
      <p class="note">Имя для входа: {person.name}</p>
      <ul>
        {#each person.devices as device (device.id)}
          <li>
            <div>{label(device)}<p class="note">{device.seen ? moment(device.seen) : 'Когда заходили, неизвестно'}</p></div>
            <button class="small" onclick={() => choose('device', device)} aria-label={`Отключить ${label(device)}`}>Отключить</button>
          </li>
        {:else}<li>Сейчас нигде не вошли</li>{/each}
      </ul>
      <button onclick={() => choose('password')}>Новый пароль</button>
      {#if people.length > 1}<button class="danger" onclick={() => choose('close')}>Закрыть аккаунт</button>{/if}
      <button onclick={back}>Ко всем людям</button>
    {:else if people}
      <h2 tabindex="-1" {@attach focused}>Люди в чате: {people.length}</h2>
      {#each people as p (p.name)}
        <button class="row" onclick={() => { name = p.name; }}>{title(p)}<span class="note">{seen(p)}</span></button>
      {/each}
    {:else if job.trouble}
      <Trouble {...job.trouble} />
    {:else}
      <p role="status" in:words>Смотрю, кто есть…</p>
    {/if}
  </section>
{/key}
