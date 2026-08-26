export interface DiaryFragment {
  id: string;
  date: string;
  type: 'text' | 'voice' | 'photo' | 'video' | 'location';
  content: string;
  mediaUrl?: string;
  location?: LocationData;
  timestamp: number;
  createdAt: string;
}

export interface LocationData {
  address: string;
  lat?: number;
  lng?: number;
}

export interface DailyDiary {
  date: string;
  fragments: DiaryFragment[];
  aiSummary?: string;
  mood?: 'happy' | 'sad' | 'neutral' | 'excited' | 'anxious';
  tags?: string[];
  generatedAt?: number;
}

export interface AILetter {
  id: string;
  type: 'daily' | 'weekly' | 'monthly' | 'annual';
  title: string;
  content: string;
  date: string;
  isRead: boolean;
  createdAt: number;
}

export type TreasureCategory = 'places' | 'restaurants' | 'music' | 'books_films';

export interface TreasureItem {
  id: string;
  category: TreasureCategory;
  name: string;
  description?: string;
  date?: string;
  createdAt: number;
}

export type Tab4Key = 'letters' | 'archive' | 'ask' | 'treasure';

export interface ChatMsg {
  id: string;
  role: 'user' | 'ai';
  content: string;
  images?: string[];
  timestamp: number;
}
