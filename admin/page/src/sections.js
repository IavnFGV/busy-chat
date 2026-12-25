import Invite from './sections/Invite.svelte';
import People from './sections/People.svelte';
import State from './sections/State.svelte';

// Разделы странички. Новый раздел – компонент в sections/ и строка здесь. Первый – главная кнопка, остальные тише.
export const sections = [
  { id: 'invite', button: 'Пригласить нового пользователя', component: Invite },
  { id: 'people', button: 'Люди в чате', component: People },
  { id: 'state', button: 'Всё ли работает', component: State },
];
