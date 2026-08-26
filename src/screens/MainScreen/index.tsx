import React, { useState, useEffect, useRef, useCallback, CSSProperties } from 'react';
import { DiaryFragment, DailyDiary, AILetter, TreasureItem, TreasureCategory, Tab4Key, ChatMsg } from '../../types/common';
import {
  storageGetFragments, storageSaveFragment, storageDeleteFragment, storageFragsByDate,
  storageGetDailies, storageSaveDaily,
  storageGetLetters, storageSaveLetter, storageMarkLetterRead,
  storageGetTreasure, storageSaveTreasureItem, storageDeleteTreasureItem,
  storageGetChats, storageSaveChat, storageClearChats,
} from '../../utils/storage';
import {
  genId, getTodayStr, formatDate, getDatesAround,
  formatDisplayDate, formatShortDate, getDayOfWeek,
  generateAISummary, generateDailyLetter, generateWeeklyLetter, generateMonthlyLetter,
  generateAIResponse, getMockLocation, getInitialSeedData, analyzeImage,
} from '../../utils/aiHelper';

// ── 调色板 ──────────────────────────────────────────────
const C = {
  bg: '#F5F0E8',
  card: '#FFFDF9',
  brown: '#5C3D2E',
  rose: '#C4706A',
  tabBg: '#E8D5B7',
  inputBg: '#FFF8F0',
  light: '#EDE0D0',
  muted: 'rgba(92,61,46,0.5)',
  border: 'rgba(92,61,46,0.12)',
  roseBorder: 'rgba(196,112,106,0.3)',
  shadow: '0 2px 8px rgba(92,61,46,0.10)',
};

// ── 公共样式 ─────────────────────────────────────────────
const S: Record<string, CSSProperties> = {
  fill: { flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
  row: { display: 'flex', flexDirection: 'row', alignItems: 'center' },
  center: { display: 'flex', alignItems: 'center', justifyContent: 'center' },
  scroll: { overflowY: 'auto', flex: 1 },
  card: { background: C.card, borderRadius: 14, border: `1px solid ${C.border}`, boxShadow: C.shadow },
};

// ── MainScreen ───────────────────────────────────────────
export const MainScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab4Key>('letters');
  return (
    <div style={{ ...S.fill, background: C.bg, height: '100%' }}>
      <div style={{ ...S.fill, overflow: 'hidden' }}>
        {activeTab === 'letters' && <LettersTab />}
        {activeTab === 'archive' && <ArchiveTab />}
        {activeTab === 'ask' && <AskTab />}
        {activeTab === 'treasure' && <TreasureTab />}
      </div>
      <HomeInputBar />
      <BottomTabBar active={activeTab} onChange={setActiveTab} />
    </div>
  );
};

// ── BottomTabBar ─────────────────────────────────────────
const TABS: { key: Tab4Key; label: string; emoji: string }[] = [
  { key: 'letters', label: '私信', emoji: '💌' },
  { key: 'archive', label: '档案', emoji: '📚' },
  { key: 'ask', label: '问一问', emoji: '🔍' },
  { key: 'treasure', label: '宝库', emoji: '✨' },
];
const BottomTabBar: React.FC<{ active: Tab4Key; onChange: (t: Tab4Key) => void }> = ({ active, onChange }) => (
  <div style={{ display: 'flex', background: C.tabBg, borderTop: `0.5px solid rgba(92,61,46,0.15)`, flexShrink: 0, boxShadow: '0 -1px 6px rgba(92,61,46,0.08)' }}>
    {TABS.map(t => (
      <button key={t.key} onClick={() => onChange(t.key)} style={{ flex: 1, padding: '8px 0 6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, background: 'transparent', cursor: 'pointer', border: 'none', transition: 'opacity 0.15s' }}>
        <span style={{ fontSize: 22, opacity: active === t.key ? 1 : 0.5 }}>{t.emoji}</span>
        <span style={{ fontSize: 10, color: active === t.key ? C.rose : C.brown, fontWeight: active === t.key ? 600 : 400, opacity: active === t.key ? 1 : 0.65 }}>{t.label}</span>
        {active === t.key && <div style={{ width: 4, height: 4, borderRadius: 2, background: C.rose, marginTop: 1 }} />}
      </button>
    ))}
  </div>
);

// ── HomeInputBar ──────────────────────────────────────────
const HomeInputBar: React.FC = () => {
  const today = getTodayStr();
  const [selectedDate, setSelectedDate] = useState(today);
  const [fragments, setFragments] = useState<DiaryFragment[]>([]);
  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const recRef = useRef<any>(null);
  const timerRef = useRef<any>(null);
  const dates = getDatesAround(today, 7, 3);
  const isFuture = selectedDate > today;

  useEffect(() => {
    const seed = getInitialSeedData();
    if (storageGetFragments().length === 0) {
      seed.fragments.forEach(f => storageSaveFragment(f));
      seed.dailies.forEach(d => storageSaveDaily(d));
      seed.letters.forEach(l => storageSaveLetter(l));
      seed.treasures.forEach(t => storageSaveTreasureItem(t));
    }
    setFragments(storageFragsByDate(today));
  }, []);

  useEffect(() => { setFragments(storageFragsByDate(selectedDate)); }, [selectedDate]);

  const reload = () => setFragments(storageFragsByDate(selectedDate));

  const addFrag = (f: DiaryFragment) => { storageSaveFragment(f); reload(); };

  const handleText = () => {
    if (!inputText.trim()) return;
    addFrag({ id: genId(), date: selectedDate, type: 'text', content: inputText.trim(), timestamp: Date.now(), createdAt: selectedDate });
    setInputText('');
  };

  const handleVoice = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (isRecording) { recRef.current?.stop(); clearInterval(timerRef.current); setIsRecording(false); return; }
    if (SR) {
      const r = new SR(); r.lang = 'zh-CN'; recRef.current = r;
      r.onstart = () => { setIsRecording(true); setRecSec(0); timerRef.current = setInterval(() => setRecSec(s => s + 1), 1000); };
      r.onresult = (e: any) => {
        clearInterval(timerRef.current); setIsRecording(false);
        addFrag({ id: genId(), date: selectedDate, type: 'voice', content: '[语音] ' + e.results[0][0].transcript, timestamp: Date.now(), createdAt: selectedDate });
      };
      r.onerror = r.onend = () => { clearInterval(timerRef.current); setIsRecording(false); };
      r.start();
    } else {
      setIsRecording(true); setRecSec(0);
      timerRef.current = setInterval(() => setRecSec(s => s + 1), 1000);
      setTimeout(() => {
        clearInterval(timerRef.current); setIsRecording(false);
        const texts = ['今天感觉很不错，完成了一件重要的事。','晚上散步看到满天星星，很美。','喝了一杯好喝的热可可，心情平静了。'];
        addFrag({ id: genId(), date: selectedDate, type: 'voice', content: '[语音模拟] ' + texts[Math.floor(Math.random() * texts.length)], timestamp: Date.now(), createdAt: selectedDate });
      }, 2500);
    }
  };

  const handlePhoto = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const file = inp.files?.[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = async ev => {
        const base64 = ev.target?.result as string;
        const tags = await analyzeImage(base64);
        addFrag({ id: genId(), date: selectedDate, type: 'photo', content: '图片标签：' + tags.join('、'), mediaUrl: base64, timestamp: Date.now(), createdAt: selectedDate });
      };
      reader.readAsDataURL(file);
    };
    inp.click();
  };

  const handleVideo = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'video/*';
    inp.onchange = () => {
      const file = inp.files?.[0]; if (!file) return;
      const url = URL.createObjectURL(file);
      const vid = document.createElement('video'); vid.src = url;
      vid.onloadedmetadata = () => {
        const dur = Math.round(vid.duration); vid.currentTime = 1;
        vid.onseeked = () => {
          const cv = document.createElement('canvas'); cv.width = 320; cv.height = 180;
          cv.getContext('2d')?.drawImage(vid, 0, 0, 320, 180);
          const thumb = cv.toDataURL('image/jpeg', 0.6);
          const descs = ['街头艺人弹吉他，很有感染力','今日跑步路线，坚持打卡','猫咪在阳台晒太阳'];
          addFrag({ id: genId(), date: selectedDate, type: 'video', content: '[视频 ' + dur + 's] ' + descs[Math.floor(Math.random() * descs.length)], mediaUrl: thumb, timestamp: Date.now(), createdAt: selectedDate });
          URL.revokeObjectURL(url);
        };
      };
      vid.load();
    };
    inp.click();
  };

  const handleLocation = () => {
    const save = (addr: string, lat?: number, lng?: number) => addFrag({ id: genId(), date: selectedDate, type: 'location', content: addr, location: { address: addr, lat, lng }, timestamp: Date.now(), createdAt: selectedDate });
    if (navigator.geolocation) { navigator.geolocation.getCurrentPosition(p => save(getMockLocation() + '（已定位）', p.coords.latitude, p.coords.longitude), () => save(getMockLocation())); }
    else save(getMockLocation());
  };

  const handleAI = () => {
    const frags = storageFragsByDate(selectedDate);
    storageSaveDaily({ date: selectedDate, fragments: frags, aiSummary: generateAISummary(frags), mood: 'happy', tags: ['AI整理'], generatedAt: Date.now() });
    storageSaveLetter({ id: genId(), type: 'daily', title: '今日小结 · ' + selectedDate, content: generateDailyLetter(), date: selectedDate, isRead: false, createdAt: Date.now() });
    alert('✨ AI 整理完成！今天的碎片已整合成完整日记，私信里有新信件～');
  };

  const delFrag = (id: string) => { storageDeleteFragment(id); reload(); };
  const rev = [...fragments].reverse();

  const typeIcon: Record<string, string> = { text: '✏️', voice: '🎙️', photo: '📷', video: '🎬', location: '📍' };
  const typeLabel: Record<string, string> = { text: '文字', voice: '语音', photo: '图片', video: '视频', location: '定位' };

  return (
    <div style={{ background: C.card, borderTop: `0.5px solid ${C.border}`, flexShrink: 0 }}>
      {/* 日期选择器 */}
      <div style={{ display: 'flex', alignItems: 'center', padding: '8px 8px 6px 12px', gap: 4 }}>
        <div style={{ flex: 1, overflowX: 'auto', display: 'flex', gap: 2, scrollbarWidth: 'none' }}>
          {dates.map(date => {
            const isSel = date === selectedDate, isFut = date > today;
            return (
              <button key={date} onClick={() => !isFut && setSelectedDate(date)} disabled={isFut}
                style={{ minWidth: 44, padding: '4px 6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, background: 'transparent', border: isSel ? `1.5px solid ${C.rose}` : '1.5px solid transparent', borderRadius: 10, cursor: isFut ? 'default' : 'pointer', position: 'relative', transition: 'border-color 0.15s' }}>
                <span style={{ fontSize: isSel ? 17 : 13, fontWeight: isSel ? 700 : 500, color: isFut ? 'rgba(92,61,46,0.28)' : isSel ? C.rose : C.brown, fontFamily: "'Caveat', cursive" }}>
                  {formatShortDate(date)}
                </span>
                <span style={{ fontSize: 10, color: isFut ? 'rgba(92,61,46,0.25)' : isSel ? C.rose : C.muted }}>{getDayOfWeek(date)}</span>
              </button>
            );
          })}
        </div>
        <button onClick={() => setExpanded(e => !e)} style={{ flexShrink: 0, padding: '4px 10px', background: C.light, border: 'none', borderRadius: 12, fontSize: 11, color: C.brown, cursor: 'pointer', marginLeft: 4 }}>
          {expanded ? '收起' : '展开'}
        </button>
      </div>

      {/* 输入区 */}
      {!isFuture && (
        <div style={{ padding: '0 14px 10px', borderTop: `0.5px solid ${C.border}` }}>
          <textarea
            value={inputText} onChange={e => setInputText(e.target.value)}
            placeholder="记录此刻……想法、心情、路过的风景"
            rows={2}
            style={{ width: '100%', marginTop: 8, background: C.inputBg, borderLeft: `3px solid rgba(196,112,106,0.4)`, borderRadius: '0 10px 10px 0', padding: '8px 12px', fontSize: 15, color: C.brown, lineHeight: 1.6, resize: 'none', minHeight: 54, outline: 'none' }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleText(); } }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            {[
              { label: isRecording ? `${recSec}s 停止` : '🎙️ 语音', action: handleVoice, active: isRecording },
              { label: '📷 图片', action: handlePhoto },
              { label: '🎬 视频', action: handleVideo },
              { label: '📍 定位', action: handleLocation },
            ].map(btn => (
              <button key={btn.label} onClick={btn.action} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', background: btn.active ? C.rose : C.light, border: btn.active ? `1px solid ${C.rose}` : '1px solid transparent', borderRadius: 16, fontSize: 12, color: btn.active ? '#fff' : C.brown, cursor: 'pointer', transition: 'all 0.15s' }}>
                {btn.label}
              </button>
            ))}
            <button onClick={handleText} disabled={!inputText.trim()} style={{ marginLeft: 'auto', padding: '5px 16px', background: inputText.trim() ? C.rose : C.light, border: 'none', borderRadius: 16, fontSize: 13, fontWeight: 600, color: inputText.trim() ? '#fff' : C.muted, cursor: inputText.trim() ? 'pointer' : 'default', transition: 'all 0.15s' }}>
              记下来
            </button>
          </div>
        </div>
      )}

      {/* 碎片列表（展开） */}
      {expanded && (
        <div style={{ borderTop: `0.5px solid ${C.border}`, maxHeight: 300, overflowY: 'auto', padding: '8px 14px 12px' }}>
          {isFuture ? (
            <p style={{ textAlign: 'center', color: C.muted, fontSize: 13, padding: 12 }}>未来的日子还没到来 ✨</p>
          ) : rev.length === 0 ? (
            <p style={{ textAlign: 'center', color: C.muted, fontSize: 13, padding: 12 }}>今天还没有记录，开始吧～</p>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: C.brown, opacity: 0.7 }}>今日碎片 {rev.length} 条</span>
                {rev.length >= 2 && <button onClick={handleAI} style={{ padding: '3px 12px', background: 'rgba(196,112,106,0.1)', border: `1px solid ${C.rose}`, borderRadius: 16, fontSize: 11, fontWeight: 600, color: C.rose, cursor: 'pointer' }}>✨ AI 整理</button>}
              </div>
              {rev.map(frag => (
                <div key={frag.id} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <div style={{ width: 26, height: 26, borderRadius: 13, background: 'rgba(196,112,106,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2, fontSize: 13 }}>
                    {typeIcon[frag.type]}
                  </div>
                  <div style={{ flex: 1, background: C.card, borderRadius: 10, padding: '8px 10px', borderLeft: `2px solid rgba(196,112,106,0.3)`, boxShadow: C.shadow }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontSize: 10, background: C.light, padding: '1px 6px', borderRadius: 4, color: C.brown, opacity: 0.7 }}>{typeLabel[frag.type]}</span>
                      <button onClick={() => delFrag(frag.id)} style={{ fontSize: 14, color: C.muted, background: 'transparent', border: 'none', cursor: 'pointer', padding: '0 2px' }}>×</button>
                    </div>
                    <p style={{ fontSize: 13, color: C.brown, lineHeight: 1.5, margin: 0, wordBreak: 'break-all', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } as any}>{frag.content}</p>
                    {frag.mediaUrl && <img src={frag.mediaUrl} alt="" style={{ width: '100%', borderRadius: 7, marginTop: 6, maxHeight: 120, objectFit: 'cover' }} />}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
};

// ── PageHeader ─────────────────────────────────────────────
const PageHeader: React.FC<{ title: string; subtitle?: string; right?: React.ReactNode }> = ({ title, subtitle, right }) => (
  <div style={{ padding: '16px 20px 12px', background: C.card, borderBottom: `0.5px solid ${C.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
    <div>
      <div style={{ fontSize: 20, fontWeight: 700, color: C.brown, fontFamily: "'Caveat', cursive" }}>{title}</div>
      {subtitle && <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{subtitle}</div>}
    </div>
    {right}
  </div>
);

// ── Sheet (Modal) ──────────────────────────────────────────
const Sheet: React.FC<{ open: boolean; onClose: () => void; title: string; children: React.ReactNode }> = ({ open, onClose, title, children }) => {
  if (!open) return null;
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 100, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: C.card, borderRadius: '22px 22px 0 0', padding: '16px 20px 40px', maxHeight: '87vh', width: '100%', maxWidth: 430, display: 'flex', flexDirection: 'column', gap: 0 }} onClick={e => e.stopPropagation()}>
        <div style={{ width: 36, height: 4, borderRadius: 2, background: 'rgba(92,61,46,0.2)', alignSelf: 'center', marginBottom: 16 }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 17, fontWeight: 700, color: C.brown, fontFamily: "'Caveat', cursive", flex: 1, marginRight: 12, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{title}</span>
          <button onClick={onClose} style={{ fontSize: 20, color: C.brown, background: 'transparent', border: 'none', cursor: 'pointer', flexShrink: 0 }}>×</button>
        </div>
        <div style={{ overflowY: 'auto', flex: 1 }}>{children}</div>
      </div>
    </div>
  );
};

// ── LettersTab ──────────────────────────────────────────────
const LettersTab: React.FC = () => {
  const [letters, setLetters] = useState<AILetter[]>([]);
  const [sel, setSel] = useState<AILetter | null>(null);
  useEffect(() => { setLetters(storageGetLetters().sort((a, b) => b.createdAt - a.createdAt)); }, []);

  const open = (l: AILetter) => { storageMarkLetterRead(l.id); setSel({ ...l, isRead: true }); setLetters(p => p.map(x => x.id === l.id ? { ...x, isRead: true } : x)); };

  const gen = () => {
    const types: AILetter['type'][] = ['daily', 'weekly', 'monthly'];
    const type = types[Math.floor(Math.random() * types.length)];
    const content = type === 'daily' ? generateDailyLetter() : type === 'weekly' ? generateWeeklyLetter() : generateMonthlyLetter();
    const titleMap = { daily: '今日小结', weekly: '本周复盘', monthly: '月度报告', annual: '年度总结' };
    const l: AILetter = { id: genId(), type, title: titleMap[type] + ' · ' + getTodayStr(), content, date: getTodayStr(), isRead: false, createdAt: Date.now() };
    storageSaveLetter(l); setLetters(p => [l, ...p]);
  };

  const emojiMap: Record<string, string> = { daily: '✉️', weekly: '📊', monthly: '📅', annual: '🏆' };
  const labelMap: Record<string, string> = { daily: '日报', weekly: '周报', monthly: '月报', annual: '年报' };

  return (
    <div style={{ ...S.fill, background: C.bg }}>
      <PageHeader title="AI 私信" subtitle="只给你，关于你的生活" right={
        <button onClick={gen} style={{ fontSize: 24, background: 'transparent', border: 'none', cursor: 'pointer' }}>➕</button>
      } />
      {letters.length === 0 ? (
        <div style={{ ...S.center, flex: 1, flexDirection: 'column', gap: 12, padding: 32 }}>
          <span style={{ fontSize: 52 }}>💌</span>
          <p style={{ fontSize: 17, fontWeight: 600, color: C.brown, textAlign: 'center' }}>还没有 AI 私信</p>
          <p style={{ fontSize: 13, color: C.muted, textAlign: 'center', lineHeight: 1.6 }}>记录几条碎片后，AI 会在每日零点生成专属信件</p>
          <button onClick={gen} style={{ padding: '10px 24px', background: C.rose, border: 'none', borderRadius: 20, fontSize: 14, fontWeight: 600, color: '#fff', cursor: 'pointer', marginTop: 4 }}>立即生成一封</button>
        </div>
      ) : (
        <div style={{ ...S.scroll, padding: '16px 16px 32px' }}>
          {letters.map(l => (
            <div key={l.id} onClick={() => open(l)} style={{ ...S.card, display: 'flex', padding: 14, marginBottom: 10, cursor: 'pointer', borderLeft: !l.isRead ? `3px solid ${C.rose}` : undefined, background: C.card }}>
              <div style={{ position: 'relative', marginRight: 12, flexShrink: 0 }}>
                <span style={{ fontSize: 28 }}>{emojiMap[l.type]}</span>
                {!l.isRead && <div style={{ position: 'absolute', top: 0, right: -2, width: 8, height: 8, borderRadius: 4, background: C.rose }} />}
              </div>
              <div style={{ flex: 1, overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontSize: 11, background: 'rgba(196,112,106,0.12)', padding: '2px 8px', borderRadius: 10, color: C.rose, fontWeight: 600 }}>{labelMap[l.type]}</span>
                  <span style={{ fontSize: 11, color: C.muted }}>{l.date}</span>
                </div>
                <p style={{ fontSize: 14, fontWeight: 600, color: C.brown, marginBottom: 4, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{l.title}</p>
                <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' } as any}>{l.content}</p>
              </div>
            </div>
          ))}
        </div>
      )}
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel?.title || ''}>
        <p style={{ fontSize: 12, color: C.muted, marginBottom: 16 }}>{sel?.date}</p>
        <p style={{ fontSize: 15, color: C.brown, lineHeight: 1.8, whiteSpace: 'pre-wrap' }}>{sel?.content}</p>
      </Sheet>
    </div>
  );
};

// ── ArchiveTab ──────────────────────────────────────────────
const ArchiveTab: React.FC = () => {
  const [dailies, setDailies] = useState<DailyDiary[]>([]);
  const [sel, setSel] = useState<DailyDiary | null>(null);
  useEffect(() => { setDailies(storageGetDailies().sort((a, b) => b.date.localeCompare(a.date))); }, []);
  const moodEmoji: Record<string, string> = { happy: '😊', sad: '😢', excited: '🥳', anxious: '😰', neutral: '😐' };

  return (
    <div style={{ ...S.fill, background: C.bg }}>
      <PageHeader title="日记档案" subtitle={`共 ${dailies.length} 天的记忆`} />
      {dailies.length === 0 ? (
        <div style={{ ...S.center, flex: 1, flexDirection: 'column', gap: 12, padding: 32 }}>
          <span style={{ fontSize: 52 }}>📚</span>
          <p style={{ fontSize: 17, fontWeight: 600, color: C.brown, textAlign: 'center' }}>档案还是空的</p>
          <p style={{ fontSize: 13, color: C.muted, textAlign: 'center', lineHeight: 1.6 }}>记录碎片后点「AI整理」，完整日记将归档到这里</p>
        </div>
      ) : (
        <div style={{ ...S.scroll, padding: '16px 16px 32px' }}>
          {dailies.map(d => (
            <div key={d.date} style={{ display: 'flex', marginBottom: 14, gap: 12, cursor: 'pointer' }} onClick={() => setSel(d)}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 32, flexShrink: 0 }}>
                <span style={{ fontSize: 22, marginBottom: 4 }}>{moodEmoji[d.mood || 'neutral']}</span>
                <div style={{ width: 1.5, flex: 1, background: 'rgba(92,61,46,0.15)', minHeight: 20 }} />
              </div>
              <div style={{ ...S.card, flex: 1, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 14, fontWeight: 600, color: C.brown }}>{formatDisplayDate(d.date)}</span>
                  <span style={{ fontSize: 11, color: C.muted, background: C.light, padding: '2px 7px', borderRadius: 8 }}>{d.fragments.length} 条</span>
                </div>
                <p style={{ fontSize: 13, color: C.brown, lineHeight: 1.6, marginBottom: 8, opacity: 0.8, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } as any}>{d.aiSummary || '暂无 AI 总结'}</p>
                {d.tags && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {d.tags.slice(0, 4).map(tag => (
                      <span key={tag} style={{ fontSize: 11, color: C.rose, background: 'rgba(196,112,106,0.1)', padding: '2px 8px', borderRadius: 10, border: `0.5px solid ${C.roseBorder}` }}>{tag}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel ? formatDisplayDate(sel.date) : ''}>
        {sel?.aiSummary && (
          <div style={{ background: 'rgba(196,112,106,0.1)', borderRadius: 12, padding: 14, marginBottom: 14, border: `0.5px solid ${C.roseBorder}` }}>
            <p style={{ fontSize: 12, fontWeight: 600, color: C.rose, marginBottom: 6 }}>✨ AI 日记</p>
            <p style={{ fontSize: 14, color: C.brown, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{sel.aiSummary}</p>
          </div>
        )}
        <p style={{ fontSize: 13, fontWeight: 600, color: C.brown, marginBottom: 10, opacity: 0.65 }}>原始碎片 {sel?.fragments.length || 0} 条</p>
        {sel?.fragments.map(f => (
          <div key={f.id} style={{ background: C.inputBg, borderRadius: 8, padding: 10, marginBottom: 8, borderLeft: `2px solid rgba(196,112,106,0.3)` }}>
            <span style={{ fontSize: 11, color: C.muted, display: 'block', marginBottom: 3 }}>{f.type === 'text' ? '文字' : f.type === 'voice' ? '语音' : f.type === 'photo' ? '图片' : f.type === 'video' ? '视频' : '定位'}</span>
            <p style={{ fontSize: 13, color: C.brown, lineHeight: 1.5, margin: 0 }}>{f.content}</p>
            {f.mediaUrl && <img src={f.mediaUrl} alt="" style={{ width: '100%', borderRadius: 7, marginTop: 8, maxHeight: 130, objectFit: 'cover' }} />}
          </div>
        ))}
      </Sheet>
    </div>
  );
};

// ── AskTab ──────────────────────────────────────────────────
const AskTab: React.FC = () => {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [pendingImgs, setPendingImgs] = useState<string[]>([]);
  const [voiceRec, setVoiceRec] = useState(false);
  const [voiceSec, setVoiceSec] = useState(0);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const srRef = useRef<any>(null);
  const vTimerRef = useRef<any>(null);
  const QUICK = ['我最近去了哪些地方？', '帮我分析我的生活习惯', '我最近的心情怎么样？', '我有哪些重复行为？', '上周吃了什么好吃的？'];

  useEffect(() => {
    const stored = storageGetChats();
    setMessages(stored);
    if (!stored.length) {
      const w: ChatMsg = { id: genId(), role: 'ai', content: '你好！我是你的 AI 记忆助手 🧠\n\n我可以帮你回溯过去的生活记录，分析你的生活习惯，陪你自由聊天。\n\n支持文字、语音提问，也可以上传图片问我「这是哪家店？」', timestamp: Date.now() };
      storageSaveChat(w); setMessages([w]);
    }
  }, []);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, isThinking]);

  // 粘贴图片
  useEffect(() => {
    const handler = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          e.preventDefault();
          const file = items[i].getAsFile(); if (!file) continue;
          const reader = new FileReader();
          reader.onload = ev => { const uri = ev.target?.result as string; if (uri) setPendingImgs(p => [...p, uri]); };
          reader.readAsDataURL(file);
        }
      }
    };
    document.addEventListener('paste', handler);
    return () => document.removeEventListener('paste', handler);
  }, []);

  const pickImg = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true;
    inp.onchange = () => { Array.from(inp.files || []).forEach(file => { const r = new FileReader(); r.onload = ev => { const uri = ev.target?.result as string; if (uri) setPendingImgs(p => [...p, uri]); }; r.readAsDataURL(file); }); };
    inp.click();
  };

  const voiceAsk = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (voiceRec) { srRef.current?.stop(); clearInterval(vTimerRef.current); setVoiceRec(false); return; }
    if (!SR) { alert('当前环境不支持语音，请使用文字提问'); return; }
    const r = new SR(); r.lang = 'zh-CN'; srRef.current = r;
    r.onstart = () => { setVoiceRec(true); setVoiceSec(0); vTimerRef.current = setInterval(() => setVoiceSec(s => s + 1), 1000); };
    r.onresult = (e: any) => { clearInterval(vTimerRef.current); setVoiceRec(false); send(e.results[0][0].transcript); };
    r.onerror = r.onend = () => { clearInterval(vTimerRef.current); setVoiceRec(false); };
    r.start();
  };

  const send = async (text?: string) => {
    const q = (text || inputText).trim();
    if (!q && !pendingImgs.length) return;
    const content = q || `[发送了 ${pendingImgs.length} 张图片]`;
    const userMsg: ChatMsg = { id: genId(), role: 'user', content, images: pendingImgs.length ? [...pendingImgs] : undefined, timestamp: Date.now() };
    storageSaveChat(userMsg); setMessages(p => [...p, userMsg]);
    setInputText(''); setPendingImgs([]); setIsThinking(true);
    const hasImg = !!userMsg.images?.length;
    await new Promise(r => setTimeout(r, 1400));
    const frags = storageGetFragments();
    let reply: string;
    if (hasImg) {
      const tags = await analyzeImage(userMsg.images![0]);
      const tagStr = tags.join('、');
      reply = q ? generateAIResponse(q, frags) + '\n\n（同时分析了你上传的 ' + userMsg.images!.length + ' 张图片：' + tagStr + '）'
        : `我识别到这张图片包含：${tagStr}。\n\n根据你的记录，这类场景在你最近的日记中有相关内容，要我帮你找找吗？`;
    } else {
      reply = generateAIResponse(q, frags);
    }
    const aiMsg: ChatMsg = { id: genId(), role: 'ai', content: reply, timestamp: Date.now() };
    storageSaveChat(aiMsg); setMessages(p => [...p, aiMsg]); setIsThinking(false);
  };

  const clear = () => { storageClearChats(); const w: ChatMsg = { id: genId(), role: 'ai', content: '对话已清空，我们重新开始吧！', timestamp: Date.now() }; storageSaveChat(w); setMessages([w]); setPendingImgs([]); };
  const canSend = (inputText.trim().length > 0 || pendingImgs.length > 0) && !isThinking;

  return (
    <div style={{ ...S.fill, background: C.bg }}>
      <PageHeader title="问一问" subtitle="检索记忆 · 自由对话" right={
        <button onClick={clear} style={{ fontSize: 18, background: 'transparent', border: 'none', cursor: 'pointer', color: C.muted }}>🗑️</button>
      } />
      {/* 快捷问题 */}
      <div style={{ overflowX: 'auto', display: 'flex', gap: 8, padding: '10px 14px', borderBottom: `0.5px solid ${C.border}`, flexShrink: 0, scrollbarWidth: 'none' }}>
        {QUICK.map(q => (
          <button key={q} onClick={() => send(q)} style={{ flexShrink: 0, padding: '6px 12px', background: C.light, border: `0.5px solid ${C.roseBorder}`, borderRadius: 16, fontSize: 12, color: C.brown, cursor: 'pointer', whiteSpace: 'nowrap' }}>{q}</button>
        ))}
      </div>
      {/* 对话 */}
      <div style={{ ...S.scroll, padding: '16px 16px 12px' }}>
        {messages.map(msg => (
          <div key={msg.id} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start', alignItems: 'flex-end', gap: 8, marginBottom: 12 }}>
            {msg.role === 'ai' && (
              <div style={{ width: 28, height: 28, borderRadius: 14, background: C.brown, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 10, fontWeight: 700, color: '#fff' }}>AI</div>
            )}
            <div style={{ maxWidth: '76%', borderRadius: 16, padding: '10px 14px', background: msg.role === 'user' ? C.rose : C.card, borderBottomRightRadius: msg.role === 'user' ? 4 : 16, borderBottomLeftRadius: msg.role === 'ai' ? 4 : 16, border: msg.role === 'ai' ? `1px solid ${C.border}` : 'none', boxShadow: msg.role === 'ai' ? C.shadow : 'none' }}>
              {msg.images?.map((uri, i) => <img key={i} src={uri} alt="" style={{ width: 80, height: 80, borderRadius: 8, objectFit: 'cover', marginRight: 4, marginBottom: 6 }} />)}
              {msg.content && <p style={{ fontSize: 14, lineHeight: 1.6, color: msg.role === 'user' ? '#fff' : C.brown, margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{msg.content}</p>}
            </div>
          </div>
        ))}
        {isThinking && (
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, marginBottom: 12 }}>
            <div style={{ width: 28, height: 28, borderRadius: 14, background: C.brown, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: '#fff' }}>AI</div>
            <div style={{ padding: '10px 14px', background: C.card, borderRadius: 16, borderBottomLeftRadius: 4, border: `1px solid ${C.border}` }}>
              <p style={{ fontSize: 14, color: C.muted, margin: 0 }}>正在思考……</p>
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>
      {/* 输入区 */}
      <div style={{ borderTop: `0.5px solid ${C.border}`, background: C.card, flexShrink: 0, paddingBottom: 4 }}>
        {pendingImgs.length > 0 && (
          <div style={{ padding: '8px 12px 4px', borderBottom: `0.5px solid ${C.border}`, overflowX: 'auto', display: 'flex', gap: 8, scrollbarWidth: 'none' }}>
            {pendingImgs.map((uri, i) => (
              <div key={i} style={{ position: 'relative', flexShrink: 0 }}>
                <img src={uri} alt="" style={{ width: 60, height: 60, borderRadius: 8, objectFit: 'cover' }} />
                <button onClick={() => setPendingImgs(p => p.filter((_, j) => j !== i))} style={{ position: 'absolute', top: -4, right: -4, width: 16, height: 16, borderRadius: 8, background: C.brown, color: '#fff', border: 'none', cursor: 'pointer', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'flex-end', padding: '8px 10px 4px', gap: 6 }}>
          <button onClick={pickImg} style={{ width: 34, height: 34, borderRadius: 17, background: C.light, border: 'none', cursor: 'pointer', fontSize: 16, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>📷</button>
          <button onClick={voiceAsk} style={{ width: 34, height: 34, borderRadius: 17, background: voiceRec ? C.rose : C.light, border: 'none', cursor: 'pointer', fontSize: 16, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {voiceRec ? `${voiceSec}s` : '🎙️'}
          </button>
          <textarea
            value={voiceRec ? `录音中 ${voiceSec}s…` : inputText} onChange={e => setInputText(e.target.value)}
            placeholder="问我关于你的记忆……支持粘贴图片" rows={1}
            disabled={voiceRec}
            style={{ flex: 1, background: C.inputBg, borderRadius: 16, padding: '8px 12px', fontSize: 14, color: C.brown, borderLeft: `2px solid rgba(196,112,106,0.35)`, minHeight: 36, maxHeight: 90, resize: 'none', lineHeight: 1.5, overflowY: 'auto' }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
          />
          <button onClick={() => send()} disabled={!canSend} style={{ flexShrink: 0, padding: '8px 16px', background: canSend ? C.rose : C.light, border: 'none', borderRadius: 16, fontSize: 13, fontWeight: 600, color: canSend ? '#fff' : C.muted, cursor: canSend ? 'pointer' : 'default', transition: 'all 0.15s' }}>发送</button>
        </div>
      </div>
    </div>
  );
};

// ── TreasureTab ─────────────────────────────────────────────
const CATS: { key: TreasureCategory; label: string; emoji: string }[] = [
  { key: 'places', label: '地点', emoji: '📍' },
  { key: 'restaurants', label: '探店', emoji: '🍽️' },
  { key: 'music', label: '音乐', emoji: '🎵' },
  { key: 'books_films', label: '书影', emoji: '📚' },
];

const TreasureTab: React.FC = () => {
  const [items, setItems] = useState<TreasureItem[]>([]);
  const [cat, setCat] = useState<TreasureCategory>('places');
  const [showAdd, setShowAdd] = useState(false);
  const [editItem, setEditItem] = useState<TreasureItem | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  const reload = () => setItems(storageGetTreasure().sort((a, b) => b.createdAt - a.createdAt));
  useEffect(() => { reload(); }, []);

  const filtered = items.filter(i => i.category === cat);
  const catLabel = CATS.find(c => c.key === cat)?.label || '';

  const save = () => {
    if (!name.trim()) return;
    storageSaveTreasureItem({ id: editItem?.id || genId(), category: cat, name: name.trim(), description: desc.trim() || undefined, date: getTodayStr(), createdAt: editItem?.createdAt || Date.now() });
    reload(); setShowAdd(false); setEditItem(null); setName(''); setDesc('');
  };

  const edit = (item: TreasureItem) => { setEditItem(item); setName(item.name); setDesc(item.description || ''); setShowAdd(true); };
  const del = (id: string) => { storageDeleteTreasureItem(id); reload(); };

  return (
    <div style={{ ...S.fill, background: C.bg }}>
      <PageHeader title="宝库" subtitle="AI 提取 · 手动补充" right={
        <button onClick={() => { setEditItem(null); setName(''); setDesc(''); setShowAdd(true); }} style={{ fontSize: 24, background: 'transparent', border: 'none', cursor: 'pointer' }}>➕</button>
      } />
      {/* 分类 */}
      <div style={{ display: 'flex', padding: '10px 12px', gap: 8, borderBottom: `0.5px solid ${C.border}`, flexShrink: 0 }}>
        {CATS.map(c => (
          <button key={c.key} onClick={() => setCat(c.key)} style={{ flex: 1, padding: '8px 4px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, background: cat === c.key ? 'rgba(196,112,106,0.15)' : C.light, border: cat === c.key ? `1px solid ${C.rose}` : '1px solid transparent', borderRadius: 12, cursor: 'pointer', transition: 'all 0.15s' }}>
            <span style={{ fontSize: 18 }}>{c.emoji}</span>
            <span style={{ fontSize: 11, color: cat === c.key ? C.rose : C.brown, fontWeight: cat === c.key ? 600 : 400, opacity: cat === c.key ? 1 : 0.65 }}>{c.label}</span>
          </button>
        ))}
      </div>
      {filtered.length === 0 ? (
        <div style={{ ...S.center, flex: 1, flexDirection: 'column', gap: 12, padding: 32 }}>
          <span style={{ fontSize: 52 }}>{CATS.find(c => c.key === cat)?.emoji}</span>
          <p style={{ fontSize: 17, fontWeight: 600, color: C.brown, textAlign: 'center' }}>还没有{catLabel}记录</p>
          <p style={{ fontSize: 13, color: C.muted, textAlign: 'center', lineHeight: 1.6 }}>AI 会自动从日记中提取，或点右上角手动添加</p>
        </div>
      ) : (
        <div style={{ ...S.scroll, padding: '16px 16px 32px' }}>
          {filtered.map(item => (
            <div key={item.id} style={{ ...S.card, display: 'flex', alignItems: 'center', padding: 14, marginBottom: 10 }}>
              <span style={{ fontSize: 26, marginRight: 12 }}>{CATS.find(c => c.key === item.category)?.emoji}</span>
              <div style={{ flex: 1, overflow: 'hidden' }}>
                <p style={{ fontSize: 15, fontWeight: 600, color: C.brown, marginBottom: 3, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{item.name}</p>
                {item.description && <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' } as any}>{item.description}</p>}
                {item.date && <p style={{ fontSize: 11, color: C.brown, opacity: 0.4, marginTop: 2 }}>{item.date}</p>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingLeft: 8 }}>
                <button onClick={() => edit(item)} style={{ fontSize: 16, background: 'transparent', border: 'none', cursor: 'pointer', color: C.muted }}>✏️</button>
                <button onClick={() => del(item.id)} style={{ fontSize: 16, background: 'transparent', border: 'none', cursor: 'pointer', color: C.muted }}>🗑️</button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Sheet open={showAdd} onClose={() => setShowAdd(false)} title={`${editItem ? '编辑' : '新增'} ${catLabel}`}>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="名称" style={{ width: '100%', background: C.inputBg, borderRadius: '0 10px 10px 0', borderLeft: `3px solid rgba(196,112,106,0.4)`, padding: '12px 14px', fontSize: 15, color: C.brown, marginBottom: 12, display: 'block' }} />
        <textarea value={desc} onChange={e => setDesc(e.target.value)} placeholder="描述（选填）" rows={3} style={{ width: '100%', background: C.inputBg, borderRadius: '0 10px 10px 0', borderLeft: `3px solid rgba(196,112,106,0.4)`, padding: '12px 14px', fontSize: 15, color: C.brown, marginBottom: 12, display: 'block', resize: 'none' }} />
        <button onClick={save} disabled={!name.trim()} style={{ width: '100%', padding: '14px', background: name.trim() ? C.rose : C.light, border: 'none', borderRadius: 24, fontSize: 16, fontWeight: 700, color: name.trim() ? '#fff' : C.muted, cursor: name.trim() ? 'pointer' : 'default', marginTop: 8 }}>
          {editItem ? '保存修改' : '添加'}
        </button>
      </Sheet>
    </div>
  );
};
