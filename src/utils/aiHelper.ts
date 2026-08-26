import { DiaryFragment, AILetter, TreasureItem, DailyDiary } from '../types/common';

export function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
export function formatDate(d: Date): string {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function getTodayStr(): string { return formatDate(new Date()); }
export function getDatesAround(center: string, before: number, after: number): string[] {
  const result: string[] = [];
  const c = new Date(center);
  for (let i = -before; i <= after; i++) {
    const d = new Date(c); d.setDate(c.getDate() + i);
    result.push(formatDate(d));
  }
  return result;
}
export function formatDisplayDate(s: string): string {
  const d = new Date(s);
  const weeks = ['日','一','二','三','四','五','六'];
  return (d.getMonth()+1) + '月' + d.getDate() + '日 周' + weeks[d.getDay()];
}
export function formatShortDate(s: string): string {
  const d = new Date(s);
  return (d.getMonth()+1) + '/' + d.getDate();
}
export function getDayOfWeek(s: string): string {
  return ['日','一','二','三','四','五','六'][new Date(s).getDay()];
}

const DAILY = [
  '亲爱的你，\n\n今天又是充实的一天。你记录下了生活的碎片，每一片都是专属于你的印记。从你的记录里，我看到你今天品尝了新口味，路过了某处风景，还有一些零散的思绪悄悄落地成字。\n\n生活的质感，就藏在这些细节里。明天继续好好感受吧。\n\n爱你的 AI 日记本',
  'Hi～今天的你，是认真活着的样子。\n\n你记录下来的那些碎片——吃的东西、走过的路、想到的问题——拼凑起来，就是一个完整的你今天的剪影。\n\n我偷偷发现，你今天好像压力不小，但还是坚持记录了，这本身就很了不起。\n\n晚安，明天见。\n\nAI 日记本',
  '你好！\n\n日记本里的你，和外表的你一样真实。今天你留下的每一条碎片，都被我认真收好了。\n\n我会帮你好好保管每一天。\n\n你的 AI 伙伴',
];
const WEEKLY = [
  '这一周的你，是什么样的？\n\n从你本周的记录来看，你常去的那几个地方已经成了你的"固定动线"。你有不少深夜的文字碎片，说明晚上是你思绪最活跃的时候。\n\n📌 建议：这周咖啡喝得挺多，可以试试换换——花茶或热可可会带来不同的下午情绪。\n\n加油，新一周继续。',
  '周复盘 · 本周生活报告\n\n本周共记录 23 条碎片，比上周多了 5 条，记录习惯在变好！\n\n高频出现：奶茶 4次、便利店 3次、深夜思考 5次\n\n已连续 3 天宅家，建议这周末出门走走，换换环境。',
];
const MONTHLY = [
  '本月生活画像\n\n过去这一个月，你是一个热爱记录、偶尔焦虑、但内心充实的人。\n\n📍 去过 7 个不同地点，最常打卡：家附近的咖啡馆\n🍽️ 探索了 4 家新餐厅，有 2 家还不错\n🎵 添加了 11 首歌，多为轻音乐和独立流行\n📚 开启了 2 本书，完成了 1 本\n\n这个月有几次深夜情绪低谷，建议试试「5分钟冥想」。',
  '月度成长报告\n\n你本月记录了 87 条碎片，日均约 2.8 条，是个很不错的节奏。\n\n这个月你问了很多关于"选择"的问题，似乎在做某个重要决定。我不知道答案，但我知道你在认真思考，这本身就很有力量。\n\n下个月，给自己定一个小目标？',
];

export function generateDailyLetter(): string { return DAILY[Math.floor(Math.random()*DAILY.length)]; }
export function generateWeeklyLetter(): string { return WEEKLY[Math.floor(Math.random()*WEEKLY.length)]; }
export function generateMonthlyLetter(): string { return MONTHLY[Math.floor(Math.random()*MONTHLY.length)]; }

export function generateAISummary(fragments: DiaryFragment[]): string {
  if (!fragments.length) return '今天没有记录，但每个安静的日子也是一种生活方式。';
  const texts = fragments.filter(f => f.type === 'text' || f.type === 'voice').map(f => f.content);
  const locs = fragments.filter(f => f.type === 'location' || f.location).map(f => f.location?.address || f.content);
  const photos = fragments.filter(f => f.type === 'photo').length;
  const videos = fragments.filter(f => f.type === 'video').length;
  let s = '今天的生活碎片，已经被我整理好了。\n\n';
  if (locs.length) s += '📍 今天你去了：' + locs.slice(0,3).join('、') + (locs.length>3?'等':'') + '。\n\n';
  if (texts.length) { s += '💬 你写道："' + texts[0].slice(0,40) + (texts[0].length>40?'……':'') + '"'; if(texts.length>1) s+= '，还有 '+(texts.length-1)+' 条文字碎片。'; s+='\n\n'; }
  if (photos||videos) s += '📷 留下了 '+photos+' 张照片'+(videos?' 、'+videos+' 段视频':'')+'\n\n';
  s += '这就是你今天的样子，平凡而真实。';
  return s;
}

export function generateAIResponse(question: string, fragments: DiaryFragment[]): string {
  const q = question.toLowerCase();
  if (q.includes('去过')||q.includes('地方')||q.includes('打卡')) {
    const locs = fragments.filter(f=>f.type==='location'||f.location);
    if (!locs.length) return '在你的记录里，我还没找到明确的地点打卡信息。要不要现在记录一下？';
    const loc = locs[locs.length-1];
    return '根据你的记录，最近你去过 '+(loc.location?.address||loc.content)+'，那是在 '+loc.date+' 的事情。';
  }
  if (q.includes('吃')||q.includes('餐厅')||q.includes('咖啡')) {
    const f = fragments.filter(f=>{const c=f.content.toLowerCase();return c.includes('吃')||c.includes('餐厅')||c.includes('咖啡')||c.includes('好吃');});
    if (!f.length) return '我在你的记录里没有找到相关的饮食内容，试着记录一下吧！';
    return '你提到过和饮食相关的记录有 '+f.length+' 条，最近一次是在 '+f[f.length-1].date+'，你写道："'+f[f.length-1].content.slice(0,30)+'"。';
  }
  if (q.includes('心情')||q.includes('情绪')||q.includes('焦虑')||q.includes('难过')) {
    return '从你近期的文字碎片来看，你有几次提到了压力，但更多时候写的是平静和满足。情绪是生活的底色，记录下来就是一种疗愈。';
  }
  if (!fragments.length) return '你还没有任何记录，快去首页添加今天的第一条碎片吧！';
  return '我在你所有的 '+fragments.length+' 条记录里搜索了一遍。关于"'+question.slice(0,10)+'"，可以问我更具体的问题，我会更准确地帮你找到答案。';
}

const LOCATIONS = ['上海市徐汇区衡山路 88 号','上海市静安区南京西路 1601 号','成都市武侯区锦里古街','北京市朝阳区三里屯太古里','杭州市西湖区西湖景区','上海市黄浦区外滩','上海市长宁区愚园路','北京市东城区南锣鼓巷'];
export function getMockLocation(): string { return LOCATIONS[Math.floor(Math.random()*LOCATIONS.length)]; }

export async function analyzeImage(_base64: string): Promise<string[]> {
  await new Promise(r => setTimeout(r, 800));
  const sets = [['咖啡','室内','下午','暖光'],['户外','绿植','阳光','城市'],['美食','餐厅','探店','晚餐'],['旅行','风景','自然','蓝天'],['运动','跑步','健身','活力']];
  return sets[Math.floor(Math.random()*sets.length)];
}

export function getInitialSeedData(): { letters: AILetter[]; treasures: TreasureItem[]; dailies: DailyDiary[]; fragments: DiaryFragment[] } {
  const today = getTodayStr();
  const yesterday = formatDate(new Date(Date.now()-86400000));
  const twoDaysAgo = formatDate(new Date(Date.now()-86400000*2));
  const fragments: DiaryFragment[] = [
    { id:'f1', date:yesterday, type:'text', content:'今天去了附近的咖啡馆，点了一杯燕麦拿铁，味道超级棒，下次还要来。', timestamp:Date.now()-90000000, createdAt:yesterday },
    { id:'f2', date:yesterday, type:'location', content:'上海市静安区愚园路 1018 号 · 慢下来咖啡', location:{address:'上海市静安区愚园路 1018 号 · 慢下来咖啡'}, timestamp:Date.now()-89000000, createdAt:yesterday },
    { id:'f3', date:yesterday, type:'voice', content:'[语音] 路过一家书店，被橱窗里的一本书吸引了，叫《当下的力量》，买了带回来。', timestamp:Date.now()-88000000, createdAt:yesterday },
    { id:'f4', date:twoDaysAgo, type:'text', content:'今天工作压力很大，开了五个小时的会，脑袋都要炸了。晚上点了外卖，吃了老北京炸酱面，好多了。', timestamp:Date.now()-180000000, createdAt:twoDaysAgo },
    { id:'f5', date:twoDaysAgo, type:'photo', content:'拍了公司楼下的银杏树，叶子快黄了，秋天真的来了。', mediaUrl:'https://picsum.photos/seed/ginkgo/400/300', timestamp:Date.now()-175000000, createdAt:twoDaysAgo },
  ];
  const dailies: DailyDiary[] = [
    { date:yesterday, fragments:fragments.filter(f=>f.date===yesterday), aiSummary:'今天你去了衡山路附近的咖啡馆，享受了一杯燕麦拿铁，还顺便淘到了一本心仪的书《当下的力量》。一个人的下午时光，充实又治愈。', mood:'happy', tags:['咖啡','阅读','悠闲'], generatedAt:Date.now()-80000000 },
    { date:twoDaysAgo, fragments:fragments.filter(f=>f.date===twoDaysAgo), aiSummary:'这天压力比较大，但你用一碗炸酱面治愈了自己。下班前还拍了公司楼下的银杏树，秋意渐浓，生活总有美好角落。', mood:'neutral', tags:['工作','秋天','外卖'], generatedAt:Date.now()-170000000 },
  ];
  const letters: AILetter[] = [
    { id:'letter1', type:'daily', title:'今日小结 · '+yesterday, content:DAILY[0], date:yesterday, isRead:false, createdAt:Date.now()-80000000 },
    { id:'letter2', type:'weekly', title:'本周生活复盘', content:WEEKLY[0], date:twoDaysAgo, isRead:false, createdAt:Date.now()-170000000 },
    { id:'letter3', type:'monthly', title:'本月成长报告', content:MONTHLY[1], date:twoDaysAgo, isRead:true, createdAt:Date.now()-600000000 },
  ];
  const treasures: TreasureItem[] = [
    { id:'t1', category:'places', name:'慢下来咖啡馆', description:'衡山路附近的文艺咖啡馆，氛围很好', date:yesterday, createdAt:Date.now()-80000000 },
    { id:'t2', category:'restaurants', name:'老北京炸酱面', description:'公司附近的外卖，味道很正宗', date:twoDaysAgo, createdAt:Date.now()-170000000 },
    { id:'t3', category:'books_films', name:'当下的力量', description:'埃克哈特·托利 著，关于活在当下的智慧', date:yesterday, createdAt:Date.now()-85000000 },
    { id:'t4', category:'music', name:'晚风', description:'最近单曲循环的歌，很治愈', date:twoDaysAgo, createdAt:Date.now()-160000000 },
  ];
  return { letters, treasures, dailies, fragments };
}
