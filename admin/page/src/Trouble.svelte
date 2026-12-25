<script>
  // Что случилось и что сделать. Виды ошибок – из admin/api.py, router и api.js.
  import { words } from './garden.js';
  let { kind, retry } = $props();
  const again = 'Закройте страничку и откройте её снова кнопкой «Управление» в боте.';
  const texts = {
    outside: ['Откройте из Telegram', 'Страничка работает только внутри Telegram: напишите админ-боту и нажмите «Управление».'],
    foreign: ['Это не ваша страничка', 'Управлять чатом может только его владелец.'],
    expired: ['Страничка открыта слишком давно', again],
    signature: ['Не получилось узнать вас', again],
    offline: ['Нет связи', 'Проверьте интернет и нажмите «Повторить».', true],
    slow: ['Слишком много запросов', 'Подождите минуту и нажмите «Повторить».', true],
    off: ['Бот сейчас не отвечает', 'Он выключен или перезапускается. Подождите минуту и нажмите «Повторить».', true],
    broken: ['Не получилось', 'Что-то сломалось на сервере. Подождите минуту и нажмите «Повторить».', true],
  };
  let [title, text, canRetry] = $derived(texts[kind] ?? texts.broken);
</script>

<div class="trouble" role="alert" in:words>
  <h2>{title}</h2>
  <p>{text}</p>
</div>
{#if canRetry && retry}<button class="primary" onclick={retry}>Повторить</button>{/if}
