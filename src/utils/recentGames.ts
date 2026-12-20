/** Небольшой LRU для повторно загружаемых данных карточек каталога. */
export class RecentGames<T> {
  private readonly items = new Map<number, T>();
  private readonly limit: number;

  constructor(limit: number) {
    this.limit = limit;
  }

  get(id: number) {
    const value = this.items.get(id);
    if (value !== undefined) {
      this.items.delete(id);
      this.items.set(id, value);
    }
    return value;
  }

  set(id: number, value: T) {
    this.items.delete(id);
    this.items.set(id, value);
    if (this.items.size > this.limit) {
      const oldest = this.items.keys().next();
      if (!oldest.done) this.items.delete(oldest.value);
    }
  }

  // Запоздалый отказ старого запроса не должен удалить более свежий ответ.
  deleteIfCurrent(id: number, value: T) {
    if (this.items.get(id) === value) this.items.delete(id);
  }
}
