// Источник F95zone «через сайт»: в каталоге это ссылка на тред игры. Ссылки на файлы в треде
// видны только вошедшим в аккаунт F95, поэтому перед открытием окна предупреждаем игрока,
// что делать дальше.

type Confirm = { confirm: (opts: { title?: string; message: string; confirmText?: string; cancelText?: string; tone?: 'info' | 'success' }) => Promise<boolean> };

/** Источник ведёт на тред F95zone */
export const isF95Source = (s: { kind?: string; url?: string }) =>
  s.kind === 'browser' && /^https?:\/\/(?:www\.)?f95zone\.to\//i.test(String(s.url || ''));

/** Предупреждение перед скачиванием с F95zone. false — игрок передумал. */
export function confirmF95Download(dlg: Confirm): Promise<boolean> {
  return dlg.confirm({
    title: 'Скачивание с F95zone',
    message:
      'Файлы этой игры раздаются на сайте F95zone — лаунчер откроет тред игры в отдельном окне.\n\n'
      + '1. Войдите в аккаунт F95zone (если ещё не вошли): без входа ссылки на скачивание скрыты.\n'
      + '2. Окно само прокрутится к разделу DOWNLOAD — выберите ссылку для Windows (Win/PC).\n'
      + '3. Pixeldrain и MEGA лаунчер скачает сам, с других сайтов нажмите на них «Скачать». Игра установится автоматически.',
    confirmText: 'Открыть F95zone',
    cancelText: 'Отмена',
    tone: 'info',
  });
}
