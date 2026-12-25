// Чем занят цветок. Меняют разделы, рисует Flower.svelte.
//   rest – стоит, wait – ждём ответа, news – готово, розовый лепесток раскрывается, shake – не вышло.
export const mood = $state({ name: 'rest', count: 0 });
export function feel(name) { mood.name = name; mood.count++; }
