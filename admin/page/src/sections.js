import Invite from './sections/Invite.svelte';

// Разделы странички. Новый раздел – компонент в sections/ и строка здесь. Первый – главная кнопка, остальные тише.
export const sections = [
  { id: 'invite', button: 'Пригласить нового пользователя', component: Invite },
];
