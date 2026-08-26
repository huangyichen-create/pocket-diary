import { DiaryFragment, DailyDiary, AILetter, TreasureItem, ChatMsg } from '../types/common';

const K = {
  FRAGS: 'pd_fragments',
  DAILY: 'pd_dailies',
  LETTERS: 'pd_letters',
  TREASURE: 'pd_treasure',
  CHATS: 'pd_chats',
};

function read<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch { return []; }
}

function write<T>(key: string, val: T[]): void {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

export function storageGetFragments(): DiaryFragment[] { return read<DiaryFragment>(K.FRAGS); }
export function storageSaveFragment(f: DiaryFragment): void {
  const list = storageGetFragments();
  const i = list.findIndex(x => x.id === f.id);
  if (i >= 0) list[i] = f; else list.push(f);
  write(K.FRAGS, list);
}
export function storageDeleteFragment(id: string): void { write(K.FRAGS, storageGetFragments().filter(f => f.id !== id)); }
export function storageFragsByDate(date: string): DiaryFragment[] {
  return storageGetFragments().filter(f => f.date === date).sort((a, b) => a.timestamp - b.timestamp);
}

export function storageGetDailies(): DailyDiary[] { return read<DailyDiary>(K.DAILY); }
export function storageSaveDaily(d: DailyDiary): void {
  const list = storageGetDailies();
  const i = list.findIndex(x => x.date === d.date);
  if (i >= 0) list[i] = d; else list.push(d);
  write(K.DAILY, list);
}

export function storageGetLetters(): AILetter[] { return read<AILetter>(K.LETTERS); }
export function storageSaveLetter(l: AILetter): void {
  const list = storageGetLetters();
  const i = list.findIndex(x => x.id === l.id);
  if (i >= 0) list[i] = l; else list.push(l);
  write(K.LETTERS, list);
}
export function storageMarkLetterRead(id: string): void {
  const list = storageGetLetters();
  const l = list.find(x => x.id === id);
  if (l) { l.isRead = true; write(K.LETTERS, list); }
}

export function storageGetTreasure(): TreasureItem[] { return read<TreasureItem>(K.TREASURE); }
export function storageSaveTreasureItem(t: TreasureItem): void {
  const list = storageGetTreasure();
  const i = list.findIndex(x => x.id === t.id);
  if (i >= 0) list[i] = t; else list.push(t);
  write(K.TREASURE, list);
}
export function storageDeleteTreasureItem(id: string): void { write(K.TREASURE, storageGetTreasure().filter(t => t.id !== id)); }

export function storageGetChats(): ChatMsg[] { return read<ChatMsg>(K.CHATS); }
export function storageSaveChat(m: ChatMsg): void {
  const list = storageGetChats();
  list.push(m);
  write(K.CHATS, list);
}
export function storageClearChats(): void { write(K.CHATS, []); }
