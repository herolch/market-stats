'use strict';

// 시장 통계 참고용 화면. 주문·계좌 연동 기능은 없다.
// 범주(환율, 지수, 원자재 …)를 맨 위에서 고르고, 항목을 누르면 그래프가 그 항목으로 바뀐다.
//  - 환율: data/fx/summary.json + data/fx/<통화코드>.json (일별 20년, 시간별 1년)
//  - 시장 지표: data/market/summary.json + data/market/<id>.json (일별 20년)
//    시장 지표의 범주는 summary.json 의 group 값에서 만든다. 수집 항목이 늘면 화면도 따라 늘어난다.
//  - 한국·미국 경제 지표: data/ecos, data/fred (summary.json + <id>.json). 발표 주기는 일·주·월·분기
//  - 부동산 실거래가: data/realty (summary.json + <유형>/<지역코드>.json 의 월별 요약)
//    유형: apt 아파트, rh 연립·다세대, land 토지 / 지역: all 전국, 시도 2자리, 시군구 5자리
//  - 국내 ETF: data/etf/summary.json(전체 순위표용 요약 1개) + data/etf/<코드>.json(누른 종목만 불러옴)
const FX = [
  ['USD','미국 달러',1], ['EUR','유로',1], ['CNY','중국 위안',1], ['JPY','일본 엔',100],
  ['GBP','영국 파운드',1], ['CAD','캐나다 달러',1], ['AUD','호주 달러',1],
  ['NZD','뉴질랜드 달러',1], ['SGD','싱가포르 달러',1], ['HKD','홍콩 달러',1],
  ['CHF','스위스 프랑',1], ['MYR','말레이시아 링깃',1],
  ['PHP','필리핀 페소',1], ['IDR','인도네시아 루피아',100],
  ['THB','태국 바트',1], ['VND','베트남 동',100], ['TWD','대만 달러',1],
  ['INR','인도 루피',1], ['SEK','스웨덴 크로나',1], ['MXN','멕시코 페소',1]
].map(([code,name,unit]) => ({code,name,unit}));
const fxLookup = Object.fromEntries(FX.map(x=>[x.code,x]));
const FX_CAT = 'fx';
const ETF_CAT = 'etf';
const HOME_CAT = 'home';                      // 주요 지표 (처음 화면)
// 주요 지표 칸: [종류, id]. 자료가 없는 항목은 건너뛴다. 칸을 누르면 그 항목의 분류로 옮겨 간다.
// 재배포 원칙 (2026-11-27): Yahoo·네이버·Frankfurter 자료는 게시하지 않는다. 공식 자료로 바꾼다 (없는 항목은 저절로 빠짐).
const HOME_ITEMS = [['fsc','kospi'],['fx','USD'],['ecos','base_rate'],['fred','us10y'],['fred','fedfunds'],
  ['fred','wti'],['worldbank','gold'],['ecos','cpi'],['ecos','unemp_rate'],['ecos','gdp_nominal'],['realty','apt_all']];
const REALTY_CAT = 'realty';                  // 부동산 중분류 id 는 'realty:apt' 처럼 쓴다
const isRealtyCat = c => String(c).startsWith('realty:');
// 시도 순서: 특별시·광역시 → 도 (통계청 관행)
const SIDO_ORDER = ['11','26','27','28','30','31','36','41','51','43','44','52','12','29','46','47','48','50'];   // 12: 전남광주통합특별시(2026.7)
const MACRO = ['ecos','fsc','fred','worldbank','china','pop','customs','deposit','krx','finlife','kamis'];   // fsc: 금융위원회 지수·채권 (2026-11-27), worldbank: 원자재 월별   // krx: KRX 석유시장 도매 거래가 (2026-11-26)
   // bond(채권 발행)는 자료가 2019년에서 끝나 숨김 (2026-11-26)   // 경제 지표 묶음 (한국은행, FRED, 중국, 주민등록 인구, 관세청 수출입)
const MACRO_GROUP = {ecos:'kr',fsc:'fin',fred:'us',worldbank:'intl',china:'cn',pop:'pop',customs:'kr',bond:'fin',deposit:'fin',krx:'kr',finlife:'fin',kamis:'price'};
// 지표 묶음 이름 바꾸기: 관세청 첨단산업 수출입은 한국 경제 → 무역 칸에 함께 둔다
const GROUP_ALIAS = {'한국 첨단산업':'한국 무역','한국 예적금 금리':'예금·대출 금리',   // 예적금 → 예금·대출 금리 (2026-11-27)
  // 항목이 1~3개뿐인 물가·통화 중분류를 나라마다 하나로 (12-04)
  '한국 물가':'한국 물가·통화','한국 통화':'한국 물가·통화','미국 물가':'미국 물가·통화','미국 통화':'미국 물가·통화','중국 물가':'중국 물가·통화','중국 통화':'중국 물가·통화'};
const macroGroup = m => GROUP_ALIAS[m?.group]||m?.group||'기타';
// 범주 이름 바꾸기 (id 는 그대로, 보이는 이름만)
const CAT_LABEL = {'지수':'주가지수'};
const MACRO_DESC = '줄을 누르면 아래 그래프가 바뀝니다. 줄마다 지금 값, 직전 발표 대비, 최근 1년 작은 선, σ(이번 변화가 평소의 몇 배인지: 일별은 1일, 월별은 1개월, 분기·연은 1년 변화 기준)를 적었습니다. 단위가 % 인 지표(금리·성장률)의 변화는 %p입니다. 기간별 변화와 지난 10년 중 위치는 아래 그래프 위·아래에 있습니다.';
// 부동산 지표: [키, 이름, 단위, 같은 종류의 건수 키]
const REALTY_METRICS = {
  house:[['trade_ppm','매매 ㎡당','만원/㎡','trade_n'],['jeonse_ppm','전세 ㎡당','만원/㎡','jeonse_n'],
         ['trade_n','매매 건수','건',null],['jeonse_n','전세 건수','건',null]],
  land:[['trade_ppm','토지 ㎡당','만원/㎡','trade_n'],['trade_n','거래 건수','건',null]],
};
const id = (x) => document.getElementById(x);

function safeGet(k){try{return localStorage.getItem(k)}catch(_){return null}}
function safeSet(k,v){try{localStorage.setItem(k,v)}catch(_){}}
function safeRemove(k){try{localStorage.removeItem(k)}catch(_){}}

function parseSel(text){
  const m=/^(fx|market|etf|fred|ecos|china|pop|customs|bond|deposit|realty|finlife|kamis):([A-Za-z0-9_]+)$/.exec(text||'');
  return m?{kind:m[1],id:m[2]}:null;
}
const state = {
  // 처음 열 때는 늘 주요 지표·코스피로 시작한다. 지난번에 누른 항목은 기억하지 않는다.
  cat: HOME_CAT,                                       // 고른 범주
  sel: {kind:'fsc',id:'kospi'},                     // 그래프에 그릴 항목
  fx: null,                                            // data/fx/summary.json
  market: null,                                        // data/market/summary.json
  etf: null,                                           // data/etf/summary.json
  fred: null, ecos: null, realty: null,                // 미국·한국 경제 지표, 서울 아파트 실거래가
  realtyMetric: 'trade_ppm',                           // 처음엔 늘 매매 ㎡당 (지난 선택은 기억하지 않음)
  realtySido: null,                                    // 펼친 시도 (null 이면 전국·시도 칸)
  etfTab: safeGet('etfTab') ?? 'fav',                  // 펼친 ETF 분류 ('fav' 관심, 'all' 전체, '1'~'7' 분류, '' 닫힘)
  etfSort: safeGet('etfSort') || 'd1',                 // ETF 순위 기준
  etfDesc: safeGet('etfDesc') !== 'asc',               // true 면 높은 순
  etfQuery: '',                                        // ETF 검색어
  etfShow: 20,                                         // 순위표에 보이는 줄 수
  data: null,                                          // 고른 항목의 시계열 파일
  dailyYears: 10,
  hourlyDays: 365,       // 단기 보기 기간(일). 7, 30, 90, 180, 365
  hoverP: null,          // 터치한 가로 위치(0~1)
  hoverChart: null,      // 터치한 곳에 가까운 선('daily' 또는 'hourly'). 그 선에만 동그라미를 그린다
  combo: null,
  expanded: false,       // 현황 목록을 모두 펼쳤는지
  requestId: 0,
};
if (state.sel.kind==='fx' && !fxLookup[state.sel.id]) state.sel = {kind:'fx',id:'USD'};

const parsedTimestamp = x => {
  const ms = Date.parse(x);
  return Number.isFinite(ms) ? ms : NaN;
};
const inKorea = (time, withTime=false) => {
  if (!time || !Number.isFinite(parsedTimestamp(time))) return '—';
  return new Intl.DateTimeFormat('ko-KR',{
    timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',
    ...(withTime ? {hour:'2-digit',minute:'2-digit',hour12:false} : {})
  }).format(new Date(time));
};
// 음수도 있는 값(금리차, 경상수지 등)과 큰 값을 적는다.
function prettyValue(value){
  const v=Number(value);
  if(typeof value!=='number'||!Number.isFinite(v))return '—';
  const a=Math.abs(v);
  const digits=a>=10000?0:a>=1000?1:a<1?3:2;
  return v.toLocaleString('ko-KR',{minimumFractionDigits:digits,maximumFractionDigits:digits});
}
function prettyRate(value) {
  const v = Number(value);
  if (!(v > 0) || !Number.isFinite(v)) return '—';
  const digits = v < 1 ? 4 : (v < 10 ? 3 : 2);
  return v.toLocaleString('ko-KR', {minimumFractionDigits:digits,maximumFractionDigits:digits});
}
const validNumber = v => typeof v === 'number' && Number.isFinite(v) && v>0;
function pct(v){
  return (typeof v==='number'&&Number.isFinite(v))?`${v>0?'+':''}${v.toFixed(2)}%`:'—';
}
// 금리처럼 단위가 % 인 항목은 변동을 %p(퍼센트포인트: 두 % 값의 차이)로 적는다.
function pointText(v){
  return (typeof v==='number'&&Number.isFinite(v))?`${v>0?'+':''}${v.toFixed(2)}%p`:'—';
}
function signClass(v){
  return (typeof v==='number'&&Number.isFinite(v))?(v>0?'up':v<0?'down':''):'';
}

// 큰 자료(부동산 가격 분포·검색용 단지 목록)는 gzip 으로 압축해 게시한다 (2026-11-27, 게시 용량 줄이기).
// <파일>.json.gz 를 받아 브라우저에서 푼다. 없거나 풀 수 없으면 압축 안 한 파일을 받는다.
const GZ_PATH=/\/data\/realty\/dist\/(?!index\.json$).+\.json$|\/data\/realty\/(apt|rh|sh|offi|land)\/[^/]+\.json$|\/data\/kosis\/move\/.+\.json$|\/data\/search\/places\.json$/;
async function requestGz(path){
  const res=await fetch(path+'.gz?v='+Date.now(),{cache:'no-store'});
  if(!res.ok)throw new Error(`HTTP ${res.status}`);
  const buf=new Uint8Array(await res.arrayBuffer());
  if(buf[0]!==0x1f||buf[1]!==0x8b)return JSON.parse(new TextDecoder().decode(buf));   // 서버가 이미 풀어 준 경우
  const out=new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')));
  return JSON.parse(await out.text());
}
// 시험 서버(localhost)는 /data/ 에 OneDrive data\site(없으면 data\publish)를 보여 준다 (H-039).
const DATA_BASE = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '/data/' : 'https://herolch.github.io/market-stats-data/data/';
async function requestJSON(path) {
  const url = path.startsWith('./data/') ? DATA_BASE + path.slice('./data/'.length) : path;
  if(GZ_PATH.test(url)&&typeof DecompressionStream!=='undefined'){try{return await requestGz(url)}catch(e){}}
  const target = url + (url.includes('?')?'&':'?') + 'v=' + Date.now();
  const res = await fetch(target,{cache:'no-store'});
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

// ---------------- 범주와 항목 ----------------
function fxItem(c){
  return {kind:'fx',id:c.code,cat:FX_CAT,name:`${c.name} ${c.code}`,
    title:`${c.code}${c.unit>1?' '+c.unit:''} · ${c.name}`,
    mult:c.unit,unit:`원 / ${c.unit} ${c.code}`,suffix:'원',file:`./data/fx/${c.code}.json`};
}
function marketItem(key,m){
  return {kind:'market',id:key,cat:m?.group||'기타',name:m?.name||key,
    title:`${m?.name||key} · ${m?.unit||''}`,
    mult:1,unit:m?.unit||'',suffix:m?.unit?' '+m.unit:'',file:`./data/market/${key}.json`};
}
function etfItem(code){
  const e=state.etf?.items?.[code];
  return {kind:'etf',id:code,cat:ETF_CAT,name:`${e?.n||code} ${code}`,
    title:`${e?.n||code} · ${code}`,mult:1,unit:'원',suffix:'원',file:`./data/fsc/etf/${code}.json`};   // 2026-11-27: 금융위원회 자료
}
// 관심 ETF: 별표로 고른 종목. 이 브라우저에만 저장한다. 고른 것이 없으면 시가총액 상위 4개를 보인다.
function etfFavs(){
  try{const v=JSON.parse(safeGet('etfFav')||'null');if(Array.isArray(v))return v.filter(c=>state.etf?.items?.[c])}catch(_){}
  return null;
}
function etfDefault(){
  return Object.entries(state.etf?.items||{}).sort((a,b)=>(b[1].ms||0)-(a[1].ms||0)).slice(0,4).map(([c])=>c);
}
function etfShown(){
  const list=[...(etfFavs()??etfDefault())];
  if(state.sel.kind==='etf'&&state.etf?.items?.[state.sel.id]&&!list.includes(state.sel.id))list.push(state.sel.id);
  return list;
}
function toggleFav(code){
  const list=[...(etfFavs()??etfDefault())];
  const i=list.indexOf(code);
  if(i>=0)list.splice(i,1);else list.push(code);
  safeSet('etfFav',JSON.stringify(list));
  renderTiles();renderEtf();renderPicker();
}
function macroItem(kind,key,m){
  return {kind,id:key,cat:'macro:'+macroGroup(m),name:m?.name||key,
    title:`${m?.name||key} · ${m?.freq_name||''}`,mult:1,unit:m?.unit||'',suffix:m?.unit&&!/^\d/.test(m.unit)?' '+m.unit:'',
    freq:m?.freq||'D',file:`./data/${kind}/${key}.json`};
}
function realtyMetrics(type){return REALTY_METRICS[type==='land'?'land':'house']}
function realtyMetric(type){const list=realtyMetrics(type);return list.find(r=>r[0]===state.realtyMetric)||list[0]}
function regionName(code){
  const s=state.realty||{};
  if(code==='all')return '전국';
  if(code.length===2)return s.sido?.[code]||code;
  return s.regions?.[code]||code;
}
// 부동산 항목: id 는 '<유형>_<지역코드>' (예: apt_11, rh_41135)
function realtyItem(type,region){
  const met=realtyMetric(type);
  const label=region.length===5?`${regionName(region.slice(0,2))} ${regionName(region)}`:regionName(region);
  return {kind:'realty',id:`${type}_${region}`,type,region,cat:'realty:'+type,name:label,title:`${regionName(region)} · ${met[1]}`,
    mult:1,unit:met[2],suffix:' '+met[2],freq:'M',file:`./data/realty/${type}/${region}.json`};
}
function realtyFromId(rid){const [type,region]=String(rid).split('_');return realtyItem(type,region||'all')}
function categories(){
  // 세부 범주 목록. group 은 맨 위 범주 줄의 큰 묶음이다 (GROUPS).
  // 국제 경제: 환율과 시장 지표(원자재, 농산물 …). 주가 지수는 금융시장으로,
  // 한국·미국·중국 금리는 금융 시장의 금리 메뉴에 모은다.
  const list=[{id:HOME_CAT,label:'관측 보고',group:'home'}];
  if(Object.keys(state.fx?.currencies||{}).length)list.push({id:FX_CAT,label:'환율',group:'intl'});   // 게시된 환율 자료가 있을 때만
  const add=(c)=>{if(!list.some(x=>x.id===c.id))list.push(c)};
  for(const m of Object.values(state.market?.items||{})){
    const g=marketCat(m);
    if(g===RATE_CAT)continue;
    add({id:g,label:CAT_LABEL[g]||g,group:g==='지수'?'fin':'intl'});
  }
  add({id:RATE_CAT,label:RATE_LABEL,group:'fin'});
  add({id:PRODUCT_CAT,label:PRODUCT_LABEL,group:'fin'});
  add({id:KOREA_CAT,label:'남북',group:'kr'});
  add({id:POP_AGE_CAT,label:'인구 구조',group:'pop'});
  add({id:PMAP_CAT,label:'월별 인구·세대',group:'pop'});
  add({id:POP_MOVE_CAT,label:'인구 이동',group:'pop'});
  add({id:BASKET_CAT,label:'장바구니',group:'price'});           // 생활 물가 다섯 메뉴를 합침 (12-09)
  add({id:OIL_CAT,label:'유가',group:'price'});                 // 오피넷 (D-관측소-261202-2)
  add({id:FISCAL_CAT,label:'재정',group:'kr'});               // 열린재정
  add({id:GDELT_CAT,label:'양국 관계',group:'intl'});         // GDELT (12-04)
  add({id:WDI_CAT,label:'세계 비교',group:'intl'});           // 세계은행 WDI (12-09)
  for(const kind of MACRO){
    for(const m of Object.values(state[kind]?.items||{})){
      const name=macroGroup(m);
      if(kind==='pop')continue;
      if(RATE_GROUPS.includes(name)||name===PRODUCT_GROUP)continue;
      if(name==='한국 채권'){add({id:'macro:'+name,label:name,group:'fin'});continue}
      if(name==='한국 주가지수(금융위)'){add({id:'macro:'+name,label:'국내 지수',group:'fin'});continue}
      if(name.startsWith('생활 물가 ')){add({id:'macro:'+name,label:name.slice(6),group:'price',hidden:true});continue}   // 장바구니로 합침(12-09), 주차 비교 화면으로만 열림   // 생활 물가 (KAMIS, 2026-11-27)
      if(name.startsWith('국제 ')){add({id:'macro:'+name,label:name.slice(3),group:'intl'});continue}   // FRED 원자재·달러, 세계은행
      if(TRADE_GROUPS[name]){add({id:'macro:'+name,label:TRADE_GROUPS[name],group:'trade',hidden:true});continue}   // 무역·투자 대분류 (2026-11-26)
      add({id:'macro:'+name,label:name.replace(/^(한국|미국|중국) /,''),group:MACRO_GROUP[kind]});
    }
  }
  for(const [type,label] of Object.entries(state.realty?.types||{}))
    if(Object.keys(state.realty?.items?.[type]||{}).length)list.push({id:'realty:'+type,label:label+' 통계',group:'realty',hidden:true});   // '지역 통계'는 없앰 (2026-11-26): 전세가율 등은 가격 칸을 누르면 보임   // 예전 요약 화면은 '지역 통계' 하나로 (종류는 화면 안 단추)
  if(Object.keys(state.realty?.items||{}).length){list.push({id:RMAP_CAT,label:'가격',group:'realty'});
    list.push({id:'hub:supply',label:'공급',group:'realty'},{id:'hub:stock',label:'재고',group:'realty'})}   // 부동산 중분류: 가격 · 공급 · 재고 (건축HUB)   // 부동산 중분류: 가격(소분류는 화면 안 단추). 인허가·대장·사용량은 건축HUB 연결 뒤
  if(Object.keys(state.etf?.items||{}).length)list.push({id:ETF_CAT,label:'ETF',group:'fin'});
  if(state.fsc?.latest?.stock)list.push({id:SMAP_CAT,label:'주식',group:'fin'});
  for(const {id,label} of TRADE_SCREENS)add({id,label,group:'trade'});
  list.push({id:WTO_CAT,label:'무역',group:'intl',hidden:!state.wtoReady});   // 국제 무역 (WTO, 2026-11-27)   // 수출입 지도 (관세청, 2026-11-27)
  if(state.inc?.hh||state.inc?.assets||state.inc?.region)for(const [cid,lab,src] of INC_CATS)if(state.inc[src])list.push({id:cid,label:lab,group:'income'});   // 소득·자산 (KOSIS, 2026-11-27)   // 주식 (금융위원회, 2026-11-27)
  return list;
}
// 맨 위 범주 줄: 큰 묶음. 묶음 안의 세부 범주는 현황 제목 아래 작은 단추로 고른다.
// 시장 지표 항목의 세부 범주 id. 미국 국채 금리는 미국 경제의 '금리' 칸으로 옮긴다.
function marketCat(m){const g=m?.group||'기타';return g==='금리'?RATE_CAT:g}
const CAT_ROWS=[['intl','us','cn','kr','income'],['fin','realty','price','trade','pop']];   // 아래 줄: 금융 시장 · 부동산 시장 · (생활 물가) · 무역·투자 · 인구 동향
// 무역·투자 (2026-11-26): 한국 경제의 무역·국제투자 칸을 옮겨 온다. 네모 지도(수출입·외국인 투자·해외 투자)는 자료 경로를 정한 뒤
const TRADE_GROUPS={'한국 무역':'수출입 통계','한국 국제투자':'국제투자 통계'};
const TRADE_SCREENS=[
  {id:'trade:goods',label:'수출입'},
  {id:'trade:fdi',label:'FDI',views:[{key:'inward',label:'대한국',series:'fdi',inbound:true},{key:'outward',label:'대세계',series:'odi',inbound:false}]},
];
const GROUPS=[['home','관측 보고'],['intl','국제 경제'],['us','미국 경제'],['cn','중국 경제'],['kr','한국 경제'],['income','소득·자산'],['fin','금융 시장'],['pop','인구 동향'],['realty','부동산 시장'],['price','생활 물가'],['trade','무역·투자']];
function groupOf(cat){return categories().find(c=>c.id===cat)?.group||'intl'}
// 중분류는 가나다 순으로 늘어놓는다
const SUB_ORDER={pop:['pop:age','pmap:pop','pop:move'],income:['inc:hh','inc:assets','inc:region','inc:earned'],price:['price:basket','macro:생활 물가 채소','macro:생활 물가 과일','macro:생활 물가 곡물','macro:생활 물가 축산','macro:생활 물가 수산','price:oil'],realty:['rmap:price','hub:supply','hub:stock'],trade:TRADE_SCREENS.map(screen=>screen.id)};
function subsOf(group){const first={realty:RMAP_CAT,pop:POP_AGE_CAT}[group];const ord=SUB_ORDER[group];
  return categories().filter(c=>c.group===group&&!c.hidden).sort((a,b)=>ord?ord.indexOf(a.id)-ord.indexOf(b.id):first?(a.id===first?-1:b.id===first?1:0):a.label.localeCompare(b.label,'ko'))}
const lastSub={};                                     // 묶음마다 마지막으로 본 세부 범주 (이번 방문 동안만)
function homeItem(kind,key){
  if(kind==='fx')return fxLookup[key]&&state.fx?.currencies?.[key]?fxItem(fxLookup[key]):null;
  if(kind==='market'){const m=state.market?.items?.[key];return m?marketItem(key,m):null}
  if(kind==='realty'){const it=realtyFromId(key);return state.realty?.items?.[it.type]?.[it.region]?it:null}
  const m=state[kind]?.items?.[key];
  return m&&m.count?macroItem(kind,key,m):null;
}
function itemsOf(cat){
  if(cat===HOME_CAT)return HOME_ITEMS.map(([k,key])=>homeItem(k,key)).filter(Boolean);
  if(cat===FX_CAT)return FX.map(fxItem);
  if(cat===ETF_CAT)return etfShown().map(etfItem);
  if(isRealtyCat(cat)){
    // 시도를 펼치지 않았으면 전국 + 시도, 펼쳤으면 그 시도 + 그 안의 시군구
    const type=cat.slice(7),have=state.realty?.items?.[type]||{};
    const sd=state.realtySido;
    const codes=sd?[sd,...Object.keys(have).filter(c=>c.length===5&&c.startsWith(sd)).sort()]
                  :['all',...SIDO_ORDER.filter(c=>have[c])];
    return codes.filter(c=>have[c]).map(c=>realtyItem(type,c));
  }
  if(cat.startsWith('macro:')){
    const g=cat.slice(6),out=[];
    for(const [k,m] of Object.entries(state.market?.items||{}))if(marketCat(m)===cat)out.push(marketItem(k,m));
    for(const kind of MACRO)for(const [k,m] of Object.entries(state[kind]?.items||{}))if(cat===RATE_CAT?RATE_GROUPS.includes(macroGroup(m)):macroGroup(m)===g){
      if(kind==='finlife'&&!(m.how==='mean'&&m.col==='b'&&(m.term===12||m.term==='F'||m.term==='avg')))continue;   // 칸에는 대표 통계만 (나머지는 비교 표에)
      if(kind==='finlife'&&m.set==='all'&&(m.kind==='dep'||m.kind==='sav')&&state.finlife?.items?.[k.replace(/^(bank|sb)_/,'$1g_')])continue;   // 칸은 일반 상품 값 (2026-11-28)
      const kfR=kind==='deposit'&&!!state.deposit?.items?.kfccr_dep12_median;   // 새마을금고 칸은 지역 금고 중앙값 (2026-11-28 v0.6)
      if(kind==='deposit'&&kfR&&/^kfcc[gr]?_/.test(k)){if(!/^kfccr_(dep|sav)12_median$/.test(k))continue}
      else if(kind==='deposit'&&!/_(dep|sav)12_mean$/.test(k))continue;
      if(kind==='deposit'&&/^(cu|kfcc)_/.test(k)&&state.deposit?.items?.[k.replace(/^(cu|kfcc)_/,'$1g_')])continue;
      if(kind==='ecos'&&/_old$/.test(k))continue;   // 끝난 옛 계열(예: M2 1986~2004)은 칸에서 뺌 — 파일은 남김
      out.push(macroItem(kind,k,m));
    }
    return out;
  }
  return Object.entries(state.market?.items||{}).filter(([,m])=>marketCat(m)===cat).map(([k,m])=>marketItem(k,m));
}
function catOfSel(kind,key){
  if(kind==='fx')return FX_CAT;
  if(kind==='etf')return ETF_CAT;
  if(kind==='realty')return 'realty:'+String(key).split('_')[0];
  if(kind==='pop')return PMAP_CAT;
  if(MACRO.includes(kind)){
    const group=macroGroup(state[kind]?.items?.[key]);
    if(group===PRODUCT_GROUP)return PRODUCT_CAT;
    return RATE_GROUPS.includes(group)?RATE_CAT:'macro:'+group;
  }
  return marketCat(state.market?.items?.[key]);
}
function currentItem(){
  if(state.sel.kind==='fx')return fxItem(fxLookup[state.sel.id]||fxLookup.USD);
  if(state.sel.kind==='etf')return etfItem(state.sel.id);
  if(state.sel.kind==='stock')return stockItem(state.sel.id);
  if(state.sel.kind==='realty')return realtyFromId(state.sel.id);
  if(MACRO.includes(state.sel.kind))return macroItem(state.sel.kind,state.sel.id,state[state.sel.kind]?.items?.[state.sel.id]);
  return marketItem(state.sel.id,state.market?.items?.[state.sel.id]);
}

function latestFor(code){
  const item=state.fx?.currencies?.[code];
  if(!item)return null;
  if(item.latest && validNumber(item.latest.rate))return {...item.latest,indicative:true};
  if(item.daily_last && validNumber(item.daily_last[1])){
    return {time:item.daily_last[0],rate:item.daily_last[1],indicative:false};
  }
  return null;
}
// 항목 칸에 적을 값: 현재 값, 전일 대비, 주·월·년 변동.
function quoteOf(item){
  if(item.kind==='fx'){
    const cur=state.fx?.currencies?.[item.id];
    const latest=latestFor(item.id);
    const live=cur?.latest?.change;                    // 참고 시세의 전일(한국 날짜) 마지막 값 대비
    return {value:latest?latest.rate*item.mult:null,
      d1:(typeof live==='number'&&Number.isFinite(live))?live:cur?.changes?.d1,avg:cur?.avg_changes};
  }
  if(MACRO.includes(item.kind)){
    // 경제 지표: 직전 발표 대비, 1년 전 대비, 10년 최저. 단위가 % 인 지표는 %p
    const m=state[item.kind]?.items?.[item.id];
    const fmt=m?.absolute?pointText:pct;
    return {value:m?.last?.[1]??null,d1:m?.chg_prev,format:fmt,valueFormat:prettyValue,dayLabel:['직전 발표 대비','직전'],
      cells:[['1년 전 대비',m?.chg_year,fmt],['10년 최저',m?.lo10,fmt,m?.lo10_value],['기준 시점',asOfText(m?.last?.[0],m?.freq)]]};
  }
  if(item.kind==='realty'){
    // 부동산: 신고가 마감된 달(두 달 전)의 값. 칸 안의 숫자는 모두 고른 지표(매매 또는 전세)의 것이다.
    const r=state.realty?.items?.[item.type]?.[item.region]||{};const met=realtyMetric(item.type);
    const cnt=v=>typeof v==='number'?v.toLocaleString('ko-KR')+'건':'—';
    const num=v=>typeof v==='number'?prettyValue(v):'—';
    const int=v=>Math.round(v).toLocaleString('ko-KR');
    const range=(lo,hi)=>typeof lo==='number'&&typeof hi==='number'?`${int(lo)}~${int(hi)}`:'—';
    const place=v=>typeof v!=='number'?'—':v>=50?`상위 ${100-v}%`:`하위 ${v}%`;
    const per=(v,u)=>typeof v==='number'?`${v.toLocaleString('ko-KR')}${u}`:'—';
    // v0.4 세부 지표: 가격 범위(가운데 50%), 전국 대비, 10년 중 위치, 전세가율, 거래량 수준
    let cells;
    if(item.type==='land'&&met[0]==='trade_ppm')
      cells=[['대지',r.ppm_dae,num],['전',r.ppm_jeon,num],['답',r.ppm_dap,num],['임야',r.ppm_imya,num]];
    else if(met[0]==='trade_ppm')
      cells=[['가격 범위',range(r.trade_p25,r.trade_p75)],['전국 대비',typeof r.rel_ppm==='number'?int(r.rel_ppm):'—'],['10년 중 위치',place(r.rel_pct)],['거래 건수',r.trade_n,cnt]];
    else if(met[0]==='jeonse_ppm')
      cells=[['가격 범위',range(r.jeonse_p25,r.jeonse_p75)],['전세가율',per(r.jeonse_ratio,'%')],['거래 건수',r.jeonse_n,cnt],['1년 전',r.jeonse_ppm_ly,num]];
    else
      cells=[['1년 전 같은 달',r[met[0]+'_ly'],cnt],['거래량 수준',per(r[met[0]+'_act'],'')],['기준 월',(state.realty?.settled_month||'').replace('-','.')]];
    return {value:r[met[0]]??null,d1:r[met[0]+'_yoy'],format:pct,valueFormat:met[3]?prettyValue:(v=>typeof v==='number'?v.toLocaleString('ko-KR'):'—'),
      dayLabel:['전년 같은 달 대비','전년'],cells};
  }
  if(item.kind==='etf'){
    const e=state.etf?.items?.[item.id];
    return {value:e?.p??null,d1:e?.d1,avg:e?{w:e.w,m:e.m,y:e.y,lo10:e.lo,lo10_value:e.lv}:null};
  }
  const m=state.market?.items?.[item.id];
  if(m?.unit==='%'&&m.diffs)return {value:m.last?.[1]??null,d1:m.diffs.d1,avg:m.avg_diffs,format:pointText};
  return {value:m?.last?.[1]??null,d1:m?.changes?.d1,avg:m?.avg_changes};
}

function asOfText(d,freq){
  if(!d)return '—';
  const [y,m,dd]=d.split('-');
  if(freq==='A')return `${y}년`;
  if(freq==='Q')return `${y.slice(2)}년 ${Math.floor((Number(m)-1)/3)+1}분기`;
  if(freq==='M')return `${y.slice(2)}.${m}월`;
  return `${y.slice(2)}.${m}.${dd}`;
}

// ---------------- 조작 ----------------
function initControls(){
  id('refresh-button').addEventListener('click',()=>refresh());
  id('home-button')?.addEventListener('click',()=>selectCategory(HOME_CAT));
  id('list-more').addEventListener('click',()=>{state.expanded=!state.expanded;renderTiles()});
  id('item-select').addEventListener('change',e=>{
    const [kind,key]=e.target.value.split(':');
    const cat=catOfSel(kind,key);
    const item=kind==='etf'?etfItem(key):itemsOf(cat).find(i=>i.kind===kind&&i.id===key);
    if(!item)return;
    if(cat!==state.cat){state.cat=cat;state.expanded=false;renderCategories();renderStatus()}
    selectItem(item);
  });
  for(const btn of document.querySelectorAll('[data-chart][data-period]')){
    btn.addEventListener('click',()=>{
      const chart=btn.dataset.chart;
      const n=Number(btn.dataset.period);
      if(chart==='daily')state.dailyYears=n;
      else state.hourlyDays=n;
      state.hoverP=null;
      document.querySelectorAll(`[data-chart="${chart}"]`).forEach(el=>el.classList.toggle('active',el===btn));
      renderCombo();
    });
  }
  id('target-save').addEventListener('click',()=>{
    const raw=Number(id('target-input').value);
    if(!Number.isFinite(raw) || raw<=0){
      id('target-hint').textContent='0보다 큰 값을 입력해 주세요.';
      return;
    }
    safeSet(targetKey(),String(raw));
    id('target-hint').textContent='이 기기의 브라우저에 기준선을 저장했습니다. 주문 또는 알림은 실행되지 않습니다.';
    renderCombo();
  });
  id('target-clear').addEventListener('click',()=>{
    safeRemove(targetKey());
    if(state.sel.kind==='fx')safeRemove('fxTarget:'+state.sel.id);
    id('target-input').value='';
    id('target-hint').textContent='기준선을 지웠습니다.';
    renderCombo();
  });
  initEtfControls();
  let lastCols=0;
  window.addEventListener('resize',()=>{
    renderCombo();
    const cols=(getComputedStyle(id('currency-grid')).gridTemplateColumns||'').split(' ').length;
    if(state.cat===RATE_CAT){renderRates();return}
    if(state.cat===PRODUCT_CAT)return;
    if(TRADE_SCREENS.some(screen=>screen.id===state.cat)){state.tmap.draw?.();return}
    if(cols!==lastCols&&state.cat!==ETF_CAT){lastCols=cols;renderTiles()}
  });
  const canvas=id('combo-chart');
  canvas.addEventListener('pointermove',onPointer);
  canvas.addEventListener('pointerdown',onPointer);
  // 터치 화면에서는 손가락을 떼도 표시를 남긴다. 마우스는 그래프를 벗어나면 지운다.
  canvas.addEventListener('pointerleave',e=>{if(e.pointerType==='touch')return;state.hoverP=null;renderCombo()});
  canvas.addEventListener('keydown',e=>{
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
    e.preventDefault();
    const old=state.hoverP ?? 0.5;
    state.hoverP=Math.max(0,Math.min(1,old+(e.key==='ArrowLeft'?-0.01:0.01)));
    renderCombo();
  });
  canvas.tabIndex=0;
  // 그래프 바깥을 누르면 터치 표시(동그라미와 값)를 지운다.
  document.addEventListener('pointerdown',e=>{
    if(state.hoverP===null||e.target===canvas)return;
    state.hoverP=null;state.hoverChart=null;renderCombo();
  });
}

function targetKey(){return `target:${state.sel.kind}:${state.sel.id}`}
function targetValue(){
  const stored=safeGet(targetKey()) ?? (state.sel.kind==='fx'?safeGet('fxTarget:'+state.sel.id):null);
  const n=Number(stored);
  return n>0 && Number.isFinite(n)?n:null;
}

// 범주를 고르면 목록이 바뀌고, 그래프는 그 범주의 첫 항목으로 바뀐다.
function selectCategory(cat){
  if(!categories().some(c=>c.id===cat))cat=HOME_CAT;
  state.cat=cat;state.expanded=false;lastSub[groupOf(cat)]=cat;state.realtySido=null;
  renderCategories();renderStatus();renderEtf();
  if(cat===RATE_CAT||cat===PRODUCT_CAT||isFood(cat)||cat===BASKET_CAT){renderTiles();return}
  const items=itemsOf(cat);
  if(items.length && !items.some(i=>i.kind===state.sel.kind&&i.id===state.sel.id))selectItem(items[0]);
  else renderTiles();
}
function selectItem(item){
  if(item.kind==='kamis'&&isFood(state.cat)){
    state.food.selected[state.cat]=item.id;
    renderTiles();return;
  }
  if(state.cat===RATE_CAT&&catOfSel(item.kind,item.id)===RATE_CAT){
    const main=RATE_COUNTRIES.some(s=>s.kind===item.kind&&s.key===item.id);
    state.rates.market=main?'':item.kind+':'+item.id;
    renderTiles();return;
  }
  if(state.cat===PRODUCT_CAT&&catOfSel(item.kind,item.id)===PRODUCT_CAT){
    const meta=state[item.kind]?.items?.[item.id];
    const kind=meta?.kind||(/_(dep|sav)(?:6|12|24)_/.exec(item.id)?.[1]);
    if(RATE_KINDS.some(([k])=>k===kind))state.rates.kind=kind;
    renderTiles();return;
  }
  state.sel={kind:item.kind,id:item.id};state.hoverP=null;state.data=null;
  const t=targetValue();
  id('target-input').value=t?String(t):'';
  id('target-title').textContent=item.kind==='fx'?'내 관심 환율':'내 관심 가격';
  id('target-label').textContent=`기준선 입력 (${item.unit})`;
  if(item.kind==='etf')renderEtf();
  id('target-hint').textContent='기준선은 이 브라우저에만 저장됩니다. 매매나 알림은 실행하지 않습니다.';
  renderSelected();renderTiles();renderCombo();
  loadItem(item);
  const tp=document.querySelector('.target-panel');if(tp)tp.open=Boolean(t);   // 관심 가격: 저장된 기준선이 있을 때만 펼침
}

// ---------------- 화면 ----------------
function renderCategories(){
  const bar=id('cat-bar');bar.replaceChildren();
  const cur=groupOf(state.cat);
  const hb=id('home-button');                        // 주요 지표 단추는 이름 아래에 따로 둔다
  if(hb){hb.className=cur==='home'?'home-button active':'home-button';hb.setAttribute('aria-pressed',cur==='home'?'true':'false')}
  // 대분류 두 줄 (2026-11-26): 위 줄 경제(국제·미국·중국·한국), 아래 줄 시장·인구(금융·부동산·인구 동향). 주요 지표 단추는 이름 아래에 따로
  for(const row of CAT_ROWS){
   const line=document.createElement('div');line.className='cat-row';bar.appendChild(line);
   for(const g of row){
    const label=GROUPS.find(x=>x[0]===g)?.[1]||g;
    const subs=subsOf(g);
    if(!subs.length)continue;
    const btn=document.createElement('button');btn.type='button';btn.textContent=label;
    btn.className=g===cur?'active':'';
    btn.setAttribute('aria-pressed',g===cur?'true':'false');
    btn.addEventListener('click',()=>{
      const want=lastSub[g];
      selectCategory(subs.some(c=>c.id===want)?want:subs[0].id);
    });
    line.appendChild(btn);
   }
  }
  renderSubBar();
}
// 세부 범주 단추 (예: 시장 지표 → 지수·원자재·농산물·금리…). 세부 범주가 하나뿐인 묶음은 숨긴다.
function renderSubBar(){
  const bar=id('sub-bar');
  const subs=subsOf(groupOf(state.cat));
  bar.hidden=subs.length<2;
  bar.replaceChildren();
  if(bar.hidden)return;
  for(const c of subs){
    const b=document.createElement('button');b.type='button';b.textContent=c.label;
    const on=c.id===state.cat||(c.id==='realty:apt'&&isRealtyCat(state.cat));
    b.className=on?'active':'';
    b.setAttribute('aria-pressed',on?'true':'false');
    b.addEventListener('click',()=>selectCategory(c.id));
    bar.appendChild(b);
  }
}

// 그래프 제목 자리의 선택 상자: 지금 고른 묶음(예: 시장 지표)의 항목만 세부 범주별로 보여 준다.
// ETF 는 관심 ETF 와 지금 펼친 분류의 상품을 보여 준다.
// 선택 상자에는 지금 고른 중분류(예: 한국 경제 → 금리)의 소분류 항목(기준금리, CD …)만 보인다.
// ETF 는 관심 ETF 와 지금 펼친 분류의 상품.
function pickerGroups(){
  const label=categories().find(c=>c.id===state.cat)?.label||'';
  if(state.cat!==ETF_CAT)return [{label,items:itemsOf(state.cat)}];
  const out=[{label:'관심 ETF',items:etfShown().map(etfItem)}];
  if(state.etfTab&&state.etfTab!=='fav')out.push({label:etfCatLabel(state.etfTab),items:etfRows().map(([c])=>etfItem(c))});
  return out;
}
function renderPicker(){
  const sel=id('item-select');
  const want=`${state.sel.kind}:${state.sel.id}`;
  const groups=pickerGroups();
  const key=groups.map(x=>x.label+':'+x.items.map(i=>i.id).join(',')).join('|');
  if(sel.dataset.key!==key){
    sel.replaceChildren();
    for(const c of groups){
      const g=document.createElement('optgroup');g.label=c.label;
      for(const it of c.items){
        const o=document.createElement('option');o.value=`${it.kind}:${it.id}`;
        o.textContent=it.kind==='fx'?it.name:it.name;
        g.appendChild(o);
      }
      sel.appendChild(g);
    }
    sel.dataset.key=key;
  }
  sel.value=want;
}
// 그래프 제목과 범례·통계 이름: 고른 항목에 맞춘다.
function renderSelected(){
  const item=currentItem();
  const fx=item.kind==='fx';
  id('selected-name').textContent=fx?`단위: ${item.unit}`:`단위: ${item.unit}`;
  renderPicker();
  const freq={D:'일별',W:'주별',M:'월별',Q:'분기별',A:'연간'}[item.freq||'D'];
  const fxH=fx&&Array.isArray(state.data?.hourly)&&state.data.hourly.length>0;   // 시간별 시세는 게시하지 않음 (2026-11-27)
  id('legend-short').textContent=fxH?'단기 · 시간별 1년':`단기 · ${freq} 최근 구간`;
  id('legend-long').textContent=fx||item.kind==='market'||item.kind==='etf'?'장기 · 일별':`장기 · ${freq}`;
  id('stats-short-label').textContent=fxH?'단기 · 시간별 (전일까지)':`단기 · ${freq}`;
  id('stats-long-label').textContent=fx?'장기 · 일별 (전일까지)':`장기 · ${freq}`;
}

// 현황 목록: 항목별 현재 값. 값 옆에 전일 대비, 아래에 주·월·년 변동.
// 누르면 그래프가 그 항목으로 바뀐다. 오르면 빨강, 내리면 파랑.
function renderTiles(){
  const tm=TRADE_SCREENS.find(screen=>screen.id===state.cat);
  id('list-section').hidden=Boolean(tm)||state.cat===POP_AGE_CAT;   // 인구 구조: 머리글 대신 화면 안 선택 칸
  id('home-changes').hidden=state.cat!==HOME_CAT;
  const moves=state.cat===POP_MOVE_CAT;
  id('pop-move-section').hidden=!moves;
  const basket=state.cat===BASKET_CAT,food=isFood(state.cat)||basket;   // 장바구니도 food-section 에 그림 (12-09)
  id('food-section').hidden=!food;
  if(food){
    for(const section of ['rmap-section','pmap-section','combo-section','hub-section','smap-section','inc-section','rate-section','tmap-section','korea-section','pop-age-section','oil-section','fiscal-section','gdelt-section','wdi-section'])id(section).hidden=true;
    document.querySelector('.target-panel').hidden=true;id('currency-grid').hidden=true;
    renderMetricBar();id('list-more').hidden=true;id('list-unit').hidden=true;
    id('list-title').textContent='생활 물가 · '+(basket?'장바구니':state.cat.slice(FOOD_PREFIX.length)+' 주차 비교');
    id('list-desc').textContent='';
    if(basket){renderBasket();return}
    renderFood();return;
  }
  const relations=state.cat===KOREA_CAT, ages=state.cat===POP_AGE_CAT, oil=state.cat===OIL_CAT, fiscal=state.cat===FISCAL_CAT, rel=state.cat===GDELT_CAT, wdi=state.cat===WDI_CAT;
  id('oil-section').hidden=!oil;id('fiscal-section').hidden=!fiscal;id('gdelt-section').hidden=!rel;id('wdi-section').hidden=!wdi;
  id('korea-section').hidden=!relations;
  id('pop-age-section').hidden=!ages;
  if(relations||ages||moves||oil||fiscal||rel||wdi){
    for(const section of ['rmap-section','pmap-section','combo-section','hub-section','smap-section','inc-section','rate-section','tmap-section'])id(section).hidden=true;
    document.querySelector('.target-panel').hidden=true;
    id('currency-grid').hidden=true;
    renderMetricBar();id('list-more').hidden=true;id('list-unit').hidden=true;
    id('list-title').textContent=relations?'한국 경제 · 남북':oil?'생활 물가 · 유가':fiscal?'한국 경제 · 재정':rel?'국제 경제 · 양국 관계':wdi?'국제 경제 · 세계 비교':'인구 동향 · '+(ages?'인구 구조':'인구 이동');
    id('list-desc').textContent='';
    if(relations)renderKoreaRelations();else if(moves)renderPopMove();else if(ages)renderPopAge();else if(oil)renderOil();else if(fiscal)renderFiscal();else if(rel)renderGdelt();else if(wdi)renderWdi();
    return;
  }
  id('tmap-section').hidden=!tm;
  if(tm){
    for(const k of ['rmap-section','pmap-section','combo-section','hub-section','smap-section','inc-section','rate-section'])id(k).hidden=true;
    document.querySelector('.target-panel').hidden=true;id('currency-grid').hidden=true;
    renderMetricBar();id('list-more').hidden=true;id('list-unit').hidden=true;
    id('list-title').textContent='무역·투자 · '+tm.label;
    id('list-desc').textContent='';
    renderTmap();return;
  }
  if(state.cat===WTO_CAT){
    for(const k of ['rmap-section','pmap-section','combo-section','hub-section','smap-section','tmap-section','rate-section'])id(k).hidden=true;
    document.querySelector('.target-panel').hidden=true;id('currency-grid').hidden=true;id('inc-section').hidden=false;
    renderMetricBar();id('list-more').hidden=true;id('list-unit').hidden=true;
    id('list-title').textContent='국제 경제 · 무역';
    id('list-desc').textContent='WTO 통계로 주요 20개 경제의 평균 관세율과 서비스 수출입을 봅니다. 막대를 누르면 아래 추이 그래프에 넣거나 뺍니다.';
    renderWto();return;
  }
  const ic=isInc(state.cat);id('inc-section').hidden=!ic;
  if(ic){
    for(const k of ['rmap-section','pmap-section','combo-section','hub-section','smap-section'])id(k).hidden=true;
    document.querySelector('.target-panel').hidden=true;id('currency-grid').hidden=true;id('rate-section').hidden=true;
    renderMetricBar();id('list-more').hidden=true;id('list-unit').hidden=true;
    const c=INC_CATS.find(x=>x[0]===state.cat);
    id('list-title').textContent=`소득·자산 · ${c?c[1]:''}`;
    id('list-desc').textContent=state.cat==='inc:region'?'시도별 지역내총생산(GRDP)입니다. 칸 크기는 명목 GRDP, 색은 실질 성장률입니다. 1인당 개인소득 단추를 누르면 색이 전국 평균과의 차이로 바뀝니다. 칸을 누르면 그 지역의 GRDP·인구·집값 변동이 아래에 나옵니다.':'소득 5분위별로 나눠 봅니다. 위 칸은 최신값, 아래 그래프는 분위별 추이입니다.';
    incLoad().then(renderInc);return;
  }
  const rateSection=state.cat===RATE_CAT||state.cat===PRODUCT_CAT;
  id('rate-section').hidden=!rateSection;
  if(rateSection){
    for(const section of ['rmap-section','pmap-section','combo-section','hub-section','smap-section','currency-grid'])id(section).hidden=true;
    document.querySelector('.target-panel').hidden=true;
    renderMetricBar();id('list-more').hidden=true;id('list-unit').hidden=true;
    id('list-title').textContent='금융 시장 · '+(state.cat===RATE_CAT?RATE_LABEL:PRODUCT_LABEL);
    id('list-desc').textContent='';
    renderRates();
    return;
  }
  const hb=String(state.cat).startsWith('hub:');
  id('hub-section').hidden=!hb;
  if(hb){
    id('rmap-section').hidden=true;id('pmap-section').hidden=true;id('combo-section').hidden=true;
    document.querySelector('.target-panel').hidden=true;id('currency-grid').hidden=true;
    renderMetricBar();id('list-more').hidden=true;id('list-unit').hidden=true;
    const sup=state.cat==='hub:supply';
    id('list-title').textContent=`부동산 · ${sup?'공급':'재고'}`;
    id('list-desc').textContent=sup?'인허가·착공·준공의 집계 기준을 단계별로 확인합니다.'
      :'건축HUB 건축물대장으로 지역별 주택 수, 연식 분포, 30년 이상 노후 비율을 봅니다. 네모 칸 크기는 주택 수, 색은 노후 비율입니다. 단지를 고르면 전기·가스 사용량이 함께 나옵니다.';
    renderHub();return;
  }
  const sm=state.cat===SMAP_CAT;
  id('smap-section').hidden=!sm;
  if(sm){
    id('rmap-section').hidden=true;id('pmap-section').hidden=true;id('currency-grid').hidden=true;id('combo-section').hidden=false;
    document.querySelector('.target-panel').hidden=false;
    renderMetricBar();id('list-more').hidden=true;id('list-unit').hidden=true;
    id('list-title').textContent='금융 시장 · 주식';
    id('list-desc').textContent='네모 칸 크기는 시가총액, 색은 전 거래일 대비 등락률입니다. 종목 칸을 누르면 아래에 그 종목의 일별 종가 그래프가 나옵니다(시가총액 상위 500개와 관심 종목). 자료: 금융위원회 주식시세(공공데이터포털, 전 거래일 장 마감 기준).';
    renderSmap();return;
  }
  const rm=isRmap(state.cat),pm=isPmap(state.cat);    // 부동산 가격 분포·인구 지도(네모 지도)는 아래 그래프·관심 가격 칸 대신 따로 그린다
  id('rmap-section').hidden=!rm;id('pmap-section').hidden=!pm;
  id('combo-section').hidden=rm||pm;
  document.querySelector('.target-panel').hidden=rm||pm;
  id('currency-grid').hidden=rm||pm;
  if(pm){
    renderMetricBar();id('list-more').hidden=true;id('list-unit').hidden=true;
    id('list-title').textContent='인구 동향 · 월별 인구·세대';
    id('list-desc').textContent='네모 칸 크기는 인구수, 색은 1년 전 같은 달보다 인구가 늘었는지 줄었는지입니다. 칸을 누르면 시도 → 시군구 → 읍면동으로 내려가고, 위쪽 경로를 누르면 올라갑니다. 자료: 행정안전부 주민등록 인구 및 세대현황.';
    renderPmap();return;
  }
  if(rm){
    renderMetricBar();id('list-more').hidden=true;
    const kind=state.rmap.kind;
    id('list-title').textContent=`부동산 · 가격 · ${rmapKindLabel()}`;id('list-unit').hidden=true;
    rmapKindTabs();
    id('list-desc').textContent='왼쪽 네모 칸(크기 = 고른 연도의 거래 건수)을 누르면 시도 → 시군구 → 법정동 → 단지(연립·다세대는 건물, 토지는 지목)로 내려갑니다. 위쪽 경로를 누르면 올라갑니다. 오른쪽 곡선은 ㎡당 가격별 거래 비중이고, 곡선 아래 점 하나가 거래 하나입니다(연도마다 색·모양이 다름, 시도·전국은 표본). 점을 누르면 아래에 그 단지의 장기 추이가 나옵니다: 아래 날짜는 전체 기간(선), 위 날짜는 최근 구간(점), 회색 띠는 최근 구간의 위치. 해제된 거래와 토지 지분 거래는 뺐습니다. 자료: 국토교통부 실거래가.';
    renderRmap();return;
  }
  renderMetricBar();                                  // 부동산 지표 단추는 부동산에서만 보인다
  if(state.cat===ETF_CAT){renderEtfCats();return}
  if(state.cat===HOME_CAT){                           // 관측 보고 (12-01): 대표 칸·그래프·관심 가격 대신 나침반·스웜·기준선
    id('combo-section').hidden=true;document.querySelector('.target-panel').hidden=true;
    id('currency-grid').hidden=true;id('list-more').hidden=true;id('list-unit').hidden=true;
    id('list-title').textContent='관측 보고';id('list-desc').textContent='';
    renderObservatory();return;
  }
  id('currency-grid').classList.remove('etf-cats');
  id('currency-grid').classList.toggle('home-grid',state.cat===HOME_CAT);   // 주요 지표: 넓은 화면은 3칸 × 2줄
  const mini=String(state.cat).startsWith('macro:');id('currency-grid').classList.toggle('mini-grid',mini);   // 경제 지표: 작은 줄 (12-02)
  const fx=state.cat===FX_CAT;
  const label=categories().find(c=>c.id===state.cat)?.label||'';
  const grp=groupOf(state.cat);
  const glabel=GROUPS.find(g=>g[0]===grp)?.[1]||'';
  id('list-title').textContent=state.cat===HOME_CAT?'주요 지표':grp==='kr'||grp==='us'||grp==='cn'?`${glabel} · ${label} 현황`:`${label} 현황`;
  id('list-desc').textContent=state.cat===HOME_CAT
    ?'분야별 대표 지표를 모았습니다. 칸을 누르면 그 분야 화면으로 옮겨 갑니다. 비교 기준은 지표마다 다릅니다(시장 지표는 전일, 경제 지표는 직전 발표, 부동산은 1년 전 같은 달).'
    :state.cat===ETF_CAT
    ?'☆를 눌러 관심 ETF를 고릅니다(이 브라우저에만 저장). 고르기 전에는 시가총액 상위 4개를 보입니다. 값은 일별 종가입니다.'
    :isRealtyCat(state.cat)
    ?`국토교통부 실거래가의 월별 요약입니다. 계약 뒤 30일 안에 신고하므로 최근 두 달은 건수가 덜 찼습니다. 그래서 칸의 값은 ${state.realty?.settled_month||'두 달 전'} 기준입니다. ㎡당 값은 거래별 (가격 ÷ 면적)의 중앙값이고, 해제된 거래(토지는 지분 거래도)는 뺍니다. 작년보다 앞 해의 거래 점은 가격 2%·면적 5㎡ 구간으로 묶어 올려서, 점의 가격·면적은 구간 가운데 값이고 계약일·층은 없습니다(건수는 정확). 시도 칸을 누르면 그 안의 시군구가 나옵니다. 가격 범위는 거래의 가운데 절반(하위 25%~상위 25%), 전국 대비는 전국 ㎡당 중위값을 100으로 본 값, 10년 중 위치는 그 전국 대비 값이 최근 10년 중 어디쯤인지, 전세가율은 ㎡당 전세 ÷ ㎡당 매매, 거래량 수준은 최근 12개월 거래가 그 전 5년 평균의 몇 배(평균=100)인지입니다. 표본이 적으면 비워 둡니다.`
    :state.cat==='macro:한국 무역'
    ?MACRO_DESC+` 한국은행 지표(수출입·경상수지 등) 뒤에 관세청 첨단산업 수출입이 이어집니다. 첨단산업 칸은 관세청 품목별·국가별 수출입실적(모든 나라·모든 품목)을 HS 품목번호로 묶어 더한 월간 값입니다(단위 억 달러). 반도체는 HS 8541·8542(태양전지 제외), 반도체 제조장비 8486, 디스플레이 8524·9013.80·9013.90, 이차전지 8507.60, 전기차 8703.80, 의약품·바이오 3002·3004, 컴퓨터 8471, 통신기기 8517, 산업용 로봇 8479.50, 항공기·드론·부품 8802·8803·8806·8807, 의료기기 9018·9019·9021·9022입니다. HS 개정(2007·2012·2017·2022)으로 번호가 바뀐 품목은 오래된 구간이 작게 잡힐 수 있습니다(디스플레이·전기차 등). 수출·수입 합계는 모든 나라를 다 받은 해만 보입니다${state.customs?.complete_years?.length?` (현재 ${state.customs.complete_years[0]}~${state.customs.complete_years.at(-1)}년)`:''}.`
    :state.cat.startsWith('macro:')
    ?MACRO_DESC
    :fx
    ?'통화를 누르면 아래 그래프가 바뀝니다. Source: ECB statistics (유로/원 외는 ECB 기준 환율로 계산). 전일 대비와 1주·1달·1년 평균 대비는 최근 일별 기준환율을 직전 7일·30일·365일 평균과, 10년 최저는 최근 10년 중 가장 낮았던 값이고 괄호 안은 지금 값과의 차이입니다.'
    :`항목을 누르면 아래 그래프가 바뀝니다. 값은 일별 종가입니다. 전일 대비는 전 거래일과, 1주·1달·1년 평균 대비는 직전 7일·30일·365일 종가 평균과, 10년 최저는 최근 10년 최저 종가이고 괄호 안은 지금 값과의 차이입니다.${state.cat==='금리'?' 금리의 변동은 %p(두 금리의 차이)입니다.':''}`;
  id('list-unit').hidden=!fx;
  const grid=id('currency-grid');grid.replaceChildren();
  const all=itemsOf(state.cat);
  // 접었을 때 보이는 칸 수: 한 줄 칸 수의 두 줄 (넓은 화면 3칸 × 2 = 6, 휴대폰 1칸이면 4)
  const cols=(getComputedStyle(grid).gridTemplateColumns||'').split(' ').filter(Boolean).length||1;
  const LIMIT=cols<=1?4:cols*2;
  // 접힌 상태에서는 늘 앞의 칸만 보인다 (고른 항목이 뒤쪽이어도 순서를 바꾸지 않는다).
  const home=state.cat===HOME_CAT;
  const lim=home?6:mini?(cols<=1?5:6):LIMIT;                             // 주요 지표는 6칸만 보이고 나머지는 '전체 보기'
  const shown=!state.expanded&&all.length>lim?all.slice(0,lim):all;
  const more=id('list-more');
  more.hidden=all.length<=lim;
  more.textContent=state.expanded?'접기 ▲':`전체 보기 (${all.length}개) ▼`;
  more.setAttribute('aria-expanded',state.expanded?'true':'false');
  for(const item of shown){
    const q=quoteOf(item);
    const on=item.kind===state.sel.kind&&item.id===state.sel.id;
    const btn=document.createElement('button');btn.type='button';
    btn.className='currency-tile'+(on?' selected':'');
    btn.setAttribute('aria-pressed',on?'true':'false');
    if(mini&&MACRO.includes(item.kind)){miniRow(btn,item,q);btn.addEventListener('click',()=>{selectItem(item);id('combo-section').scrollIntoView({behavior:'smooth',block:'start'})});grid.appendChild(btn);continue}
    const title=document.createElement('span');title.className='tile-name';title.textContent=item.title;
    const top=document.createElement('span');top.className='tile-rate-row tile-head';
    const rate=document.createElement('strong');rate.className='tile-amount';rate.textContent=(q.valueFormat||prettyRate)(q.value);
    const fmt=q.format||pct;
    const day=document.createElement('span');day.className='tile-day';
    const [dl,ds]=q.dayLabel||['전일 대비','전일'];
    const dayLabel=document.createElement('small');dayLabel.innerHTML=`<span class="lbl-long">${dl}</span><span class="lbl-short">${ds}</span>`;
    const dayValue=document.createElement('b');dayValue.className=signClass(q.d1);dayValue.textContent=fmt(q.d1);
    day.append(dayLabel,dayValue);
    top.prepend(title);top.append(rate,day);
    const row=document.createElement('span');row.className='tile-changes'+(q.cells?' cells-'+q.cells.length:'');
    // 경제 지표·부동산: 칸마다 [이름, 값, 적는 방법, (10년 최저 값)]
    for(const [name,v,f,low] of (q.cells||[])){
      const cell=document.createElement('span');cell.className='tile-change';
      const small=document.createElement('small');small.innerHTML=`<span class="lbl-long">${name}</span><span class="lbl-short">${name.replace(' 대비','')}</span>`;
      const value=document.createElement('b');
      value.textContent=f?f(v):String(v??'—');value.className=f&&(f===pct||f===pointText)?signClass(v):'';
      if(typeof low==='number'){
        cell.classList.add('tile-low');
        const amount=document.createElement('b');amount.className='low-amount';amount.textContent=prettyValue(low);
        value.textContent=`(${f(v)})`;cell.append(small,amount,value);
      }else cell.append(small,value);
      row.appendChild(cell);
    }
    for(const [name,key] of (q.cells?[]: [['1주 평균 대비','w'],['1달 평균 대비','m'],['1년 평균 대비','y'],['10년 최저','lo10']])){
      const cell=document.createElement('span');cell.className='tile-change';
      const small=document.createElement('small');small.innerHTML=`<span class="lbl-long">${name}</span><span class="lbl-short">${name.replace(' 대비','')}</span>`;
      const value=document.createElement('b');value.textContent=fmt(q.avg?.[key]);value.className=signClass(q.avg?.[key]);
      // 10년 최저는 최저 금액을 적고 괄호 안에 지금 값과의 차이를 적는다. 예: 1,056.86 (+27.10%)
      const low=q.avg?.lo10_value;
      if(key==='lo10'&&validNumber(low)){
        cell.classList.add('tile-low');
        const amount=document.createElement('b');amount.className='low-amount';amount.textContent=prettyRate(low*item.mult);
        value.textContent=`(${fmt(q.avg?.[key])})`;
        cell.append(small,amount,value);row.appendChild(cell);continue;
      }
      cell.append(small,value);row.appendChild(cell);
    }
    btn.append(top,row);
    const drill=item.kind==='realty'&&item.region.length===2&&!state.realtySido;
    if(drill){btn.classList.add('drill');row.insertAdjacentHTML('beforeend','<span class="drill-hint">시군구 보기 ›</span>')}
    btn.addEventListener('click',()=>{
      if(drill){state.realtySido=item.region;state.expanded=false;selectItem(item);return}   // 시도 → 그 안의 시군구 칸
      if(home){                                       // 주요 지표 칸: 그 항목의 분류로 옮겨 가서 고른다
        state.sel={kind:item.kind,id:item.id};
        selectCategory(catOfSel(item.kind,item.id));
        selectItem(item);
        window.scrollTo({top:0,behavior:'smooth'});
        return;
      }
      selectItem(item);
      id('combo-section').scrollIntoView({behavior:'smooth',block:'start'});
    });
    grid.appendChild(btn);
  }
  if(mini)miniFill(grid,shown);
}

// 서울 아파트: 칸의 대표 값과 그래프에 쓸 지표를 고르는 단추
function renderMetricBar(){
  const bar=id('metric-bar');
  bar.hidden=!isRealtyCat(state.cat);
  if(bar.hidden)return;
  bar.replaceChildren();
  const type=state.cat.slice(7);
  for(const [t,label] of Object.entries(state.realty?.types||{})){       // 종류 고르기 (지역 통계 안에서)
    const b=document.createElement('button');b.type='button';b.textContent=label;b.className='kind'+(t===type?' active':'');
    b.addEventListener('click',()=>{if(t!==type)selectCategory('realty:'+t)});
    bar.appendChild(b);
  }
  if(state.realtySido){
    const back=document.createElement('button');back.type='button';back.className='back';back.textContent='← 전국·시도';
    back.addEventListener('click',()=>{state.realtySido=null;state.expanded=false;renderTiles();renderPicker()});
    bar.appendChild(back);
  }
  for(const [k,label] of realtyMetrics(type)){
    const b=document.createElement('button');b.type='button';b.textContent=label;
    b.className=state.realtyMetric===k?'active':'';
    b.addEventListener('click',()=>{
      state.realtyMetric=k;
      {const O=state.obs;for(const m of [O.series,O.prep,O.stat])for(const key of [...m.keys()])if(key.startsWith('realty:'))m.delete(key)}   // 지표가 바뀌면 부동산 σ 띠 자료를 모두 새로 (D-관측소-261208-2, agy 검토 반영)
      renderTiles();renderSelected();
      if(state.sel.kind==='realty')loadItem(currentItem());
    });
    bar.appendChild(b);
  }
}
function showNotice(text){
  const box=id('notice');
  box.textContent=text||'';
  box.hidden=!text;
}
// 위쪽 상태 표시는 짧게 수집 시각만 적는다 (오늘이면 '16:41 수집'). 자세한 내용은 손가락을 올리면(title) 보인다.
function shortStamp(iso){
  if(!iso||!Number.isFinite(Date.parse(iso)))return '—';
  const p=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date(iso));
  const g=k=>p.find(x=>x.type===k)?.value||'';
  const today=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const same=today.find(x=>x.type==='month')?.value===g('month')&&today.find(x=>x.type==='day')?.value===g('day');
  return same?`${g('hour')}:${g('minute')}`:`${g('month')}.${g('day')} ${g('hour')}:${g('minute')}`;
}
// 위쪽 상태 표시용: 오늘이어도 날짜를 함께 적는다 (예: 11.26 15:02)
function fullStamp(iso){
  if(!iso||!Number.isFinite(Date.parse(iso)))return '—';
  const p=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date(iso));
  const g=k=>p.find(x=>x.type===k)?.value||'';
  return `${g('month')}.${g('day')} ${g('hour')}:${g('minute')}`;
}
// 이름 아래: 모아 둔 자료의 가짓수 (소분류 = 그래프로 볼 수 있는 항목 하나)
function renderDataCount(){
  const el=id('data-count');if(!el)return;
  const macro=MACRO.reduce((a,k)=>a+Object.values(state[k]?.items||{}).filter(m=>m.count).length,0);
  const market=Object.values(state.market?.items||{}).filter(m=>m.last).length;
  const fx=Object.keys(state.fx?.currencies||{}).length;
  const etf=Object.keys(state.etf?.items||{}).length;
  const regions=new Set(Object.values(state.realty?.items||{}).flatMap(t=>Object.keys(t))).size;
  const n=x=>x.toLocaleString('ko-KR');
  el.textContent=`지표 ${n(fx+market+macro)}개`;          // 지표 개수만 (ETF·부동산 지역 수는 풀이에만, 2026-11-26)
  el.title=`소분류 기준: 환율 ${fx}, 시장 지표 ${market}, 경제 지표 ${macro}, ETF ${etf}, 부동산 지역 ${regions}`;
}
function setTop(iso,detail,ok){
  const top=id('top-status');
  top.textContent=`${fullStamp(iso)} 수집`;top.title=detail;top.className=ok?'top-status ok':'top-status warn';
}
// 위쪽 상태 표시: 고른 범주의 수집 상태. 안내 상자는 문제가 있을 때만 보인다.
function renderStatus(){
  const top=id('top-status');
  const fx=state.cat===FX_CAT;
  if(state.cat===ETF_CAT){renderEtfStatus();return}
  if(state.cat===SMAP_CAT&&state.fsc?.generated_at){const t=inKorea(state.fsc.generated_at,true);setTop(state.fsc.generated_at,`${t} 수집`,true);showNotice('');return}
  if(state.cat===HOME_CAT){                          // 주요 지표: 가장 최근 수집 시각만 적는다
    const last=['fx','market','ecos','fsc','fred','realty'].map(k=>state[k]?.generated_at).filter(Boolean).sort().pop();
    const t=last?inKorea(last,true):'—';
    setTop(last,`${t} 수집`,true);
    id('footer-updated').textContent=`마지막 수집 실행 ${t}`;showNotice('');return;
  }
  if(isRealtyCat(state.cat)||isRmap(state.cat)||isPmap(state.cat)||state.cat.startsWith('macro:')||state.cat.startsWith('hub:')){renderOtherStatus();return}
  if(!fx&&!state.market?.generated_at){                  // 시장 지표 요약은 게시하지 않음(H-029): 인구·유가·재정 등은 가장 최근 수집 시각만 (12-02)
    const last=['fx','ecos','fsc','fred','realty','kamis','pop'].map(k=>state[k]?.generated_at).filter(Boolean).sort().pop();
    setTop(last,`${last?inKorea(last,true):'—'} 수집`,true);showNotice('');return;
  }
  const summary=fx?state.fx:state.market;
  if(!summary?.generated_at){
    top.textContent='최초 수집 필요';top.className='top-status warn';
    showNotice('아직 수집된 자료가 없습니다. Market_Runner의 첫 수집과 게시를 기다려 주세요.');
    return;
  }
  const t=inKorea(summary.generated_at,true);
  const total=fx?FX.length:Object.keys(summary.items||{}).length;
  const ok=fx?FX.filter(c=>summary.currencies?.[c.code]?.latest?.rate>0||summary.currencies?.[c.code]?.daily_last?.[1]>0).length
             :Object.values(summary.items||{}).filter(m=>m.last).length;
  const errorCount=summary.errors?.length||0;
  setTop(summary.generated_at,`${ok}/${total} ${fx?'시세':'항목'} · ${t} 수집`,ok===total&&!errorCount);
  id('footer-updated').textContent=`마지막 수집 실행 ${t}`;
  showNotice(ok===total&&!errorCount?'':`${fx?'시세':'시장 지표'} 수집 ${ok}/${total}종 성공${errorCount?` · 부분 수집 오류 ${errorCount}건`:''}`);
}

// 고른 항목이 아직 게시돼 있는지. 없으면 주요 지표의 첫 항목으로 (재배포 원칙으로 빠진 자료 대비, 2026-11-27)
function selExists(sel){
  if(!sel)return false;
  if(sel.kind==='fx')return !!state.fx?.currencies?.[sel.id];
  if(sel.kind==='market')return !!state.market?.items?.[sel.id];
  if(sel.kind==='etf')return !!state.etf?.items?.[sel.id];
  if(sel.kind==='stock')return (state.fsc?.stock_detail||[]).includes(sel.id);
  if(sel.kind==='realty'){const it=realtyFromId(sel.id);return !!state.realty?.items?.[it.type]?.[it.region]}
  if(MACRO.includes(sel.kind))return !!state[sel.kind]?.items?.[sel.id];
  return false;
}
function fallbackSel(){
  for(const [k,key] of HOME_ITEMS){const it=homeItem(k,key);if(it)return {kind:it.kind,id:it.id}}
  for(const kind of MACRO){const k=Object.keys(state[kind]?.items||{})[0];if(k)return {kind,id:k}}
  return {kind:'ecos',id:'base_rate'};
}
// ---------------- 주식 (금융위원회 주식시세, 2026-11-27) ----------------
// 네모 칸: 시장(코스피·코스닥·코넥스) → 종목. 크기 = 시가총액, 색 = 전 거래일 대비 등락률. 종목을 누르면 아래 그래프.
const SMAP_CAT='smap:stock';
state.smap={path:[],latest:null,listExpanded:false};
function stockItem(code){
  const r=state.smap.latest?.rows?.find(x=>x[0]===code);
  const nm=r?.[1]||code;
  return {kind:'stock',id:code,cat:SMAP_CAT,name:`${nm} ${code}`,title:`${nm} · ${code}`,mult:1,unit:'원',suffix:'원',file:`./data/fsc/stock/${code}.json`};
}
function stockFavs(){try{const v=JSON.parse(safeGet('stockFav')||'null');if(Array.isArray(v))return v}catch(_){}return null}
function capText(won){if(won==null)return '—';const e=won/1e8;return e>=10000?`${(e/10000).toFixed(e>=100000?0:1)}조`:`${Math.round(e).toLocaleString('ko-KR')}억`}
// v2 (2026-11-27 계획 1단계): 시장 → 업종 → 종목. 업종은 DART 업종코드를 13개 묶음으로 (data/dart/sectors.json).
// 칸 크기 = 시가총액(합), 색 = 고른 기간의 등락률(업종·시장은 시가총액 가중). 기간 단추 1일·1주·1달·1년.
const SMAP_PERIODS=[['1d','1일',1],['1w','1주',2],['1m','1달',4],['1y','1년',10]];   // 셋째 값: 색 경계 배율 (1일 ±1·±3% → 1년 ±10·±30%)
async function renderSmap(){
  const S=state.smap,tree=id('smap-tree');
  if(!S.latest){tree.textContent='자료를 불러오는 중…';S.latest=await requestJSON('./data/fsc/stock_latest.json').catch(()=>null)}
  if(S.sec===undefined)S.sec=await requestJSON('./data/dart/sectors.json').catch(()=>null);
  S.per=S.per||'1d';
  const L=S.latest;
  if(!L?.rows){tree.textContent='주식 자료를 불러오지 못했습니다.';return}
  const c=L.cols,iC=c.indexOf('srtnCd'),iN=c.indexOf('itmsNm'),iM=c.indexOf('mrktCtg'),iP=c.indexOf('clpr'),iF=c.indexOf('fltRt'),iA=c.indexOf('mrktTotAmt'),iT=c.indexOf('trPrc');
  const rows=L.rows.filter(r=>r[iA]>0);
  const byCode=new Map(rows.map(r=>[r[iC],r]));
  const day=String(L.day||'');const dtxt=day.length===8?`${day.slice(0,4)}.${day.slice(4,6)}.${day.slice(6)}`:day;
  const detail=new Set(state.fsc?.stock_detail||[]);
  const SEC=S.sec?.markets?S.sec:null;
  const [mk,sg]=S.path;
  const per=SEC?S.per:'1d',pi=SMAP_PERIODS.findIndex(x=>x[0]===per),scale=SMAP_PERIODS[pi][2],plab=SMAP_PERIODS[pi][1];
  // 기간 단추 (업종 자료가 있을 때만)
  let pb=id('smap-period');
  if(!pb){pb=document.createElement('div');pb.id='smap-period';pb.className='rate-btns';tree.parentNode.insertBefore(pb,tree)}
  pb.replaceChildren();pb.hidden=!SEC;
  if(SEC)for(const [k,lab] of SMAP_PERIODS){const b=document.createElement('button');b.type='button';b.className='rate-btn'+(k===per?' on':'');b.textContent=lab;b.addEventListener('click',()=>{S.per=k;renderSmap()});pb.appendChild(b)}
  let items,lvl;
  if(SEC&&!mk){
    lvl=0;items=Object.entries(SEC.markets).map(([m,v])=>({key:m,label:m,n:v.cap,v:v.cap,st:{p:v.r?.[per],cap:v.cap,cnt:v.n}}));
  }else if(SEC&&mk&&!sg&&SEC.markets[mk]){
    lvl=1;const M=SEC.markets[mk];
    items=Object.entries(M.sectors).map(([g,v])=>({key:g,label:g,n:v.cap,v:v.cap,st:{p:v.r?.[per],cap:v.cap,cnt:v.n}}));
    if(M.rest?.n)items.push({key:'_rest',label:`나머지 ${M.rest.n.toLocaleString('ko-KR')}종목`,n:M.rest.cap,v:M.rest.cap,st:{p:per==='1d'?M.rest.r?.['1d']:null,cap:M.rest.cap,cnt:M.rest.n,rest:true}});
  }else if(SEC&&mk&&sg&&SEC.markets[mk]?.sectors?.[sg]){
    lvl=2;const k=SEC.periods.indexOf(per);
    items=SEC.markets[mk].sectors[sg].stocks.map(x=>{const r=byCode.get(x[0]);return {key:x[0],label:x[1],n:x[2],v:x[2],st:{p:x[3+k],cap:x[2],price:r?.[iP],tr:r?.[iT],mkt:mk,induty:x[7]}}});
  }else{
    lvl=2;items=rows.filter(r=>!mk||(r[iM]||'기타')===mk).map(r=>({key:r[iC],label:r[iN],n:r[iA],v:r[iA],st:{p:r[iF],cap:r[iA],price:r[iP],tr:r[iT],mkt:r[iM]}}));
  }
  items.sort((a,b)=>b.v-a.v);
  const mkOpts=async()=>(SEC?Object.keys(SEC.markets):[...new Set(rows.map(r=>r[iM]||'기타'))]).map(k=>[k,k]);
  const lv=[{name:'전체'},{name:'시장',label:mk,options:mkOpts}];
  if(SEC)lv.push({name:'업종',label:sg,options:async()=>Object.keys(SEC.markets[mk]?.sectors||{}).map(k=>[k,k])});
  tmCrumbs(id('smap-crumbs'),lv,S.path,np=>{S.path=np;renderSmap()});
  id('smap-note').textContent=`${dtxt} 장 마감 기준 · ${lvl===0?'시장':lvl===1?`${mk} 업종 ${items.length}칸`:`${items.length.toLocaleString('ko-KR')}종목`}`;
  tree.replaceChildren();
  const pc=v=>v==null?'—':`${v>0?'+':''}${Number(v).toFixed(2)}%`;
  const narrow=window.matchMedia('(max-width:540px)').matches;
  tmCells(tree,tmLimit(items,narrow?80:lvl===2?200:150),{
    etcText:t=>`시총 ${capText(t.n)}`,
    stOf:t=>t.st,tone:st=>rmapTone(st?.p==null?null:st.p/scale),isOn:t=>lvl===2&&state.sel.kind==='stock'&&t.key===state.sel.id,unit:'',
    layouts:(t,st)=>{
      const nm={cls:'nm',text:t.label},ch={cls:'big',text:pc(st?.p)},cap={cls:'sub',text:`시총 ${capText(st?.cap)}`};
      const pr={cls:'sub',text:st?.price!=null?`${Number(st.price).toLocaleString('ko-KR')}원`:`${(st?.cnt||0).toLocaleString('ko-KR')}종목`};
      return [[nm,ch,cap,pr],[nm,ch,cap],[nm,{cls:'mix',text:`${pc(st?.p)} · ${capText(st?.cap)}`}],[nm,ch],[{cls:'mix',text:`${tmShort(t.label)} ${pc(st?.p)}`}],[nm]];
    },
    tipLines:(t,st)=>lvl<2?[t.label,`${plab} 등락률 ${pc(st?.p)}${lvl<2&&!st?.rest?' (시가총액 가중)':''}`,`시가총액 ${capText(st?.cap)}`,`${(st?.cnt||0).toLocaleString('ko-KR')}종목`,
        ...(st?.rest?['시가총액 상위 500 밖 종목 (업종 나누지 않음, 1일 등락률만)']:[])]
      :[`${t.label} (${t.key}${st?.mkt?' · '+st.mkt:''})`,`${plab} 등락률 ${pc(st?.p)}`,`시가총액 ${capText(st?.cap)}`,
      `종가 ${st?.price!=null?Number(st.price).toLocaleString('ko-KR')+'원':'—'}`,`거래대금 ${capText(st?.tr)}`,...(st?.induty?[`업종코드 ${st.induty}`]:[]),
      ...(!detail.has(t.key)?['일별 그래프는 시가총액 상위 500개·관심 종목만']:[])],
    chartHint:t=>lvl===2&&detail.has(t.key),
    hint:lvl<2?'한 번 더 누르면 안으로 들어갑니다':'일별 그래프를 제공하지 않는 종목입니다',
    go:t=>{
      if(lvl===0){S.path=[t.key];renderSmap();return}
      if(lvl===1){if(t.st?.rest){showNotice('나머지 종목은 업종을 나누지 않습니다. 시장 단계에서 종목 목록을 보려면 업종 자료가 없을 때의 화면을 쓰거나 아래 관심 종목을 이용하세요.');return}S.path=[mk,t.key];renderSmap();return}
      if(!detail.has(t.key)){showNotice(`${t.label}: 일별 그래프는 시가총액 상위 500개와 관심 종목만 만듭니다.`);return}
      selectItem(stockItem(t.key));id('combo-section').scrollIntoView({behavior:'smooth',block:'start'});
    }});
  const b1=scale,b3=scale*3;
  tmLegend(id('smap-legend'),[['rc-up2',`+${b3}% 이상`],['rc-up1',`+${b1}~${b3}%`],['rc-flat',`-${b1}~+${b1}%`],['rc-dn1',`-${b1}~-${b3}%`],['rc-dn2',`-${b3}% 이하`]],
    `칸 크기: 시가총액${lvl<2?' 합':''} · 색: ${plab} 등락률${lvl<2?'(시가총액 가중)':''}. 오르면 빨강, 내리면 파랑.`+(SEC?' 업종은 DART 기업개황 업종코드(한국표준산업분류)를 13개로 묶은 것이고, 시가총액 상위 500 종목만 나눕니다. 1주·1달·1년은 상위 500 종목의 종가로 계산합니다.':' 업종 자료(DART)를 받기 전이라 시장 → 종목으로 보입니다.'));
  id('smap-note2').textContent=tmTapNote();
  renderStockList(rows,iC,iN,iP,iF,iA,detail);
}
function renderStockList(rows,iC,iN,iP,iF,iA,detail){
  const box=id('smap-list');box.replaceChildren();
  const favs=stockFavs()||[];const codes=[...new Set([...favs,...(state.fsc?.watch||[])])];   // 고른 종목 먼저, 그다음 시가총액 상위 30
  const h=document.createElement('h3');h.className='smap-list-title';h.textContent='관심 종목 (★ 고른 종목 · 시가총액 상위 30)';box.appendChild(h);
  const by=new Map(rows.map(r=>[r[iC],r]));
  const result=codes.filter(code=>by.has(code));
  const rowsBox=document.createElement('div');rowsBox.id='smap-list-rows';box.appendChild(rowsBox);
  const limit=5;
  for(const [i,code] of (state.smap.listExpanded?result:result.slice(0,limit)).entries()){
    const r=by.get(code);
    const row=document.createElement('div');row.className='etf-row'+(state.sel.kind==='stock'&&state.sel.id===code?' selected':'');
    const main=document.createElement('button');main.type='button';main.className='etf-main';
    const rank=document.createElement('span');rank.className='etf-rank';rank.textContent=String(i+1);
    const name=document.createElement('span');name.className='etf-name';const b=document.createElement('b');b.textContent=r[iN];name.append(b);
    const meta=document.createElement('span');meta.className='smap-stock-meta';
    const cap=document.createElement('strong');cap.textContent=`시총 ${capText(r[iA])}`;
    meta.append(cap,document.createTextNode(` · ${code}`));
    const price=document.createElement('span');price.className='etf-price';price.textContent=r[iP]!=null?Number(r[iP]).toLocaleString('ko-KR'):'—';
    const val=document.createElement('span');val.className='etf-val '+signClass(r[iF]);val.textContent=pct(r[iF]);
    main.append(rank,name,price,val,meta);
    main.addEventListener('click',()=>{if(detail.has(code)){selectItem(stockItem(code));id('combo-section').scrollIntoView({behavior:'smooth',block:'start'})}else showNotice('이 종목은 일별 그래프를 아직 만들지 않았습니다.')});
    const fs=new Set(favs);const star=document.createElement('button');star.type='button';star.className='etf-star'+(fs.has(code)?' on':'');star.textContent=fs.has(code)?'★':'☆';
    star.addEventListener('click',()=>{const f=new Set(stockFavs()||[]);f.has(code)?f.delete(code):f.add(code);safeSet('stockFav',JSON.stringify([...f]));renderSmap()});
    row.append(main,star);rowsBox.appendChild(row);
  }
  if(result.length>limit){
    const toggle=document.createElement('button');
    toggle.type='button';toggle.id='smap-list-toggle';toggle.className='list-more';
    toggle.setAttribute('aria-controls',rowsBox.id);
    toggle.setAttribute('aria-expanded',String(state.smap.listExpanded));
    toggle.textContent=state.smap.listExpanded?'접기':`펼치기 · 전체 ${result.length}종목`;
    toggle.addEventListener('click',()=>{
      state.smap.listExpanded=!state.smap.listExpanded;
      renderStockList(rows,iC,iN,iP,iF,iA,detail);
      id('smap-list-toggle').focus();
    });
    box.appendChild(toggle);
  }
  const p=document.createElement('p');p.className='rmap-note';p.textContent='☆를 누르면 관심 종목이 되어 목록 맨 위에 옵니다(이 브라우저에만 저장). 일별 그래프는 시가총액 상위 500개와 기본 관심 종목에 있습니다.';box.appendChild(p);
}
// ---------------- 금리 ----------------
const RATE_CAT='macro:금리', RATE_LABEL='금리';
const PRODUCT_GROUP='예금·대출 금리', PRODUCT_CAT='macro:'+PRODUCT_GROUP, PRODUCT_LABEL='금융상품';
const RATE_GROUPS=['한국 금리','미국 금리','중국 금리'];
const RATE_KINDS=[['dep','정기예금'],['sav','정기적금'],['mort','주택담보대출'],['rent','전세자금대출'],['credit','신용대출']];
const RATE_INST=[['bank','은행'],['sb','저축은행']];
const RATE_AMTS=[[0,'금액 전체'],[10000000,'1천만 원'],[50000000,'5천만 원'],[100000000,'1억 원']];
const RATE_COUNTRIES=[
  {country:'한국',kind:'ecos',key:'base_rate',color:'#175ac4'},
  {country:'미국',kind:'fred',key:'fedfunds',color:'#087f73'},
  {country:'중국',kind:'china',key:'policy_rate',color:'#a45214'},
];
state.rates={kind:'dep',grp:'all',term:12,sub:'F',amt:0,rank:null,amounts:null,loading:null,
  series:new Map(),set:'g',years:3,market:'',remote:false,conditionsOpen:false};
const rateLoan=k=>['mort','rent','credit'].includes(k);
const rateSubs=k=>k==='credit'?[['avg','전월 평균']]:rateLoan(k)?[['F','고정'],['C','변동']]:[[6,'6개월'],[12,'12개월'],[24,'24개월']];
const rateFmt=v=>v==null?'–':Number(v).toFixed(2)+'%';
function rateEl(tag,cls,text){
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(text!=null)e.textContent=text;
  return e;
}
function rateBtns(list,cur,on){
  const w=rateEl('div','rate-btns');
  for(const [v,label] of list){
    const b=rateEl('button','rate-btn'+(String(v)===String(cur)?' on':''),label);
    b.type='button';b.setAttribute('aria-pressed',String(v)===String(cur)?'true':'false');
    b.addEventListener('click',()=>{
      const i=[...w.children].indexOf(b);
      const group=w.dataset.rateControl;
      on(v);
      if(group)document.querySelector('#rate-section [data-rate-control="'+group+'"]')?.children[i]?.focus({preventScroll:true});
    });
    w.appendChild(b);
  }
  return w;
}
function rateControl(name,list,cur,on){
  const buttons=rateBtns(list,cur,on);
  buttons.dataset.rateControl=name;
  buttons.setAttribute('role','group');buttons.setAttribute('aria-label',name);
  return buttons;
}
function rateLoad(){
  const R=state.rates;
  if(!R.loading){
    const loading=Promise.allSettled([requestJSON('./data/finlife/rank.json'),requestJSON('./data/finlife/amounts.json')]).then(([rank,amounts])=>{
      if(R.loading!==loading)return;
      R.rank=rank.status==='fulfilled'?rank.value:null;
      R.amounts=amounts.status==='fulfilled'?amounts.value:null;
    });
    R.loading=loading;
  }
  return R.loading;
}
function rateSeries(file){
  const cache=state.rates.series;
  if(!cache.has(file))cache.set(file,requestJSON(file).then(data=>data.daily||[]).catch(()=>[]));
  return cache.get(file);
}
function rateMonthly(rows){
  const months=new Map();
  for(const [date,value] of rows){
    if(typeof date!=='string'||!Number.isFinite(value))continue;
    const month=date.slice(0,7);
    if(!months.has(month)||months.get(month)[0]<date)months.set(month,[date,value]);
  }
  return months;
}
function rateTrendChart(host,series,years,unit){
  const plotted=series.map(s=>({...s,months:rateMonthly(s.rows)})).filter(s=>s.months.size);
  const last=plotted.flatMap(s=>[...s.months.keys()]).sort().at(-1);
  if(!last){host.replaceChildren(rateEl('p','rate-empty','금리 추이 자료를 아직 받지 못했습니다.'));return}
  const [year,month]=last.split('-').map(Number);
  const months=Array.from({length:years*12},(_,i)=>new Date(Date.UTC(year,month-years*12+i,1)).toISOString().slice(0,7));
  const values=plotted.flatMap(s=>months.map(m=>s.months.get(m)?.[1])).filter(Number.isFinite);
  const lo=Math.floor(Math.min(...values)),hi=Math.max(lo+1,Math.ceil(Math.max(...values)));
  const W=Math.max(300,Math.min(1400,host.clientWidth||700)),H=W<500?225:294,L=6,T=13,R=14,B=31;
  const x=i=>L+(W-L-R)*i/(months.length-1);
  const y=v=>T+(H-T-B)*(hi-v)/(hi-lo);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 '+W+' '+H);
  svg.setAttribute('class','rates-trend-svg');svg.setAttribute('role','img');
  svg.setAttribute('aria-label','금리 월별 마지막 관측값 추이');
  function mark(tag,attrs,label){
    const node=document.createElementNS(svg.namespaceURI,tag);
    for(const [key,val] of Object.entries(attrs))node.setAttribute(key,val);
    if(label!=null)node.textContent=label;
    svg.appendChild(node);return node;
  }
  for(let i=0;i<=4;i++){
    const v=lo+(hi-lo)*i/4;
    mark('line',{x1:L,x2:W-R,y1:y(v),y2:y(v),class:'rate-grid'});
    mark('text',{x:L+2,y:y(v)-4,'text-anchor':'start',class:'rate-ax'},Number(v.toFixed(2))+unit);
  }
  const tickCount=W<500?4:6;
  for(let i=0;i<=tickCount;i++){
    const idx=Math.round((months.length-1)*i/tickCount);
    mark('text',{x:x(idx),y:H-9,'text-anchor':i===0?'start':i===tickCount?'end':'middle',class:'rate-ax'},months[idx].slice(2).replace('-','.'));
  }
  for(const s of plotted){
    let drawing=false,d='';
    const coords=[];
    months.forEach((m,i)=>{
      const v=s.months.get(m)?.[1];
      if(v==null){drawing=false;return}
      d+=(drawing?'L':'M')+x(i).toFixed(2)+','+y(v).toFixed(2);
      drawing=true;coords.push([x(i),y(v)]);
    });
    mark('path',{d,fill:'none',stroke:s.color,'stroke-width':2.6,'stroke-linejoin':'round','stroke-dasharray':s.dash||''});
    if(coords.length){
      const [cx,cy]=coords.at(-1);
      mark('circle',{cx,cy,r:4,fill:s.color,stroke:'white','stroke-width':1.3});
    }
  }
  const ruler=mark('line',{y1:T,y2:H-B,class:'rates-ruler'});
  const dots=plotted.map(s=>mark('circle',{r:4.5,fill:s.color,stroke:'white','stroke-width':1.8}));
  const readout=rateEl('output','rates-readout');
  const slider=rateEl('input','rates-date');
  slider.type='range';slider.min=0;slider.max=months.length-1;
  slider.setAttribute('aria-label','기준 월');
  function pick(i){
    const m=months[i];
    slider.value=i;slider.setAttribute('aria-valuetext',m);
    ruler.setAttribute('x1',x(i));ruler.setAttribute('x2',x(i));
    readout.replaceChildren(rateEl('b',null,m));
    plotted.forEach((s,j)=>{
      const v=s.months.get(m)?.[1];
      const dot=dots[j];
      dot.style.display=v==null?'none':'';
      if(v!=null){dot.setAttribute('cx',x(i));dot.setAttribute('cy',y(v))}
      const label=rateEl('span',null,s.country+' '+(v==null?'–':v.toFixed(2)+unit));
      label.style.setProperty('--rate-color',s.color);
      readout.appendChild(label);
    });
  }
  function pickPointer(event){
    const rect=svg.getBoundingClientRect();
    if(!rect.width)return;
    const pos=(event.clientX-rect.left)*W/rect.width;
    pick(Math.min(months.length-1,Math.max(0,Math.round((months.length-1)*(pos-L)/(W-L-R)))));
  }
  slider.addEventListener('input',()=>pick(Number(slider.value)));
  svg.addEventListener('pointermove',event=>{if(event.pointerType==='mouse')pickPointer(event)});
  svg.addEventListener('click',pickPointer);
  host.replaceChildren(svg,slider,readout);
  pick(months.length-1);
}

function flowSelect(label,choices,current,onChange){
  const wrapper=rateEl('label','flow-select',label);
  const input=rateEl('select',null);
  for(const [value,text] of choices){
    const option=rateEl('option',null,text);option.value=value;input.appendChild(option);
  }
  input.value=current;
  input.addEventListener('change',()=>onChange(input.value));
  wrapper.appendChild(input);
  return wrapper;
}
function flowStep(name,value,note,select){
  const button=rateEl('button','flow-step');
  button.type='button';
  button.append(rateEl('span',null,name),rateEl('strong',null,value));
  if(note)button.appendChild(rateEl('small',null,note));
  button.addEventListener('click',select);
  return button;
}
const PASS_THROUGH=[
  ['base_rate','한국은행 기준금리','daily'],
  ['cd91','CD 91일물','daily'],
  ['bank_dep_time','은행 정기예금','monthly'],
  ['bank_loan_household','은행 가계대출','monthly'],
];
function rateDecisions(rows){
  return rows.slice(1).flatMap((row,index)=>{
    const before=rows[index];
    return Number.isFinite(row[1])&&Number.isFinite(before[1])&&row[1]!==before[1]?[{date:row[0],from:before[1],to:row[1]}]:[];
  }).reverse();
}
function flowRateObservation(rows,date,monthly){
  const series=rows.filter(row=>Number.isFinite(row[1]));
  const month=date.slice(0,7);
  if(monthly)return [series.findLast(([day])=>day.slice(0,7)<month),series.find(([day])=>day.slice(0,7)>month)];
  const deadline=new Date(Date.parse(date)+7*864e5).toISOString().slice(0,10);
  return [series.findLast(([day])=>day<date),series.find(([day])=>day>=date&&day<=deadline)];
}
function rateTransmission(panel,tracks){
  const choices=rateDecisions(tracks[0]);
  if(!choices.length){panel.appendChild(rateEl('p','flow-caption','게시 자료에서 기준금리 변동을 찾지 못했습니다.'));return}
  const stateFlow=state.rates.transmission??={date:choices[0].date,index:0};
  const date=choices.find(row=>row.date===stateFlow.date)??choices[0];
  stateFlow.date=date.date;
  const points=PASS_THROUGH.map(([,name,freq],i)=>({name,freq,paired:flowRateObservation(tracks[i],date.date,freq==='monthly')}));
  const values=rateEl('div','flow-rate-grid');
  const detail=rateEl('div','flow-detail');
  detail.setAttribute('aria-live','polite');
  const buttons=[];
  function show(index){
    stateFlow.index=index;
    buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
    const {name,freq,paired:[before,after]}=points[index];
    const dateText=row=>row?(freq==='monthly'?row[0].slice(0,7):row[0])+' '+rateFmt(row[1]):'자료 없음';
    detail.replaceChildren(rateEl('h4',null,name),
      rateEl('p',null,'변경 전 '+dateText(before)+' → 변경 후 '+dateText(after)));
    if(index>0&&freq==='monthly')detail.appendChild(rateEl('p','flow-caption','변경 월을 빼고 앞뒤의 월간 신규취급액 가중평균을 비교합니다.'));
    const chart=rateEl('div','flow-detail-chart');detail.appendChild(chart);
    const end=new Date(Date.parse(date.date)+180*864e5).toISOString().slice(0,10);
    const nameTag=index===0?'기준금리':name;
    const rows=tracks[index].filter(row=>row[0]<=end);
    if(rows.length)rateTrendChart(chart,[{country:nameTag,rows,color:'#175ac4'}],1,'%');
  }
  points.forEach(({name,freq,paired:[before,after]},i)=>{
    const delta=before&&after?after[1]-before[1]:null;
    const value=delta==null?'비교 자료 없음':(delta>0?'+':'')+delta.toFixed(2)+'%p';
    const caption=before&&after?(freq==='monthly'?before[0].slice(0,7)+' → '+after[0].slice(0,7):before[0].slice(5)+' → '+after[0].slice(5)):'';
    const button=flowStep(name,value,caption,()=>show(i));
    button.classList.add('flow-rate-'+i);
    buttons.push(button);values.appendChild(button);
  });
  const form=flowSelect('기준금리 변경일',choices.slice(0,18).map(row=>[row.date,row.date+' · '+rateFmt(row.from)+' → '+rateFmt(row.to)]),date.date,value=>{
    stateFlow.date=value;panel.replaceChildren();rateTransmission(panel,tracks);
    panel.querySelector('select')?.focus({preventScroll:true});
  });
  panel.append(rateEl('h3',null,'한국 금리 파급경로'),form,values,detail,
    rateEl('p','flow-caption','화살표는 파급경로를 나타냅니다. 숫자는 실제 금리 차이입니다. CD 91일물은 단기시장금리의 한 지표입니다. 출처 한국은행 ECOS.'));
  show(stateFlow.index);
}
function appendRateTransmission(box,active){
  const panel=rateEl('section','flow-panel rate-transmission');
  panel.setAttribute('aria-label','한국 금리 파급경로');
  panel.appendChild(rateEl('p','flow-caption','금리 파급경로 자료를 불러오는 중…'));
  box.appendChild(panel);
  Promise.all(PASS_THROUGH.map(([key])=>rateSeries('./data/ecos/'+key+'.json'))).then(tracks=>{
    if(!active())return;
    panel.replaceChildren();rateTransmission(panel,tracks);
  });
}

const SUPPLY_STAGES=[
  ['인허가','주택 건설이 승인된 단계','허가가 난 주택 물량을 기준으로 봅니다.'],
  ['착공','실제 공사를 시작한 단계','공사를 시작한 주택 물량을 기준으로 봅니다.'],
  ['준공','공사를 마친 단계','공사를 마친 주택 물량을 기준으로 봅니다.'],
];
function showSupplyFlow(tree){
  const panel=rateEl('section','flow-panel supply-flow');
  const stages=rateEl('div','flow-supply-grid');
  const detail=rateEl('div','flow-detail');
  detail.setAttribute('aria-live','polite');
  const buttons=[];
  function select(index){
    const [title,label,note]=SUPPLY_STAGES[index];
    for(const [i,b] of buttons.entries())b.setAttribute('aria-pressed',String(index===i));
    detail.replaceChildren(rateEl('h4',null,title),rateEl('p',null,label+'. '+note));
  }
  SUPPLY_STAGES.forEach(([title],i)=>{
    const button=flowStep(title,'자료 게시 대기','',()=>select(i));buttons.push(button);stages.appendChild(button);
  });
  panel.append(rateEl('h3',null,'주택 공급 단계'),stages,detail,
    rateEl('p','flow-caption','예정 출처 국토교통부 건축HUB. 단계별 지역·월간 물량은 별도 집계입니다.'));
  tree.replaceChildren(panel);select(0);
}

function rateRows(kind,term,set,group,amount=0){
  const {rank,amounts}=state.rates;
  const loan=rateLoan(kind);
  return RATE_INST.filter(([id])=>group==='all'||group===id).flatMap(([id,sector])=>{
    if(amount){
      return (amounts?.items?.[id]?.[term]?.[amount]?.top||[]).map(([company,product,value,preferred,limit,min,eligibility])=>({
        company,product,value,preferred,sector,limit,min,eligibility,
      }));
    }
    const key=id+(!loan&&set==='g'?'g':'')+'_'+kind+term;
    const normalize=name=>String(name||'').replace(/\s+/g,'');
    const publishedAmounts=kind==='dep'?amounts?.items?.[id]?.[term]:null;
    const amountDetails=new Map(Object.values(publishedAmounts||{}).flatMap(item=>item.top||[])
      .map(([company,product,,,limit,min,eligibility])=>[normalize(company)+'|'+normalize(product),{limit,min,eligibility}]));
    return (rank?.items?.[key]||[]).map(([company,value,preferred,product])=>({
      company,value,preferred,product,sector,...amountDetails.get(normalize(company)+'|'+normalize(product)),
    }));
  }).filter(r=>Number.isFinite(r.value)).sort((a,b)=>loan?a.value-b.value:b.value-a.value);
}
function rateSummaryCards(box){
  const cards=rateEl('div','rates-cards');
  for(const s of RATE_COUNTRIES){
    const m=state[s.kind]?.items?.[s.key];
    const card=rateEl('div','rates-card');
    card.style.setProperty('--rate-color',s.color);
    card.append(rateEl('strong',null,s.country),rateEl('b',null,rateFmt(m?.last?.[1])),
      rateEl('span',null,m?.name||'자료 대기'),rateEl('small',null,m?.last?.[0]||''));
    cards.appendChild(card);
  }
  box.appendChild(cards);
}
function renderRateTrend(box,active){
  const R=state.rates;
  rateSummaryCards(box);
  const market=rateEl('select','rates-select');
  market.setAttribute('aria-label','비교할 시장금리');
  market.append(new Option('한국·미국·중국 대표 금리',''));
  const instruments=itemsOf(RATE_CAT).filter(item=>!RATE_COUNTRIES.some(s=>s.kind===item.kind&&s.key===item.id)
    &&!['finlife','deposit'].includes(item.kind)&&macroGroup(state[item.kind]?.items?.[item.id])!=='예금·대출 금리');
  for(const item of instruments)market.append(new Option(item.title||item.name,item.kind+':'+item.id));
  market.value=R.market;
  market.addEventListener('change',()=>{R.market=market.value;renderRates();id('rate-section').querySelector('.rates-select')?.focus({preventScroll:true})});
  const controls=rateEl('div','rates-controls');
  controls.append(market,rateControl('조회 기간',[[1,'1년'],[3,'3년'],[5,'5년']],R.years,v=>{R.years=v;renderRates()}));
  box.appendChild(controls);
  const chart=rateEl('div','rates-chart');
  chart.append(rateEl('p','rate-empty','금리 추이를 불러오는 중…'));
  box.append(chart,rateEl('p','rates-caption','월별 마지막 관측값 · '+(R.market?'선택 지표의 게시 자료':'출처 한국은행 ECOS · FRED')));
  const selected=instruments.find(i=>i.kind+':'+i.id===R.market);
  const tracks=selected?[{country:selected.name,color:'#175ac4',file:selected.file}]:RATE_COUNTRIES.map((s,i)=>({
    ...s,dash:['','6 3','2 3'][i],file:'./data/'+s.kind+'/'+s.key+'.json',
  }));
  Promise.all(tracks.map(async s=>({...s,rows:await rateSeries(s.file)}))).then(series=>{
    if(!active())return;
    rateTrendChart(chart,series,R.years,selected?.unit||'%');
  });
  appendRateTransmission(box,active);
}
const RATE_DISCLOSURE='https://finlife.fss.or.kr/finlife/main/main.do?menuNo=700000';
const RATE_REMOTE_NAME=/비대면|인터넷|모바일|온라인|스마트뱅킹|스마트폰|웹뱅킹/;
function rateDisclosureLink(){
  const link=rateEl('a','rates-disclosure-link','금융감독원 공시에서 확인');
  link.href=RATE_DISCLOSURE;
  link.target='_blank';link.rel='noopener noreferrer';
  return link;
}
function rateProductDetails(row,loan){
  const detail=rateEl('div','rates-product-detail');
  detail.hidden=true;
  const title=rateEl('h4',null,row.company+(row.product?' · '+row.product:''));
  const terms=[row.sector,(loan?'전월 취급 평균 ':'기본금리 ')+rateFmt(row.value)];
  if(Number.isFinite(row.preferred))terms.push('우대 적용 시 최고 '+rateFmt(row.preferred));
  detail.append(title,rateEl('p',null,terms.join(' · ')));
  if(!loan){
    const money=amount=>Number.isFinite(amount)&&amount>0?amount.toLocaleString('ko-KR')+'원':'공시 확인';
    detail.append(rateEl('p',null,'가입 한도 '+money(row.limit)+' · 최소금액 '+money(row.min)));
    if(row.eligibility==='3')detail.append(rateEl('p',null,'가입 일부 제한'));
  }
  if(loan)detail.append(rateEl('p',null,'대출한도와 적용 조건은 공시 확인'));
  detail.append(rateEl('p',null,RATE_REMOTE_NAME.test(row.product||'')
    ?'상품명에 인터넷·모바일·비대면 관련 표기 · 실제 가입 방법은 공시 확인'
    :'비대면 가입 가능 여부는 공시 확인'),rateDisclosureLink());
  return detail;
}
state.rates.depositExplorer={bin:null,key:null,lastKey:null,more:false};

function rateProductChart(box,rows,loan,afterChart,selection){
  if(!rows.length){
    box.append(rateEl('p','rate-empty','선택한 조건의 공개 순위 자료가 없습니다.'),afterChart);
    return;
  }
  const top=selection?rows:rows.slice(0,15);
  const values=top.flatMap(r=>[r.value,r.preferred]).filter(Number.isFinite);
  const min=Math.floor(Math.min(...values)*2)/2,max=Math.max(min+.5,Math.ceil(Math.max(...values)*2)/2);
  const pos=v=>100*(v-min)/(max-min)+'%';
  const axis=rateEl('div','rates-rank-axis');
  for(const value of [min,(min+max)/2,max])axis.append(rateEl('span',null,Number(value.toFixed(2))+'%'));
  const chart=rateEl('div','rates-rank');
  const entries=[];
  function toggle(selected){
    for(const [i,{button,detail}] of entries.entries()){
      const open=i===selected&&detail.hidden;
      button.setAttribute('aria-expanded',String(open));
      detail.hidden=!open;
    }
  }
  const initiallyVisible=5;
  const reveal=Boolean(selection?.more||top.findIndex(row=>selection?.key===rateDepositKey(row))>=initiallyVisible);
  top.forEach((row,i)=>{
    const entry=rateEl('div','rates-rank-entry');
    entry.hidden=i>=initiallyVisible&&!reveal;
    const button=rateEl('button','rates-rank-row');
    button.type='button';
    const key=selection?rateDepositKey(row):null;
    const selected=Boolean(selection&&selection.key===key);
    button.setAttribute('aria-expanded',String(selected));
    if(selection)button.dataset.depositKey=key;
    const name=rateEl('span','rates-rank-name');
    name.append(rateEl('b',null,row.company),rateEl('small',null,loan?row.sector:[row.sector,row.product].filter(Boolean).join(' · ')));
    const track=rateEl('span','rates-rank-track');track.setAttribute('aria-hidden','true');
    const base=rateEl('span','rates-rank-dot');
    base.style.left=pos(row.value);
    if(Number.isFinite(row.preferred)&&row.preferred!==row.value){
      const line=rateEl('span','rates-rank-segment');
      line.style.left=pos(Math.min(row.value,row.preferred));
      line.style.right='calc(100% - '+pos(Math.max(row.value,row.preferred))+')';
      const dot=rateEl('span','rates-rank-dot preferred');dot.style.left=pos(row.preferred);
      track.append(line,dot);
    }
    track.appendChild(base);
    const number=rateEl('span','rates-rank-value');
    number.append(rateEl('b',null,rateFmt(row.value)));
    if(Number.isFinite(row.preferred)&&row.preferred!==row.value)number.append(rateEl('small',null,'최고 '+rateFmt(row.preferred)));
    const detail=rateProductDetails(row,loan);
    detail.id='rate-product-'+i;
    button.setAttribute('aria-controls',detail.id);
    detail.hidden=!selected;
    button.addEventListener('click',()=>selection?selection.onSelect(row):toggle(i));
    button.append(name,track,number);
    entry.append(button,detail);chart.appendChild(entry);
    entries.push({entry,button,detail});
  });
  box.append(axis,chart,afterChart);
  if(entries.length>initiallyVisible){
    const more=rateEl('button','rate-btn rates-rank-more',reveal?'순위 접기':'순위 더 보기');
    more.type='button';more.setAttribute('aria-expanded',String(reveal));
    more.addEventListener('click',()=>{
      const open=more.getAttribute('aria-expanded')==='false';
      more.setAttribute('aria-expanded',String(open));
      more.textContent=open?'순위 접기':'순위 더 보기';
      selection?.onMore(open);
      for(const {entry,button,detail} of entries.slice(initiallyVisible)){
        entry.hidden=!open;
        if(!open){detail.hidden=true;button.setAttribute('aria-expanded','false')}
      }
    });
    afterChart.appendChild(more);
  }
}
const rateDepositKey=row=>JSON.stringify([row.sector,row.company,row.product,row.value,row.preferred]);
const rateDepositBin=row=>Math.floor(row.value*4)/4;
const rateDepositBinLabel=bin=>bin.toFixed(2)+'% 이상 · '+(bin+.25).toFixed(2)+'% 미만';

function rateDepositExplorer(box,rows,afterChart,amount){
  box.classList.add('rates-deposit-stage');
  const E=state.rates.depositExplorer;
  const groups=new Map();
  for(const row of rows){
    const bin=rateDepositBin(row);
    if(!groups.has(bin))groups.set(bin,[]);
    groups.get(bin).push(row);
  }
  if(E.bin!==null&&!groups.has(E.bin))E.bin=null;
  const plot=rateEl('div','rates-deposit-plot');
  const list=rateEl('div','rates-deposit-rank');
  const status=rateEl('p','rates-deposit-current');
  status.setAttribute('aria-live','polite');
  const grid=rateEl('div','rates-deposit-grid');
  const distribution=rateEl('section','rates-deposit-distribution');
  distribution.append(rateEl('h4',null,'금리 분포'),plot);
  const ranking=rateEl('section','rates-deposit-ranking');
  ranking.append(rateEl('h4',null,'상품 순위'),list);
  grid.append(distribution,ranking);box.append(status,grid);
  const selectedRows=()=>E.bin===null?rows:groups.get(E.bin);
  function render(focus){
    const visible=selectedRows();
    if(!visible.some(row=>rateDepositKey(row)===E.key))E.key=null;
    const chosen=visible.find(row=>rateDepositKey(row)===E.key);
    plot.replaceChildren();list.replaceChildren();
    status.textContent=(E.bin===null?'표시 대상 전체':rateDepositBinLabel(E.bin))+' · '+visible.length+(amount?'개 상품':'개 금융회사 대표상품')+
      (chosen?' · 선택 '+chosen.company+' · 기본 '+rateFmt(chosen.value):'');
    if(rows.length){
      const bins=[...groups.entries()].sort(([a],[b])=>a-b);
      const max=Math.max(...bins.map(([,group])=>group.length));
      plot.setAttribute('aria-label','0.25%p 간격의 기본금리 분포');
      for(const [bin,group] of bins){
        const button=rateEl('button','rates-deposit-bin');button.type='button';button.dataset.depositBin=bin;
        button.setAttribute('aria-label',rateDepositBinLabel(bin)+' '+group.length+'개');
        button.setAttribute('aria-pressed',String(E.bin===bin));
        const track=rateEl('span','rates-deposit-track');track.setAttribute('aria-hidden','true');
        const fill=rateEl('i',null);fill.style.width=group.length/max*100+'%';track.append(fill);
        button.append(rateEl('span',null,bin.toFixed(2)+'–<'+(bin+.25).toFixed(2)+'%'),track,rateEl('b',null,group.length+'개'));
        button.addEventListener('click',()=>{E.bin=E.bin===bin?null:bin;render('bin:'+bin);});
        plot.append(button);
      }
    }
    if(E.bin!==null){
      const clear=rateEl('button','rate-btn rates-deposit-clear','금리 구간 해제');clear.type='button';
      clear.addEventListener('click',()=>{E.bin=null;render('mode');});plot.append(clear);
    }
    afterChart.querySelector('.rates-rank-more')?.remove();
    rateProductChart(list,visible,false,afterChart,{
      key:E.key,more:E.more,onMore:value=>{E.more=value;},onSelect:row=>choose(row,'rank'),
    });
    if(focus==='rank'){
      [...list.querySelectorAll('[data-deposit-key]')].find(b=>b.dataset.depositKey===(E.key??E.lastKey))?.focus({preventScroll:true});
    }else if(focus?.startsWith('bin:')){
      plot.querySelector('[data-deposit-bin="'+focus.slice(4)+'"]')?.focus({preventScroll:true});
    }
  }
  function choose(row,control){
    E.lastKey=E.key;
    const key=row?rateDepositKey(row):null;
    E.key=control==='rank'&&key===E.key?null:key;
    if(row)E.lastKey=key;
    render(control);
  }
  render();
}


function rateCoopSummary(box){
  const R=state.rates,stats=state.deposit?.items;
  const groups=[['신협',R.set==='g'?'cug':'cu'],['새마을금고',R.set==='g'?'kfccr':'kfcc']];
  const section=rateEl('section','rates-coop-summary');
  section.appendChild(rateEl('h4',null,'신협 · 새마을금고'));
  const grid=rateEl('div','rates-coop-grid');
  for(const [name,key] of groups){
    const median=stats?.[key+'_'+R.kind+R.term+'_median'],max=stats?.[key+'_'+R.kind+R.term+'_max'];
    const card=rateEl('article','rates-coop-card');
    card.appendChild(rateEl('h5',null,name));
    if(!median?.last&&!max?.last){card.appendChild(rateEl('p',null,'이 만기의 공개 요약 자료 없음'))}
    else{
      const values=rateEl('div','rates-coop-values');
      for(const [label,item] of [['중앙값',median],['최고 기본금리',max]]){
        const value=rateEl('div');value.append(rateEl('span',null,label),rateEl('b',null,rateFmt(item?.last?.[1])));values.appendChild(value);
      }
      card.append(values,rateEl('small',null,R.term+'개월 · '+(median?.last?.[0]||max?.last?.[0]||'')));
    }
    grid.appendChild(card);
  }
  section.append(grid,rateEl('p','rates-caption','조합·금고별 대표 기본금리 요약입니다. 상품별 비교 자료는 아직 연결되지 않았습니다. 가입 요건·적용 금리는 해당 기관 공시를 확인하세요.'));
  box.appendChild(section);
}
function renderRateProducts(box,active){
  const R=state.rates,loan=rateLoan(R.kind);
  const types=RATE_KINDS.filter(([k])=>rateLoan(k)===loan);
  const sub=rateSubs(R.kind);
  if(loan&&!sub.some(([k])=>k===R.sub))R.sub=sub[0][0];
  if(loan)box.appendChild(rateControl('대출 유형',types,R.kind,v=>{R.kind=v;renderRates()}));
  const stage=rateEl('div','rates-product-stage');
  stage.append(rateEl('p','rate-empty','공시 순위를 불러오는 중…'));
  box.appendChild(stage);
  const below=rateEl('div','rates-chart-controls');
  if(sub.length>1){
    const label=loan?'금리 유형':'만기';
    const buttons=rateControl(label,sub,loan?R.sub:R.term,v=>{
      if(loan)R.sub=v;else R.term=v;
      renderRates();
      requestAnimationFrame(()=>id('rate-section').querySelector('[data-rate-control="'+label+'"] .on')?.focus({preventScroll:true}));
    });
    below.appendChild(buttons);
  }
  const conditions=rateEl('details','rates-source rates-conditions');
  conditions.open=R.conditionsOpen;
  conditions.addEventListener('toggle',()=>{if(active())R.conditionsOpen=conditions.open});
  conditions.append(rateEl('summary',null,'비교 조건'));
  conditions.append(rateControl('금융권',[['all','은행·저축은행'],...RATE_INST],R.grp,v=>{R.grp=v;renderRates();focusRateCondition('금융권')}));
  if(!loan){
    conditions.append(rateControl('가입 대상',[['g','일반 상품'],['all','대상 제한·이벤트 상품 포함']],R.set,v=>{
      R.set=v;if(v==='all')R.amt=0;
      renderRates();focusRateCondition('가입 대상');
    }));
    conditions.append(rateControl('비대면 표기',[[false,'가입 방법 전체'],[true,'상품명에 비대면 표기']],R.remote,v=>{
      R.remote=v;renderRates();focusRateCondition('비대면 표기');
    }));
    conditions.append(rateEl('p',null,'비대면 표기는 상품명에 인터넷·모바일·비대면 등의 문구가 있는 경우입니다. 가입 가능 여부와 한도는 항목을 열어 공시에서 확인할 수 있습니다.'));
  }
  function focusRateCondition(group){
    requestAnimationFrame(()=>id('rate-section').querySelector('[data-rate-control="'+group+'"] .on')?.focus({preventScroll:true}));
  }
  box.appendChild(conditions);
  rateLoad().then(()=>{
    if(!active())return;
    const amount=!loan&&R.kind==='dep'&&R.set==='g'?R.amt:0;
    const term=loan?R.sub:R.term;
    const candidates=rateRows(R.kind,term,R.set,R.grp,amount);
    const rows=!loan&&R.remote?candidates.filter(row=>RATE_REMOTE_NAME.test(row.product||'')):candidates;
    const label=types.find(([k])=>k===R.kind)[1];
    const qualifier=loan?(sub.length>1?sub.find(([k])=>k===R.sub)[1]+' · ':''):R.term+'개월 ';
    const date=(amount?R.amounts:R.rank)?.day;
    const header=rateEl('div','rates-chart-header');
    header.append(rateEl('h3','rates-heading',qualifier+label));
    if(R.kind==='dep'){
      const amountControl=rateEl('label','rates-chart-amount','가입 금액 ');
      const select=rateEl('select','rates-select');
      select.setAttribute('aria-label','가입 금액');
      for(const [v,name] of RATE_AMTS)select.append(new Option(name,String(v)));
      select.value=amount;
      select.addEventListener('change',()=>{
        R.amt=Number(select.value);
        if(R.amt)R.set='g';
        renderRates();
        requestAnimationFrame(()=>id('rate-section').querySelector('.rates-chart-amount select')?.focus({preventScroll:true}));
      });
      amountControl.appendChild(select);header.appendChild(amountControl);
    }
    stage.replaceChildren(header);
    const exploratory=R.kind==='dep'&&R.term===12;
    const scope=exploratory?(amount?'게시된 상위 목록 '+rows.length+'개':'금융회사별 대표상품 '+rows.length+'개'):
      amount?(R.remote?'비대면 표기 '+rows.length+'개':'차트 후보 '+rows.length+'개'):rows.length+'곳 비교';
    const group=R.grp==='all'?'은행·저축은행':RATE_INST.find(([key])=>key===R.grp)?.[1];
    stage.append(rateEl('p','rates-chart-scope',[group,!loan?(amount?'금액별 일반 상품':R.set==='g'?'일반 상품':'대상 제한·이벤트 포함'):null,
      !loan&&R.remote&&!amount?'비대면 표기':null,scope,date].filter(Boolean).join(' · ')));
    stage.append(rateEl('p','rates-caption',loan?'전월 취급 평균금리 낮은 순':'● 기본금리 높은 순 · ○ 우대 적용 시 최고금리'));
    if(exploratory)rateDepositExplorer(stage,rows,below,amount);else rateProductChart(stage,rows,loan,below);
    if(!loan)rateCoopSummary(box);
    const details=rateEl('details','rates-source');
    details.append(rateEl('summary',null,'자료 범위와 공시 항목'));
    details.append(rateEl('p',null,loan
      ?'금융회사별로 상품의 전월 취급 평균금리를 평균한 값입니다. 주택담보대출은 아파트·분할상환 기준입니다.'
      :amount?'가입 금액별 게시 목록입니다. 금액을 선택하면 자료에서 정한 일반 상품 범위를 적용합니다.'
        :'금융회사별로 같은 만기에 기본금리가 가장 높은 대표 상품을 보여 줍니다.'));
    details.appendChild(rateDisclosureLink());
    if(!loan)appendRateAvailability(details);
    box.appendChild(details);
  });
}
function renderRates(){
  const root=id('rate-section'),R=state.rates;
  const box=rateEl('div','rates-dashboard');
  root.replaceChildren(box);
  const category=state.cat;
  const active=()=>box.isConnected&&state.cat===category;
  if(category===RATE_CAT){renderRateTrend(box,active);return}
  const nav=rateControl('금융상품',[['dep','정기예금'],['sav','정기적금'],['loan','대출']],rateLoan(R.kind)?'loan':R.kind,v=>{
    if(v==='loan'){if(!rateLoan(R.kind))R.kind='mort'}
    else R.kind=v;
    renderRates();
  });
  nav.classList.add('rates-nav');
  box.appendChild(nav);
  renderRateProducts(box,active);
}

function appendRateAvailability(details){
    const F=[['기본금리','○','○','○','○'],['최고(우대)금리','○','○','○','공시 없음'],['최고한도','○','○','○','공시 없음'],['가입대상','○','○','○','공시 없음'],
      ['우대조건','○','○','○','공시 없음'],['단리·복리','○','○','△','공시 없음'],['만기 후 이자율','○','○','○','확인 중'],['최소 가입 금액','△','△','△','공시 없음']];
    const t2=rateEl('table','rate-table rate-avail');const h2=rateEl('tr');for(const c of ['항목','은행','저축은행','신협','새마을금고'])h2.appendChild(rateEl('th',null,c));t2.appendChild(h2);
    for(const r of F){const tr=rateEl('tr');tr.appendChild(rateEl('th',null,r[0]));for(const v of r.slice(1)){const td=rateEl('td',v==='공시 없음'?'na':v==='확인 중'?'tbd':'',v);tr.appendChild(td)}t2.appendChild(tr)}
    details.appendChild(rateEl('h3','rate-h','출처마다 공시하는 항목'));details.appendChild(t2);
    details.appendChild(rateEl('p','rmap-note','○ 공시 있음 · △ 기타 유의사항 글에 적힌 경우만 · 공시 없음: 그 기관 공시 화면에 항목이 없음. 신협 상세 항목은 주 1회(일요일) 저장합니다. 새마을금고 최고(우대)금리가 비는 것은 금고 금리 화면에 기본이율만 공시되기 때문입니다.'));
}

// ---------------- 소득·자산 (2026-11-27 계획 2단계, KOSIS) ----------------
// 가구 소득·소비(가계동향, 분기) · 자산·부채(가계금융복지, 연) · 지역 소득(지역소득, 연, 네모 칸) · 근로소득(가계동향 근로소득)
const INC_CATS=[['inc:hh','가구 소득·소비','hh'],['inc:assets','자산·부채','assets'],['inc:region','지역 소득','region'],['inc:earned','근로소득','hh']];
const INC_COLORS={'전체':'#111827','1분위':'#2563eb','2분위':'#0891b2','3분위':'#16a34a','4분위':'#d97706','5분위':'#dc2626'};
state.inc={hh:null,assets:null,region:null,loaded:false,measure:{},year:null,view:'growth',sido:null};
const isInc=c=>String(c).startsWith('inc:');
async function incLoad(){
  if(state.inc.loaded)return;state.inc.loaded=true;
  const got=await Promise.allSettled(['hh','assets','region'].map(n=>requestJSON(`./data/kosis/${n}.json`)));
  ['hh','assets','region'].forEach((n,i)=>{state.inc[n]=got[i].status==='fulfilled'?got[i].value:null});
}
const incFmt=(v,unit)=>v==null?'–':Math.abs(v)>=1e4&&/원/.test(unit||'')&&!/만/.test(unit||'')?`${(v/1e4).toLocaleString('ko-KR',{maximumFractionDigits:1})}만`:Number(v).toLocaleString('ko-KR',{maximumFractionDigits:1});
const incPeriod=(d,f)=>f==='Q'?`${d.slice(0,4)}.${Math.floor((+d.slice(5,7)-1)/3)+1}분기`:d.slice(0,4);
function renderInc(){
  const box=id('inc-section');box.replaceChildren();
  const cat=state.cat,conf=INC_CATS.find(c=>c[0]===cat);
  if(!conf)return;
  if(conf[2]==='region'){renderIncRegion(box);return}
  const T=state.inc[conf[2]];
  if(!T){box.appendChild(rateEl('p','rmap-note','자료를 아직 받지 못했습니다 (KOSIS, 주 1회 확인).'));return}
  let keys=Object.keys(T.measures||{});
  if(cat==='inc:earned')keys=keys.filter(k=>['earned','business','transfer'].includes(k));
  else if(cat==='inc:hh')keys=keys.filter(k=>k!=='business'&&k!=='transfer');
  if(!keys.length){box.appendChild(rateEl('p','rmap-note','이 표에서 해당 지표를 찾지 못했습니다.'));return}
  let mk=state.inc.measure[cat];if(!keys.includes(mk))mk=state.inc.measure[cat]=keys[0];
  if(keys.length>1)box.appendChild(rateBtns(keys.map(k=>[k,T.measures[k].name]),mk,v=>{state.inc.measure[cat]=v;renderInc()}));
  const M=T.measures[mk],unit=M.unit||T.unit||'';
  // 최신값 칸: 전체 + 1~5분위. 아래 줄은 1년 전 대비
  const grid=rateEl('div','inc-grid');
  for(const lab of T.split){
    const s=M.series?.[lab];if(!s?.length)continue;
    const [d,v]=s[s.length-1];const back=T.freq==='Q'?4:1;const old=s.length>back?s[s.length-1-back][1]:null;
    const ch=Number.isFinite(v)&&Number.isFinite(old)&&old!==0?((v/old-1)*100):null;   // 빈 값이면 변동률 없음 (D-관측소-261208-2)
    const c=rateEl('div','inc-tile');c.style.borderTopColor=INC_COLORS[lab]||'#999';
    c.append(rateEl('small',null,lab),rateEl('b',null,incFmt(v,unit)),rateEl('span',ch==null?'':ch>=0?'up':'down',ch==null?incPeriod(d,T.freq):`${incPeriod(d,T.freq)} · 1년 전 대비 ${ch>=0?'+':''}${ch.toFixed(1)}%`));
    grid.appendChild(c);
  }
  box.appendChild(rateEl('h3','rate-h',`${M.name} (${unit})`));
  box.appendChild(grid);
  box.appendChild(incSvg(M.series,T.split,T.freq,box.clientWidth||640));
  const lg=rateEl('div','inc-legend');for(const lab of T.split){if(!M.series?.[lab])continue;const s=rateEl('span',null,lab);s.style.setProperty('--c',INC_COLORS[lab]);lg.appendChild(s)}
  box.appendChild(lg);
  box.appendChild(rateEl('p','rmap-note',`${T.title}. 소득 5분위는 가구를 소득 순으로 다섯 묶음으로 나눈 것(1분위 = 소득 하위 20%). 출처: ${T.source}. 새 자료는 주 1회 확인합니다.`));
}
function incSvg(series,split,freq,w,colors,options){
  const CC=colors||INC_COLORS;
  const W=Math.round(Math.max(320,Math.min(1400,w))),H=options?.height||(W<500?220:260),L=6,R=12,T=12,B=26;
  const NS='http://www.w3.org/2000/svg';const svg=document.createElementNS(NS,'svg');svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.setAttribute('class','rate-svg');
  const all=split.flatMap(l=>(series?.[l]||[]).map(r=>r[1])).filter(v=>v!=null);
  const ds=options?.dates||[...new Set(split.flatMap(l=>(series?.[l]||[]).map(r=>r[0])))].sort();
  if(!all.length||ds.length<1)return svg;
  let lo=Math.min(...all),hi=Math.max(...all);const pad=(hi-lo)*0.08||1;const nonneg=lo>=0;lo-=pad;hi+=pad;if(options?.floor0&&nonneg)lo=Math.max(lo,0);   // 값이 모두 0 이상이면 축을 0 아래로 내리지 않음
  const at=options?.position||((date)=>ds.indexOf(date)),start=at(ds[0]),span=at(ds.at(-1))-start;
  const X=d=>L+(span?(at(d)-start)/span:0.5)*(W-L-R),Y=v=>T+(hi-v)/(hi-lo)*(H-T-B);
  const mk=(tag,at)=>{const n=document.createElementNS(NS,tag);for(const k in at)n.setAttribute(k,at[k]);svg.appendChild(n);return n};
  for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4;mk('line',{x1:L,x2:W-R,y1:Y(v),y2:Y(v),class:'rate-grid'});const t=mk('text',{x:L+2,y:Y(v)-4,'text-anchor':'start',class:'rate-ax'});t.textContent=options?.formatAxis?options.formatAxis(v):incFmt(v,'원')}
  const step=Math.max(1,Math.ceil(ds.length/(W<500?4:8)));
  const gap=options?.minTickGap||0;
  let lastTick=-Infinity;
  ds.forEach((d,i)=>{
    if(i%step&&i!==ds.length-1)return;
    const x=X(d);
    if(i!==ds.length-1&&(x-lastTick<gap||X(ds.at(-1))-x<gap))return;
    const edge=x>W-R-20?'end':x<L+24?'start':'middle';const t=mk('text',{x:edge==='end'?W-2:edge==='start'?Math.max(2,x-2):x,y:H-8,'text-anchor':edge,class:'rate-ax'});
    t.textContent=options?.formatDate?options.formatDate(d):incPeriod(d,freq);
    lastTick=x;
  });
  if(options?.selectedDate&&ds.includes(options.selectedDate)){
    const x=X(options.selectedDate);
    mk('line',{x1:x,x2:x,y1:T,y2:H-B,class:'pop-age-year-guide','aria-hidden':'true'});
  }
  for(const lab of split){
    const rows=series?.[lab]||[];
    const s=rows.filter(r=>r[1]!=null);if(!s.length)continue;
    const values=new Map(rows);
    const segments=options?ds.map(date=>[date,values.get(date)]):s;
    let drawing=false,d='';
    for(const [date,value] of segments){
      if(value==null){drawing=false;continue}
      d+=(drawing?'L':'M')+X(date).toFixed(1)+','+Y(value).toFixed(1);
      drawing=true;
    }
    mk('path',{d,fill:'none',stroke:CC[lab],'stroke-width':lab==='전체'||lab==='한국'?2.4:1.6});
    for(const [i,[date,value]] of segments.entries()){
      if(value==null||segments[i-1]?.[1]!=null||segments[i+1]?.[1]!=null)continue;
      mk('circle',{cx:X(date),cy:Y(value),r:3,fill:CC[lab]});
    }
    if(options?.marker&&options.selectedDate){                  // 고른 시점: 선 위 동그라미와 값
      const value=values.get(options.selectedDate);
      if(value!=null){
        const cx=X(options.selectedDate),cy=Y(value);
        mk('circle',{cx,cy,r:5,fill:CC[lab],stroke:'#fff','stroke-width':2,class:'chart-marker'});
        const end=cx>W-R-48,start=cx<L+48;
        const t=mk('text',{x:end?cx-8:start?cx+8:cx,y:cy<T+16?cy+18:cy-9,'text-anchor':end?'end':start?'start':'middle',class:'chart-marker-label'});
        t.textContent=options.formatValue?options.formatValue(value):String(value);
      }
    }
  }
  return svg;
}
function renderIncRegion(box){
  const R=state.inc.region;
  if(!R?.sido){box.appendChild(rateEl('p','rmap-note','지역소득 자료를 아직 받지 못했습니다 (KOSIS, 주 1회 확인).'));return}
  const years=(R.years||[]).filter(y=>Object.values(R.sido).some(d=>d.growth?.[y]!=null||d.nominal?.[y]!=null));
  let y=state.inc.year;if(!years.includes(y))y=state.inc.year=years[years.length-1];
  box.appendChild(rateBtns([['growth','실질 성장률'],['pc','1인당 개인소득']],state.inc.view,v=>{state.inc.view=v;renderInc()}));
  box.appendChild(rateBtns(years.slice(-8).map(v=>[v,v+'년']),y,v=>{state.inc.year=v;renderInc()}));
  const nat=R.sido['전국'];const natPc=nat?.pc_personal?.[y];
  const pcView=state.inc.view==='pc';
  const items=Object.entries(R.sido).filter(([n,d])=>n!=='전국'&&d.nominal?.[y]).map(([n,d])=>{
    const pc=d.pc_personal?.[y];const rel=pcView&&pc&&natPc?(pc/natPc-1)*100:null;
    return {key:n,label:n,n:d.nominal[y],v:d.nominal[y],st:{p:pcView?rel:d.growth?.[y],g:d.growth?.[y],pc,nom:d.nominal[y],unit:d.unit_nominal,pcu:d.unit_pc_personal}};
  }).sort((a,b)=>b.v-a.v);
  const tree=rateEl('div','rmap-tree pmap-tree');box.appendChild(tree);
  const scale=pcView?5:1;   // 1인당 개인소득은 전국 평균과의 차이(%)로 칠한다: ±5·±15%
  const big=v=>v==null?'–':`${v>0?'+':''}${v.toFixed(1)}%`;
  const nomText=(v,u)=>v==null?'–':/백만/.test(u||'')?`${(v/1e6).toLocaleString('ko-KR',{maximumFractionDigits:1})}조`:`${Math.round(v).toLocaleString('ko-KR')}${u||''}`;
  const pcText=(v,u)=>v==null?'–':/천/.test(u||'')?`${(v/10).toLocaleString('ko-KR',{maximumFractionDigits:0})}만 원`:`${Math.round(v).toLocaleString('ko-KR')}${u||''}`;
  tmCells(tree,items,{
    stOf:t=>t.st,tone:st=>rmapTone(st?.p==null?null:st.p/scale),isOn:t=>t.key===state.inc.sido,unit:'',
    layouts:(t,st)=>{const nm={cls:'nm',text:t.label},b={cls:'big',text:pcView?pcText(st.pc,st.pcu):big(st.g)},sub={cls:'sub',text:pcView?`전국 대비 ${big(st.p)}`:`GRDP ${nomText(st.nom,st.unit)}`};
      return [[nm,b,sub],[nm,b],[{cls:'mix',text:`${t.label} ${pcView?pcText(st.pc,st.pcu):big(st.g)}`}],[nm]]},
    tipLines:(t,st)=>[`${t.label} ${y}년`,`지역내총생산(명목) ${nomText(st.nom,st.unit)}`,`실질 성장률 ${big(st.g)}`,`1인당 개인소득 ${pcText(st.pc,st.pcu)}`],
    hint:'한 번 더 누르면 아래에 그 지역 정보가 나옵니다',
    go:t=>{state.inc.sido=t.key;renderInc()}});
  const tones=pcView?[['rc-up2','전국보다 +15% 이상'],['rc-up1','+5~15%'],['rc-flat','-5~+5%'],['rc-dn1','-5~-15%'],['rc-dn2','-15% 이하']]:[['rc-up2','+3% 이상'],['rc-up1','+1~3%'],['rc-flat','-1~+1%'],['rc-dn1','-1~-3%'],['rc-dn2','-3% 이하']];
  const lgb=rateEl('div','rmap-legend');box.appendChild(lgb);
  tmLegend(lgb,tones,`칸 크기: 명목 지역내총생산(GRDP) · 색: ${pcView?'1인당 개인소득의 전국 평균 대비 차이':'실질 성장률(전년 대비)'}. ${y}년 기준. 출처: ${R.source}.`);
  // 고른 시도: GRDP + 인구 증감 + 집값 변동
  const sd=state.inc.sido&&R.sido[state.inc.sido];
  if(sd){
    const info=rateEl('div','inc-sido');
    const lines=[`${state.inc.sido} ${y}년: 지역내총생산 ${nomText(sd.nominal?.[y],sd.unit_nominal)}, 실질 성장률 ${big(sd.growth?.[y])}, 1인당 개인소득 ${pcText(sd.pc_personal?.[y],sd.unit_pc_personal)}`];
    const pop=Object.values(state.pop?.items||{}).find(m=>String(m.name||'').startsWith(state.inc.sido)&&m.chg_year!=null);
    if(pop)lines.push(`인구: ${String(pop.name)} 1년 전 대비 ${pop.chg_year>=0?'+':''}${Number(pop.chg_year).toFixed(2)}%`);
    const ap=state.realty?.items?.apt?.[sd.code];
    if(ap&&ap.trade_ppm_yoy!=null)lines.push(`아파트 매매 ㎡당 가격(중앙값): 1년 전 같은 달 대비 ${ap.trade_ppm_yoy>=0?'+':''}${Number(ap.trade_ppm_yoy).toFixed(1)}% (${state.realty?.settled_month||''} 기준)`);
    for(const l of lines)info.appendChild(rateEl('p',null,l));
    box.appendChild(info);
  }
}
// ---------------- 수출입 지도 (2026-11-27 계획 3단계, 관세청) ----------------
// ---------------- 무역·투자 흐름과 품목 지도 ----------------
state.tmap={map:undefined,per:null,view:{},country:{},product:{},investPeriod:{},draw:null,request:0};
const tradePositive=value=>Number.isFinite(value)&&value>0;
function tradeAmount(value){
  return value>=1e8?(value/1e8).toLocaleString('ko-KR',{maximumFractionDigits:1})+'억 달러'
    :value>=1e4?(value/1e4).toLocaleString('ko-KR',{maximumFractionDigits:1})+'만 달러'
      :value.toLocaleString('ko-KR',{maximumFractionDigits:0})+'달러';
}
function tradeSortedCountries(period,side,product){
  return Object.entries(period?.data||{}).flatMap(([key,entry])=>{
    const value=(product?entry[2]?.[product]:entry)?.[side];
    return tradePositive(value)?[{key,value}]:[];
  }).sort((a,b)=>b.value-a.value);
}
function tradeAnnualRank(map,periodKey){
  const year=/(?:19|20)\d{2}/.exec(String(periodKey))?.[0];
  const annual=year&&(map.order.find(key=>key===year&&map.periods[key]?.data)||
    map.order.findLast(key=>!key.startsWith('m')&&String(key).includes(year)&&map.periods[key]?.data));
  const rankPeriod=map.periods[annual||periodKey];
  const rows=Object.entries(rankPeriod?.data||{}).flatMap(([key,pair])=>{
    const value=(tradePositive(pair[0])?pair[0]:0)+(tradePositive(pair[1])?pair[1]:0);
    return value>0?[{key,value}]:[];
  }).sort((a,b)=>b.value-a.value).map((row,index)=>({...row,rank:index+1}));
  return {rows,label:annual?rankPeriod.label:'선택 기간'};
}
function tradeFigure(config,periodPicker){
  const panel=rateEl('section','flow-panel trade-dashboard');
  const header=rateEl('header','trade-dashboard-head');
  if(config.views){
    const views=rateControl('투자 방향',config.views.map(({key,label})=>[key,label]),config.key,key=>{
      state.tmap.view[config.id]=key;renderTmap('direction');
    });
    header.appendChild(views);
  }
  header.appendChild(periodPicker);
  const panes=rateEl('div','trade-dashboard-panes');
  const left=rateEl('div','trade-dashboard-flow');
  const right=rateEl('div','trade-dashboard-products');
  panes.append(left,right);
  const detail=rateEl('section','trade-dashboard-detail');
  detail.setAttribute('aria-label','선택 항목 실적');
  panel.append(header,panes,detail);
  return {panel,left,right,detail};
}
function tradeRibbon(host,rows,selected,inbound,onSelect){
  const count=rows.length;
  if(!count)return;
  const max=Math.max(1,...rows.map(r=>r.value));
  const matrix=rateEl('div','trade-flow-matrix trade-single-flow'+(inbound?' inbound':' outbound'));
  matrix.style.setProperty('--trade-rows',count);
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 100 '+(count*40));
  svg.setAttribute('preserveAspectRatio','none');
  svg.setAttribute('class','trade-flow-lines');
  svg.setAttribute('aria-hidden','true');
  const peers=rateEl('div','trade-flow-partners '+(inbound?'trade-flow-in':'trade-flow-out'));
  const center=rateEl('span','trade-flow-center','한국');
  rows.forEach((row,i)=>{
    const node=rateEl('button','trade-flow-partner');
    node.type='button';
    node.setAttribute('aria-pressed',String(row.key===selected));
    node.append(rateEl('b',null,(row.rank?row.rank+'위 ':'')+row.name),rateEl('small',null,row.amount));
    node.addEventListener('click',()=>onSelect(row.key));
    peers.appendChild(node);
    if(!tradePositive(row.value))return;
    const path=document.createElementNS(ns,'path');
    const y=i*40+20,mid=count*20;
    path.setAttribute('d',inbound?'M 0 '+y+' C 30 '+y+',55 '+mid+',100 '+mid:'M 0 '+mid+' C 42 '+mid+',65 '+y+',100 '+y);
    path.setAttribute('stroke-width',Math.max(.7,row.value/max*14).toFixed(2));
    path.setAttribute('class',inbound?'trade-in-line':'trade-out-line');
    svg.appendChild(path);
  });
  matrix.append(svg,peers,center);host.appendChild(matrix);
}
function showTradeCountries(host,period,side,product,country,map){
  const direction=side===0?'수출':'수입';
  host.replaceChildren();
  if(!product){host.appendChild(rateEl('p','flow-caption','품목 칸을 누르면 국가별 '+direction+' 실적이 나옵니다.'));return}
  const name=map.hs2?.[product]||product;
  const rows=tradeSortedCountries(period,side,product);
  const max=rows[0]?.value||1;
  host.appendChild(rateEl('h4',null,name+' · 국가별 '+direction));
  const list=rateEl('ol','trade-country-performance');
  list.setAttribute('aria-label','국가별 '+direction+' 실적');
  for(const row of rows){
    const item=rateEl('li',row.key===country?'selected':'');
    const bar=rateEl('span','trade-performance-bar');
    bar.style.setProperty('--trade-size',row.value/max*100+'%');
    item.append(rateEl('span',null,map.names?.[row.key]||row.key),bar,rateEl('b',null,tradeAmount(row.value)));
    list.appendChild(item);
  }
  host.appendChild(list);
}
function tradePairRibbon(host,rows,country,onSelect,totals){
  const pair=rateEl('div','trade-pair-ribbon');
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('class','trade-pair-lines');
  svg.setAttribute('viewBox','0 0 100 100');
  svg.setAttribute('preserveAspectRatio','none');
  svg.setAttribute('aria-hidden','true');
  const left=rateEl('div','trade-pair-countries trade-pair-in');
  const right=rateEl('div','trade-pair-countries trade-pair-out');
  const center=rateEl('div','trade-pair-korea','한국');
  const peak=Math.max(1,...rows.flatMap(row=>row.amounts.filter(tradePositive)));
  for(const [i,row] of rows.entries()){
    const column=i%2, lane=Math.floor(i/2), lanes=Math.ceil(rows.filter(row=>!row.more).length/2);
    const y=row.more?94:7+lane*(64/Math.max(1,lanes-1))+column*7;
    for(const [side,peers] of [[1,left],[0,right]]){
      const inbound=side===1,amount=row.amounts[side];
      const x=row.more?(inbound?1:60):(inbound?(column===0?1:23):(column===0?60:82));
      const button=rateEl('button','trade-pair-country'+(row.more?' trade-pair-rest':''));
      button.type='button';button.dataset.country=row.key;button.dataset.side=side;
      button.style.left=x+'%';button.style.top=y+'%';
      button.setAttribute('aria-pressed',String(row.key===country));
      const value=Number.isFinite(amount)?tradeAmount(amount):'—';
      const title=row.more?row.name:row.rank+'위 '+row.name;
      if(row.more){button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','trade-rest-list')}
      button.title=title+' · '+(inbound?'수입 ':'수출 ')+value;
      button.setAttribute('aria-label',button.title);
      button.append(rateEl('b',null,title),rateEl('small',null,value+(row.more?' · 펼치기':'')));
      const previous=row.previous?.[side],change=tradePositive(previous)&&Number.isFinite(amount)?(amount/previous-1)*100:null;
      const share=tradePositive(totals[side])&&Number.isFinite(amount)?amount/totals[side]*100:null;
      const changeText=change==null?'전년 비교 없음':'전년 '+(change>0?'+':'')+change.toFixed(1)+'%';
      const shareText='비중 '+(share==null?'—':share.toFixed(1)+'%');
      if(!row.more){
        button.append(rateEl('span','trade-node-change',changeText),rateEl('span','trade-node-share',shareText));
      }
      button.title+=' · '+changeText+' · '+shareText;
      button.setAttribute('aria-label',button.title);
      button.addEventListener('click',()=>onSelect(row.key,'.trade-pair-country[data-side="'+side+'"][aria-pressed="true"]'));
      peers.appendChild(button);
      if(!tradePositive(amount))continue;
      const edge=inbound?x+(row.more?39:17):x;
      const link=document.createElementNS(ns,'path');
      link.setAttribute('d',inbound?'M '+edge+' '+y+' C '+(edge+6)+' '+y+',43 50,50 50':'M 50 50 C 57 50,'+(edge-6)+' '+y+','+edge+' '+y);
      link.setAttribute('class',inbound?'trade-in-line':'trade-out-line');
      link.setAttribute('stroke-width',String(Math.max(.65,amount/peak*12)));
      svg.appendChild(link);
    }
  }
  const labels=rateEl('div','trade-pair-labels');
  for(const [label,value] of [['수입 총액 →',totals[1]],['→ 수출 총액',totals[0]]]){
    const total=rateEl('div','trade-direction-total');total.append(rateEl('b',null,label),rateEl('strong',null,tradeAmount(value)));labels.appendChild(total);
  }
  pair.append(svg,left,center,right);host.append(labels,pair);
}
function tradeProductItems(period,prior,country,side,map){
  return Object.entries(period.data[country]?.[2]||{}).flatMap(([key,pair])=>{
    const value=pair[side];
    if(!tradePositive(value))return [];
    const previous=prior?.data?.[country]?.[2]?.[key]?.[side];
    return [{key,n:value,v:value,label:map.hs2?.[key]||key,change:tradePositive(previous)?(value/previous-1)*100:null}];
  }).sort((a,b)=>b.n-a.n);
}
function showTradeSplit(host,map,config){
  const T=state.tmap;
  const usable=map.order.filter(key=>map.periods[key]?.data);
  if(!usable.length){host.textContent='공개 수출입 기간이 없습니다.';return}
  if(!usable.includes(T.per))T.per=usable.findLast(key=>!key.startsWith('m')&&map.periods[key].cmp)||usable.at(-1);
  const period=map.periods[T.per],prior=map.periods[period.cmp];
  const cat=config.id;
  const ranking=tradeAnnualRank(map,T.per),rows=ranking.rows;
  const country=T.country[cat]=rows.some(row=>row.key===T.country[cat])?T.country[cat]:rows[0]?.key;
  const nameOf=key=>map.names?.[key]||key;
  const head=flowSelect('기간',usable.slice().reverse().map(key=>[key,map.periods[key].label+(map.periods[key].complete===false?' · 일부 미집계':'')]),T.per,value=>{
    T.per=value;showTradeSplit(host,map,config);host.querySelector('.trade-dashboard-head .flow-select:last-child select')?.focus({preventScroll:true});
  });
  const {panel,left,right,detail}=tradeFigure(config,head);
  panel.classList.add('trade-paired-figure','trade-goods-figure');
  if(!rows.length){left.appendChild(rateEl('p','flow-caption','선택한 기간의 공개 자료가 없습니다.'));host.replaceChildren(panel);return}
  function chooseCountry(key,focus){
    T.country[cat]=key;
    showTradeSplit(host,map,config);
    host.querySelector(focus)?.focus({preventScroll:true});
  }
  const countryPicker=flowSelect('상대국',rows.map(({key,rank})=>[key,rank+'위 '+nameOf(key)]),country,key=>chooseCountry(key,'.trade-dashboard-head select'));
  panel.querySelector('.trade-dashboard-head').prepend(countryPicker);
  const visible=rows.slice(0,10);
  const remaining=rows.slice(10);
  const restAmounts=remaining.reduce((sum,row)=>sum.map((v,side)=>v+(period.data[row.key]?.[side]||0)),[0,0]);
  const ribbonRows=visible.map(row=>({...row,name:nameOf(row.key),amounts:period.data[row.key]?.slice(0,2)||[],previous:prior?.data?.[row.key]?.slice(0,2)||[]}));
  if(remaining.length)ribbonRows.push({key:'__rest',more:true,name:'나머지 '+remaining.length+'개국',amounts:restAmounts});
  const selectFlow=(key,focus)=>{
    if(key!=='__rest'){chooseCountry(key,focus);return}
    remainder.hidden=false;remainder.open=!remainder.open;
    syncRemainder();
  };
  tradePairRibbon(left,ribbonRows,country,selectFlow,Object.values(period.data).reduce((sum,pair)=>sum.map((v,side)=>v+(Number.isFinite(pair[side])?pair[side]:0)),[0,0]));
  left.appendChild(rateEl('p','flow-caption',ranking.label+' 교역액 순 · 선 굵기 수출·수입액'));
  const selectorBar=panel.querySelector('.trade-dashboard-head');
  left.appendChild(selectorBar);
  const remainder=rateEl('details','trade-more-countries');
  remainder.id='trade-rest-list';remainder.hidden=true;
  function syncRemainder(){
    remainder.hidden=!remainder.open;
    left.querySelectorAll('.trade-pair-rest').forEach(button=>button.setAttribute('aria-expanded',String(remainder.open)));
  }
  remainder.addEventListener('toggle',syncRemainder);
  remainder.appendChild(rateEl('summary',null,'나머지 '+remaining.length+'개국 · 수출 '+tradeAmount(restAmounts[0])+' · 수입 '+tradeAmount(restAmounts[1])));
  const controls=rateEl('div','trade-more-controls'),list=rateEl('div','trade-more-grid');
  function showMore(limit){
    list.replaceChildren();
    for(const row of remaining.slice(0,limit-10)){
      const button=rateEl('button','trade-more-country');
      button.type='button';button.setAttribute('aria-pressed',String(row.key===country));
      button.append(rateEl('b',null,row.rank+'위 '+nameOf(row.key)),rateEl('span',null,'수출 '+tradeAmount(period.data[row.key]?.[0]||0)),rateEl('span',null,'수입 '+tradeAmount(period.data[row.key]?.[1]||0)));
      button.addEventListener('click',()=>chooseCountry(row.key,'.trade-dashboard-head select'));
      list.appendChild(button);
    }
    controls.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.limit)===limit)));
  }
  for(const limit of [20,30]){
    const button=rateEl('button','rate-btn',limit+'위까지');button.type='button';button.dataset.limit=limit;
    button.addEventListener('click',()=>showMore(limit));controls.appendChild(button);
  }
  remainder.append(controls,list);showMore(20);left.appendChild(remainder);

  right.appendChild(rateEl('h4',null,nameOf(country)+' · 품목별 수출입'));
  const maps=[1,0].map(side=>{
    const direction=side===1?'수입':'수출';
    const section=rateEl('section','trade-paired-map-section');
    section.appendChild(rateEl('h5',null,direction+' 품목'));
    const countryValue=period.data[country]?.[side],countryPrior=prior?.data?.[country]?.[side];
    const allValue=Object.values(period.data).reduce((sum,pair)=>sum+(Number.isFinite(pair[side])?pair[side]:0),0);
    const countryChange=tradePositive(countryPrior)&&Number.isFinite(countryValue)?(countryValue/countryPrior-1)*100:null;
    section.appendChild(rateEl('p','trade-country-summary',tradeAmount(countryValue||0)+' · '+(countryChange==null?'전년 비교 없음':'전년 '+(countryChange>0?'+':'')+countryChange.toFixed(1)+'%')+' · 전체 '+direction+'의 '+(allValue>0?(countryValue/allValue*100).toFixed(1)+'%':'—')));
    const tree=rateEl('div','rmap-tree trade-product-map');
    tree.setAttribute('aria-label',nameOf(country)+' '+direction+' 품목 지도');
    section.appendChild(tree);right.appendChild(section);
    const items=tradeProductItems(period,prior,country,side,map);
    const total=period.data[country]?.[side];
    for(const item of items)item.share=tradePositive(total)?item.n/total*100:null;
    return {side,direction,tree,items};
  });
  const selected=T.product[cat];
  if(!maps.some(m=>m.side===selected?.side&&m.items.some(row=>row.key===selected.key)))T.product[cat]=null;
  right.appendChild(rateEl('p','flow-caption','칸 크기 · 금액　색 · 전년 같은 기간 대비'));
  panel.appendChild(rateEl('p','flow-caption',period.label+(period.complete===false?' · 일부 상대국 미집계':'')+' · 품목 HS 2단위 · 출처 관세청'));
  host.replaceChildren(panel);
  const selectedKey=()=>T.product[cat]?.key;
  function renderDetail(){
    const item=T.product[cat];
    if(!item){detail.replaceChildren(rateEl('p','flow-caption','품목 칸을 누르면 해당 방향의 국가별 실적이 나옵니다.'));return}
    showTradeCountries(detail,period,item.side,item.key,country,map);
  }
  function chooseProduct(key,side){
    T.product[cat]={key,side};
    for(const node of right.querySelectorAll('[data-tm-key]')){
      const active=node.dataset.tmKey===key;
      node.classList.toggle('on',active);node.setAttribute('aria-pressed',String(active));
    }
    renderDetail();
  }
  T.draw=()=>{
    for(const {side,direction,tree,items} of maps){
      if(!tree.isConnected)continue;
      tree.replaceChildren();
      if(!items.length){tree.textContent='이 국가의 공개 '+direction+' 품목 자료가 없습니다.';continue}
      tmCells(tree,items,{
        oneClick:true,stOf:item=>item.change,tone:value=>rmapTone(value==null?null:value/3),
        isOn:item=>item.key===selectedKey(),
        layouts:item=>{
          const name={cls:'nm',text:item.label},amount={cls:'big',text:tradeAmount(item.n)};
          const share={cls:'sub',text:'비중 '+(item.share==null?'—':item.share.toFixed(1)+'%')};
          const change={cls:'ch',text:item.change==null?'전년 비교 없음':'전년 대비 '+(item.change>0?'+':'')+item.change.toFixed(1)+'%'};
          return [[name,amount,share,change],[name,amount,change],[name,amount],[name]];
        },
        tipLines:item=>[item.label,tradeAmount(item.n),'선택 국가 '+direction+' 비중 '+(item.share==null?'—':item.share.toFixed(1)+'%'),item.change==null?'전년 비교 자료 없음':'전년 대비 '+item.change.toFixed(1)+'%'],
        go:item=>chooseProduct(item.key,side),
      });
    }
  };
  T.draw();renderDetail();
}

async function showInvestmentSplit(host,config,request){
  const T=state.tmap;
  const all=await Promise.all(['fdi','odi'].map(key=>rateSeries('./data/ecos/'+key+'.json')));
  if(request!==T.request||state.cat!==config.id)return;
  const datasets=all.map(rows=>rows.filter(row=>typeof row[0]==='string'&&Number.isFinite(row[1])).sort((a,b)=>a[0].localeCompare(b[0])));
  if(!datasets.some(rows=>rows.length)){host.textContent='공개 투자 자료를 불러오지 못했습니다.';return}
  const years=[...new Set(datasets.flat().map(([date])=>date.slice(0,4)))].sort().reverse();
  if(!years.includes(T.investYear))T.investYear=years[0];
  const head=flowSelect('기준 연도',years.map(year=>[year,year+'년']),T.investYear,year=>{T.investYear=year;renderTmap('period')});
  const {panel,left,right,detail}=tradeFigure({...config,views:null},head);
  panel.classList.add('trade-paired-figure','trade-fdi-figure');
  const selected=datasets.map((rows,i)=>{
    const yearRows=rows.filter(([date])=>date.startsWith(T.investYear));
    return yearRows.find(([date])=>date===T.investPeriod[i])||yearRows.at(-1)||null;
  });
  const label=(date,i)=>i===0?date.slice(0,4)+'년 '+(Math.floor((Number(date.slice(5,7))-1)/3)+1)+'분기':date.slice(0,7);
  const amount=value=>Number.isFinite(value)?value.toLocaleString('ko-KR',{maximumFractionDigits:2})+'억 달러':'공개 자료 없음';
  const flow=rateEl('div','fdi-bilateral');
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 1000 140');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');
  for(const [i,d] of ['M 180 70 C 300 10 350 70 460 70','M 540 70 C 650 70 700 130 820 70'].entries()){
    const p=document.createElementNS(ns,'path');p.setAttribute('d',d);p.setAttribute('class',i===0?'trade-in-line':'trade-out-line');p.setAttribute('stroke-width','9');svg.appendChild(p);
  }
  flow.append(svg);
  for(const [i,text] of ['세계 → 한국','한국 → 세계'].entries()){
    const node=rateEl('div','fdi-flow-node '+(i===0?'inbound':'outbound'));
    node.append(rateEl('b',null,text),rateEl('strong',null,amount(selected[i]?.[1])),rateEl('small',null,selected[i]?label(selected[i][0],i):T.investYear+'년 자료 없음'));
    flow.appendChild(node);
  }
  flow.appendChild(rateEl('b','fdi-flow-korea','한국'));left.appendChild(flow);
  left.appendChild(rateEl('p','flow-caption','직접투자 신고금액 · 대한국 분기 / 대세계 월별'));
  right.appendChild(rateEl('h4',null,'직접투자 규모와 변화'));
  const charts=[];
  for(const i of [1,0]){
    const direction=i===0?'대한국 투자':'대세계 투자',rows=datasets[i],selectedRow=selected[i];
    const section=rateEl('section','trade-paired-map-section fdi-metrics');
    section.appendChild(rateEl('h5',null,direction));
    if(!selectedRow){section.appendChild(rateEl('p','flow-caption','선택 연도의 공개 자료가 없습니다.'));right.appendChild(section);continue}
    const [date,value]=selectedRow;
    const priorDate=String(Number(date.slice(0,4))-1)+date.slice(4);
    const prior=rows.find(row=>row[0]===priorDate)?.[1];
    const change=prior>0?(value/prior-1)*100:null;
    const picker=flowSelect(i===0?'분기':'월',rows.filter(([d])=>d.startsWith(T.investYear)).map(([d])=>[d,label(d,i)]),date,d=>{T.investPeriod[i]=d;renderTmap('period')});
    const card=rateEl('button','trade-invest-total fdi-value');card.type='button';
    card.append(rateEl('span',null,'신고금액'),rateEl('b',null,amount(value)),rateEl('span',null,change==null?'전년 비교 자료 없음':'전년 같은 '+(i===0?'분기':'월')+' 대비 '+(change>0?'+':'')+change.toFixed(1)+'%'));
    const chart=rateEl('div','fdi-trend');chart.setAttribute('aria-label',direction+' 추이');
    card.setAttribute('aria-expanded','true');
    card.addEventListener('click',()=>{chart.hidden=!chart.hidden;card.setAttribute('aria-expanded',String(!chart.hidden));if(!chart.hidden)draw()});
    section.append(picker,card,chart);right.appendChild(section);
    charts.push({chart,rows,date,i,direction});
  }
  function draw(){
    for(const {chart,rows,date,i,direction} of charts){
      if(chart.hidden)continue;
      const sample=rows.filter(([d])=>d<=date).slice(-12).map(([d,v])=>[d.slice(0,7),v]);
      const name=direction+' (억 달러)';
      chart.replaceChildren(incSvg({[name]:sample},[name],'M',chart.clientWidth||390,{[name]:i===0?'#175ac4':'#487c9e'},{
        dates:sample.map(([d])=>d),formatAxis:v=>v.toFixed(0),formatDate:d=>label(d,i).replace('년 ','·')
      }));
    }
  }
  detail.appendChild(rateEl('p','flow-caption','국가·업종별 내역은 공개 자료 준비 중입니다. 금액 칸을 누르면 추이를 접거나 펼칩니다.'));
  panel.appendChild(rateEl('p','flow-caption','출처 한국은행 ECOS · 신고금액은 실제 투자 집행액과 다릅니다.'));
  host.replaceChildren(panel);T.draw=draw;draw();
}
async function renderTmap(restoreFocus=''){
  const host=id('tmap-tree'),screen=TRADE_SCREENS.find(item=>item.id===state.cat);
  if(!screen)return;
  const T=state.tmap,request=++T.request;
  const view=screen.views?.find(item=>item.key===T.view[screen.id])||screen.views?.[0];
  const config={...screen,...view};
  const focus=()=>{
    if(!restoreFocus||request!==T.request||state.cat!==config.id)return;
    host.querySelector(restoreFocus==='period'?'.trade-dashboard-head select':'.trade-dashboard-head .rate-btn.on')?.focus({preventScroll:true});
  };
  T.draw=null;
  host.replaceChildren(rateEl('p','flow-caption','공개 자료를 불러오는 중…'));
  if(config.series){
    await showInvestmentSplit(host,config,request);
    focus();
    return;
  }
  T.map??=requestJSON('./data/customs/map.json').catch(()=>null);
  const map=await T.map;
  if(request!==T.request||state.cat!==config.id)return;
  if(!map?.order||!map.periods){host.textContent='공개 수출입 자료를 불러오지 못했습니다.';return}
  showTradeSplit(host,map,config);focus();
}

// ---------------- 국제 무역 (2026-11-27 계획 7단계, WTO) ----------------
// 주요 20개 경제의 평균 관세율(연)과 서비스 수출입(연). 위: 최근 해 순위 막대, 아래: 고른 나라 추이
const WTO_CAT='wto:trade';
const WTO_COLORS=['#111827','#dc2626','#2563eb','#16a34a','#d97706','#7c3aed','#0891b2','#db2777'];
state.wto={data:undefined,ind:'tariff_all',pick:['KOR','USA','CHN','EEC','JPN']};
async function renderWto(){
  const box=id('inc-section');box.replaceChildren();
  const W=state.wto;
  if(W.data===undefined)W.data=await requestJSON('./data/wto/trade.json').catch(()=>null);
  const D=W.data;
  if(!D?.indicators){box.appendChild(rateEl('p','rmap-note','WTO 자료를 아직 받지 못했습니다 (월 1회 확인).'));return}
  const keys=Object.keys(D.indicators);if(!keys.includes(W.ind))W.ind=keys[0];
  box.appendChild(rateBtns(keys.map(k=>[k,D.indicators[k].name.replace(/ \(.*\)$/,'')+(k.startsWith('tariff_')&&k!=='tariff_all'?' · '+(k==='tariff_agri'?'농산물':'비농산물'):'')]),W.ind,v=>{W.ind=v;renderWto()}));
  const I=D.indicators[W.ind],ko=Object.fromEntries(D.economies);
  const last=Object.entries(I.series).map(([iso,s])=>[iso,s[s.length-1]]).filter(([,r])=>r&&r[1]!=null).sort((a,b)=>b[1][1]-a[1][1]);
  box.appendChild(rateEl('h3','rate-h',`${I.name} — 최근 해 (${I.unit})`));
  const mx=Math.max(...last.map(([,r])=>Math.abs(r[1])))||1;
  const bars=rateEl('div','wto-bars');
  for(const [iso,r] of last){
    const row=rateEl('button','wto-bar'+(W.pick.includes(iso)?' on':''));row.type='button';
    const nm=rateEl('span','wto-nm',ko[iso]||iso);const tr=rateEl('span','wto-track');const f=rateEl('span','wto-fill');f.style.width=`${Math.abs(r[1])/mx*100}%`;tr.appendChild(f);
    row.append(nm,tr,rateEl('span','wto-v',`${Number(r[1]).toLocaleString('ko-KR',{maximumFractionDigits:1})} (${r[0].slice(0,4)})`));
    row.addEventListener('click',()=>{W.pick=W.pick.includes(iso)?W.pick.filter(x=>x!==iso):[...W.pick,iso].slice(-8);renderWto()});
    bars.appendChild(row);
  }
  box.appendChild(bars);
  box.appendChild(rateEl('h3','rate-h','고른 나라 추이 (막대를 눌러 넣고 빼기, 최대 8개)'));
  const pick=W.pick.filter(iso=>I.series[iso]);
  const col={};pick.forEach((iso,i)=>col[ko[iso]||iso]=WTO_COLORS[i%WTO_COLORS.length]);
  const ser=Object.fromEntries(pick.map(iso=>[ko[iso]||iso,I.series[iso]]));
  box.appendChild(incSvg(ser,Object.keys(ser),'Y',box.clientWidth||640,col));
  const lg=rateEl('div','inc-legend');for(const [n,c] of Object.entries(col)){const s=rateEl('span',null,n);s.style.setProperty('--c',c);lg.appendChild(s)}box.appendChild(lg);
  box.appendChild(rateEl('p','rmap-note',`${D.note} 출처: ${D.source}.`));
}
// ===== 관측 보고 (D-관측소-261201-13, 2026-12-01 사용자) =====
// 첫 화면. 국내만. 지평 5개(1일·1주·1개월·6개월·1년).
// ① 관측 나침반: 바퀴살 = 분야, 고리 = 지평. 칸 색 = 오른/내린 지표 우세(빨강/파랑), 진하기 = 평균 |σ|. 바늘 = 가장 크게 움직인 칸.
// ② 충격 스웜: 지표 하나 = 점. 가로축 σ = 이번 변화 ÷ 그 지표의 지난 10년 같은 길이 변화의 평균 크기(RMS).
//    종목·ETF(1일)는 같은 무리 안 위치(중앙값 대비, 중앙값 절대편차로 나눔).
// ③ 기준 100 다발선: 1일·1주 = 일간 3년, 1개월·6개월 = 월간 10년, 1년 = 전체(공통 시작점). 금리는 bp 변화.
// 늦거나 없는 자료는 칸을 차지하지 않게 계산에서 뺀다.
const OBS_H=[[1,'1일'],[7,'1주'],[30,'1개월'],[182,'6개월'],[365,'1년']];
const OBS_DAY=86400000;
const OBS_STALE={D:9,W:16,M:100,Q:280,A:560};
const OBS_SPOKES=[
  {key:'stock',label:'주식',items:[['fsc','kospi'],['fsc','kosdaq'],['fsc','kospi200'],['fsc','kosdaq150'],['fsc','krx300'],['fsc','krx100']]},
  {key:'bond',label:'채권·금리',items:[['fsc','ktb3y'],['fsc','ktb10y'],['fsc','ktb30y'],['fsc','ktb_idx']]},
  {key:'fx',label:'원화 환율',items:[['fx','USD'],['fx','JPY'],['fx','EUR'],['fx','CNY']]},
  {key:'bank',label:'예금·대출',items:[['ecos','bank_dep_time'],['ecos','bank_dep_installment'],['ecos','bank_loan_mort'],['ecos','bank_loan_credit'],['ecos','bank_loan_household']]},
  {key:'food',label:'생활 물가',items:'kamis'},
  {key:'price',label:'물가',items:[['ecos','cpi'],['ecos','ppi']]},
  {key:'biz',label:'경기·생산',items:[['ecos','indprod'],['ecos','csi'],['ecos','esi'],['ecos','gdp_real']]},
  {key:'job',label:'고용',items:[['ecos','employed'],['ecos','unemp_rate'],['ecos','emp_rate'],['ecos','ei_insured']]},
  {key:'trade',label:'무역·첨단',items:[['ecos','exports'],['ecos','imports'],['ecos','trade_balance'],['ecos','export_index']],extra:'customs'},
  {key:'home',label:'부동산·인구',items:[['ecos','kb_apt_all'],['ecos','kb_apt_seoul'],['ecos','kb_jeonse_seoul'],['pop','pop_all']],extra:'pop'}];
state.obs={h:30,spoke:null,series:new Map(),prep:new Map(),stat:new Map(),busy:false,stocks:undefined,focus:null};
const obsT=s=>Date.parse(String(s).slice(0,10)+'T00:00:00Z');
const obsToday=()=>Date.parse(new Date(Date.now()+9*3600000).toISOString().slice(0,10)+'T00:00:00Z');
const OBS_NS='http://www.w3.org/2000/svg';
// H-089: 글자 폭 어림(한글 1em, 그 밖 0.6em)
function svgTextW(s,px){let w=0;for(const ch of String(s))w+=/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/.test(ch)?px:px*0.6;return w}
// 12-15: 끝값 글자는 점의 왼쪽 안에 적는다(오른쪽에 글자 칸을 비우지 않아 그림이 폭을 꽉 채움).
// 선이 위에서 내려오면 점 아래, 아래에서 올라오면 점 위에 두어 선과 겹치지 않게. prev = 조금 앞 점의 y, below 를 주면 그대로
function obsEndLab(svg,x,y,txt,{prev,below,t=0,b=1e9,fill,dy=0}={}){
  let ty=(below??(Number.isFinite(prev)&&prev<y))?y+16:y-9;if(ty<t+10)ty=y+16;if(ty>b-2)ty=y-9;
  return obsMk(svg,'text',{x:x-2,y:ty+dy,class:'oil-lab','text-anchor':'end',...(fill?{fill}:{})},txt)}
// H-089: 그림의 글자가 그림 폭 밖으로 나가면 안으로 민다(끝값 잘림 막기). 새로 붙는 svg 마다 한 번.
function fitSvgText(svg){const vb=svg.viewBox?.baseVal;if(!vb||!vb.width)return;
  // 안쪽 세로축 숫자는 막대·선보다 위에(흰 테두리가 보이게). 이미 맨 뒤면 옮기지 않음(감시 반복 없음)
  const ax=[...svg.querySelectorAll(':scope > .obs-ax-in, :scope > .rate-ax')],kids=[...svg.children];
  if(ax.length&&kids.slice(kids.length-ax.length).some(k=>!ax.includes(k)))ax.forEach(t=>svg.appendChild(t));
  if(!svg.getClientRects().length)return;   // 숨은 그림은 보일 때 다시(아래 click·resize)
  svg.dataset.fit='1';
  for(const t of svg.querySelectorAll('text')){if(!t.hasAttribute('x')||t.closest('[transform]'))continue;let bb;try{bb=t.getBBox()}catch(e){continue}if(!bb.width)continue;
    const over=bb.x+bb.width-(vb.x+vb.width),under=vb.x-bb.x,x=parseFloat(t.getAttribute('x'));if(!Number.isFinite(x))continue;
    if(under>0.5)t.setAttribute('x',x+under+1);else if(over>0.5)t.setAttribute('x',x-over-1)}}
if(typeof MutationObserver!=='undefined'&&typeof document!=='undefined'){const fitQ=new Set();let fitRaf=0;
  new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes){if(n.nodeType!==1)continue;const sv=n.tagName==='svg'?[n]:n.tagName&&n.closest?.('svg')?[n.closest('svg')]:[...(n.querySelectorAll?.('svg')||[])];sv.forEach(v=>v.classList&&(v.classList.contains('obs-svg')||v.classList.contains('rate-svg')||v.classList.contains('rates-trend-svg'))&&fitQ.add(v))}
    if(fitQ.size&&!fitRaf)fitRaf=requestAnimationFrame(()=>{fitRaf=0;const a=[...fitQ];fitQ.clear();a.forEach(v=>v.isConnected&&fitSvgText(v))})}).observe(document.documentElement,{childList:true,subtree:true})
  const refit=()=>requestAnimationFrame(()=>document.querySelectorAll('svg.obs-svg:not([data-fit]),svg.rate-svg:not([data-fit]),svg.rates-trend-svg:not([data-fit])').forEach(fitSvgText));
  document.addEventListener('click',refit,true);addEventListener('resize',refit)}
function obsSvg(w,h,label){const s=document.createElementNS(OBS_NS,'svg');s.setAttribute('viewBox',`0 0 ${w} ${h}`);s.setAttribute('class','obs-svg');s.setAttribute('role','img');s.setAttribute('aria-label',label);return s}
function obsMk(svg,tag,attrs,text){const n=document.createElementNS(OBS_NS,tag);for(const k in attrs)n.setAttribute(k,attrs[k]);if(text!=null)n.textContent=text;svg.appendChild(n);return n}
function obsItems(spoke){
  if(spoke.items==='kamis')return Object.keys(state.kamis?.items||{}).map(id=>['kamis',id]).concat([['opinet','B027'],['opinet','D047']]);   // 휘발유·경유 전국 평균 (12-02)
  return spoke.items;
}
function obsExtras(spoke){
  if(spoke.extra==='customs')return Object.keys(state.customs?.items||{}).map(id=>['customs',id]);
  if(spoke.extra==='pop')return Object.keys(state.pop?.items||{}).filter(id=>/^pop_\d\d$/.test(id)).map(id=>['pop',id]);
  return [];
}
function obsMeta(kind,id){
  const ov=OBS_META_OVERRIDE.get(kind+':'+id);if(ov)return ov;           // 한 항목 화면이 넘겨준 종목·ETF·부동산 성격
  if(kind==='opinet'){const p=OIL_PRODS.find(x=>x[0]===id);return p?{name:p[1]+' (전국 평균)',unit:'원/L',absolute:false,freq:'D'}:null}
  if(kind==='fx'){const f=fxLookup[id];return f&&state.fx?.currencies?.[id]?{name:f.name,unit:'원',absolute:false,freq:'D'}:null}
  const m=state[kind]?.items?.[id];
  return m?.count?{name:m.name||id,unit:m.unit||'',absolute:Boolean(m.absolute),freq:m.freq||'D'}:null;
}
function obsFmt(meta,v){
  if(!Number.isFinite(v))return '—';
  if(!meta.absolute)return pct(v);
  if(/%/.test(meta.unit))return pointText(v);
  return (v>0?'+':v<0?'−':'')+prettyValue(Math.abs(v))+(meta.unit?' '+meta.unit:'');
}
function obsKeys(h){
  const keys=[];
  for(const s of OBS_SPOKES){for(const [k,id] of obsItems(s))keys.push(k+':'+id);if(h>=30)for(const [k,id] of obsExtras(s))keys.push(k+':'+id);}
  return keys.filter(key=>{const [k,id]=key.split(':');return obsMeta(k,id)});
}
async function obsLoad(keys){
  const O=state.obs,need=keys.filter(k=>!O.series.has(k));
  let next=0;
  const worker=async()=>{while(next<need.length){const key=need[next++];const [kind,id]=key.split(':');
    if(kind==='opinet'){const D=await oilLoad().catch(()=>null);O.series.set(key,D?.nat.get(id)||null);O.prep.delete(key);for(const [,hh] of OBS_H)O.stat.delete(key+'|'+hh);continue}
    const d=await requestJSON(`./data/${kind}/${id}.json`).catch(()=>null);
    O.series.set(key,Array.isArray(d?.daily)?d.daily.filter(r=>Number.isFinite(r?.[1])):null);
    O.prep.delete(key);for(const [,hh] of OBS_H)O.stat.delete(key+'|'+hh);}};
  await Promise.all(Array.from({length:6},worker));
}
function obsPrep(key){
  const O=state.obs;if(O.prep.has(key))return O.prep.get(key);
  const rows=O.series.get(key);if(!rows||rows.length<3){O.prep.set(key,null);return null}
  const S={ts:rows.map(r=>obsT(r[0])),vs:rows.map(r=>r[1]),dates:rows.map(r=>r[0])};
  O.prep.set(key,S);return S;
}
function obsIdx(ts,target){let lo=0,hi=ts.length-1,ans=-1;while(lo<=hi){const m=(lo+hi)>>1;if(ts[m]<=target){ans=m;lo=m+1}else hi=m-1}return ans}
function obsTarget(t,h,freq){if(freq==='D'||freq==='W')return t-h*OBS_DAY;const d=new Date(t);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()-Math.round(h/30.4),1)}
const obsApplies=(freq,h)=>freq==='D'||(freq==='W'&&h>=7)||(freq==='M'&&h>=30)||(freq==='Q'&&h>=182);
// 지평 h 의 변화와 σ (지난 10년 같은 길이 변화의 RMS). 20개 넘게 견줄 표본이 없거나 늦은 자료면 null
function obsStat(key,h){
  const O=state.obs,ck=key+'|'+h;if(O.stat.has(ck))return O.stat.get(ck);
  const [kind,id]=key.split(':'),meta=obsMeta(kind,id),S=O.series.has(key)?obsPrep(key):undefined;
  if(S===undefined)return undefined;                      // 아직 불러오는 중
  let out=null;
  if(meta&&S&&obsApplies(meta.freq,h)){
    const last=S.ts.length-1,lt=S.ts[last];
    if(obsToday()-lt<=(OBS_STALE[meta.freq]||100)*OBS_DAY){
      const tol=meta.freq==='D'||meta.freq==='W'?Math.max(7,h*0.2)*OBS_DAY:20*OBS_DAY;
      const ch=i=>{const tgt=obsTarget(S.ts[i],h,meta.freq),j=obsIdx(S.ts,tgt);
        if(j<0||j>=i||S.ts[j]<tgt-tol)return null;const a=S.vs[i],b=S.vs[j];
        return meta.absolute?a-b:(b?(a/b-1)*100:null)};
      const c=ch(last);
      if(Number.isFinite(c)){
        const from=lt-3650*OBS_DAY,step=meta.freq==='D'?Math.max(1,Math.floor(h/5)):1;
        let sum=0,n=0;
        for(let i=last-1;i>=0&&S.ts[i]>=from;i-=step){const v=ch(i);if(Number.isFinite(v)){sum+=v*v;n++}}
        const sd=n>=20?Math.sqrt(sum/n):0;
        if(sd>0)out={key,kind,id,meta,chg:c,z:c/sd,sd,date:S.dates[last],value:S.vs[last]};
      }
    }
  }
  O.stat.set(ck,out);return out;
}
// 같은 무리 안 위치: (변화 − 중앙값) ÷ (1.4826 × 중앙값 절대편차)
function obsCross(list){
  const rs=list.map(x=>x.r).filter(Number.isFinite).sort((a,b)=>a-b);if(rs.length<10)return [];
  const med=rs[rs.length>>1],dev=rs.map(r=>Math.abs(r-med)).sort((a,b)=>a-b),mad=dev[dev.length>>1]*1.4826||1;
  return list.filter(x=>Number.isFinite(x.r)).map(x=>({...x,chg:x.r,z:(x.r-med)/mad,cross:true}));
}
// 업종 줄 (12-04): data/dart/sectors.json 의 코스피·코스닥 업종 묶음 수익률을 그날 업종끼리 견준 위치(주식 300 줄과 같은 계산)
const OBS_SECTOR_P={1:'1d',7:'1w',30:'1m',365:'1y'},OBS_MKT={KOSPI:'코스피',KOSDAQ:'코스닥'};
function obsSectorLane(h){
  const O=state.obs,per=OBS_SECTOR_P[h],D=O.sectors;if(!per||!D?.markets)return null;
  const list=[];
  for(const mk of Object.keys(OBS_MKT)){const M=D.markets[mk];for(const [g,S] of Object.entries(M?.sectors||{})){const r=S?.r?.[per];if(Number.isFinite(r))list.push({kind:'sector',id:mk+'|'+g,name:`${OBS_MKT[mk]||mk} ${g}`,r,meta:{absolute:false,unit:''}})}}
  const pts=obsCross(list);
  return pts.length?{key:'sectors',label:'업종',pts,note:'코스피·코스닥 업종 묶음, 그날 업종끼리 견준 위치'}:null;
}
function obsCrossLanes(){
  const lanes=[],O=state.obs;
  if(O.stocks?.rows&&Array.isArray(O.stocks.cols)){
    const c=O.stocks.cols,ix=n=>c.indexOf(n),iCode=ix('srtnCd'),iName=ix('itmsNm'),iRate=ix('fltRt'),iCap=ix('mrktTotAmt');
    const top=O.stocks.rows.filter(r=>Number.isFinite(r[iCap])).sort((a,b)=>b[iCap]-a[iCap]).slice(0,300)
      .map(r=>({kind:'stock',id:r[iCode],name:r[iName],r:r[iRate],meta:{absolute:false,unit:''}}));
    const pts=obsCross(top);if(pts.length)lanes.push({key:'stocks',label:'종목 300',pts,note:'시가총액 상위 300, 그날 전체 안 위치'});
  }
  const etf=state.etf?.items;
  if(etf&&typeof etf==='object'){
    const top=Object.entries(etf).filter(([,e])=>Number.isFinite(e?.d1)).sort((a,b)=>(b[1].ms||0)-(a[1].ms||0)).slice(0,200)
      .map(([code,e])=>({kind:'etf',id:code,name:e.n||code,r:e.d1,meta:{absolute:false,unit:''}}));
    const pts=obsCross(top);if(pts.length)lanes.push({key:'etf',label:'ETF 200',pts,note:'규모 상위 200, 그날 전체 안 위치'});
  }
  return lanes;
}
// 점·카드·안내 글을 누르면 그 품목 화면으로 (D-관측소-261202-1): 화면마다 고르는 방식이 달라 종류별로 연다
function obsOpen(p){
  const toChart=()=>{const box=id('combo-section');if(box&&!box.hidden)box.scrollIntoView({behavior:'smooth',block:'start'})};
  if(p.kind==='stock'){
    selectCategory(SMAP_CAT);
    if((state.fsc?.stock_detail||[]).includes(p.id)){selectItem(stockItem(p.id));toChart()}
    else showNotice('이 종목은 일별 그래프를 아직 만들지 않았습니다. 주식 지도에서 위치를 확인할 수 있습니다.');
    return;
  }
  if(p.kind==='sector'){selectCategory(SMAP_CAT);window.scrollTo({top:0,behavior:'smooth'});return}
  if(p.kind==='etf'){state.sel={kind:'etf',id:p.id};selectCategory(ETF_CAT);selectItem(etfItem(p.id));toChart();return}
  if(p.kind==='fx'){const f=fxLookup[p.id];selectCategory(FX_CAT);if(f){selectItem(fxItem(f));toChart()}return}
  if(p.kind==='opinet'){state.oil.prod=p.id;state.oil.area=null;selectCategory(OIL_CAT);window.scrollTo({top:0,behavior:'smooth'});return}
  if(p.kind==='pop'){state.pmap.path=/^pop_\d\d$/.test(p.id)?[p.id.slice(4)]:[];selectCategory(PMAP_CAT);window.scrollTo({top:0,behavior:'smooth'});return}
  const m=state[p.kind]?.items?.[p.id];if(!m)return;
  const cat=catOfSel(p.kind,p.id);
  if(isFood(cat)){state.basket.sel=p.id;state.basket.filter='전체';selectCategory(BASKET_CAT);window.scrollTo({top:0,behavior:'smooth'});return}   // 장바구니에서 그 품목
  if(cat===PRODUCT_CAT){                                     // 예금은행 평균 금리: 금융상품 화면을 같은 상품 종류로 연다(평균 계열 그래프는 그 화면에 없음)
    const type={bank_dep_time:'dep',bank_dep_installment:'sav',bank_loan_mort:'mort',bank_loan_rent:'rent',bank_loan_credit:'credit'}[p.id]
      ||(/_(dep|sav)(?:6|12|24)_/.exec(p.id)?.[1])||(/loan/.test(p.id)?'mort':'dep');
    state.rates.kind=type;selectCategory(cat);window.scrollTo({top:0,behavior:'smooth'});return;
  }
  selectCategory(cat);
  selectItem(macroItem(p.kind,p.id,m));                    // 금리 화면은 selectItem 이 그 계열을 고른다
  if(cat===RATE_CAT||cat===PRODUCT_CAT)window.scrollTo({top:0,behavior:'smooth'});else toChart();
}
function obsCell(s,h){                                       // 나침반 칸 하나: 분야 s · 지평 h
  const pts=obsItems(s).map(([k,id])=>obsStat(k+':'+id,h)).filter(Boolean);
  if(!pts.length)return null;
  const mean=pts.reduce((a,p)=>a+Math.abs(p.z),0)/pts.length,net=pts.reduce((a,p)=>a+p.z,0);
  return {pts:pts.sort((a,b)=>Math.abs(b.z)-Math.abs(a.z)),mean,net,big:pts.filter(p=>Math.abs(p.z)>=2).length};
}
const obsMix=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.substr(i,2),16)*(1-t)+parseInt(b.substr(i,2),16)*t).toString(16).padStart(2,'0')).join('');
const obsZ=z=>(z>=0?'+':'−')+Math.abs(z).toFixed(1)+'σ';
function obsCompass(wrap){
  const O=state.obs,svg=obsSvg(440,400,'관측 나침반: 분야와 기간별로 평소보다 얼마나 크게 움직였는지');
  const info=rateEl('div','obs-info','칸에 마우스를 올리거나 누르면 그 분야·기간의 대표 지표가 나옵니다.');
  const cx=220,cy=202,r0=50,rw=22,n=OBS_SPOKES.length;let best=null;
  const gap=0.34,span=2*Math.PI-gap,ang0=-Math.PI/2+gap/2,angOf=x=>ang0+x/n*span;   // 12시 방향 틈: 기간 이름 자리
  const show=(s,h,cell)=>{info.replaceChildren(rateEl('strong',null,`${s.label} · ${OBS_H.find(x=>x[0]===h)[1]}`));
    if(!cell){info.append(rateEl('span',null,' · 이 기간에 볼 자료가 없습니다.'));return}
    info.append(rateEl('span',null,` · 평균 ${cell.mean.toFixed(1)}σ`+(cell.big?` · 2σ 넘음 ${cell.big}개`:'')));
    for(const p of cell.pts.slice(0,3)){const row=rateEl('button','obs-info-row',`${p.meta.name} ${obsFmt(p.meta,p.chg)} (${obsZ(p.z)})`);
      row.type='button';row.addEventListener('click',()=>obsOpen(p));info.append(row)}};
  OBS_SPOKES.forEach((s,i)=>{
    const a0=angOf(i),a1=angOf(i+1),P=(r,a)=>[cx+r*Math.cos(a),cy+r*Math.sin(a)];
    OBS_H.forEach(([h],k)=>{
      const cell=obsCell(s,h),ri=r0+k*rw,ro=ri+rw-2;
      const [x1,y1]=P(ri,a0+0.012),[x2,y2]=P(ro,a0+0.012),[x3,y3]=P(ro,a1-0.012),[x4,y4]=P(ri,a1-0.012);
      const on=O.h===h&&(O.spoke===s.key||!O.spoke);
      const fill=cell?obsMix('#eef0f3',cell.net>=0?'#d03b3b':'#2563c9',Math.min(1,cell.mean/2.5)):'none';
      const path=obsMk(svg,'path',{d:`M${x1},${y1}L${x2},${y2}A${ro},${ro} 0 0 1 ${x3},${y3}L${x4},${y4}A${ri},${ri} 0 0 0 ${x1},${y1}Z`,
        fill,stroke:cell?(on&&O.spoke?'#0f2742':'#fff'):'#c3c9d2','stroke-width':cell?(on&&O.spoke?2:1):0.8,'stroke-dasharray':cell?'':'2 2',class:'obs-cell',tabindex:'0'});
      path.setAttribute('aria-label',`${s.label} ${OBS_H[k][1]}`+(cell?` 평균 ${cell.mean.toFixed(1)}σ`:' 자료 없음'));
      if(cell&&(!best||cell.mean>best.cell.mean))best={i,k,cell,s,h};
      if(cell&&cell.big){const am=(a0+a1)/2,rm=(ri+ro)/2,m=Math.min(cell.big,4);
        for(let j=0;j<m;j++){const aa=am+(j-(m-1)/2)*0.06;obsMk(svg,'circle',{cx:cx+rm*Math.cos(aa),cy:cy+rm*Math.sin(aa),r:1.9,fill:'#fff','pointer-events':'none'})}}
      path.addEventListener('mouseenter',()=>show(s,h,cell));path.addEventListener('focus',()=>show(s,h,cell));
      path.addEventListener('click',()=>{const same=O.spoke===s.key&&O.h===h;O.h=h;O.spoke=same?null:s.key;O.focus={s:s.key,h};renderObservatory()});
    });
    const am=(a0+a1)/2,lr=r0+5*rw+9,lx=cx+lr*Math.cos(am),ly=cy+lr*Math.sin(am),cos=Math.cos(am);
    obsMk(svg,'text',{x:lx,y:ly+4,'text-anchor':Math.abs(cos)<0.25?'middle':cos>0?'start':'end',class:'obs-spoke'+(O.spoke===s.key?' on':'')},s.label);
  });
  OBS_H.forEach(([h,label],k)=>{const t=obsMk(svg,'text',{x:cx,y:cy-(r0+k*rw+7),'text-anchor':'middle',class:'obs-ring'+(O.h===h?' on':'')},label);
    t.addEventListener('click',()=>{O.h=h;O.spoke=null;renderObservatory()})});
  obsMk(svg,'circle',{cx,cy,r:r0-4,fill:'#fff',stroke:'#d0d5dd'});
  if(best){
    const ang=angOf(best.i+0.5),tr=r0+best.k*rw+rw/2;
    obsMk(svg,'line',{x1:cx+(r0-4)*Math.cos(ang),y1:cy+(r0-4)*Math.sin(ang),x2:cx+tr*Math.cos(ang),y2:cy+tr*Math.sin(ang),stroke:'#0f2742','stroke-width':2.2,'stroke-linecap':'round','pointer-events':'none'});
    obsMk(svg,'circle',{cx:cx+tr*Math.cos(ang),cy:cy+tr*Math.sin(ang),r:4,fill:'#0f2742','pointer-events':'none'});
    obsMk(svg,'text',{x:cx,y:cy-4,class:'obs-needle'},best.s.label);
    obsMk(svg,'text',{x:cx,y:cy+11,class:'obs-needle-sub'},`${OBS_H[best.k][1]} ${best.cell.mean.toFixed(1)}σ`);
    if(!O.focus)show(best.s,best.h,best.cell);
  }else obsMk(svg,'text',{x:cx,y:cy+4,class:'obs-needle-sub'},'불러오는 중…');
  if(O.focus){const s=OBS_SPOKES.find(x=>x.key===O.focus.s);if(s)show(s,O.focus.h,obsCell(s,O.focus.h))}
  const key=rateEl('div','obs-key');
  key.append(rateEl('span','obs-key-dn','내린 지표 우세'),rateEl('span','obs-key-up','오른 지표 우세'),rateEl('span',null,'진하기 = 평균 |σ| · 흰 점 = 2σ 넘은 지표 · 점선 = 그 기간 자료 없음'));
  wrap.append(svg,key,info);
}
function obsSwarm(wrap,h){
  const O=state.obs,lanes=[];
  for(const s of OBS_SPOKES){
    const keys=[...obsItems(s),...(h>=30?obsExtras(s):[])].map(([k,id])=>k+':'+id);
    const pts=[...new Map(keys.map(k=>[k,obsStat(k,h)])).values()].filter(Boolean);
    if(pts.length)lanes.push({key:s.key,label:s.label,pts});
    if(s.key==='stock'&&h===1)lanes.push(...obsCrossLanes());
    if(s.key==='stock'){const sl=obsSectorLane(h);if(sl)lanes.push(sl)}
  }
  if(!lanes.length){wrap.append(rateEl('p','obs-note','자료를 불러오는 중입니다.'));return}
  const W=Math.max(320,Math.min(1400,wrap.clientWidth||640)),mob=W<520,L=mob?66:84,R=W-14,X=z=>L+(Math.max(-4,Math.min(4,z))+4)/8*(R-L);
  const layout=lanes.map(lane=>{
    const r=lane.pts.length>120?2.4:lane.pts.length>40?3.2:4.2,d=r*2+0.6,cap=lane.pts.length>120?34:26,placed=[];
    for(const p of [...lane.pts].sort((a,b)=>Math.abs(b.z)-Math.abs(a.z))){
      const x=X(p.z);let dy=0;
      for(let k=0;k<60;k++){dy=(k%2?1:-1)*Math.ceil(k/2)*d*0.9;if(Math.abs(dy)>cap){dy=Math.max(-cap,Math.min(cap,dy));break}
        if(!placed.some(q=>Math.abs(q.x-x)<d&&Math.abs(q.dy-dy)<d))break}
      placed.push({p,x,dy,r});
    }
    const half=Math.max(10,...placed.map(q=>Math.abs(q.dy)+q.r));
    return {lane,placed,half};
  });
  const top=18,gap=8,H=top+layout.reduce((a,l)=>a+l.half*2+gap,0)+22;
  const svg=obsSvg(W,H,`충격 스웜: ${OBS_H.find(x=>x[0]===h)[1]} 변화를 평소 변동 크기로 나눈 값`);
  obsMk(svg,'rect',{x:X(-1),y:top-6,width:X(1)-X(-1),height:H-top-16,fill:'#f2f4f7'});
  for(let z=-4;z<=4;z+=2){obsMk(svg,'line',{x1:X(z),x2:X(z),y1:top-6,y2:H-22,stroke:z?'#e4e7ec':'#98a2b3','stroke-width':1});
    obsMk(svg,'text',{x:X(z),y:H-8,class:'obs-ax'},z?obsZ(z):'0 (평소 범위 ±1σ)')}
  let y=top;
  for(const {lane,placed,half} of layout){
    const cy=y+half,dim=O.spoke&&O.spoke!==lane.key&&!(O.spoke==='stock'&&['stocks','etf','sectors'].includes(lane.key));
    obsMk(svg,'line',{x1:L,x2:R,y1:y+half*2+gap/2,y2:y+half*2+gap/2,stroke:'#f2f4f7'});
    const lt=obsMk(svg,'text',{x:4,y:cy+4,class:'obs-lane'+(O.spoke===lane.key?' on':'')},lane.label);
    lt.addEventListener('click',()=>{O.spoke=O.spoke===lane.key?null:lane.key;renderObservatory()});
    const g=obsMk(svg,'g',{opacity:dim?0.28:1});
    for(const q of placed){
      const z=q.p.z,c=obsMk(g,'circle',{cx:q.x,cy:cy+q.dy,r:q.r,fill:z>=0?'#d03b3b':'#2563c9','fill-opacity':Math.abs(z)>=2?0.95:Math.abs(z)>=1?0.6:0.32,stroke:'#fff','stroke-width':q.r>3?1:0.5,class:'obs-dot'});
      obsMk(c,'title',{},`${q.p.meta?.name||q.p.name} · ${obsFmt(q.p.meta||{absolute:false,unit:''},q.p.chg)} · ${obsZ(z)}${q.p.cross?' (무리 안 위치)':''}`);
      c.addEventListener('click',e=>{e.stopPropagation();obsDotPop(wrap,c,q.p,lane,h)});
    }
    const boxes=[];                                      // 이름 글자가 겹치면 건너뛴다
    for(const q of placed.filter(q=>Math.abs(q.p.z)>=2)){
      if(boxes.length>=(mob?2:4))break;
      const text=(q.p.meta?.name||q.p.name).replace(/\s*\(.*?\)\s*/g,' ').trim().slice(0,12),w=text.length*10+4;
      const x=Math.max(L+w/2,Math.min(R-w/2,q.x)),ty=cy+q.dy-q.r-3;
      if(boxes.some(b=>Math.abs(b.x-x)<(b.w+w)/2&&Math.abs(b.y-ty)<12))continue;
      boxes.push({x,y:ty,w});obsMk(g,'text',{x,y:ty,class:'obs-dot-label'},text);
    }
    y+=half*2+gap;
  }
  wrap.append(svg);
}
document.addEventListener('click',()=>document.querySelectorAll('.obs-pop').forEach(p=>obsDotPop(p.parentElement)));
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelectorAll('.obs-pop').forEach(p=>obsDotPop(p.parentElement))});
// 점을 누르면 바로 넘어가지 않고 이름·특징 상자를 띄운다(12-17 사용자). 넘어가기는 상자 안 단추로만.
function obsDotPop(wrap,dot,p,lane,h){
  wrap.querySelector('.obs-pop')?.remove();
  wrap.querySelectorAll('.obs-dot.on').forEach(n=>n.classList.remove('on'));
  if(!dot)return;
  dot.classList.add('on');wrap.style.position='relative';
  const z=p.z,az=Math.abs(z),per=OBS_H.find(x=>x[0]===h)?.[1]||'',meta=p.meta||{absolute:false,unit:''};
  const pop=rateEl('div','obs-pop'+(z>=0?' up':' dn'));
  const x=rateEl('button','obs-pop-x','×');x.type='button';x.setAttribute('aria-label','닫기');x.onclick=()=>obsDotPop(wrap);
  pop.append(x,rateEl('strong',null,p.meta?.name||p.name),rateEl('div','obs-pop-sub',`${lane.label}${lane.note?' · '+lane.note:''}`));
  const row=(k,v)=>{const r=rateEl('div','obs-pop-row');r.append(rateEl('span',null,k),rateEl('b',null,v));pop.append(r)};
  row(`${per} 변화`,obsFmt(meta,p.chg));
  row(p.cross?'무리 안 위치':'평소 대비',obsZ(z));
  if(Number.isFinite(p.value))row('지금 값',prettyValue(p.value)+(meta.unit?' '+meta.unit:'')+(p.date?` (${p.date})`:''));
  pop.append(rateEl('p','obs-pop-say',(z>=0?'오름':'내림')+' · '+(az>=3?'아주 드문 크기':az>=2?'드문 크기(2σ 넘음)':az>=1?'평소보다 큼':'평소 범위 안')+(p.cross?' (같은 무리끼리 견줌)':' (지난 10년 같은 길이 변화와 견줌)')));
  const go=rateEl('button','obs-pop-go','자세히 보기 →');go.type='button';go.onclick=()=>{obsDotPop(wrap);obsOpen(p)};
  pop.append(go);
  pop.addEventListener('click',e=>e.stopPropagation());
  wrap.append(pop);
  const wr=wrap.getBoundingClientRect(),dr=dot.getBoundingClientRect(),pw=pop.offsetWidth,ph=pop.offsetHeight;
  let left=dr.left+dr.width/2-wr.left-pw/2;left=Math.max(0,Math.min(wrap.clientWidth-pw,left));
  let top=dr.top-wr.top-ph-8;if(top<0)top=dr.bottom-wr.top+8;
  pop.style.left=left+'px';pop.style.top=top+'px';
}
function obsMonthly(S){                                       // 일별 → 달마다 마지막 값
  const out=[];let last=null;
  S.dates.forEach((d,i)=>{const m=String(d).slice(0,7);if(last&&last[2]===m)last[1]=S.vs[i];else{last=[Date.parse(m+'-01T00:00:00Z'),S.vs[i],m];out.push(last)}});
  return out.map(r=>[r[0],r[1]]);
}
function obsLines(wrap,h){
  const O=state.obs,label=OBS_H.find(x=>x[0]===h)[1];
  const spokes=OBS_SPOKES.filter(s=>!O.spoke||s.key===O.spoke||(O.spoke==='stocks'||O.spoke==='etf')&&s.key==='stock');
  const grid=rateEl('div','obs-lines');
  for(const s of spokes){
    let lines=obsItems(s).map(([k,id])=>{const key=k+':'+id,S=O.series.has(key)?obsPrep(key):(O.preS?.get(key)||null),meta=obsMeta(k,id);
      if(!S||!meta)return null;
      if(obsToday()-S.ts.at(-1)>(OBS_STALE[meta.freq]||100)*OBS_DAY)return null;
      let rows=h>=30&&(meta.freq==='D'||meta.freq==='W')?obsMonthly(S):S.ts.map((t,i)=>[t,S.vs[i]]);
      if(h<30&&meta.freq!=='D')return null;
      const end=rows.at(-1)[0],start=h<=7?end-3*365*OBS_DAY:h<365?end-10*365*OBS_DAY:-Infinity;
      rows=rows.filter(r=>r[0]>=start);
      return rows.length>2?{key,meta,rows,st:obsStat(key,h)}:null}).filter(Boolean);
    if(s.items==='kamis')lines=lines.sort((a,b)=>Math.abs(b.st?.z||0)-Math.abs(a.st?.z||0)).slice(0,6);
    const rate=lines.filter(l=>l.meta.absolute&&/%/.test(l.meta.unit)),level=lines.filter(l=>!l.meta.absolute);
    const bp=rate.length>level.length;lines=bp?rate:level;
    if(!lines.length)continue;
    if(h===365){                                             // 전체: 공통 시작점. 10년 넘게 늦게 시작하는 계열은 뺀다
      const firsts=lines.map(l=>l.rows[0][0]),early=Math.min(...firsts);
      lines=lines.filter(l=>l.rows[0][0]<=early+3650*OBS_DAY);
      const common=Math.max(...lines.map(l=>l.rows[0][0]));
      lines.forEach(l=>{l.rows=l.rows.filter(r=>r[0]>=common)});
    }
    lines.forEach(l=>{const b=l.rows[0][1];l.pts=l.rows.map(([t,v])=>[t,bp?(v-b)*100:(b?v/b*100:null)]).filter(r=>Number.isFinite(r[1]))});
    lines=lines.filter(l=>l.pts.length>2);if(!lines.length)continue;
    const hi=lines.reduce((a,l)=>(Math.abs(l.st?.z||0)>Math.abs(a.st?.z||0)?l:a),lines[0]);
    const card=rateEl('section','obs-line-card');card.append(rateEl('h4',null,s.label+(bp?' · 시작 대비 bp':' · 시작 = 100')));
    const W=340,H=150,l0=34,r0=W-8,t0=8,b0=H-20;
    const t1=Math.min(...lines.map(l=>l.pts[0][0])),t2=Math.max(...lines.map(l=>l.pts.at(-1)[0]));
    const vals=lines.flatMap(l=>l.pts.map(p=>p[1]));let lo=Math.min(...vals),hiV=Math.max(...vals);
    const log=!bp&&lo>0&&hiV/lo>20;const f=v=>log?Math.log(v):v;let fl=f(lo),fh=f(hiV);const pad=(fh-fl)*0.06||1;fl-=pad;fh+=pad;
    const X=t=>l0+(t2>t1?(t-t1)/(t2-t1):0.5)*(r0-l0),Y=v=>t0+(fh-f(v))/(fh-fl)*(b0-t0);
    const svg=obsSvg(W,H,`${s.label} 기준선 그림`);
    obsMk(svg,'rect',{x:X(Math.max(t1,t2-h*OBS_DAY)),y:t0,width:Math.max(2,r0-X(Math.max(t1,t2-h*OBS_DAY))),height:b0-t0,fill:'#fff4d6'});
    const base=bp?0:100;if(Y(base)>=t0&&Y(base)<=b0)obsMk(svg,'line',{x1:l0,x2:r0,y1:Y(base),y2:Y(base),stroke:'#98a2b3','stroke-dasharray':'3 3'});
    [lo,hiV].forEach(v=>obsMk(svg,'text',{x:l0-4,y:Y(v)+4,class:'obs-ax',  'text-anchor':'end'},bp?Math.round(v):Math.round(v)));
    const y1=new Date(t1).getUTCFullYear(),y2=new Date(t2).getUTCFullYear(),stepY=Math.max(1,Math.ceil((y2-y1+1)/4));
    for(let yy=y1+1;yy<=y2;yy+=stepY){const tx=Date.UTC(yy,0,1);if(tx>t1&&tx<t2)obsMk(svg,'text',{x:X(tx),y:H-6,class:'obs-ax'},String(yy))}
    for(const l of lines.filter(x=>x!==hi)){obsMk(svg,'path',{d:l.pts.map((p,i)=>(i?'L':'M')+X(p[0]).toFixed(1)+','+Y(p[1]).toFixed(1)).join(''),fill:'none',stroke:'#c3c9d2','stroke-width':1.2})
      .appendChild(document.createElementNS(OBS_NS,'title')).textContent=l.meta.name}
    const col=(hi.st?.z||0)>=0?'#d03b3b':'#2563c9';
    obsMk(svg,'path',{d:hi.pts.map((p,i)=>(i?'L':'M')+X(p[0]).toFixed(1)+','+Y(p[1]).toFixed(1)).join(''),fill:'none',stroke:col,'stroke-width':2,'stroke-linejoin':'round'});
    const end=hi.pts.at(-1);obsMk(svg,'circle',{cx:X(end[0]),cy:Y(end[1]),r:3.5,fill:col,stroke:'#fff','stroke-width':1.5});
    card.append(svg);
    const whole=bp?`${end[1]>=0?'+':''}${Math.round(end[1])}bp`:pct(end[1]-100);
    card.append(rateEl('p','obs-line-label',`${hi.meta.name} · 구간 ${whole}`+(hi.st?` / ${label} ${obsFmt(hi.meta,hi.st.chg)} (${obsZ(hi.st.z)})`:'')));
    card.addEventListener('click',()=>obsOpen({kind:hi.key.split(':')[0],id:hi.key.split(':')[1]}));
    grid.append(card);
  }
  if(!grid.childElementCount)grid.append(rateEl('p','obs-note','이 기간에 그릴 자료가 아직 없습니다.'));
  wrap.append(grid);
}
// 미리 계산한 관측 보고(data/obs/report.json, 하루 한 번 build_site.py 가 만듦). 이틀 넘게 묵었거나 없으면 화면에서 계산
function obsPreUse(d){
  const O=state.obs;if(!d?.stat||obsToday()-Date.parse(d.today+'T00:00:00Z')>2*OBS_DAY)return false;
  O.preRaw=d;O.preS=new Map();
  for(const [key,L] of Object.entries(d.lines||{})){let t=L.d0;const days=[t,...L.dd.map(x=>t+=x)],ts=days.map(x=>x*OBS_DAY);
    O.preS.set(key,{ts,vs:L.v,dates:ts.map(x=>new Date(x).toISOString().slice(0,10))})}
  return obsPreApply(new Set());
}
function obsPreApply(have){                                   // 요약 파일이 늦게 오면 그릴 때마다 아직 못 쓴 항목을 채움
  const O=state.obs,d=O.preRaw;if(!d)return have;
  for(const [key,byH] of Object.entries(d.stat)){if(have.has(key)||O.series.has(key))continue;
    const [kind,id]=key.split(':'),meta=obsMeta(kind,id);if(!meta)continue;
    for(const [h,a] of Object.entries(byH))O.stat.set(key+'|'+h,a?{key,kind,id,meta,chg:a[0],z:a[1],sd:a[2],date:a[3],value:a[4]}:null);
    have.add(key)}
  return have;
}
function renderObservatory(){
  const box=id('home-changes');if(!box)return;box.hidden=false;
  const O=state.obs,h=O.h,keys=obsKeys(h);
  if(O.pre===undefined){O.pre=null;requestJSON('./data/obs/report.json').then(d=>{O.pre=obsPreUse(d)}).catch(()=>{O.pre=false}).finally(()=>{if(state.cat===HOME_CAT)renderObservatory()});return}
  if(O.pre===null)return;
  if(O.pre)obsPreApply(O.pre);
  const missing=keys.filter(k=>!O.series.has(k)&&!(O.pre&&O.pre.has(k)));
  if(missing.length&&!O.busy){O.busy=true;obsLoad(keys).finally(()=>{O.busy=false;if(state.cat===HOME_CAT)renderObservatory()})}
  if(O.sectors===undefined){O.sectors=null;requestJSON('./data/dart/sectors.json').then(d=>{O.sectors=d||false}).catch(()=>{O.sectors=false}).finally(()=>{if(state.cat===HOME_CAT)renderObservatory()})}
  if(h===1&&O.stocks===undefined){O.stocks=null;requestJSON('./data/fsc/stock_latest.json').then(d=>{O.stocks=d||false}).catch(()=>{O.stocks=false}).finally(()=>{if(state.cat===HOME_CAT)renderObservatory()})}
  box.replaceChildren();
  const head=rateEl('div','obs-head');
  head.append(rateBtns(OBS_H.map(([v,l])=>[v,l]),h,v=>{O.h=Number(v);O.focus=null;renderObservatory()}));
  if(O.spoke){const sp=OBS_SPOKES.find(s=>s.key===O.spoke)?.label||(O.spoke==='stocks'?'종목':'ETF');
    const clear=rateEl('button','obs-chip',sp+' 보기 해제 ×');clear.type='button';clear.addEventListener('click',()=>{O.spoke=null;renderObservatory()});head.append(clear)}
  if(missing.length)head.append(rateEl('span','obs-loading',`자료 불러오는 중 ${keys.length-missing.length}/${keys.length}`));
  box.append(head);
  const top=rateEl('div','obs-top'),left=rateEl('div','obs-compass'),right=rateEl('div','obs-swarm');
  right.append(rateEl('h3',null,'충격 스웜 · 평소보다 얼마나 크게 움직였나'));
  top.append(left,right);box.append(top);
  obsCompass(left);obsSwarm(right,h);
  const lines=rateEl('div','obs-lines-wrap');
  lines.append(rateEl('h3',null,'기준선 · '+(h<=7?'최근 3년 일간':h<365?'최근 10년 월간':'전체 기간')+' · 노란 띠 = '+OBS_H.find(x=>x[0]===h)[1]));
  box.append(lines);obsLines(lines,h);
  box.append(rateEl('p','obs-note','σ: 이번 변화를 그 지표의 지난 10년 같은 길이 변화의 평균 크기로 나눈 값(±1σ 안이면 평소 범위). 종목·ETF는 같은 날 무리 안에서의 위치입니다. 기준선은 구간 시작을 100(금리는 0bp)으로 맞추고, 가장 크게 움직인 선만 색을 넣었습니다. 늦게 나오거나 끊긴 자료는 계산에서 뺍니다. 국내 지표만 봅니다.'));
}

// ===== 유가·재정 (D-관측소-261202-2) =====
// 게시 CSV(오피넷 data/opinet, 열린재정 data/fiscal)를 읽어 그린다.
const OIL_CAT='price:oil',FISCAL_CAT='kr:fiscal';
async function requestCSV(path){
  const url=path.startsWith('./data/')?DATA_BASE+path.slice(7):path;
  const res=await fetch(url+'?v='+Date.now(),{cache:'no-store'});
  if(!res.ok)throw new Error(`HTTP ${res.status}`);
  const text=(await res.text()).replace(/^﻿/,'');
  const rows=[];let row=[],f='',q=false;
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"')q=true;else if(c===','){row.push(f);f=''}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(f);if(row.some(x=>x!==''))rows.push(row);row=[];f=''}
    else f+=c}
  if(f||row.length){row.push(f);rows.push(row)}
  const head=rows.shift()||[];
  return rows.map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]])));
}
const numOf=v=>{const n=Number(String(v??'').replace(/,/g,''));return Number.isFinite(n)?n:null};
const ymd=s=>String(s).replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3');
const mdText=s=>String(s).slice(5,10).replace('-','.');

// ---------- 유가 ----------
const OIL_PRODS=[['B027','보통휘발유'],['D047','경유'],['B034','고급휘발유'],['C004','실내등유'],['K015','자동차용 부탄']];
const OIL_BRANDS={SKE:'SK에너지',GSC:'GS칼텍스',HDO:'HD현대오일뱅크',SOL:'S-OIL',RTO:'알뜰(자영)',RTX:'알뜰(고속도로)',NHO:'알뜰(농협)',ETC:'자가상표',E1G:'E1',SKG:'SK가스'};
// 시도 타일: [이름, 열, 줄] — 대략 제자리 (오피넷 지역 코드, 20 = 전남광주통합특별시로 봄)
const OIL_AREAS={'15':['인천',0,0],'01':['서울',1,0],'03':['강원',2,0],'05':['충남',0,1],'02':['경기',1,1],'04':['충북',2,1],'08':['경북',3,1],
  '19':['세종',0,2],'17':['대전',1,2],'14':['대구',3,2],'06':['전북',0,3],'09':['경남',2,3],'18':['울산',3,3],'20':['전남광주',0,4],'11':['제주',1,4],'10':['부산',3,4]};
state.oil={prod:'B027',area:null,data:null,loading:null};
async function oilLoad(){
  const O=state.oil;if(O.data)return O.data;
  O.loading??=Promise.all(['nat','area','brand'].map(k=>requestCSV(`./data/opinet/${k}_daily.csv`).catch(()=>null))).then(([nat,area,brand])=>{
    const put=(map,keys,row)=>{let m=map;for(const k of keys.slice(0,-1)){if(!m.has(k))m.set(k,new Map());m=m.get(k)}const last=keys.at(-1);if(!m.has(last))m.set(last,[]);m.get(last).push(row)};
    const D={nat:new Map(),area:new Map(),brand:new Map()};
    for(const r of nat||[]){const v=numOf(r['가격']);if(v)put(D.nat,[r['제품']],[ymd(r['날짜']),v])}
    for(const r of area||[]){const v=numOf(r['가격']);if(v)put(D.area,[r['제품'],r['지역']],[ymd(r['날짜']),v])}
    for(const r of brand||[]){const v=numOf(r['가격']);if(v)put(D.brand,[r['제품'],r['상표']],[ymd(r['날짜']),v])}
    const sort=m=>{for(const v of m.values()){if(v instanceof Map)sort(v);else v.sort((a,b)=>a[0]<b[0]?-1:1)}};sort(D.nat);sort(D.area);sort(D.brand);
    O.data=D.nat.size?D:null;return O.data;
  });
  return O.loading;
}
const oilAt=(rows,date)=>{let v=null;for(const [d,x] of rows||[]){if(d<=date)v=x;else break}return v};
const oilBack=(rows,days)=>{if(!rows?.length)return null;const t=obsT(rows.at(-1)[0])-days*OBS_DAY;let v=null;for(const [d,x] of rows){if(obsT(d)<=t)v=x;else break}return v};
const won=v=>Math.round(v).toLocaleString('ko-KR');
const signWon=v=>{const r=Math.round(v);return (r>0?'+':r<0?'−':'±')+Math.abs(r).toLocaleString('ko-KR')+'원'};
async function renderOil(){
  const box=id('oil-section'),O=state.oil;
  if(!O.data){box.replaceChildren(rateEl('p','rmap-note','유가 자료를 불러오는 중…'));await oilLoad();if(state.cat!==OIL_CAT)return}
  const D=O.data;box.replaceChildren();
  if(!D){box.append(rateEl('p','rmap-note','유가 자료를 불러오지 못했습니다.'));return}
  const head=rateEl('div','oil-head');
  head.append(rateBtns(OIL_PRODS,O.prod,v=>{O.prod=v;renderOil()}));
  if(O.area){const c=rateEl('button','obs-chip',(OIL_AREAS[O.area]?.[0]||O.area)+' 선 지우기 ×');c.type='button';c.addEventListener('click',()=>{O.area=null;renderOil()});head.append(c)}
  box.append(head);
  const nat=D.nat.get(O.prod)||[],last=nat.at(-1);
  if(!last){box.append(rateEl('p','rmap-note','이 제품의 자료가 없습니다.'));return}
  const lv=last[1],ch=d=>{const p=oilBack(nat,d);return p?[lv-p,(lv/p-1)*100]:null};
  const vals=nat.map(r=>r[1]),lo=Math.min(...vals),hi=Math.max(...vals);
  const parts=[`${mdText(last[0])} 전국 평균 ${won(lv)}원/L`];
  for(const [d,l] of [[1,'전일'],[7,'1주'],[30,'1개월']]){const c=ch(d);if(c)parts.push(`${l} ${signWon(c[0])} (${pct(c[1])})`)}
  parts.push(`${nat.length}일 중 최저 ${won(lo)} · 최고 ${won(hi)}`);
  box.append(rateEl('p','oil-summary',parts.join(' · ')));
  const grid=rateEl('div','oil-grid'),left=rateEl('div','oil-left'),right=rateEl('div','oil-right');
  grid.append(left,right);box.append(grid);
  left.append(rateEl('h3','rate-h','전국 평균과 상표별 범위'));oilRibbon(left,D,O.prod);
  right.append(rateEl('h3','rate-h','시도별 · 전국 평균과의 차이'));oilTiles(right,D,O.prod,lv,last[0]);
  const slope=rateEl('div','oil-slope');slope.append(rateEl('h3','rate-h','상표별 · 30일 전 → 오늘'));box.append(slope);oilSlope(slope,D,O.prod);
  box.append(rateEl('p','rmap-note','자료: 한국석유공사 오피넷(주유소 일별 평균 판매가, 원/L). 띠는 그날 상표별 평균 가격의 최저~최고입니다. 시도 칸 색은 전국 평균보다 비싸면 빨강, 싸면 파랑(±60원에서 가장 진함). 칸을 누르면 위 그림에 그 시도 선이 겹칩니다. 시도별 값은 2026-06-24부터입니다(오피넷 날짜별 조회가 그 앞을 주지 않음). 2026-06-24~30 한 주는 인천·대전·울산·세종·전남광주 값이 없어 11개 시도만 보입니다. 지역 코드 20은 오피넷 이름표 그대로 전남광주입니다.'));
}
function oilRibbon(wrap,D,prod){
  const nat=D.nat.get(prod)||[],brands=D.brand.get(prod)||new Map(),area=state.oil.area?D.area.get(prod)?.get(state.oil.area):null;
  const bnd=nat.map(([d])=>{const v=[...brands.values()].map(rows=>{const r=rows.find(x=>x[0]===d);return r?r[1]:null}).filter(x=>x!=null);return v.length?[Math.min(...v),Math.max(...v)]:null});
  const W=Math.max(320,Math.min(1400,wrap.clientWidth||640)),H=250,l=6,r=W-12,t=10,b=H-24;
  const all=[...nat.map(x=>x[1]),...bnd.flat().filter(x=>x!=null),...(area||[]).map(x=>x[1])];
  let lo=Math.min(...all),hi=Math.max(...all);const pad=(hi-lo)*0.08||10;lo-=pad;hi+=pad;
  const X=i=>l+(nat.length>1?i/(nat.length-1):0.5)*(r-l),Y=v=>t+(hi-v)/(hi-lo)*(b-t);
  const svg=obsSvg(W,H,'전국 평균 가격과 상표별 최저~최고 범위');
  for(let k=0;k<=4;k++){const v=lo+(hi-lo)*k/4;obsMk(svg,'line',{x1:l,x2:r,y1:Y(v),y2:Y(v),stroke:'#eef0f3'});obsMk(svg,'text',{x:l+2,y:Y(v)-4,class:'obs-ax obs-ax-in','text-anchor':'start'},won(v))}
  nat.forEach(([d],i)=>{if(d.endsWith('-01')||i===0||i===nat.length-1)obsMk(svg,'text',{x:X(i),y:H-6,class:'obs-ax'},mdText(d))});
  const up=[],dn=[];bnd.forEach((v,i)=>{if(v){up.push(X(i).toFixed(1)+','+Y(v[1]).toFixed(1));dn.unshift(X(i).toFixed(1)+','+Y(v[0]).toFixed(1))}});
  if(up.length)obsMk(svg,'polygon',{points:[...up,...dn].join(' '),fill:'#dbe7f6',stroke:'none'});
  const line=(rows,col,w)=>obsMk(svg,'path',{d:rows.map(([d,v])=>{const i=nat.findIndex(x=>x[0]===d);return i<0?'':(X(i).toFixed(1)+','+Y(v).toFixed(1))}).filter(Boolean).map((p,i)=>(i?'L':'M')+p).join(''),fill:'none',stroke:col,'stroke-width':w,'stroke-linejoin':'round'});
  line(nat,'#0f2742',2.2);
  if(area?.length){line(area,'#e8590c',1.8);const e=area.at(-1),i=nat.findIndex(x=>x[0]===e[0]);if(i>=0)obsMk(svg,'text',{x:X(i)-4,y:Y(e[1])-6,class:'oil-lab','text-anchor':'end',fill:'#e8590c'},`${OIL_AREAS[state.oil.area]?.[0]||''} ${won(e[1])}`)}
  const e=nat.at(-1);obsMk(svg,'circle',{cx:X(nat.length-1),cy:Y(e[1]),r:3.5,fill:'#0f2742'});
  obsMk(svg,'text',{x:X(nat.length-1)-4,y:Y(e[1])+14,class:'oil-lab','text-anchor':'end'},`전국 ${won(e[1])}`);
  const step=(r-l)/Math.max(1,nat.length-1);
  nat.forEach(([d,v],i)=>{const g=obsMk(svg,'rect',{x:X(i)-step/2,y:t,width:step,height:b-t,fill:'transparent'});
    obsMk(g,'title',{},`${mdText(d)} 전국 ${won(v)}원`+(bnd[i]?` · 상표 ${won(bnd[i][0])}~${won(bnd[i][1])}`:'')+(area&&Number.isFinite(oilAt(area,d))?` · ${OIL_AREAS[state.oil.area]?.[0]} ${won(oilAt(area,d))}`:''))});
  wrap.append(svg);
}
function oilTiles(wrap,D,prod,natLast,lastDate){
  const areas=D.area.get(prod)||new Map(),grid=rateEl('div','oil-tiles');
  for(const [code,[name,col,row]] of Object.entries(OIL_AREAS)){
    const rows=areas.get(code);const v=rows?.length?rows.at(-1)[1]:null,diff=v!=null?v-natLast:null;
    const tile=rateEl('button','oil-tile'+(state.oil.area===code?' on':''));tile.type='button';
    tile.style.gridColumn=String(col+1);tile.style.gridRow=String(row+1);
    tile.style.background=diff==null?'#f2f4f7':obsMix('#f2f4f7',diff>=0?'#d03b3b':'#2563c9',Math.min(0.85,Math.abs(diff)/60));
    tile.style.color=diff!=null&&Math.abs(diff)>40?'#fff':'#101828';
    tile.append(rateEl('strong',null,name),rateEl('span','oil-tile-v',v!=null?won(v):'—'),rateEl('span','oil-tile-d',diff!=null?signWon(diff):''));
    if(rows?.length>2){const s=obsSvg(80,20,name+' 추이'),vs=rows.map(r=>r[1]),a=Math.min(...vs),z=Math.max(...vs)||1;
      obsMk(s,'path',{d:rows.map((r,i)=>(i?'L':'M')+(i/(rows.length-1)*78+1).toFixed(1)+','+(18-(z>a?(r[1]-a)/(z-a):0.5)*16).toFixed(1)).join(''),fill:'none',stroke:'currentColor','stroke-width':1.2,opacity:0.8});
      s.setAttribute('class','oil-spark');tile.append(s)}
    tile.title=`${name} ${v!=null?won(v)+'원':'자료 없음'} (${mdText(lastDate)}) · 전국 대비 ${diff!=null?signWon(diff):'—'}`;
    tile.addEventListener('click',()=>{state.oil.area=state.oil.area===code?null:code;renderOil()});
    grid.append(tile);
  }
  wrap.append(grid);
}
function oilSlope(wrap,D,prod){
  const brands=D.brand.get(prod)||new Map(),pts=[];
  for(const [code,rows] of brands){const now=rows.at(-1),then=oilBack(rows,30);if(now&&then)pts.push({code,name:OIL_BRANDS[code]||code,a:then,b:now[1]})}
  if(!pts.length){wrap.append(rateEl('p','rmap-note','상표별 30일 비교 자료가 없습니다.'));return}
  const W=Math.max(320,Math.min(1400,wrap.clientWidth||640)),H=Math.max(160,pts.length*22+30),x1=W*0.3,x2=W*0.7,t=16,b=H-12;
  const vs=pts.flatMap(p=>[p.a,p.b]);let lo=Math.min(...vs),hi=Math.max(...vs);const pad=(hi-lo)*0.05||5;lo-=pad;hi+=pad;
  const Y=v=>t+(hi-v)/(hi-lo)*(b-t);
  const spread=(list,key)=>{const s=list.map(p=>({p,y:Y(p[key])})).sort((a,b)=>a.y-b.y);for(let i=1;i<s.length;i++)if(s[i].y-s[i-1].y<13)s[i].y=s[i-1].y+13;return new Map(s.map(o=>[o.p,o.y]))};
  const ya=spread(pts,'a'),yb=spread(pts,'b');
  const svg=obsSvg(W,H,'상표별 30일 전과 오늘 가격');
  obsMk(svg,'text',{x:x1,y:10,class:'obs-ax'},'30일 전');obsMk(svg,'text',{x:x2,y:10,class:'obs-ax'},'오늘');
  for(const p of pts){const col=p.b>=p.a?'#d03b3b':'#2563c9';
    obsMk(svg,'line',{x1,y1:Y(p.a),x2,y2:Y(p.b),stroke:col,'stroke-width':1.8,opacity:0.85});
    obsMk(svg,'circle',{cx:x1,cy:Y(p.a),r:3,fill:col});obsMk(svg,'circle',{cx:x2,cy:Y(p.b),r:3,fill:col});
    obsMk(svg,'text',{x:x1-6,y:ya.get(p)+4,class:'oil-lab','text-anchor':'end'},`${p.name} ${won(p.a)}`);
    obsMk(svg,'text',{x:x2+6,y:yb.get(p)+4,class:'oil-lab','text-anchor':'start'},`${won(p.b)} (${signWon(p.b-p.a)})`)}
  wrap.append(svg);
}

// ---------- 재정 ----------
state.fiscal={year:null,office:null,data:null,loading:null,settle:null,renamed:0};
// 같은 소관 코드에서 이름만 바뀐 곳(fiscal/offices.csv)은 마지막 이름 하나로 모아 선을 잇는다.
function fiscalCanon(rows){
  const by=new Map(),cnt=new Map();
  for(const r of rows||[]){if(!r.OFFC_CD||!r.OFFC_NM)continue;(by.get(r.OFFC_CD)||by.set(r.OFFC_CD,[]).get(r.OFFC_CD)).push(r);cnt.set(r.OFFC_NM,(cnt.get(r.OFFC_NM)||0)+1)}
  const map=new Map();
  for(const l of by.values()){if(l.length<2)continue;
    const last=l.reduce((a,b)=>Number(b['마지막해'])>Number(a['마지막해'])?b:a);
    for(const r of l)if(r!==last&&cnt.get(r.OFFC_NM)===1)map.set(r.OFFC_NM,last.OFFC_NM)}
  return {canon:n=>map.get(n)||n,size:new Set(map.values()).size};
}
const FISCAL_KINDS=[['일반회계','#0f2742'],['특별회계','#5b7ba3'],['기금','#e0a43a']];
// 결산(fiscal/summary_settle_type.csv, 원 단위) → 연도별 회계 3묶음 합계와 소관별 일반·특별회계 지출(천원으로 맞춤)
function fiscalSettle(rows,canon){
  const S=new Map(),K=v=>(numOf(v)||0)/1000;
  for(const r of rows||[]){
    const y=Number(r.FSCL_YY);if(!y)continue;
    const kind=r['회계종류']==='일반회계'?'일반회계':r['회계종류']==='기금'?'기금':'특별회계';
    if(!S.has(y))S.set(y,{kinds:new Map(FISCAL_KINDS.map(([k])=>[k,{cur:0,ep:0,fin:0,dis:0,fwd:0}])),off:new Map()});
    const Y=S.get(y),k=Y.kinds.get(kind),fin=kind==='기금'?K(r['EP_예치금및유가증권매입'])+K(r['EP_예탁금']):0;
    k.cur+=K(r.ANEXP_BDG_CAMT);k.ep+=K(r.EP_AMT)-fin;k.fin+=fin;k.dis+=K(r.DUSEAMT);k.fwd+=K(r.NEXT_YY_BFWAMT);
    if(kind!=='기금'&&r.OFFC_NM){const o=canon(r.OFFC_NM);Y.off.set(o,(Y.off.get(o)||0)+K(r.EP_AMT))}
  }
  return S;
}
async function fiscalLoad(){
  const F=state.fiscal;if(F.data)return F.data;
  const opt=p=>requestCSV(p).catch(()=>null);
  F.loading??=Promise.all([opt('./data/fiscal/summary_add.csv'),opt('./data/fiscal/summary_settle_type.csv'),opt('./data/fiscal/offices.csv')]).then(([rows,settle,offices])=>{
    if(!rows?.length)return null;
    const {canon,size}=fiscalCanon(offices);F.renamed=size;
    F.settle=settle?.length?fiscalSettle(settle,canon):null;
    const years=new Map();                                  // 연도 → {dg: Map(차수 → Map(소관 → 금액)), max}
    for(const r of rows){
      const y=Number(r.FSCL_YY),dg=Number(r.SBUDG_DGR)||0,o=r.OFFC_NM&&canon(r.OFFC_NM);if(!y||!o)continue;
      const v=dg===0?numOf(r.Y_YY_DFN_KCUR_AMT):numOf(r.Y_YY_MEDI_KCUR_AMT);
      if(!years.has(y))years.set(y,{dg:new Map(),max:0});
      const Y=years.get(y);Y.max=Math.max(Y.max,dg);
      if(!Y.dg.has(dg))Y.dg.set(dg,new Map());
      const m=Y.dg.get(dg);m.set(o,(m.get(o)||0)+(v||0));
    }
    const out=[...years.entries()].sort((a,b)=>a[0]-b[0]).map(([y,Y])=>{
      const steps=[...Y.dg.keys()].sort((a,b)=>a-b).map(d=>[d,[...Y.dg.get(d).values()].reduce((a,b)=>a+b,0)]);
      return {year:y,max:Y.max,base:Y.dg.get(0)||new Map(),final:Y.dg.get(Y.max)||Y.dg.get(0)||new Map(),steps};
    });
    F.data=out;return out;
  });
  return F.loading;
}
const jo=v=>(v/1e9).toLocaleString('ko-KR',{maximumFractionDigits:1})+'조';   // 천원 → 조원
async function renderFiscal(){
  const box=id('fiscal-section'),F=state.fiscal;
  if(!F.data){box.replaceChildren(rateEl('p','rmap-note','재정 자료를 불러오는 중…'));await fiscalLoad();if(state.cat!==FISCAL_CAT)return}
  const D=F.data;box.replaceChildren();
  if(!D?.length){box.append(rateEl('p','rmap-note','재정 자료를 불러오지 못했습니다.'));return}
  const years=D.map(d=>d.year);if(!years.includes(F.year))F.year=years.at(-1);
  const cur=D.find(d=>d.year===F.year),prev=D.find(d=>d.year===F.year-1);
  const sum=m=>[...m.values()].reduce((a,b)=>a+b,0);
  const baseT=sum(cur.base),finalT=sum(cur.final),prevT=prev?sum(prev.final):null;
  const head=rateEl('div','oil-head');
  const sel=ageOptions('연도',years.slice().reverse().map(y=>[String(y),y+'년']),String(F.year),v=>{F.year=Number(v);renderFiscal()});
  head.append(sel);
  if(F.office){const c=rateEl('button','obs-chip',F.office+' 선 · 해제 ×');c.type='button';c.addEventListener('click',()=>{F.office=null;renderFiscal()});head.append(c)}
  box.append(head);
  box.append(rateEl('p','oil-summary',`${F.year}년 본예산 ${jo(baseT)}`+(cur.max?` → 추경 ${cur.max}회 뒤 ${jo(finalT)} (${finalT-baseT>=0?'+':''}${jo(finalT-baseT)})`:' · 추경 없음')
    +(prevT?` · 전년 최종 대비 ${pct((finalT/prevT-1)*100)}`:'')));
  const grid=rateEl('div','oil-grid'),left=rateEl('div','oil-left'),right=rateEl('div','oil-right');grid.append(left,right);box.append(grid);
  left.append(rateEl('h3','rate-h',`소관별 ${F.year}년 최종 예산 · 색 = 전년 대비`));
  const tree=rateEl('div','rmap-tree fiscal-tree');left.append(tree);const legend=rateEl('div','rmap-legend');left.append(legend);
  const items=[...cur.final.entries()].filter(([,v])=>v>0).map(([o,v])=>{const p=prev?.final.get(o);return {key:o,label:o,n:v,v,yoy:p?(v/p-1)*100:null,base:cur.base.get(o)||0}}).sort((a,b)=>b.v-a.v);
  if(!F.office)F.office=items[0]?.key||null;
  tmCells(tree,tmLimit(items,80),{stOf:t=>t,tone:t=>ageTone(t?.yoy),isOn:t=>t.key===F.office,unit:'',noSmallList:true,
    layouts:t=>{const nm={cls:'nm',text:t.label},big={cls:'big',text:jo(t.n)},ch={cls:'ch',text:t.yoy==null?'전년 없음':pct(t.yoy)};
      return [[nm,big,ch],[nm,big],[{cls:'mix',text:`${t.label} ${jo(t.n)}`}],[nm]]},
    tipLines:t=>[t.label,`최종 ${jo(t.n)} (본예산 ${jo(t.base)})`,`전년 대비 ${t.yoy==null?'같은 이름 없음':pct(t.yoy)}`,`전체의 ${(t.n/finalT*100).toFixed(1)}%`],
    go:t=>{F.office=t.key;renderFiscal()}});
  tmLegend(legend,AGE_TONES,`칸 크기: 그해 최종 예산(추경 반영) · 색: 같은 소관의 전년 최종 대비(이름만 바뀐 소관은 이어 봄). 새로 생기거나 코드가 바뀐 소관은 "비교 자료 없음". 칸을 누르면 오른쪽 아래 선이 그 소관으로 바뀝니다(휴대전화는 두 번).`);
  right.append(rateEl('h3','rate-h','해마다 본예산 + 추경 차수'));fiscalSteps(right,D,F);
  const line=rateEl('div','fiscal-line');line.append(rateEl('h3','rate-h',`${F.office||''} · 해마다 본예산 · 최종 예산 · 결산 지출`));right.append(line);fiscalOffice(line,D,F.office);
  if(F.settle?.size)fiscalSettleView(box,F);
  box.append(rateEl('p','rmap-note',`자료: 기획재정부 열린재정(세출 예산 추경 차수별, 결산). 예산은 일반·특별회계 합계, 금액은 조원. 같은 코드에서 이름만 바뀐 소관 ${F.renamed||0}곳(예: 환경부 → 기후에너지환경부)은 지금 이름으로 이어 그립니다. 코드가 바뀐 개편(예: 건설교통부 → 국토해양부)은 선이 끊깁니다. 결산의 기금 지출은 여유자금 운용(예치금·유가증권 매입)과 예탁금을 뺀 값입니다. 회계·기금 사이 전출금은 빼지 않아 합계에 겹치는 부분이 있습니다.`));
}
function fiscalSteps(wrap,D,F){
  const W=Math.max(320,Math.min(1400,wrap.clientWidth||640)),H=220,l=6,r=W-8,t=14,b=H-22;
  const max=Math.max(...D.flatMap(d=>d.steps.map(s=>s[1])));
  const bw=(r-l)/D.length,Y=v=>b-(v/max)*(b-t);
  const svg=obsSvg(W,H,'해마다 본예산과 추경 차수별 증액');
  for(let k=0;k<=4;k++){const v=max*k/4;obsMk(svg,'line',{x1:l,x2:r,y1:Y(v),y2:Y(v),stroke:'#eef0f3'});obsMk(svg,'text',{x:l+2,y:Y(v)-4,class:'obs-ax obs-ax-in','text-anchor':'start'},Math.round(v/1e9)+'조')}
  const shades=['#f5c76a','#eda100','#c98500','#9a6500','#6e4800'];
  D.forEach((d,i)=>{const x=l+i*bw+bw*0.15,w=bw*0.7,on=d.year===F.year;
    const g=obsMk(svg,'g',{class:'fiscal-bar',opacity:on?1:0.75});
    let prevV=0;d.steps.forEach(([dg,v],k)=>{const lo=k?prevV:0,hi=v;if(hi>lo)obsMk(g,'rect',{x,y:Y(hi),width:w,height:Math.max(0.5,Y(lo)-Y(hi)),fill:k?shades[Math.min(k-1,4)]:(on?'#0f2742':'#8ea3bd')});prevV=Math.max(prevV,v)});
    if(d.max)obsMk(g,'text',{x:x+w/2,y:Y(prevV)-3,class:'obs-ax'},d.max+'차');
    if(on)obsMk(g,'rect',{x:x-1.5,y:Y(prevV)-1.5,width:w+3,height:b-Y(prevV)+1.5,fill:'none',stroke:'#0f2742','stroke-width':1.5});
    if(i%Math.ceil(D.length/(W<520?5:10))===0||on)obsMk(svg,'text',{x:x+w/2,y:H-6,class:'obs-ax'+(on?' on':'')},String(d.year).slice(2)+'년');
    obsMk(g,'title',{},`${d.year}년 본예산 ${jo(d.steps[0][1])}`+d.steps.slice(1).map(([dg,v])=>` → ${dg}차 추경 ${jo(v)}`).join(''));
    g.addEventListener('click',()=>{F.year=d.year;renderFiscal()});
  });
  wrap.append(svg);
  const key=rateEl('div','obs-key');key.append(rateEl('span','fiscal-key-base','본예산'),rateEl('span','fiscal-key-add','추경 증액(차수마다 진해짐)'));wrap.append(key);
}
// 결산: 해마다 실제 지출을 회계 3묶음으로 쌓은 막대 + 고른 해 요약
function fiscalSettleView(box,F){
  const S=F.settle,ys=[...S.keys()].sort((a,b)=>a-b),lastY=ys.at(-1);
  const sec=rateEl('div','fiscal-settle');box.append(sec);
  sec.append(rateEl('h3','rate-h','결산 · 해마다 실제로 쓴 돈(회계 종류별)'));
  const cur=S.get(F.year);
  if(cur){const g=k=>cur.kinds.get(k),gs=['일반회계','특별회계'].map(g);
    const cT=gs.reduce((a,k)=>a+k.cur,0),eT=gs.reduce((a,k)=>a+k.ep,0),dis=gs.reduce((a,k)=>a+k.dis,0),fwd=gs.reduce((a,k)=>a+k.fwd,0);
    sec.append(rateEl('p','oil-summary',`${F.year}년 결산: 일반·특별회계 지출 ${jo(eT)} (예산현액 ${jo(cT)}의 ${(eT/cT*100).toFixed(1)}%, 불용 ${jo(dis)} · 다음 해 이월 ${jo(fwd)}) · 기금 지출 ${jo(g('기금').ep)} (여유자금 운용·예탁 ${jo(g('기금').fin)} 뺌)`))}
  else sec.append(rateEl('p','oil-summary',`${F.year}년 결산은 아직 없습니다. 결산 자료는 ${ys[0]}~${lastY}년입니다.`));
  const W=Math.max(320,Math.min(1400,sec.clientWidth||box.clientWidth||760)),H=220,l=6,r=W-8,t=14,b=H-22;
  const tot=y=>FISCAL_KINDS.reduce((a,[k])=>a+Math.max(0,S.get(y).kinds.get(k).ep),0);
  const max=Math.max(...ys.map(tot))*1.05,bw=(r-l)/ys.length,Y=v=>b-(v/max)*(b-t);
  const svg=obsSvg(W,H,'해마다 결산 지출, 회계 종류별');
  for(let k=0;k<=4;k++){const v=max*k/4;obsMk(svg,'line',{x1:l,x2:r,y1:Y(v),y2:Y(v),stroke:'#eef0f3'});obsMk(svg,'text',{x:l+2,y:Y(v)-4,class:'obs-ax obs-ax-in','text-anchor':'start'},Math.round(v/1e9)+'조')}
  ys.forEach((y,i)=>{const x=l+i*bw+bw*0.15,w=bw*0.7,on=y===F.year,g=obsMk(svg,'g',{class:'fiscal-bar',opacity:on?1:0.72});
    let acc=0;for(const [k,col] of FISCAL_KINDS){const v=Math.max(0,S.get(y).kinds.get(k).ep);if(v>0)obsMk(g,'rect',{x,y:Y(acc+v),width:w,height:Math.max(0.5,Y(acc)-Y(acc+v)),fill:col});acc+=v}
    if(on)obsMk(g,'rect',{x:x-1.5,y:Y(acc)-1.5,width:w+3,height:b-Y(acc)+1.5,fill:'none',stroke:'#0f2742','stroke-width':1.5});
    if(i%Math.ceil(ys.length/(W<520?5:10))===0||on)obsMk(svg,'text',{x:x+w/2,y:H-6,class:'obs-ax'+(on?' on':'')},String(y).slice(2)+'년');
    const K=S.get(y).kinds;obsMk(g,'title',{},`${y}년 결산 지출 ${jo(acc)}: `+FISCAL_KINDS.map(([k])=>`${k} ${jo(K.get(k).ep)}`).join(' · '));
    g.addEventListener('click',()=>{F.year=y;renderFiscal()})});
  sec.append(svg);
  const key=rateEl('div','obs-key');for(const [k,col] of FISCAL_KINDS){const s=rateEl('span','fiscal-key-kind',k==='기금'?'기금(여유자금 운용·예탁 뺌)':k==='특별회계'?'특별회계(기업·책임운영기관 포함)':k);s.style.setProperty('--c',col);key.append(s)}
  sec.append(key);
}
function fiscalOffice(wrap,D,office){
  if(!office)return;
  const SE=state.fiscal.settle;
  const pts=D.map(d=>({y:d.year,base:d.base.get(office)??null,fin:d.final.get(office)??null,set:SE?.get(d.year)?.off.get(office)??null}));
  const vals=pts.flatMap(p=>[p.base,p.fin,p.set]).filter(v=>v!=null);if(!vals.length){wrap.append(rateEl('p','rmap-note','이 소관의 자료가 없습니다.'));return}
  const W=Math.max(320,Math.min(1400,wrap.clientWidth||640)),H=170,l=6,r=W-8,t=10,b=H-22,max=Math.max(...vals)*1.08;
  // 12-15: 가로축은 이 소관 자료가 있는 해부터 끝까지(빈 앞 해로 그림이 밀리지 않게)
  const has=p=>p.base!=null||p.fin!=null||p.set!=null,i0=Math.max(0,pts.findIndex(has)),i1=Math.max(i0,pts.findLastIndex(has));
  const X=i=>l+(i1>i0?(i-i0)/(i1-i0):0.5)*(r-l),Y=v=>b-(v/max)*(b-t);
  const svg=obsSvg(W,H,office+' 해마다 예산');
  for(let k=0;k<=3;k++){const v=max*k/3;obsMk(svg,'line',{x1:l,x2:r,y1:Y(v),y2:Y(v),stroke:'#eef0f3'});obsMk(svg,'text',{x:l+2,y:Y(v)-4,class:'obs-ax obs-ax-in','text-anchor':'start'},(v/1e9).toFixed(v/1e9<10?1:0)+'조')}
  const path=key=>{let d='',on=false;pts.forEach((p,i)=>{if(p[key]==null){on=false;return}d+=(on?'L':'M')+X(i).toFixed(1)+','+Y(p[key]).toFixed(1);on=true});return d};
  obsMk(svg,'path',{d:path('base'),fill:'none',stroke:'#8ea3bd','stroke-width':1.6,'stroke-dasharray':'4 3'});
  obsMk(svg,'path',{d:path('fin'),fill:'none',stroke:'#0f2742','stroke-width':2});
  if(SE)obsMk(svg,'path',{d:path('set'),fill:'none',stroke:'#2f8f5b','stroke-width':1.8});
  pts.forEach((p,i)=>{if(p.set!=null)obsMk(svg,'circle',{cx:X(i),cy:Y(p.set),r:2.2,fill:'#2f8f5b'},null).appendChild(Object.assign(document.createElementNS(OBS_NS,'title'),{textContent:`${p.y}년 결산 지출 ${jo(p.set)}`+(p.fin?` (최종 예산의 ${(p.set/p.fin*100).toFixed(1)}%)`:'')}));
    if(p.fin!=null&&p.y===state.fiscal.year)obsMk(svg,'circle',{cx:X(i),cy:Y(p.fin),r:4,fill:'#0f2742'});
    if(i>=i0&&i<=i1&&(i-i0)%Math.ceil((i1-i0+1)/(W<520?5:10))===0)obsMk(svg,'text',{x:X(i),y:H-6,class:'obs-ax'},String(p.y).slice(2)+'년')});
  wrap.append(svg);
  const key=rateEl('div','obs-key');key.append(rateEl('span','fiscal-key-fin','최종(추경 반영)'),rateEl('span','fiscal-key-basel','본예산(점선)'));
  if(SE)key.append(rateEl('span','fiscal-key-set','결산 지출(일반·특별회계)'));
  const gaps=pts.filter(p=>p.fin==null).length;if(gaps)key.append(rateEl('span',null,`이 이름이 없는 해 ${gaps}개(이름 바뀜·신설)`));
  wrap.append(key);
}

// ===== 양국 관계 (GDELT 1.0 Events 월별, data/gdelt/*_relations.json, 12-04) =====
// 추세를 보는 자료: 나라끼리 수준을 견주지 않게 상대국 칩에는 1년 변화만 적는다.
const GDELT_CAT='intl:relations';
state.gdelt={focus:'KOR',partner:null,metric:'goldstein',data:{}};
const GDELT_METRICS=[['goldstein','골드스타인 평균 (협력 +, 갈등 −)',v=>v.toFixed(2)],['coop_share','협력 사건 비중',v=>(v*100).toFixed(1)+'%'],['per100k','사건 수 (GDELT 전체 10만 건당)',v=>v.toFixed(1)]];
function gdeltMA(a,k=12){return a.map((_,i)=>{let s=0,n=0;for(let j=Math.max(0,i-k+1);j<=i;j++)if(a[j]!=null){s+=a[j];n++}return n>=k/2?s/n:null})}
function gdeltBoth(s,i,key){const v=['out','in'].map(d=>s[d]?.[key]?.[i]).filter(x=>x!=null);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null}
async function renderGdelt(){
  const box=id('gdelt-section'),G=state.gdelt,file=G.focus==='KOR'?'kor':'prk';
  if(!G.data[file]){box.replaceChildren(rateEl('p','rmap-note','양국 관계 자료를 불러오는 중…'));G.data[file]=await rmapGet(`./data/gdelt/${file}_relations.json`);if(state.cat!==GDELT_CAT)return}
  const D=G.data[file];box.replaceChildren();
  if(!D?.months?.length){box.append(rateEl('p','rmap-note','양국 관계 자료를 불러오지 못했습니다.'));delete G.data[file];return}
  const P=(D.partners||[]).filter(p=>D.series?.[p.code]);if(!P.some(p=>p.code===G.partner))G.partner=P[0]?.code;
  const M=GDELT_METRICS.find(m=>m[0]===G.metric)||GDELT_METRICS[0],fmt=M[2],fn=D.focus_name,n=D.months.length;
  const head=rateEl('div','oil-head');
  head.append(ageOptions('기준국',[['KOR','한국'],['PRK','북한']],G.focus,v=>{G.focus=v;G.partner=null;renderGdelt()}),
    ageOptions('보는 값',GDELT_METRICS.map(m=>[m[0],m[1]]),M[0],v=>{G.metric=v;renderGdelt()}));
  box.append(head);
  const chips=rateEl('div','gdelt-chips');
  for(const p of P){const s=D.series[p.code],ma=gdeltMA(D.months.map((_,i)=>gdeltBoth(s,i,'goldstein'))),now=ma.at(-1),ago=ma.at(-13),d=now!=null&&ago!=null?now-ago:null;
    const b=rateEl('button','obs-chip'+(p.code===G.partner?' on':''),p.name);b.type='button';
    if(d!=null)b.append(rateEl('small',d>=0?'gd-up':'gd-dn',` ${d>=0?'▲':'▼'}${Math.abs(d).toFixed(2)}`));
    b.title=`${fn}↔${p.name} 양방향 골드스타인 12개월 평균 1년 변화 · 2015년 뒤 사건 ${Number(p.n_total||0).toLocaleString('ko-KR')}건`;
    b.addEventListener('click',()=>{G.partner=p.code;renderGdelt()});chips.append(b)}
  box.append(chips,rateEl('p','rmap-note','칩 순서는 사건이 많은 나라부터입니다. 옆 숫자는 양방향 골드스타인 12개월 평균이 1년 전보다 협력 쪽(▲)·갈등 쪽(▼)으로 얼마나 움직였는지입니다.'));
  const s=D.series[G.partner],pn=P.find(p=>p.code===G.partner)?.name||G.partner;
  const lines=[['out',`${fn} → ${pn}`,'#0f2742'],['in',`${pn} → ${fn}`,'#e0a43a']].map(([k,l,c])=>{const raw=(s?.[k]?.[M[0]]||[]).map(v=>v==null?null:Number(v));return {k,l,c,raw,ma:gdeltMA(raw)}});
  box.append(rateEl('p','oil-summary',lines.map(L=>{const a=L.ma.at(-1),y=L.ma.at(-13);return `${L.l} 12개월 평균 ${a==null?'없음':fmt(a)}`+(a!=null&&y!=null?` (1년 전 ${fmt(y)})`:'')}).join(' · ')+` · ${D.months.at(-1).replace('-','.')}까지`));
  const few=['out','in'].some(k=>{const e=(s?.[k]?.n_events||[]).slice(-12).filter(v=>v!=null).sort((a,b)=>a-b);return !e.length||e[Math.floor(e.length/2)]<30});
  if(few)box.append(rateEl('p','rmap-note gd-warn','이 나라와는 한 달 사건이 30건이 안 되는 때가 많아 달마다 값이 크게 흔들립니다. 굵은 12개월 평균 선으로 보세요.'));
  const W=Math.max(320,Math.min(1400,box.clientWidth||760)),H=260,l=6,r=W-10,t=12,b=H-24;
  const all=lines.flatMap(L=>L.raw).filter(v=>v!=null).sort((a,c)=>a-c),q=p=>all[Math.min(all.length-1,Math.max(0,Math.round(p*(all.length-1))))];
  let lo=all.length?q(0.02):0,hi=all.length?q(0.98):1;lo=Math.min(lo,0);if(M[0]==='goldstein')hi=Math.max(hi,0);
  const pad=(hi-lo)*0.08||1;if(M[0]==='goldstein'&&lo<0)lo-=pad;hi+=pad;
  const X=i=>l+(n>1?i/(n-1):0.5)*(r-l),Y=v=>b-(Math.max(lo,Math.min(hi,v))-lo)/(hi-lo)*(b-t);
  const svg=obsSvg(W,H,`${fn}와 ${pn}의 관계: ${M[1]}`);
  for(let k=0;k<=4;k++){const v=lo+(hi-lo)*k/4;obsMk(svg,'line',{x1:l,x2:r,y1:Y(v),y2:Y(v),stroke:'#eef0f3'});obsMk(svg,'text',{x:l+2,y:Y(v)-4,class:'obs-ax obs-ax-in','text-anchor':'start'},fmt(v))}
  if(M[0]==='goldstein'&&lo<0)obsMk(svg,'line',{x1:l,x2:r,y1:Y(0),y2:Y(0),stroke:'#9aa5b1','stroke-dasharray':'3 3'});
  for(const g of D.gaps||[]){const i0=D.months.indexOf(String(g.from).slice(0,7)),i1=D.months.indexOf(String(g.to).slice(0,7));if(i0<0)continue;
    const x0=X(i0)-3,x1=X(i1<0?i0:i1)+3,rc=obsMk(svg,'rect',{x:x0,y:t,width:x1-x0,height:b-t,fill:'#eceff3'});obsMk(rc,'title',{},`${g.from} ~ ${g.to}: ${g.note||'자료 없음'}`)}
  const path=a=>{let d='',on=false;a.forEach((v,i)=>{if(v==null){on=false;return}d+=(on?'L':'M')+X(i).toFixed(1)+','+Y(v).toFixed(1);on=true});return d};
  for(const L of lines){obsMk(svg,'path',{d:path(L.raw),fill:'none',stroke:L.c,'stroke-width':1,opacity:0.3});obsMk(svg,'path',{d:path(L.ma),fill:'none',stroke:L.c,'stroke-width':2.2})}
  const step=W<520?3:1;
  D.months.forEach((m,i)=>{if(m.endsWith('-01')&&Number(m.slice(0,4))%step===0)obsMk(svg,'text',{x:X(i),y:H-6,class:'obs-ax'},m.slice(2,4)+'년');
    const cw=(r-l)/Math.max(1,n-1),rc=obsMk(svg,'rect',{x:X(i)-cw/2,y:t,width:cw,height:b-t,fill:'transparent'});
    obsMk(rc,'title',{},m.replace('-','.')+'\n'+lines.map(L=>`${L.l}: ${L.raw[i]==null?'없음':fmt(L.raw[i])} · 12개월 평균 ${L.ma[i]==null?'없음':fmt(L.ma[i])} · 사건 ${s?.[L.k]?.n_events?.[i]??0}건`).join('\n'))});
  box.append(svg);
  const key=rateEl('div','obs-key');for(const L of lines){const e=rateEl('span','fiscal-key-kind',L.l+' (굵은 선 12개월 평균, 옅은 선 달마다)');e.style.setProperty('--c',L.c);key.append(e)}
  if(D.gaps?.length)key.append(rateEl('span',null,'회색 띠: 자료 없는 기간'));
  box.append(key);
  box.append(rateEl('p','rmap-note',`자료: The GDELT Project 1.0 Events(세계 언론 보도에서 기계로 뽑은 사건), 자료 부문 가공 ${D.updated||''}. 골드스타인 점수는 사건 종류마다 정해진 값(−10 갈등 ~ +10 협력)이고, 그달 사건의 평균입니다. 추세를 보는 자료라 나라끼리 수준을 견주지 않습니다. 누가 누구에게 한 일인지는 기계 판별이라 틀린 것이 섞여 있습니다. 12개월 평균은 자료가 있는 달이 6개 이상일 때만 그립니다.`));
}

// ===== 한 항목 화면 (D-관측소-261202-3): σ 띠 · 초점+맥락 그래프 · 위치 띠 =====
// 옛 겹친 그래프(장기·단기)와 상자는 화면에서 숨기고(.combo-v2), 이 묶음이 #item-view 에 그린다.
state.iv={key:null,from:null,to:null,raf:0};
const ivBaseCombo=renderCombo;                            // 옛 그리기 뒤에 새 화면을 그린다(옛 캔버스는 숨김)
renderCombo=function(){ivBaseCombo();try{renderItemView()}catch(e){console.error(e)}};
const IV_QUICK=[[30,'1개월'],[91,'3개월'],[365,'1년'],[1095,'3년'],[3650,'10년'],[0,'전체']];
function ivFmt(v){const kind=state.sel.kind;return (['fx','market','etf'].includes(kind)?prettyRate:prettyValue)(v)}
function ivDate(t,full){const d=new Date(t+9*3600000).toISOString();return full?d.slice(0,10).replace(/-/g,'.'):d.slice(2,7).replace('-','.')}
function ivSeries(item){                                  // 관측 보고 계산(obsStat)과 같은 자료를 쓰게 넣어 둔다
  const key=item.kind+':'+item.id,O=state.obs,raw=state.data?.daily;
  if(!O.series.get(key)&&Array.isArray(raw)&&raw.length){
    O.series.set(key,raw.filter(r=>Number.isFinite(r?.[1])).map(r=>[String(r[0]).slice(0,10),r[1]]));
    O.prep.delete(key);for(const [,h] of OBS_H)O.stat.delete(key+'|'+h);
  }
  return key;
}
function renderItemView(){
  const host=id('item-view');if(!host)return;
  const sec=id('combo-section');if(sec)sec.classList.add('combo-v2');
  const item=currentItem(),rows=allRows('daily');
  host.replaceChildren();
  if(!item||!rows.length){host.append(rateEl('p','rmap-note',state.data?'그래프 자료가 없습니다.':'자료를 불러오는 중…'));return}
  const I=state.iv,key=item.kind+':'+item.id,first=rows[0][0],last=rows.at(-1)[0],monthly=(item.freq||'D')!=='D';
  if(I.key!==key){I.key=key;I.to=last;I.from=Math.max(first,last-(monthly?3650:1095)*OBS_DAY)}
  I.from=Math.max(first,Math.min(I.from,last));I.to=Math.min(last,Math.max(I.to,I.from));
  ivSigma(host,item);
  const quick=rateEl('div','iv-quick');
  for(const [d,l] of IV_QUICK){if(monthly&&d&&d<365)continue;if(d&&last-first<d*OBS_DAY*0.6)continue;
    const span=d?d*OBS_DAY:last-first,on=Math.abs((I.to-I.from)-span)<OBS_DAY*3&&I.to===last;
    const b=rateEl('button','rate-btn'+(on?' on':''),l);b.type='button';b.addEventListener('click',()=>{I.to=last;I.from=d?Math.max(first,last-d*OBS_DAY):first;renderItemView()});quick.append(b)}
  host.append(quick);
  const wrap=rateEl('div','iv-wrap');host.append(wrap);
  const tip=rateEl('div','iv-tip');tip.hidden=true;wrap.append(tip);
  ivFocus(wrap,tip,item,rows);ivContext(host,rows);
  ivPosition(host,item,rows);
}
function ivSigma(host,item){
  const key=ivSeries(item);let meta=obsMeta(item.kind,item.id);
  if(!meta)meta={name:item.name||item.id,unit:item.unit||'',absolute:false,freq:item.freq||'D'};
  const strip=rateEl('div','iv-sigma');let any=false;
  for(const [h,label] of OBS_H){
    if(!obsApplies(meta.freq,h))continue;                    // 주기에 맞지 않는 칸은 숨김 (12-02)
    const st=state.obs.series.get(key)?obsStatMeta(key,h,meta):null;
    const cell=rateEl('div','iv-cell'+(st?'':' none'));
    cell.append(rateEl('span','iv-cell-h',label));
    if(st){any=true;const a=Math.abs(st.z);
      cell.style.background=obsMix('#eef0f3',st.z>=0?'#d03b3b':'#2563c9',Math.min(0.9,a/2.5));
      if(a>1.6)cell.classList.add('dark');
      cell.append(rateEl('strong',null,obsFmt(meta,st.chg)),rateEl('span','iv-cell-z',`평소 대비 ${obsZ(st.z)}`));
      cell.title=`${label} 변화 ${obsFmt(meta,st.chg)} · 지난 10년 같은 길이 변화의 평균 크기 ${obsFmt(meta,st.sd).replace(/^[+−-]/,'')}의 ${Math.abs(st.z).toFixed(1)}배`;
    }else cell.append(rateEl('span','iv-cell-z','—'));
    strip.append(cell);
  }
  strip.style.gridTemplateColumns="repeat("+strip.childElementCount+",minmax(0,1fr))";
  if(any)host.append(strip);
}
// obsStat 은 obsMeta 로 성격을 읽는다. 종목·ETF·부동산은 obsMeta 가 없어서 여기서 넘겨준다
const OBS_META_OVERRIDE=new Map();
function obsStatMeta(key,h,meta){
  const [kind,id]=key.split(':');
  if(!obsMeta(kind,id))OBS_META_OVERRIDE.set(key,meta);
  return obsStat(key,h);
}
function ivFocus(wrap,tip,item,rows){
  const I=state.iv,W=Math.max(300,Math.min(1400,wrap.clientWidth||640)),mob=W<520,H=mob?220:280,l=6,t=14,b=H-24;
  const vis=rows.filter(([x])=>x>=I.from&&x<=I.to);const use=vis.length>=2?vis:rows.slice(-2);
  const tv=targetValue();
  const r=W-6;   // 끝값은 점 왼쪽 안에 적으므로 오른쪽 칸을 비우지 않음(12-15)
  const vs=use.map(x=>x[1]);let lo=Math.min(...vs),hi=Math.max(...vs);
  if(tv&&tv>=lo-(hi-lo)*0.5&&tv<=hi+(hi-lo)*0.5){lo=Math.min(lo,tv);hi=Math.max(hi,tv)}
  const pad=(hi-lo)*0.08||Math.abs(hi)*0.02||1;lo-=pad;hi+=pad;
  const t0=use[0][0],t1=use.at(-1)[0],X=x=>l+(t1>t0?(x-t0)/(t1-t0):0.5)*(r-l),Y=v=>t+(hi-v)/(hi-lo)*(b-t);
  const svg=obsSvg(W,H,`${item.name||item.title} 그래프`);svg.classList.add('iv-focus');
  for(let k=0;k<=4;k++){const v=lo+(hi-lo)*k/4;obsMk(svg,'line',{x1:l,x2:r,y1:Y(v),y2:Y(v),stroke:'#eef0f3'});if(k)obsMk(svg,'text',{x:l+2,y:Y(v)-4,class:'obs-ax obs-ax-in','text-anchor':'start'},formatForAxis(v))}
  const span=t1-t0,years=span>3*365*OBS_DAY,months=span>120*OBS_DAY;
  const d0=new Date(t0),ticks=[];
  if(years){const s=Math.max(1,Math.ceil((d0.getUTCFullYear()-new Date(t1).getUTCFullYear())/-(mob?4:8)));for(let y=d0.getUTCFullYear()+1;y<=new Date(t1).getUTCFullYear();y+=s)ticks.push([Date.UTC(y,0,1),String(y)])}
  else if(months){const n=Math.round(span/(30.4*OBS_DAY)),st=Math.max(1,Math.ceil(n/(mob?4:7)));   // 눈금은 휴대전화 4개·PC 7개 안팎
    for(let m=new Date(Date.UTC(d0.getUTCFullYear(),d0.getUTCMonth()+1,1));m.getTime()<=t1;m.setUTCMonth(m.getUTCMonth()+st))ticks.push([m.getTime(),ivDate(m.getTime())])}
  else{const s=Math.max(1,Math.round(span/OBS_DAY/(mob?4:7)));for(let x=t0;x<=t1;x+=s*OBS_DAY)ticks.push([x,ivDate(x,true).slice(5)])}
  for(const [x,lab] of ticks)if(x>=t0&&x<=t1)obsMk(svg,'text',{x:X(x),y:H-6,class:'obs-ax'},lab);
  const d=use.map(([x,v],i)=>(i?'L':'M')+X(x).toFixed(1)+','+Y(v).toFixed(1)).join('');
  obsMk(svg,'path',{d:d+`L${X(t1).toFixed(1)},${b}L${X(t0).toFixed(1)},${b}Z`,fill:'#dbe7f6',opacity:0.55});
  obsMk(svg,'path',{d,fill:'none',stroke:'#0f2742','stroke-width':1.8,'stroke-linejoin':'round'});
  if(tv&&Y(tv)>=t&&Y(tv)<=b){obsMk(svg,'line',{x1:l,x2:r,y1:Y(tv),y2:Y(tv),stroke:'#e8590c','stroke-dasharray':'5 4','stroke-width':1.4});
    obsMk(svg,'text',{x:r,y:Y(tv)-5,class:'oil-lab',fill:'#e8590c','text-anchor':'end'},'관심 '+ivFmt(tv))}
  let mn=use[0],mx=use[0];for(const p of use){if(p[1]<mn[1])mn=p;if(p[1]>mx[1])mx=p}
  for(const [p,lab,dy] of [[mx,'최고',-8],[mn,'최저',16]]){obsMk(svg,'circle',{cx:X(p[0]),cy:Y(p[1]),r:3.5,fill:'#fff',stroke:'#0f2742','stroke-width':1.5});
    const lw=svgTextW(`${lab} ${ivFmt(p[1])}`,11)/2+2,x=Math.max(l+lw,Math.min(r-lw,X(p[0])));obsMk(svg,'text',{x,y:Y(p[1])+dy,class:'oil-lab','text-anchor':'middle'},`${lab} ${ivFmt(p[1])}`)}
  const e=use.at(-1);obsMk(svg,'circle',{cx:X(e[0]),cy:Y(e[1]),r:4,fill:'#0f2742'});
  obsEndLab(svg,X(e[0]),Y(e[1]),ivFmt(e[1]),{prev:Y(use[Math.max(0,use.length-1-Math.ceil(use.length*0.03))][1]),t,b});
  const ch=(e[1]/use[0][1]-1)*100;
  wrap.append(rateEl('p','iv-range',`${ivDate(t0,true)} ~ ${ivDate(t1,true)} · 구간 처음 ${ivFmt(use[0][1])} → 끝 ${ivFmt(e[1])}`+(Number.isFinite(ch)&&use[0][1]>0?` (${pct(ch)})`:'')));
  const cross=obsMk(svg,'line',{x1:0,x2:0,y1:t,y2:b,stroke:'#98a2b3','stroke-width':1,visibility:'hidden'});
  const dot=obsMk(svg,'circle',{cx:0,cy:0,r:4,fill:'#e8590c',visibility:'hidden'});
  const hit=obsMk(svg,'rect',{x:l,y:t,width:r-l,height:b-t,fill:'transparent',class:'iv-hit'});
  const move=ev=>{const box=svg.getBoundingClientRect(),sx=(ev.clientX-box.left)/box.width*W;
    const tt=t0+(Math.max(l,Math.min(r,sx))-l)/(r-l)*(t1-t0);let lo2=0,hi2=use.length-1;
    while(hi2-lo2>1){const m=(lo2+hi2)>>1;if(use[m][0]<tt)lo2=m;else hi2=m}
    const p=Math.abs(use[lo2][0]-tt)<Math.abs(use[hi2][0]-tt)?use[lo2]:use[hi2];
    cross.setAttribute('x1',X(p[0]));cross.setAttribute('x2',X(p[0]));cross.setAttribute('visibility','visible');
    dot.setAttribute('cx',X(p[0]));dot.setAttribute('cy',Y(p[1]));dot.setAttribute('visibility','visible');
    const c=use[0][1]>0?(p[1]/use[0][1]-1)*100:null;
    tip.textContent=`${ivDate(p[0],true)} · ${ivFmt(p[1])}${item.unit&&!/^\d/.test(item.unit)?' '+item.unit:''}`+(c!=null?` · 구간 처음 대비 ${pct(c)}`:'');
    tip.hidden=false;const px=X(p[0])/W*box.width;tip.style.left=Math.max(0,Math.min(box.width-tip.offsetWidth,px-tip.offsetWidth/2))+'px'};
  hit.addEventListener('pointermove',move);hit.addEventListener('pointerdown',move);
  hit.addEventListener('pointerleave',()=>{cross.setAttribute('visibility','hidden');dot.setAttribute('visibility','hidden');tip.hidden=true});
  wrap.append(svg);
}
function ivContext(host,rows){
  const I=state.iv,W=Math.max(300,Math.min(1400,host.clientWidth||640)),mob=W<520,H=58,l=6,r=W-6,t=6,b=H-16;   // 위 그림과 같은 폭(12-15)
  const first=rows[0][0],last=rows.at(-1)[0],step=Math.max(1,Math.ceil(rows.length/600));
  const pts=rows.filter((_,i)=>i%step===0||i===rows.length-1),vs=pts.map(p=>p[1]),lo=Math.min(...vs),hi=Math.max(...vs)||1;
  const X=x=>l+(last>first?(x-first)/(last-first):0.5)*(r-l),T=x=>first+(Math.max(l,Math.min(r,x))-l)/(r-l)*(last-first),Y=v=>t+(hi>lo?(hi-v)/(hi-lo):0.5)*(b-t);
  const svg=obsSvg(W,H,'전체 기간 띠: 끌어서 위 그래프의 구간을 고릅니다');svg.classList.add('iv-context');
  obsMk(svg,'path',{d:pts.map(([x,v],i)=>(i?'L':'M')+X(x).toFixed(1)+','+Y(v).toFixed(1)).join('')+`L${X(last)},${b}L${X(first)},${b}Z`,fill:'#c8d3e1'});
  const y0=new Date(first).getUTCFullYear(),y1=new Date(last).getUTCFullYear(),ys=Math.max(1,Math.ceil((y1-y0)/(mob?4:8)));
  for(let y=y0+1;y<=y1;y+=ys){const x=Date.UTC(y,0,1);obsMk(svg,'text',{x:X(x),y:H-3,class:'obs-ax'},String(y))}
  const shadeL=obsMk(svg,'rect',{x:l,y:t,width:Math.max(0,X(I.from)-l),height:b-t,fill:'#fff',opacity:0.65});
  const shadeR=obsMk(svg,'rect',{x:X(I.to),y:t,width:Math.max(0,r-X(I.to)),height:b-t,fill:'#fff',opacity:0.65});
  const brush=obsMk(svg,'rect',{x:X(I.from),y:t,width:Math.max(2,X(I.to)-X(I.from)),height:b-t,fill:'none',stroke:'#0f2742','stroke-width':1.5,rx:3});
  const hl=obsMk(svg,'rect',{x:X(I.from)-3,y:t+6,width:6,height:b-t-12,fill:'#0f2742',rx:2});
  const hr=obsMk(svg,'rect',{x:X(I.to)-3,y:t+6,width:6,height:b-t-12,fill:'#0f2742',rx:2});
  const minSpan=Math.min(last-first,7*OBS_DAY);let drag=null;
  const sx=ev=>{const box=svg.getBoundingClientRect();return (ev.clientX-box.left)/box.width*W};
  const paint=()=>{const a=X(I.from),z=X(I.to);shadeL.setAttribute('width',Math.max(0,a-l));shadeR.setAttribute('x',z);shadeR.setAttribute('width',Math.max(0,r-z));
    brush.setAttribute('x',a);brush.setAttribute('width',Math.max(2,z-a));hl.setAttribute('x',a-3);hr.setAttribute('x',z-3)};
  svg.addEventListener('pointerdown',ev=>{const x=sx(ev),a=X(I.from),z=X(I.to);
    drag=Math.abs(x-a)<10?{m:'l'}:Math.abs(x-z)<10?{m:'r'}:x>a&&x<z?{m:'m',off:T(x)-I.from,span:I.to-I.from}:{m:'m',off:(I.to-I.from)/2,span:I.to-I.from};
    if(drag.m==='m'&&!(x>a&&x<z)){const c=T(x);I.from=Math.max(first,Math.min(last-drag.span,c-drag.off));I.to=I.from+drag.span;paint()}
    svg.setPointerCapture(ev.pointerId);ev.preventDefault()});
  svg.addEventListener('pointermove',ev=>{if(!drag)return;const c=T(sx(ev));
    if(drag.m==='l')I.from=Math.max(first,Math.min(c,I.to-minSpan));
    else if(drag.m==='r')I.to=Math.min(last,Math.max(c,I.from+minSpan));
    else{I.from=Math.max(first,Math.min(last-drag.span,c-drag.off));I.to=I.from+drag.span}
    paint();cancelAnimationFrame(I.raf);I.raf=requestAnimationFrame(()=>ivRedrawFocus())});
  const end=()=>{if(drag){drag=null;renderItemView()}};
  svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);
  host.append(svg);
}
function ivRedrawFocus(){
  const host=id('item-view'),wrap=host?.querySelector('.iv-wrap');if(!wrap)return;
  const tip=wrap.querySelector('.iv-tip');wrap.querySelector('.iv-focus')?.remove();wrap.querySelector('.iv-range')?.remove();
  ivFocus(wrap,tip,currentItem(),allRows('daily'));
}
function ivPosition(host,item,rows){
  const last=rows.at(-1),from=last[0]-3652*OBS_DAY,win=rows.filter(r=>r[0]>=from);if(win.length<10)return;
  const vs=win.map(r=>r[1]),lo=Math.min(...vs),hi=Math.max(...vs),cur=last[1];
  const yrs=Math.min(10,Math.max(1,Math.round((last[0]-win[0][0])/365/OBS_DAY)));
  const N=40,bins=new Array(N).fill(0);for(const v of vs)bins[Math.min(N-1,Math.floor((v-lo)/((hi-lo)||1)*N))]++;
  const peak=Math.max(...bins),below=vs.filter(v=>v<=cur).length/vs.length*100;
  let mn=win[0],mx=win[0];for(const p of win){if(p[1]<mn[1])mn=p;if(p[1]>mx[1])mx=p}
  const avg=vs.reduce((a,b)=>a+b,0)/vs.length;
  const W=Math.max(300,Math.min(1400,host.clientWidth||640)),H=64,l=12,r=W-12,t=6,b=H-18,bw=(r-l)/N,X=v=>l+(hi>lo?(v-lo)/(hi-lo):0.5)*(r-l);
  const box=rateEl('div','iv-pos');
  box.append(rateEl('h4',null,`지난 ${yrs}년 값 가운데 지금 위치`));
  const svg=obsSvg(W,H,`지난 ${yrs}년 값의 분포와 지금 위치`);
  bins.forEach((c,i)=>{if(c)obsMk(svg,'rect',{x:l+i*bw+0.5,y:b-(c/peak)*(b-t),width:Math.max(1,bw-1),height:(c/peak)*(b-t),fill:(lo+(i+0.5)*(hi-lo)/N)<=cur?'#8ea3bd':'#dbe3ec'})});
  obsMk(svg,'line',{x1:X(avg),x2:X(avg),y1:t,y2:b,stroke:'#98a2b3','stroke-dasharray':'3 3'});
  obsMk(svg,'line',{x1:X(cur),x2:X(cur),y1:t-2,y2:b+2,stroke:'#e8590c','stroke-width':2.5});
  const nowL='지금 '+ivFmt(cur),nw=svgTextW(nowL,11)/2+2,nx=Math.max(l+nw,Math.min(r-nw,X(cur)));
  obsMk(svg,'text',{x:nx,y:H-4,class:'oil-lab','text-anchor':'middle',fill:'#e8590c'},nowL);
  if(l+svgTextW(ivFmt(lo),10)+6<nx-nw)obsMk(svg,'text',{x:l,y:H-4,class:'obs-ax','text-anchor':'start'},ivFmt(lo));
  if(r-svgTextW(ivFmt(hi),10)-6>nx+nw)obsMk(svg,'text',{x:r,y:H-4,class:'obs-ax','text-anchor':'end'},ivFmt(hi));
  box.append(svg);
  box.append(rateEl('p','iv-pos-text',`하위 ${below.toFixed(0)}% 자리(값의 ${below.toFixed(0)}%가 지금 이하) · 최저 ${ivFmt(mn[1])} (${ivDate(mn[0],true)}) · 평균 ${ivFmt(avg)} (점선) · 최고 ${ivFmt(mx[1])} (${ivDate(mx[0],true)})`));
  host.append(box);
}

// ===== 남북: 통일부 예산 · 이산가족 연표 (D-관측소-261202-4) =====
state.korea={year:null,budget:null,acts:null,family:null};
const eok=v=>{const e=v/1e5;return e>=1e4?`${Math.floor(e/1e4).toLocaleString('ko-KR')}조 ${Math.round(e%1e4).toLocaleString('ko-KR')}억`:`${Math.round(e).toLocaleString('ko-KR')}억`};   // 천원 → 억·조
async function renderKoreaExtras(){
  const K=state.korea;
  const [budget,family]=await Promise.all([K.budget??rmapGet('./data/unikor/fiscal_unikorea.json'),K.family??rmapGet('./data/unikor/mou_families_year.json')]);
  if(state.cat!==KOREA_CAT)return;
  K.budget=budget;K.family=family;
  koreaBudget();koreaFamily();
}
function koreaBudget(){
  const K=state.korea,box=id('korea-budget-chart'),note=id('korea-budget-note');if(!box)return;
  const Y=K.budget?.years;box.replaceChildren();
  if(!Y){box.append(rateEl('p','rmap-note','통일부 예산 자료를 불러오지 못했습니다.'));return}
  const rows=Object.keys(Y).sort().map(y=>{const a=Y[y],g=a['일반회계']||{},f=a['남북협력기금']||{},s=a['합계']||{};
    const fin=Number(s.final)||0;return {y:Number(y),gen:Number(g.final)||0,fund:Number(f.final)||0,fin,gov:Number(s.gov)||0,govOnly:!fin,genG:Number(g.gov)||0,fundG:Number(f.gov)||0}});
  const last=rows.filter(r=>!r.govOnly).at(-1);if(!K.year)K.year=last?.y||rows.at(-1).y;
  const W=Math.max(320,Math.min(1400,box.clientWidth||640)),mob=W<520,H=220,l=6,r=W-8,t=14,b=H-22;
  const max=Math.max(...rows.map(x=>Math.max(x.fin,x.gov)))*1.08,bw=(r-l)/rows.length,Yv=v=>b-v/max*(b-t);
  const svg=obsSvg(W,H,'통일부 예산: 해마다 일반회계와 남북협력기금(확정), 점은 정부안');
  for(let k=0;k<=4;k++){const v=max*k/4;obsMk(svg,'line',{x1:l,x2:r,y1:Yv(v),y2:Yv(v),stroke:'#eef0f3'});obsMk(svg,'text',{x:l+2,y:Yv(v)-4,class:'obs-ax obs-ax-in','text-anchor':'start'},(v/1e9).toFixed(1)+'조')}   // 천원 → 조원
  const defs=obsMk(svg,'defs',{});const pat=obsMk(defs,'pattern',{id:'korea-hatch',width:6,height:6,patternUnits:'userSpaceOnUse',patternTransform:'rotate(45)'});obsMk(pat,'rect',{width:3,height:6,fill:'#9fb3c8'});
  rows.forEach((x,i)=>{const bx=l+i*bw+bw*0.15,w=bw*0.7,on=x.y===K.year,g=obsMk(svg,'g',{class:'fiscal-bar',opacity:on?1:0.8});
    if(x.govOnly){obsMk(g,'rect',{x:bx,y:Yv(x.gov),width:w,height:b-Yv(x.gov),fill:'url(#korea-hatch)',stroke:'#9fb3c8'})}
    else{obsMk(g,'rect',{x:bx,y:Yv(x.gen),width:w,height:b-Yv(x.gen),fill:on?'#0f2742':'#5b7290'});
      obsMk(g,'rect',{x:bx,y:Yv(x.gen+x.fund),width:w,height:Yv(x.gen)-Yv(x.gen+x.fund),fill:on?'#0f766e':'#7fb8ad'})}
    if(x.gov)obsMk(g,'circle',{cx:bx+w/2,cy:Yv(x.gov),r:on?4:3,fill:'#fff',stroke:'#e8590c','stroke-width':1.6});
    if(on)obsMk(g,'rect',{x:bx-1.5,y:Yv(Math.max(x.fin,x.gov))-6,width:w+3,height:b-Yv(Math.max(x.fin,x.gov))+6,fill:'none',stroke:'#0f2742','stroke-width':1.2});
    if(i%Math.ceil(rows.length/(mob?5:11))===0||on)obsMk(svg,'text',{x:bx+w/2,y:H-6,class:'obs-ax'+(on?' on':'')},String(x.y).slice(2)+'년');
    obsMk(g,'title',{},x.govOnly?`${x.y}년 정부안 ${eok(x.gov)} (확정 전)`:`${x.y}년 확정 ${eok(x.fin)} = 일반회계 ${eok(x.gen)} + 남북협력기금 ${eok(x.fund)} · 정부안 ${eok(x.gov)} (${x.fin-x.gov>=0?'+':'−'}${eok(Math.abs(x.fin-x.gov))})`);
    g.addEventListener('click',()=>{K.year=x.y;koreaBudget()});
  });
  box.append(svg);
  const key=rateEl('div','obs-key');key.append(rateEl('span','korea-key-gen','일반회계'),rateEl('span','korea-key-fund','남북협력기금'),rateEl('span','korea-key-gov','정부안 합계(점)'),rateEl('span','korea-key-hatch','정부안만 있는 해(빗금)'));box.append(key);
  const sel=rows.find(x=>x.y===K.year);
  if(note&&sel)note.textContent=sel.govOnly?`${sel.y}년: 정부안 ${eok(sel.gov)} (국회 확정 전). 막대를 누르면 그해 세부사업이 나옵니다.`
    :`${sel.y}년 확정 ${eok(sel.fin)} (일반회계 ${eok(sel.gen)} · 남북협력기금 ${eok(sel.fund)}) · 정부안 ${eok(sel.gov)}에서 ${sel.fin-sel.gov>=0?'+':'−'}${eok(Math.abs(sel.fin-sel.gov))}. 막대를 누르면 그해 세부사업이 나옵니다. 자료: 열린재정(통일부 소관, 천원 단위를 억·조로).`;
  koreaActs();
}
async function koreaActs(){
  const K=state.korea,box=id('korea-budget-detail');if(!box)return;
  if(!K.acts){box.textContent='세부사업을 불러오는 중…';K.acts=await requestCSV('./data/unikor/export/fiscal_unikorea_year_account_activity.csv').catch(()=>[]);if(state.cat!==KOREA_CAT)return}
  const rows=K.acts.filter(r=>Number(r.year)===K.year);box.replaceChildren();
  if(!rows.length){box.append(rateEl('p','rmap-note',`${K.year}년 세부사업 자료가 없습니다.`));return}
  const val=r=>numOf(r.final_thousand_krw)||numOf(r.gov_proposal_thousand_krw)||0;
  const inner=r=>/기금간거래|예수|여유자금/.test(r.program||'');
  const acts=new Map();let innerSum=0;
  for(const r of rows){const v=val(r);if(inner(r)){innerSum+=v;continue}const k=r.detail_activity||r.unit_activity||r.program;const o=acts.get(k)||{name:k,prog:r.program,acct:r.account,v:0};o.v+=v;acts.set(k,o)}
  const top=[...acts.values()].sort((a,b)=>b.v-a.v).slice(0,10),mx=Math.max(innerSum,...top.map(a=>a.v))||1;
  const list=rateEl('div','korea-acts');list.append(rateEl('h4',null,`${K.year}년 세부사업 큰 순 10개`+(rows.some(r=>numOf(r.final_thousand_krw))?' (확정)':' (정부안)')));
  const bar=(name,sub,v,cls)=>{const row=rateEl('div','korea-act'+(cls?' '+cls:''));const fill=rateEl('span','korea-act-bar');fill.style.width=(v/mx*100).toFixed(1)+'%';
    row.append(rateEl('span','korea-act-name',name),rateEl('span','korea-act-v',eok(v)),fill);row.title=sub;return row};
  for(const a of top)list.append(bar(a.name,`${a.acct} · ${a.prog}`,a.v));
  if(innerSum)list.append(bar('기금 간 거래(예수금 상환 등)','공공자금관리기금 예수원금·이자 상환 등 — 사업비가 아님',innerSum,'inner'));
  box.append(list);
}
function koreaFamily(){
  const K=state.korea,box=id('korea-family-chart');if(!box)return;box.replaceChildren();
  const Y=K.family?.years;if(!Y){box.append(rateEl('p','rmap-note','이산가족 연표 자료를 불러오지 못했습니다.'));return}
  const ys=Object.keys(Y).map(Number).sort((a,b)=>a-b),y0=ys[0],y1=ys.at(-1),all=[];for(let y=y0;y<=y1;y++)all.push([y,Number(Y[y])||0]);
  const W=Math.max(320,Math.min(1400,box.clientWidth||640)),mob=W<520,H=180,l=6,r=W-8,t=16,b=H-22,max=Math.max(...all.map(a=>a[1]))*1.12||1,bw=(r-l)/all.length,Yv=v=>b-v/max*(b-t);
  const svg=obsSvg(W,H,'이산가족 연표: 해마다 기록된 일의 수');
  for(let k=0;k<=3;k++){const v=max*k/3;obsMk(svg,'line',{x1:l,x2:r,y1:Yv(v),y2:Yv(v),stroke:'#eef0f3'});obsMk(svg,'text',{x:l+2,y:Yv(v)-4,class:'obs-ax obs-ax-in','text-anchor':'start'},Math.round(v))}
  const peaks=new Set([...all].sort((a,b)=>b[1]-a[1]).slice(0,mob?3:5).map(a=>a[0]));
  const placed=[],peakLab=new Map();   // H-089: 봉우리 이름은 카드 안으로, 큰 값부터 자리 잡고 겹치면 뺌
  all.map((a,i)=>[a[0],a[1],i]).filter(a=>peaks.has(a[0])).sort((a,b)=>b[1]-a[1]).forEach(([y,v,i])=>{const lab=`${y} · ${v}`,hw=svgTextW(lab,11)/2+2,cx=Math.max(l+hw,Math.min(r-hw,l+i*bw+bw/2)),cy=Yv(v)-4;
    if(!placed.some(q=>Math.abs(q[1]-cy)<13&&Math.abs(q[0]-cx)<q[2]+hw)){placed.push([cx,cy,hw]);peakLab.set(y,[cx,cy,lab])}});
  const T=K.family?.types;                                 // 12-04 자료 부문 답: 해마다 종류별 건수(내용 낱말로 나눔)
  all.forEach(([y,v],i)=>{const x=l+i*bw;
    if(v&&T?.[y]){let acc=0;const g=obsMk(svg,'g',{});
      for(const [k,col] of FAMILY_TYPES){const n=Number(T[y][k])||0;if(!n)continue;obsMk(g,'rect',{x:x+bw*0.1,y:Yv(acc+n),width:Math.max(1,bw*0.8),height:Yv(acc)-Yv(acc+n),fill:col});acc+=n}
      obsMk(g,'title',{},`${y}년 ${v}건: `+FAMILY_TYPES.filter(([k])=>T[y][k]).map(([k])=>`${k} ${T[y][k]}`).join(' · '))}
    else if(v){const rc=obsMk(svg,'rect',{x:x+bw*0.1,y:Yv(v),width:Math.max(1,bw*0.8),height:b-Yv(v),fill:peaks.has(y)?'#0f766e':'#9fb3c8'});obsMk(rc,'title',{},`${y}년 ${v}건`)}
    if(peakLab.has(y)){const [cx,cy,lab]=peakLab.get(y);obsMk(svg,'text',{x:cx,y:cy,class:'oil-lab','text-anchor':'middle'},lab)}
    if(y%10===0)obsMk(svg,'text',{x:x+bw/2,y:H-6,class:'obs-ax'},String(y))});
  box.append(svg);
  if(T){const key=rateEl('div','obs-key');for(const [k,col] of FAMILY_TYPES){const s=rateEl('span','fiscal-key-kind',k);s.style.setProperty('--c',col);key.append(s)}box.append(key);
    box.append(rateEl('p','rmap-note','종류는 자료 부문이 연표 내용의 낱말로 나눈 것입니다(한 일에 한 종류, 앞 종류 우선). 낱말로 나누지 못한 일은 "기타"입니다.'))}
}
const FAMILY_TYPES=[['상봉','#0f766e'],['화상','#14b8a6'],['서신','#5eead4'],['생사·주소 확인','#2563c9'],['송환·납북·억류','#d03b3b'],['회담·합의','#eda100'],['국제','#7c3aed'],['기타','#c4ccd6']];

// ===== 경제 지표 화면의 작은 줄 (D-관측소-261202-5) =====
const MINI_H={D:1,W:7,M:30,Q:365,A:365};
function miniRow(btn,item,q){
  btn.classList.add('mini');
  const name=rateEl('span','mini-name',item.name||item.title);name.append(rateEl('small',null,' · '+(state[item.kind]?.items?.[item.id]?.freq_name||'')));
  const val=rateEl('span','mini-val',(q.valueFormat||prettyRate)(q.value));if(item.unit&&!/^\d/.test(item.unit))val.append(rateEl('small',null,' '+item.unit));
  const fmt=q.format||pct,chg=rateEl('span','mini-chg');chg.append(rateEl('small',null,'직전 '),rateEl('b',signClass(q.d1),fmt(q.d1)));
  const spark=rateEl('span','mini-spark');const sig=rateEl('span','mini-sig','·');
  btn.dataset.miniKey=item.kind+':'+item.id;btn.append(name,val,chg,spark,sig);
}
function miniPaint(grid){
  for(const btn of grid.querySelectorAll('.currency-tile.mini')){
    const key=btn.dataset.miniKey,[kind,id]=key.split(':'),rows=state.obs.series.get(key);
    if(rows===undefined)continue;
    const spark=btn.querySelector('.mini-spark'),sig=btn.querySelector('.mini-sig');
    if(!rows?.length){spark.textContent='';sig.textContent='';continue}
    const lastT=obsT(rows.at(-1)[0]),pts=rows.filter(r=>obsT(r[0])>=lastT-366*OBS_DAY);
    if(pts.length>1){const vs=pts.map(r=>r[1]),a=Math.min(...vs),z=Math.max(...vs),s=obsSvg(90,24,'최근 1년');
      obsMk(s,'path',{d:pts.map((r,i)=>(i?'L':'M')+(1+i/(pts.length-1)*88).toFixed(1)+','+(22-(z>a?(r[1]-a)/(z-a):0.5)*20).toFixed(1)).join(''),fill:'none',stroke:'#0f2742','stroke-width':1.3});
      spark.replaceChildren(s)}
    const meta=obsMeta(kind,id),h=MINI_H[meta?.freq||'D']||30,st=obsStat(key,h);
    if(st){const a=Math.abs(st.z);sig.textContent=obsZ(st.z);sig.title=`${OBS_H.find(x=>x[0]===h)[1]} 변화 ${obsFmt(meta,st.chg)} · 평소 대비 ${obsZ(st.z)}`;
      sig.style.background=obsMix('#eef0f3',st.z>=0?'#d03b3b':'#2563c9',Math.min(0.9,a/2.5));sig.style.color=a>1.6?'#fff':'#101828'}
    else{sig.textContent='—';sig.style.background='';sig.title='평소 변동을 견줄 자료가 부족합니다'}
  }
}
function miniFill(grid,items){
  const keys=items.filter(i=>MACRO.includes(i.kind)).map(i=>i.kind+':'+i.id);
  miniPaint(grid);
  const need=keys.filter(k=>!state.obs.series.has(k));if(!need.length)return;
  const cat=state.cat;
  obsLoad(need).then(()=>{if(state.cat===cat&&grid.isConnected)miniPaint(grid)});
}

// ===== 국제 경제 › 세계 비교 (WDI, D-관측소-261209-1) =====
// ① 한국 위치 띠: 지표마다 나라 점, 한국 빨강, OECD·세계 마름모 ② 순위 사다리: 해마다 순위(값이 큰 순), "값" 단추로 값 선
const WDI_CAT='intl:wdi';
const WDI_GROUPS=[['성장·소득',['gdp_pc','gdp_pc_ppp','gdp','gdp_growth']],['인구',['population','pop_growth','age65','fertility','life_exp','urban']],
  ['무역·투자',['trade_gdp','exports_gdp','fdi_in_gdp']],['노동·물가',['unemployment','lfp','inflation']],['사회·환경·재정',['gini','rd_gdp','gov_debt','co2_pc']]];
const WDI_NAMES={KOR:'한국',USA:'미국',JPN:'일본',CHN:'중국',DEU:'독일',FRA:'프랑스',GBR:'영국',IND:'인도',IDN:'인도네시아',VNM:'베트남',OED:'OECD',WLD:'세계'};
const WDI_AGG=new Set(['OED','WLD']);
state.wdi={sum:undefined,sel:'gdp_pc',series:new Map(),mode:'rank'};
function wdiFmt(it,v){
  if(!Number.isFinite(v))return '—';const u=it?.unit||'';
  if(u==='달러'||u==='국제달러')return v>=1e12?(v/1e12).toFixed(2)+'조 달러':Math.round(v).toLocaleString('ko-KR')+(u==='국제달러'?' 국제달러':' 달러');
  if(it?.code==='SP.POP.TOTL'||u==='명'&&v>1e5)return v>=1e8?(v/1e8).toFixed(2)+'억 명':Math.round(v/1e4).toLocaleString('ko-KR')+'만 명';
  if(u==='명')return v.toFixed(2)+'명';
  if(u==='%')return v.toFixed(1)+'%';
  if(u==='년')return v.toFixed(1)+'년';
  if(u==='톤')return v.toFixed(1)+'톤';
  return v.toFixed(1);
}
const wdiLog=it=>it?.unit==='달러'||it?.unit==='국제달러'||it?.code==='SP.POP.TOTL';   // 금액·인구만 로그 눈금
async function renderWdi(){
  const box=id('wdi-section'),W=state.wdi;
  if(W.sum===undefined){box.replaceChildren(rateEl('p','rmap-note','세계은행 자료를 불러오는 중…'));W.sum=await rmapGet('./data/wdi/summary.json');if(state.cat!==WDI_CAT)return}
  box.replaceChildren();
  if(!W.sum?.items){box.append(rateEl('p','rmap-note','세계 비교 자료 준비 중입니다(세계은행 WDI, 화면용 자료에 아직 올라오지 않음).'));return}
  if(!W.sum.items[W.sel])W.sel=Object.keys(W.sum.items)[0];
  const top=rateEl('section','wdi-strip');top.append(rateEl('h3','rate-h','한국은 어디쯤 · 지표마다 가장 최근 값(점 = 나라, 빨강 = 한국, 마름모 = OECD·세계)'));
  box.append(top);wdiStrip(top);                              // 붙인 뒤 폭을 재야 휴대전화에서 글자가 작아지지 않음
  const det=rateEl('section','wdi-detail');box.append(det);wdiDetail(det);
  box.append(rateEl('p','rmap-note',`자료: World Bank, World Development Indicators(WDI), CC BY 4.0. 세계은행 갱신 ${W.sum.lastupdated||'—'}. 나라마다 가장 최근 해가 다를 수 있어 점에 마우스를 올리면 해가 보입니다. 순위는 OECD·세계를 빼고 값이 큰 순입니다(실업률·물가처럼 작을수록 좋은 지표도 같은 방향). 금액·인구처럼 나라 사이 차이가 매우 큰 지표는 로그 눈금으로 그렸습니다.`));
}
function wdiStrip(wrap){
  const W=state.wdi,items=W.sum.items,Wd=Math.max(320,Math.min(1400,wrap.clientWidth||640)),mob=Wd<560;
  const lab=mob?0:150,right=mob?0:170,l=mob?8:lab+8,r=mob?Wd-8:Wd-right-8,rowH=mob?44:26;   // 휴대전화: 위 줄 글, 아래 줄 점(H-089)
  const rows=[];for(const [g,ids] of WDI_GROUPS)for(const k of ids)if(items[k])rows.push([g,k]);
  const H=rows.length*rowH+WDI_GROUPS.length*16+8,svg=obsSvg(Wd,H,'지표마다 나라별 최근 값과 한국 위치');
  let y=6,lastG='';
  for(const [g,k] of rows){
    if(g!==lastG){y+=14;obsMk(svg,'text',{x:0,y:y-2,class:'wdi-group'},g);lastG=g}
    const it=items[k],lat=it.latest||{},pts=Object.entries(lat).filter(([,v])=>Number.isFinite(v?.[1])).map(([c,v])=>({c,y:v[0],v:v[1]}));
    if(!pts.length){y+=rowH;continue}
    const vs=pts.map(p=>p.v),lo=Math.min(...vs),hi=Math.max(...vs),log=wdiLog(it)&&lo>0&&hi/lo>30,f=v=>log?Math.log(v):v;
    const X=v=>l+(hi>lo?(f(v)-f(lo))/(f(hi)-f(lo)):0.5)*(r-l),cy=mob?y+31:y+rowH/2,ty=mob?y+15:cy+4,on=k===W.sel;
    const g2=obsMk(svg,'g',{class:'wdi-row'+(on?' on':''),tabindex:'0'});
    obsMk(g2,'rect',{x:0,y:y,width:Wd,height:rowH,fill:on?'#edf6fa':'transparent'});
    obsMk(g2,'text',{x:mob?2:lab,y:ty,class:'wdi-label','text-anchor':mob?'start':'end'},mob?it.name.replace(/ \(GDP 대비\)$/,'').replace(/\(구매력평가\)/,'(PPP)').replace(/ \((명목|ILO 추정|15세 이상)\)$/,''):it.name);
    obsMk(g2,'line',{x1:l,x2:r,y1:cy,y2:cy,stroke:'#e4e7ec'});
    const ranked=pts.filter(p=>!WDI_AGG.has(p.c)).sort((a,b)=>b.v-a.v),kor=pts.find(p=>p.c==='KOR'),rank=kor?ranked.findIndex(p=>p.c==='KOR')+1:0;
    for(const p of pts.filter(p=>p.c!=='KOR')){const x=X(p.v);
      const m=WDI_AGG.has(p.c)?obsMk(g2,'path',{d:`M${x},${cy-5}L${x+5},${cy}L${x},${cy+5}L${x-5},${cy}Z`,fill:'#fff',stroke:'#475467','stroke-width':1.3})
        :obsMk(g2,'circle',{cx:x,cy,r:4,fill:'#98a2b3',opacity:0.8});
      obsMk(m,'title',{},`${WDI_NAMES[p.c]||p.c} ${wdiFmt(it,p.v)} (${p.y})`)}
    if(kor){const x=X(kor.v);const k2=obsMk(g2,'circle',{cx:x,cy,r:6,fill:'#d03b3b',stroke:'#fff','stroke-width':1.5});obsMk(k2,'title',{},`한국 ${wdiFmt(it,kor.v)} (${kor.y}) · ${ranked.length}개국 중 ${rank}위`)}
    obsMk(g2,'text',mob?{x:Wd-2,y:ty,class:'wdi-kor','text-anchor':'end'}:{x:r+8,y:cy+4,class:'wdi-kor'},kor?`${rank}/${ranked.length}위 · ${wdiFmt(it,kor.v)}${mob?'':' ('+kor.y+')'}`:'한국 자료 없음');
    g2.addEventListener('click',()=>{W.sel=k;renderWdi()});g2.addEventListener('keydown',e=>{if(e.key==='Enter'){W.sel=k;renderWdi()}});
    y+=rowH;
  }
  wrap.append(svg);
}
async function wdiDetail(wrap){
  const W=state.wdi,k=W.sel,it=W.sum.items[k];
  const head=rateEl('div','oil-head');head.append(rateEl('h3','rate-h',`${it.name} · 해마다 ${W.mode==='rank'?'순위':'값'}`));
  head.append(rateBtns([['rank','순위'],['value','값']],W.mode,v=>{W.mode=v;renderWdi()}));wrap.append(head);
  const area=rateEl('div',null);wrap.append(area);
  if(!W.series.has(k)){area.textContent='불러오는 중…';W.series.set(k,await rmapGet(`./data/wdi/${k}.json`));if(state.cat!==WDI_CAT||W.sel!==k)return;area.textContent=''}
  const d=W.series.get(k),C=d?.countries;if(!C){area.append(rateEl('p','rmap-note','이 지표의 해마다 자료를 불러오지 못했습니다.'));return}
  const y0=2000,y1=Math.max(...Object.values(C).flatMap(c=>c.rows.map(r=>r[0]))),years=[];for(let y=y0;y<=y1;y++)years.push(y);
  const val=(c,y)=>{const r=C[c]?.rows.find(r=>r[0]===y);return r&&Number.isFinite(r[1])?r[1]:null};
  const Wd=Math.max(320,Math.min(1400,area.clientWidth||wrap.clientWidth||640)),mob=Wd<560,l=6,r=Wd-6,t=12,H=mob?260:300,b=H-22;   // 축 숫자·나라 이름은 그림 안에(12-15)
  const X=y=>l+(y-y0)/Math.max(1,y1-y0)*(r-l);
  const svg=obsSvg(Wd,H,`${it.name} 해마다 ${W.mode==='rank'?'순위':'값'}`);
  for(let y=y0;y<=y1;y+=mob?10:5)obsMk(svg,'text',{x:X(y),y:H-6,class:'obs-ax'},String(y));
  const codes=Object.keys(C);
  if(W.mode==='rank'){
    const nat=codes.filter(c=>!WDI_AGG.has(c)),ranks={};
    for(const y of years){const list=nat.map(c=>[c,val(c,y)]).filter(x=>x[1]!=null).sort((a,b)=>b[1]-a[1]);list.forEach(([c],i)=>{(ranks[c]??={})[y]=i+1})}
    const n=nat.length,Y=k2=>t+(k2-1)/Math.max(1,n-1)*(b-t);
    for(let k2=1;k2<=n;k2++)obsMk(svg,'text',{x:l+2,y:Y(k2)-3,class:'obs-ax obs-ax-in','text-anchor':'start'},k2+'위');
    for(const c of [...nat.filter(x=>x!=='KOR'),...nat.filter(x=>x==='KOR')]){const kr=c==='KOR',pts=years.filter(y=>ranks[c]?.[y]).map(y=>[y,ranks[c][y]]);if(!pts.length)continue;
      let dd='',prev=null;for(const [y,v] of pts){dd+=(prev!=null&&y===prev+1?'L':'M')+X(y).toFixed(1)+','+Y(v).toFixed(1);prev=y}
      const p=obsMk(svg,'path',{d:dd,fill:'none',stroke:kr?'#d03b3b':'#c3c9d2','stroke-width':kr?3:1.4,'stroke-linejoin':'round'});
      obsMk(p,'title',{},`${WDI_NAMES[c]||c}: `+pts.filter((_,i)=>i%5===0||i===pts.length-1).map(([y,v])=>`${y} ${v}위`).join(', '));
      const e=pts.at(-1);obsMk(svg,'text',{x:X(e[0])-2,y:Y(e[1])-5,class:kr?'wdi-end kr':'wdi-end','text-anchor':'end'},`${WDI_NAMES[c]||c} ${e[1]}`);
    }
  }else{
    const all=codes.flatMap(c=>years.map(y=>val(c,y))).filter(v=>v!=null);let lo=Math.min(...all),hi=Math.max(...all);
    const log=wdiLog(it)&&lo>0&&hi/lo>30,f=v=>log?Math.log(v):v;const pad=(f(hi)-f(lo))*0.06||1;const fl=f(lo)-(log?0:pad),fh=f(hi)+pad;
    const Y=v=>t+(fh-f(v))/(fh-fl)*(b-t);
    for(let q=0;q<=4;q++){const fv=fl+(fh-fl)*q/4,v=log?Math.exp(fv):fv;obsMk(svg,'line',{x1:l,x2:r,y1:Y(v),y2:Y(v),stroke:'#eef0f3'});obsMk(svg,'text',{x:l+2,y:Y(v)-4,class:'obs-ax obs-ax-in','text-anchor':'start'},wdiFmt(it,v).replace(/ (달러|국제달러|명)$/,''))}
    const ends=[];
    for(const c of [...codes.filter(x=>x!=='KOR'),...codes.filter(x=>x==='KOR')]){const kr=c==='KOR',agg=WDI_AGG.has(c),pts=years.map(y=>[y,val(c,y)]).filter(p=>p[1]!=null);if(!pts.length)continue;
      let dd='',prev=null;for(const [y,v] of pts){dd+=(prev!=null&&y===prev+1?'L':'M')+X(y).toFixed(1)+','+Y(v).toFixed(1);prev=y}
      const p=obsMk(svg,'path',{d:dd,fill:'none',stroke:kr?'#d03b3b':agg?'#475467':'#c3c9d2','stroke-width':kr?3:agg?1.6:1.2,'stroke-dasharray':agg?'5 4':''});
      obsMk(p,'title',{},`${WDI_NAMES[c]||c} ${pts.at(-1)[0]} ${wdiFmt(it,pts.at(-1)[1])}`);
      if(kr||agg)ends.push([c,pts.at(-1)]);
    }
    const lab=ends.map(([c,[y,v]])=>({c,x:X(y)-2,y:Y(v)-5,v})).sort((a,b)=>a.y-b.y);for(let i=1;i<lab.length;i++)if(lab[i].y-lab[i-1].y<13)lab[i].y=lab[i-1].y+13;
    for(const o of lab)obsMk(svg,'text',{x:o.x,y:o.y,class:o.c==='KOR'?'wdi-end kr':'wdi-end','text-anchor':'end'},`${WDI_NAMES[o.c]} ${wdiFmt(it,o.v)}`);
    if(log)obsMk(svg,'text',{x:r,y:t+2,class:'obs-ax obs-ax-in','text-anchor':'end'},'로그 축');
  }
  area.append(svg);
}

// ===== 생활 물가 › 장바구니 (D-관측소-261209-2): 실제 가격 중심 =====
// 판: 품목 칸(색 = 평년 대비), 이번 주 오르내림, 품목 자세히(소매·도매 선과 그 사이 띠, 평년 점선)
const BASKET_CAT='price:basket';
const BASKET_GROUPS=['채소','과일','곡물','축산','수산'];
state.basket={sel:null,filter:'전체',sort:'avg',series:new Map()};
const bWon=v=>Number.isFinite(v)?Math.round(v).toLocaleString('ko-KR')+'원':'—';
const bPct=v=>Number.isFinite(v)?(v>0?'+':v<0?'−':'±')+Math.abs(v).toFixed(1)+'%':'—';
function bRef(ref,prefix){const k=Object.keys(ref||{}).find(x=>x.startsWith(prefix));const v=k?ref[k]:null;return Number.isFinite(v)&&v>0?v:null}
function bUnitQty(u){const m=/^([\d.]+)\s*(kg|g|개|포기|마리|구)?/.exec(String(u||''));if(!m)return null;let q=Number(m[1]),t=m[2]||'';if(t==='kg'){q*=1000;t='g'}return {q,t}}
function basketItems(rowsOf){
  return Object.entries(state.kamis?.items||{}).map(([id,m])=>{
    // 주말처럼 KAMIS 가 평년·1주 전 값을 안 낸 날은 가격 줄에서 계산: 1주 전은 7일 전 값, 평년이 없으면 1년 전 값과 견줌(basis 로 표시)
    const rows=rowsOf?.(id),last=m.last?.[1],date=m.last?.[0];
    const avg=bRef(m.ref,'일평년'),wk=bRef(m.ref,'1주일전')??bBack(rows,date,7,4),yAgo=avg?null:bBack(rows,date,365,10),base=avg??yAgo;
    return {id,m,name:m.name,group:String(m.group||'').replace('생활 물가 ',''),last,date,avg,wk,yAgo,basis:avg?'평년':yAgo?'1년 전':'평년',
      vsAvg:last&&base?(last/base-1)*100:null,wk1:last&&wk?(last/wk-1)*100:null};
  }).filter(x=>Number.isFinite(x.last));
}
function bBack(rows,date,days,tol){if(!rows?.length||!date)return null;const t=obsT(date)-days*OBS_DAY;let v=null,vt=null;for(const [d,x] of rows){const dt=obsT(d);if(dt<=t){v=x;vt=dt}else break}return v!=null&&t-vt<=tol*OBS_DAY?v:null}
async function basketSeries(key){
  const B=state.basket;if(B.series.has(key))return B.series.get(key);
  const p=rmapGet(`./data/kamis/${key}.json`).then(d=>Array.isArray(d?.daily)?d.daily.filter(r=>Number.isFinite(r?.[1])):null);
  B.series.set(key,p);return p;
}
function basketColor(v){if(!Number.isFinite(v))return ['#f2f4f7','#101828'];const a=Math.min(1,Math.abs(v)/30);return [obsMix('#f2f4f7',v>=0?'#d03b3b':'#2563c9',a*0.85),a>0.55?'#fff':'#101828']}
async function renderBasket(){
  const box=id('food-section'),B=state.basket,ids=Object.keys(state.kamis?.items||{});
  if(ids.length&&!B.rows){box.replaceChildren(rateEl('p','rmap-note','생활 물가 자료를 불러오는 중…'));   // 1주·1년 전 계산에 가격 줄이 필요해 먼저 받음(30개 약 150KB)
    const got=await Promise.all(ids.map(k=>basketSeries(k)));B.rows=new Map(ids.map((k,i)=>[k,got[i]]));if(state.cat!==BASKET_CAT)return}
  const all=basketItems(k=>B.rows?.get(k));
  box.replaceChildren();
  if(!all.length){box.append(rateEl('p','rate-empty','게시된 생활 물가 자료가 없습니다.'));return}
  const items=all.filter(x=>B.filter==='전체'||x.group===B.filter);
  if(!B.sel||!all.some(x=>x.id===B.sel))B.sel=[...all].sort((a,b)=>Math.abs(b.vsAvg??0)-Math.abs(a.vsAvg??0))[0].id;
  const head=rateEl('div','basket-head');
  head.append(rateBtns([['전체','전체'],...BASKET_GROUPS.map(g=>[g,g])],B.filter,v=>{B.filter=v;renderBasket()}));
  head.append(rateBtns([['avg','평년 대비'],['wk','1주 변화'],['group','분류']],B.sort,v=>{B.sort=v;renderBasket()}));
  const day=state.kamis?.day||all[0].date;
  head.append(rateEl('span','basket-asof',`KAMIS 전국 평균 소매가격 · ${String(day).slice(5).replace('-','.')} 기준`));
  box.append(head);
  const top=rateEl('div','basket-top'),board=rateEl('div','basket-board'),movers=rateEl('div','basket-movers');top.append(board,movers);box.append(top);
  const sorted=[...items].sort(B.sort==='wk'?(a,b)=>(b.wk1??-1e9)-(a.wk1??-1e9):B.sort==='group'?(a,b)=>BASKET_GROUPS.indexOf(a.group)-BASKET_GROUPS.indexOf(b.group)||a.name.localeCompare(b.name,'ko'):(a,b)=>(b.vsAvg??-1e9)-(a.vsAvg??-1e9));
  board.append(rateEl('h3','rate-h','품목 칸 · 색 = 평년 가격 대비(평년 값이 없는 날은 1년 전 대비) · 빨강 비쌈 · 파랑 쌈'));
  const grid=rateEl('div','basket-grid');board.append(grid);
  let lastG='';
  for(const x of sorted){
    if(B.sort==='group'&&x.group!==lastG){lastG=x.group;grid.append(rateEl('div','basket-glabel',x.group))}
    const [bg,fg]=basketColor(x.vsAvg),t=rateEl('button','basket-tile'+(x.id===B.sel?' on':''));t.type='button';
    t.style.background=bg;t.style.color=fg;
    t.append(rateEl('span','basket-name',x.name),rateEl('strong','basket-price',bWon(x.last)),
      rateEl('span','basket-line',`${x.basis} ${bPct(x.vsAvg)} · 1주 ${bPct(x.wk1)}`));
    const sp=rateEl('span','basket-spark');sp.dataset.key=x.id;t.append(sp);
    t.title=`${x.name} ${bWon(x.last)} (${x.date}) · ${x.basis} ${bWon(x.avg??x.yAgo)} 대비 ${bPct(x.vsAvg)} · 1주 전 ${bWon(x.wk)} 대비 ${bPct(x.wk1)}`;
    t.addEventListener('click',()=>{B.sel=x.id;renderBasket()});grid.append(t);
  }
  basketMovers(movers,items);
  const det=rateEl('section','basket-detail');box.append(det);basketDetail(det,all.find(x=>x.id===B.sel));
  box.append(rateEl('p','rmap-note','자료: KAMIS 농산물유통정보(한국농수산식품유통공사), 전국 평균 소매·도매 가격(원). 평년은 KAMIS 가 공시하는 같은 날 평년 가격(최근 5년 중 최고·최저를 뺀 3년 평균)입니다. 품목마다 규격이 다르니 칸 이름의 규격을 보세요. 과거 가격(2016년~)·외식비·가공식품·공공요금은 자료 부문에 건의했습니다(S-관측소-261209-1).'));
  for(const x of items)basketSeries(x.id).then(rows=>{const sp=grid.querySelector(`.basket-spark[data-key="${x.id}"]`);if(!sp||!rows?.length)return;
    const vs=rows.slice(-260).map(r=>r[1]),a=Math.min(...vs),z=Math.max(...vs),s=obsSvg(100,20,x.name+' 최근 1년');
    obsMk(s,'path',{d:vs.map((v,i)=>(i?'L':'M')+(i/(vs.length-1||1)*98+1).toFixed(1)+','+(18-(z>a?(v-a)/(z-a):0.5)*16).toFixed(1)).join(''),fill:'none',stroke:'currentColor','stroke-width':1.2,opacity:0.85});
    sp.replaceChildren(s)});
}
function basketMovers(wrap,items){
  const list=items.filter(x=>Number.isFinite(x.wk1)).sort((a,b)=>b.wk1-a.wk1),up=list.filter(x=>x.wk1>0).slice(0,5),dn=list.filter(x=>x.wk1<0).slice(-5).reverse();
  wrap.append(rateEl('h3','rate-h','이번 주 오르내림 · 1주 전 대비'));
  if(!up.length&&!dn.length){wrap.append(rateEl('p','rmap-note','1주 전 가격이 있는 품목이 없습니다.'));return}
  const mx=Math.max(...[...up,...dn].map(x=>Math.abs(x.wk1)),1);
  const row=(x)=>{const r=rateEl('button','basket-mover');r.type='button';const bar=rateEl('span','basket-mbar '+(x.wk1>=0?'up':'dn'));bar.style.width=(Math.abs(x.wk1)/mx*100).toFixed(0)+'%';
    const track=rateEl('span','basket-mtrack');track.append(bar);r.append(rateEl('span','basket-mname',x.name.replace(/\s*\(.*$/,'')),track,rateEl('b',x.wk1>=0?'up':'down',bPct(x.wk1)));
    r.addEventListener('click',()=>{state.basket.sel=x.id;renderBasket()});return r};
  if(up.length){wrap.append(rateEl('h4',null,'오름'));for(const x of up)wrap.append(row(x))}
  if(dn.length){wrap.append(rateEl('h4',null,'내림'));for(const x of dn)wrap.append(row(x))}
}
async function basketDetail(wrap,x){
  if(!x)return;const B=state.basket,m=x.m;
  const head=rateEl('div','basket-dhead');head.append(rateEl('h3','rate-h',`${x.name} · 최근 1년 소매·도매 가격`));
  const wk=rateEl('button','obs-chip','주차 비교 보기');wk.type='button';
  wk.addEventListener('click',()=>{const cat='macro:'+macroGroup(m);state.food.selected[cat]=x.id;selectCategory(cat)});head.append(wk);wrap.append(head);
  const info=rateEl('p','oil-summary','');wrap.append(info);const area=rateEl('div',null);wrap.append(area);
  const [ret,whs]=await Promise.all([basketSeries(x.id),basketSeries(x.id+'_w')]);
  if(state.cat!==BASKET_CAT||B.sel!==x.id)return;
  if(!ret?.length){area.append(rateEl('p','rmap-note','소매 가격 자료를 불러오지 못했습니다.'));return}
  // 규격: 요약에 없으면(주말 공시) 품목 이름 끝 괄호(예: "(20kg)")와 도매 파일의 unit("원/20kg")에서 읽음
  const wf=await rmapGet(`./data/kamis/${x.id}_w.json`),nameUnit=(/\(([^()]*)\)\s*$/.exec(x.name)||[])[1];
  const ru=bUnitQty(m.retail_unit||nameUnit||m.kind),wu=bUnitQty(m.wholesale?.unit||String(wf?.unit||'').replace(/^원\//,'')||m.wholesale?.kind);
  let factor=null;if(ru&&wu&&ru.t===wu.t&&wu.q>0)factor=ru.q/wu.q;   // 도매 규격을 소매 규격으로 환산
  const w=factor&&whs?.length?whs.map(([d,v])=>[d,v*factor]):null;
  const end=obsT(ret.at(-1)[0]),from=end-366*OBS_DAY,R=ret.filter(r=>obsT(r[0])>=from),Wh=(w||[]).filter(r=>obsT(r[0])>=from);
  const avg=x.avg,yAgo=bRef(m.ref,'1년전')||(m.year_ago?.[1]??null);
  const vals=[...R.map(r=>r[1]),...Wh.map(r=>r[1]),avg].filter(Number.isFinite);let lo=Math.min(...vals),hi=Math.max(...vals);const pad=(hi-lo)*0.08||hi*0.05||1;lo=Math.max(0,lo-pad);hi+=pad;
  const Wd=Math.max(320,Math.min(1400,area.clientWidth||wrap.clientWidth||640)),mob=Wd<560,H=mob?220:260,l=6,r=Wd-6,t=12,b=H-22;   // 끝값은 점 왼쪽 안에(12-15)
  const X=d=>l+(obsT(d)-from)/(end-from)*(r-l),Y=v=>t+(hi-v)/(hi-lo)*(b-t);
  const svg=obsSvg(Wd,H,`${x.name} 최근 1년 소매·도매 가격`);
  for(let k=0;k<=4;k++){const v=lo+(hi-lo)*k/4;obsMk(svg,'line',{x1:l,x2:r,y1:Y(v),y2:Y(v),stroke:'#eef0f3'});obsMk(svg,'text',{x:l+2,y:Y(v)-4,class:'obs-ax obs-ax-in','text-anchor':'start'},Math.round(v).toLocaleString('ko-KR'))}
  for(let mth=0;mth<=12;mth+=mob?3:2){const dt=new Date(end);dt.setUTCMonth(dt.getUTCMonth()-mth,1);const tx=dt.getTime();if(tx>=from)obsMk(svg,'text',{x:l+(tx-from)/(end-from)*(r-l),y:H-6,class:'obs-ax'},String(dt.getUTCFullYear()).slice(2)+'.'+String(dt.getUTCMonth()+1).padStart(2,'0'))}
  if(Wh.length){const wm=new Map(Wh);const pairs=R.filter(r=>wm.has(r[0])).map(r=>[r[0],r[1],wm.get(r[0])]);
    if(pairs.length>1)obsMk(svg,'polygon',{points:[...pairs.map(p=>X(p[0]).toFixed(1)+','+Y(p[1]).toFixed(1)),...pairs.slice().reverse().map(p=>X(p[0]).toFixed(1)+','+Y(p[2]).toFixed(1))].join(' '),fill:'#e7f2ef'});
    obsMk(svg,'path',{d:Wh.map((p,i)=>(i?'L':'M')+X(p[0]).toFixed(1)+','+Y(p[1]).toFixed(1)).join(''),fill:'none',stroke:'#0f766e','stroke-width':1.6})}
  if(Number.isFinite(avg)){obsMk(svg,'line',{x1:l,x2:r,y1:Y(avg),y2:Y(avg),stroke:'#e8590c','stroke-dasharray':'5 4','stroke-width':1.4});obsMk(svg,'text',{x:(l+r)/2,y:Y(avg)-5,class:'oil-lab',fill:'#e8590c','text-anchor':'middle'},'평년 '+Math.round(avg).toLocaleString('ko-KR'))}
  obsMk(svg,'path',{d:R.map((p,i)=>(i?'L':'M')+X(p[0]).toFixed(1)+','+Y(p[1]).toFixed(1)).join(''),fill:'none',stroke:'#0f2742','stroke-width':2,'stroke-linejoin':'round'});
  const e=R.at(-1);obsMk(svg,'circle',{cx:X(e[0]),cy:Y(e[1]),r:4,fill:'#0f2742'});const we=Wh.at(-1),rUp=!we||e[1]>=we[1];   // 위쪽 선의 끝값은 점 위, 아래쪽 선은 점 아래
  obsEndLab(svg,X(e[0]),Y(e[1]),'소매 '+Math.round(e[1]).toLocaleString('ko-KR'),{below:!rUp,t,b});
  if(we)obsEndLab(svg,X(we[0]),Y(we[1]),'도매 '+Math.round(we[1]).toLocaleString('ko-KR'),{below:rUp,t,b,fill:'#0f766e'});
  const ya=R.find(p=>obsT(p[0])>=obsT(e[0])-365*OBS_DAY);if(ya)obsMk(svg,'circle',{cx:X(ya[0]),cy:Y(ya[1]),r:3.5,fill:'#fff',stroke:'#0f2742','stroke-width':1.5});
  area.append(svg);
  const lastW=Wh.length?Wh.at(-1)[1]:null,gap=lastW?(e[1]/lastW-1)*100:null;
  info.textContent=`소매 ${bWon(e[1])} (${e[0]})`+(lastW?` · 도매 ${bWon(lastW)}(소매 규격 환산) · 소매가 도매보다 ${bPct(gap)}`:'')+` · ${x.basis} ${bWon(avg??x.yAgo)} 대비 ${bPct(x.vsAvg)}`+(avg&&yAgo?` · 1년 전 ${bWon(yAgo)}`:'');
  const key=rateEl('div','obs-key');key.append(rateEl('span','basket-key-r','소매'),rateEl('span','basket-key-w','도매(규격 환산)'),rateEl('span','basket-key-band','소매·도매 차이'),rateEl('span','basket-key-avg','평년(점선)'));
  if(!Wh.length)key.append(rateEl('span',null,whs?.length?'소매·도매 규격을 맞출 정보가 없어 도매 선은 뺌(주말 공시 등)':'도매 가격 없음'));
  wrap.append(key);
}

async function refresh(){
  state.rmap.cache.clear();state.pmap.idx=null;
  {const O=state.obs;O.series.clear();O.prep.clear();O.stat.clear();O.stocks=undefined}   // 관측 보고·유가·재정·양국·남북·검색 자료도 새로 받는다 (D-관측소-261208-2)
  state.oil.data=null;state.oil.loading=null;state.fiscal.data=null;state.fiscal.loading=null;state.fiscal.settle=null;state.gdelt.data={};
  state.korea.budget=null;state.korea.acts=null;state.korea.family=null;SEARCH.idx=null;SEARCH.places=null;SEARCH.entries=null;SEARCH.loading=null;          // 네모 지도 자료도 새로 받는다
  state.rates.loading=null;state.rates.rank=null;state.rates.amounts=null;state.rates.series.clear();state.inc.loaded=false;state.tmap.map=undefined;state.smap.latest=null;state.smap.sec=undefined;         // 예금·대출 금리 순위·그래프 자료도 새로
  const button=id('refresh-button');button.disabled=true;button.classList.add('busy');id('refresh-text').textContent='확인 중…';
  const names=['fx','market','etf','fred','ecos','fsc','worldbank','china','pop','customs','deposit','krx','realty','finlife','kamis'];
  const got=await Promise.allSettled(names.map(n=>requestJSON(n==='etf'?'./data/fsc/etf_summary.json':`./data/${n}/summary.json`)));   // ETF: 금융위원회 자료 (네이버·Yahoo 는 쌓기만)
  names.forEach((n,i)=>{state[n]=got[i].status==='fulfilled'?got[i].value:null});
  await incLoad();
  state.wto.data=await requestJSON('./data/wto/trade.json').catch(()=>null);state.wtoReady=!!state.wto.data;   // 무역 칸은 WTO 자료가 있을 때만                                       // 소득·자산 (KOSIS) — 범주 단추를 만들려면 먼저 읽어야 함
  const fx=got[0];
  if(!categories().some(c=>c.id===state.cat))state.cat=HOME_CAT;
  if(!selExists(state.sel))state.sel=fallbackSel();
  renderCategories();renderStatus();renderTiles();renderSelected();renderEtf();renderDataCount();
  if(!selExists(state.sel)){
    id('top-status').textContent='데이터 읽기 실패';id('top-status').className='top-status warn';
    showNotice(`자료 파일을 가져오지 못했습니다. ${fx.reason?.message||''}. Market_Runner의 게시 상태를 확인해 주세요.`);
    renderCombo();
  } else {
    const item=currentItem();
    id('target-title').textContent=item.kind==='fx'?'내 관심 환율':'내 관심 가격';
    id('target-label').textContent=`기준선 입력 (${item.unit})`;
    const t=targetValue();id('target-input').value=t?String(t):'';
    await loadItem(item);
  }
  button.disabled=false;button.classList.remove('busy');id('refresh-text').textContent='자료 새로 고침';
}
async function loadItem(item){
  const currentRequest=++state.requestId;
  const same=()=>currentRequest===state.requestId&&state.sel.kind===item.kind&&state.sel.id===item.id;
  try{
    const data=await requestJSON(item.file);
    if(!same())return;
    if(item.kind==='realty'){
      // 월별 요약에서 고른 지표만 꺼내 그래프 형식([날짜, 값])으로 바꾼다. 신고가 덜 찬 최근 두 달은 뺀다.
      const lim=state.realty?.settled_month||'9999-99';
      if(data.mcol&&!data.monthly){                    // 화면용 판(H-039): 첫 달 + 값 배열 → [달, 값]
        const [y0,m0]=data.ym0.split('-').map(Number),ym=i=>{const t=y0*12+m0-1+i;return `${Math.floor(t/12)}-${String(t%12+1).padStart(2,'0')}`};
        data.monthly=Object.fromEntries(Object.entries(data.mcol).map(([k,v])=>[k,v.map((x,i)=>[ym(i),x])]));
      }
      data.daily=(data.monthly?.[realtyMetric(item.type)[0]]||[]).filter(r=>r[1]!==null&&r[0]<=lim).map(r=>[r[0]+'-01',r[1]]);
    }
    state.data=data;
  }catch(_){
    if(!same())return;
    state.data={daily:[],hourly:[]};
  }
  renderSelected();renderCombo();
}

// ---------------- 국내 ETF ----------------
// 전체 약 1,100개는 순위표로 보여 준다. 분류·검색으로 좁히고, 기준을 골라 정렬한다.
// 줄을 누르면 그 종목 그래프를 그린다. 그래프 자료는 누른 종목 것만 불러온다.
const ETF_SORTS=[['d1','전일 대비'],['w','1주 평균 대비'],['m','1달 평균 대비'],['y','1년 평균 대비'],['lo','10년 최저 대비'],['r3','3개월 수익률'],['ms','시가총액']];
function initEtfControls(){
  const sort=id('etf-sort');
  for(const [k,label] of ETF_SORTS){const o=document.createElement('option');o.value=k;o.textContent=label;sort.appendChild(o)}
  sort.value=ETF_SORTS.some(([k])=>k===state.etfSort)?state.etfSort:'d1';
  sort.addEventListener('change',()=>{state.etfSort=sort.value;safeSet('etfSort',sort.value);state.etfShow=20;renderEtf()});
  id('etf-dir').addEventListener('click',()=>{state.etfDesc=!state.etfDesc;safeSet('etfDesc',state.etfDesc?'desc':'asc');state.etfShow=20;renderEtf()});
  id('etf-search').addEventListener('input',e=>{state.etfQuery=e.target.value.trim();state.etfShow=20;renderEtf()});
  id('etf-more').addEventListener('click',()=>{state.etfShow+=20;renderEtf()});
}
function etfRows(){
  const favs=new Set(etfFavs()??etfDefault());
  const q=state.etfQuery.toLowerCase().replace(/\s+/g,'');
  const key=state.etfSort,dir=state.etfDesc?-1:1;
  return Object.entries(state.etf?.items||{})
    .filter(([c,e])=>(state.etfTab==='all'||(state.etfTab==='fav'?favs.has(c):String(e.t)===state.etfTab))
      &&(!q||c.toLowerCase().includes(q)||String(e.n||'').toLowerCase().replace(/\s+/g,'').includes(q)))
    .sort((a,b)=>{
      const x=a[1][key],y=b[1][key];
      const ox=typeof x==='number'&&Number.isFinite(x),oy=typeof y==='number'&&Number.isFinite(y);
      if(ox!==oy)return ox?-1:1;                       // 값이 없는 종목은 맨 아래
      return ox?(x-y)*dir:0;
    });
}
function etfValueText(key,e){
  if(key==='ms')return typeof e.ms==='number'?(e.ms>=10000?`${(e.ms/10000).toFixed(1)}조`:`${Math.round(e.ms).toLocaleString('ko-KR')}억`):'—';
  return pct(e[key]);
}
function renderEtf(){
  const box=id('etf-panel');
  const on=state.cat===ETF_CAT&&state.etf?.items&&state.etfTab;
  box.hidden=!on;
  if(!on)return;
  id('etf-dir').textContent=state.etfDesc?'높은 순 ▼':'낮은 순 ▲';
  const label=etfCatLabel(state.etfTab);
  const rows=etfRows();
  const favs=new Set(etfFavs()??etfDefault());
  const list=id('etf-list');list.replaceChildren();
  const key=state.etfSort;
  id('etf-title').textContent=`${label} 상품 ${rows.length.toLocaleString('ko-KR')}개`;
  rows.slice(0,state.etfShow).forEach(([code,e],i)=>{
    const row=document.createElement('div');
    row.className='etf-row'+(state.sel.kind==='etf'&&state.sel.id===code?' selected':'');
    const main=document.createElement('button');main.type='button';main.className='etf-main';
    const rank=document.createElement('span');rank.className='etf-rank';rank.textContent=String(i+1);
    const name=document.createElement('span');name.className='etf-name';
    const nm=document.createElement('b');nm.textContent=e.n||code;
    const sub=document.createElement('small');sub.textContent=`${code} · ${state.etf.tabs?.[e.t]||''}${e.c?'':' · 과거 자료 수집 중'}`;
    name.append(nm,sub);
    const price=document.createElement('span');price.className='etf-price';
    price.textContent=typeof e.p==='number'?e.p.toLocaleString('ko-KR'):'—';
    const val=document.createElement('span');val.className='etf-val '+(key==='ms'?'':signClass(e[key]));
    val.textContent=etfValueText(key,e);
    main.append(rank,name,price,val);
    main.addEventListener('click',()=>{
      selectItem(etfItem(code));
      id('combo-section').scrollIntoView({behavior:'smooth',block:'start'});
    });
    const star=document.createElement('button');star.type='button';star.className='etf-star'+(favs.has(code)?' on':'');
    star.textContent=favs.has(code)?'★':'☆';
    star.setAttribute('aria-label',favs.has(code)?'관심 ETF에서 빼기':'관심 ETF에 넣기');
    star.addEventListener('click',()=>toggleFav(code));
    row.append(main,star);
    list.appendChild(row);
  });
  if(!rows.length){const p=document.createElement('p');p.className='etf-empty';p.textContent='조건에 맞는 ETF가 없습니다.';list.appendChild(p)}
  const more=id('etf-more');
  more.hidden=rows.length<=state.etfShow;
  more.textContent=`20개 더 보기 (${Math.min(state.etfShow,rows.length)}/${rows.length})`;
  id('etf-head-val').textContent=ETF_SORTS.find(([k])=>k===key)?.[1]||'';
}
// ETF 범주의 위쪽 칸: 관심 ETF, 전체, 네이버 분류 7개. 칸을 누르면 그 분류의 상품 목록이 아래에 펼쳐진다.
function etfCatLabel(k){
  if(k==='fav')return '관심 ETF';
  if(k==='all')return '전체 ETF';
  return state.etf?.tabs?.[k]||'기타';
}
function median(arr){
  const v=arr.filter(x=>typeof x==='number'&&Number.isFinite(x)).sort((a,b)=>a-b);
  if(!v.length)return null;
  const m=v.length>>1;return v.length%2?v[m]:(v[m-1]+v[m])/2;
}
function renderEtfCats(){
  id('list-title').textContent='ETF 분류';
  id('list-desc').textContent='분류를 누르면 그 분류의 상품 목록이 아래에 펼쳐집니다. 칸의 % 는 그 분류 상품들의 전일 대비 중앙값입니다. ☆로 관심 ETF를 고릅니다(이 브라우저에만 저장).';
  id('list-unit').hidden=true;
  id('list-more').hidden=true;
  const grid=id('currency-grid');grid.replaceChildren();grid.classList.add('etf-cats');
  const items=state.etf?.items||{};
  const favs=new Set(etfFavs()??etfDefault());
  const keys=['fav','all',...Object.keys(state.etf?.tabs||{})];
  for(const k of keys){
    const list=Object.entries(items).filter(([c,e])=>k==='all'||(k==='fav'?favs.has(c):String(e.t)===k)).map(([,e])=>e);
    if(!list.length&&k!=='fav')continue;
    const on=state.etfTab===k;
    const btn=document.createElement('button');btn.type='button';
    btn.className='etf-cat'+(on?' selected':'');
    btn.setAttribute('aria-expanded',on?'true':'false');
    const up=list.filter(e=>e.d1>0).length,down=list.filter(e=>e.d1<0).length;
    const med=median(list.map(e=>e.d1));
    const ms=list.reduce((t,e)=>t+(e.ms||0),0);
    const name=document.createElement('span');name.className='etf-cat-name';
    name.textContent=`${k==='fav'?'★ ':''}${etfCatLabel(k)}`;
    const cnt=document.createElement('small');cnt.textContent=`${list.length}개`;
    name.appendChild(cnt);
    const mid=document.createElement('b');mid.className='etf-cat-med '+signClass(med);mid.textContent=pct(med);
    const sub=document.createElement('span');sub.className='etf-cat-sub';
    sub.innerHTML=`<span class="up">▲${up}</span> <span class="down">▼${down}</span> · ${ms>=10000?(ms/10000).toFixed(1)+'조':Math.round(ms).toLocaleString('ko-KR')+'억'}`;
    const arrow=document.createElement('i');arrow.className='etf-cat-arrow';arrow.textContent=on?'▲':'▼';
    btn.append(name,mid,sub,arrow);
    btn.addEventListener('click',()=>{
      state.etfTab=on?'':k;safeSet('etfTab',state.etfTab);state.etfShow=20;state.etfQuery='';id('etf-search').value='';
      renderEtfCats();renderEtf();renderPicker();
      if(!on)id('etf-panel').scrollIntoView({behavior:'smooth',block:'start'});
    });
    grid.appendChild(btn);
  }
}
function renderOtherStatus(){
  const top=id('top-status');
  if(String(state.cat).startsWith('hub:')){setTop(state.realty?.generated_at,'건축HUB 자료 준비 중',false);showNotice('');return}
  if(isPmap(state.cat)){
    const s=state.pop,t=inKorea(s?.generated_at,true),ok=!!state.pmap.idx;
    setTop(s?.generated_at,`주민등록 인구 ${t} 수집`,ok);
    id('footer-updated').textContent=`마지막 수집 실행 ${t}`;
    showNotice(ok?'':'인구 지도 자료(시군구·읍면동)는 관제기가 받는 중입니다. 한 달에 한 번, 약 550번 요청해 만듭니다.');
    return;
  }
  if(isRealtyCat(state.cat)||isRmap(state.cat)){
    const s=state.realty;
    const t=inKorea(s?.generated_at,true);
    const pr=s?.progress||{};
    const done=Object.values(pr).reduce((a,v)=>a+v[0],0),total=Object.values(pr).reduce((a,v)=>a+v[1],0);
    setTop(s?.generated_at,`실거래 ${t} 수집`,!(done<total));
    id('footer-updated').textContent=`마지막 수집 실행 ${t}`;
    showNotice(done<total?`과거 실거래 자료 수집 중: ${(done/total*100).toFixed(1)}% (${done.toLocaleString('ko-KR')}/${total.toLocaleString('ko-KR')}, 시군구·월 단위, 최근 달부터). 관제기 부담을 줄이려고 나눠서(약 2~3주) 받습니다. 시도·전국 값은 그 안의 시군구를 모두 받은 달만 계산합니다.`:'');
    return;
  }
  const items=itemsOf(state.cat);
  const kinds=[...new Set(items.map(i=>i.kind))];
  const s=kinds.map(k=>state[k]).filter(Boolean);
  const last=s.map(x=>x.generated_at).filter(Boolean).sort().pop(),t=last?inKorea(last,true):'—';   // 빈 시각은 빼고 (D-관측소-261208-2)
  const ok=items.filter(i=>state[i.kind]?.items?.[i.id]?.last).length;
  const errs=s.reduce((a,x)=>a+(x.errors?.length||0),0);
  setTop(last,`${ok}/${items.length} 항목 · ${t} 수집`,ok===items.length);
  id('footer-updated').textContent=`마지막 수집 실행 ${t}`;
  showNotice(ok===items.length?'':`지표 수집 ${ok}/${items.length}종 성공${errs?` · 오류 ${errs}건`:''}`);
}
function renderEtfStatus(){
  const top=id('top-status'),s=state.etf;
  if(!s?.generated_at){top.textContent='최초 수집 필요';top.className='top-status warn';showNotice('');return}
  const t=inKorea(s.generated_at,true);
  setTop(s.generated_at,`${s.count}개 · ${t} 수집`,!s.pending);
  id('footer-updated').textContent=`마지막 수집 실행 ${t}`;
  showNotice(s.pending?`ETF 과거 자료 수집 중: ${s.with_history}/${s.count}개 완료. 관제기 부담을 줄이려고 하루 300개씩 나눠 받습니다. 끝나지 않은 종목은 평균 대비·10년 최저가 비어 있습니다.`:'');
}

// ---------------- 그래프 ----------------
// 장기와 단기를 한 그래프에 겹쳐 그린다.
//  - 세로 눈금(값)은 두 선이 함께 쓴다. 같은 높이는 같은 값이다.
//  - 가로 눈금(날짜)은 따로 쓴다. 검은 선(장기)은 아래쪽 날짜, 빨간 선(단기)은 위쪽 날짜를 따른다.
//  - 환율의 단기 선은 시간별 자료, 시장 지표의 단기 선은 일별 자료의 최근 구간이다.
const COLORS={daily:{color:'#111827',soft:'rgba(17,24,39,.5)'},hourly:{color:'#d34b58',soft:'#d34b5866'}};
const SOURCE_NAME={kamis:'KAMIS 농산물유통정보 (한국농수산식품유통공사, 전국 평균 소매가격) — 약관 미확인 자료, 요청 시 비공개',finlife:'금융감독원 금융상품 통합비교공시',fx:'Source: ECB statistics',market:'Yahoo Finance 일별 종가',etf:'금융위원회 증권상품시세 (공공데이터포털)',
  fred:'FRED (미국 세인트루이스 연준)',ecos:'한국은행 ECOS',china:'한국은행 ECOS 국제 통계·Yahoo Finance',pop:'행정안전부 주민등록 인구',deposit:'출처: 신협중앙회 예금 금리비교·새마을금고중앙회 금고별 금리안내 (약관 미확인 자료, 요청 시 비공개)',customs:'관세청 품목별 국가별 수출입',fsc:'금융위원회 지수·채권 시세 (공공데이터포털)',worldbank:'세계은행 원자재 가격 (Pink Sheet)',krx:'한국거래소(KRX) 석유시장 일별매매정보',bond:'금융위원회 채권발행정보(한국예탁결제원)',realty:'국토교통부 실거래가 월별 요약'};
// 선을 잇는 최대 간격: 이보다 멀리 떨어진 점은 잇지 않는다 (빠진 구간 표시)
const GAP_DAYS={D:6,W:15,M:70,Q:200,A:400};
function seriesOf(chart){
  const kind=state.sel.kind,fx=kind==='fx';
  const gap=(GAP_DAYS[currentItem().freq||'D']||6)*86400000;
  // 환율 (2026-11-27): 유럽중앙은행(ECB) 기준환율. 유로/원은 ECB 원래 값, 그 밖의 통화는 유로를 거친 교차환율. 시간별 시세(Yahoo)는 게시하지 않아 단기 선도 일별 값
  const fxSrc=fx?(state.sel.id==='EUR'?'Source: ECB statistics':'Source: ECB statistics · ECB 기준 환율로 계산'):'';
  const fxHourly=fx&&Array.isArray(state.data?.hourly)&&state.data.hourly.length>0;
  if(chart==='daily')return {...COLORS.daily,label:'장기',raw:'daily',gap,withTime:false,source:fx?fxSrc:(MACRO.includes(kind)&&state.data?.source)||SOURCE_NAME[kind]||''};   // 지표 파일에 출처가 있으면 그것을 쓴다 (최저임금 등)
  return {...COLORS.hourly,label:'단기',raw:fxHourly?'hourly':'daily',gap:fxHourly?5*3600000:gap,withTime:fxHourly,
    source:fx?fxSrc:SOURCE_NAME[kind]||''};
}
function allRows(chart){
  const raw=state.data?.[seriesOf(chart).raw];
  const mult=currentItem().mult;
  return (Array.isArray(raw)?raw:[]).map(r=>[parsedTimestamp(r[0]),Number(r[1])*mult])
    .filter(([t,v])=>Number.isFinite(t)&&(MACRO.includes(state.sel.kind)?Number.isFinite(v):validNumber(v))).sort((a,b)=>a[0]-b[0]);
}
function getChartRows(chart){
  // 그래프는 한국 시각으로 어제까지만 그린다. 오늘 값은 현황 목록에만 나온다.
  const kstNow=new Date(Date.now()+9*3600000);
  const kstTodayStartUTC=Date.UTC(kstNow.getUTCFullYear(),kstNow.getUTCMonth(),kstNow.getUTCDate())-9*3600000;
  const cutoff=new Date();
  if(chart==='daily')cutoff.setFullYear(cutoff.getFullYear()-state.dailyYears);
  else cutoff.setTime(kstTodayStartUTC-state.hourlyDays*86400000);
  return allRows(chart).filter(([t])=>t>=cutoff.getTime()&&t<kstTodayStartUTC);
}

function formatForAxis(v){
  if(Math.abs(v)>=1000)return Math.round(v).toLocaleString('ko-KR');
  if(Math.abs(v)>=100)return v.toFixed(1);
  if(Math.abs(v)>=10)return v.toFixed(2);
  return v.toFixed(3);
}

// 이동평균: 그 시점까지 최근 N일 동안의 값을 평균한 것. 장기 100일, 단기 10일.
// 화면에 보이는 기간보다 앞선 자료까지 써서 계산한다. N일치 자료가 차지 않은 앞부분은 그리지 않는다.
const MA_DAYS={daily:100,hourly:10};
function movingAverage(chart,visible){
  const all=allRows(chart);
  if(!all.length||!visible.length)return [];
  const W=MA_DAYS[chart]*86400000,first=all[0][0];
  const sums=[0];
  for(const [,v] of all)sums.push(sums[sums.length-1]+v);
  let lo=0,hi=-1;const out=[];
  for(const [t] of visible){
    while(hi+1<all.length&&all[hi+1][0]<=t)hi++;
    while(lo<=hi&&all[lo][0]<=t-W)lo++;
    if(t-W<first||hi<lo)continue;
    out.push([t,(sums[hi+1]-sums[lo])/(hi-lo+1)]);
  }
  return out;
}
function sharedRange(lists){
  let min=Infinity,max=-Infinity;
  for(const rows of lists)for(const [,v] of rows){if(v<min)min=v;if(v>max)max=v}
  if(min===Infinity)return null;
  const pad=Math.max((max-min)*.08,Math.abs(max)*.004,0.0001);
  return {yMin:min>=0?Math.max(0,min-pad):min-pad,yMax:max+pad};   // 음수 값(금리차 등)은 0 아래까지 그린다
}
function buildScale(rows,space,plotW,plotH,range){
  if(!rows.length||!range)return null;
  const minT=rows[0][0],maxT=rows[rows.length-1][0];
  const {yMin,yMax}=range;
  return {minT,maxT,yMin,yMax,
    x:t=>space.left+(maxT===minT?0.5:(t-minT)/(maxT-minT))*plotW,
    y:p=>space.top+(yMax-p)/(yMax-yMin)*plotH};
}
function nearestIndex(rows,t){
  let lo=0,hi=rows.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid][0]<t)lo=mid+1;else hi=mid}
  return lo===0?0:lo===rows.length?rows.length-1:(t-rows[lo-1][0]<rows[lo][0]-t?lo-1:lo);
}
// 그래프 날짜 눈금 (한국 날짜 기준, 달력에 맞춘 고른 간격)
//  - 장기(아래쪽): 20년은 4년, 10년은 2년, 5년은 1년, 3년은 6개월, 1년은 3개월마다
//  - 단기(위쪽): 1년은 분기(3개월), 6개월·3개월은 1개월, 1개월은 1주(월요일), 1주는 1일마다
const KST_MS=9*3600000;
function kstParts(t){const d=new Date(t+KST_MS);return {y:d.getUTCFullYear(),m:d.getUTCMonth(),d:d.getUTCDate(),w:d.getUTCDay()}}
function kstTime(y,m,d){return Date.UTC(y,m,d)-KST_MS}
function tickRule(chart){
  if(chart==='daily'){
    const yrs=state.dailyYears;
    return yrs>=20?{unit:'year',step:4}:yrs>=10?{unit:'year',step:2}:yrs>=5?{unit:'year',step:1}:yrs>=3?{unit:'month',step:6}:{unit:'month',step:3};
  }
  const days=state.hourlyDays;
  return days>=365?{unit:'month',step:3}:days>=90?{unit:'month',step:1}:days>=30?{unit:'week',step:1}:{unit:'day',step:1};
}
function makeTicks(minT,maxT,rule){
  const out=[];const p=kstParts(minT);
  if(rule.unit==='year'){
    let y=p.y;if(kstTime(y,0,1)<minT)y++;
    while(y%rule.step!==0)y++;
    for(;kstTime(y,0,1)<=maxT;y+=rule.step)out.push(kstTime(y,0,1));
  }else if(rule.unit==='month'){
    let y=p.y,m=p.m;if(kstTime(y,m,1)<minT){m++;}
    while(m%rule.step!==0)m++;
    for(;;m+=rule.step){const t=kstTime(y+Math.floor(m/12),m%12,1);if(t>maxT)break;out.push(t)}
  }else{
    let t=kstTime(p.y,p.m,p.d);if(t<minT)t+=86400000;
    if(rule.unit==='week')while(kstParts(t).w!==1)t+=86400000;     // 월요일
    const gap=(rule.unit==='week'?7:1)*86400000*rule.step;
    for(;t<=maxT;t+=gap)out.push(t);
  }
  return out;
}
function tickLabel(t,rule,chart){
  const p=kstParts(t),mm=String(p.m+1).padStart(2,'0'),dd=String(p.d).padStart(2,'0');
  if(rule.unit==='year')return String(p.y);
  if(rule.unit==='month')return `${String(p.y).slice(2)}.${mm}`;          // 예: 24.07
  return `${mm}.${dd}`;
}
function renderCombo(){
  const canvas=id('combo-chart');if(!canvas)return;
  const wrap=id('combo-chart-wrap');
  const width=Math.max(10,Math.round(wrap.clientWidth));
  const height=Math.max(10,Math.round(wrap.clientHeight));
  const dpr=Math.min(window.devicePixelRatio||1,2);
  canvas.width=width*dpr;canvas.height=height*dpr;
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,width,height);
  const item=currentItem();
  const SERIES={daily:seriesOf('daily'),hourly:seriesOf('hourly')};
  const mobile=width<480;
  const side=mobile?6:10;                    // 세로 눈금 숫자는 그래프 안쪽에 적으므로 왼쪽 여백이 거의 없다
  const space={left:side,right:mobile?8:12,top:32,bottom:34};   // 오른쪽 눈금은 왼쪽과 같아서 없앰
  const AXIS_FONT=(mobile?'12px':'13px')+' system-ui,sans-serif';
  const plotW=Math.max(1,width-space.left-space.right);
  const plotH=Math.max(1,height-space.top-space.bottom);
  const rows={daily:getChartRows('daily'),hourly:getChartRows('hourly')};
  const ma={daily:movingAverage('daily',rows.daily),hourly:movingAverage('hourly',rows.hourly)};
  const range=sharedRange([rows.daily,rows.hourly,ma.daily,ma.hourly]);
  const scale={daily:buildScale(rows.daily,space,plotW,plotH,range),hourly:buildScale(rows.hourly,space,plotW,plotH,range)};
  state.combo={rows,scale,space,plotW,plotH,width,height};
  updateStats('daily',rows.daily);updateStats('hourly',rows.hourly);
  const tooltip=id('combo-tooltip');
  const cap=id('combo-caption');
  if(!scale.daily&&!scale.hourly){
    ctx.fillStyle='#728199';ctx.font='15px system-ui,sans-serif';ctx.textAlign='center';
    ctx.fillText('수집된 자료가 없습니다',width/2,height/2-8);
    ctx.font='13px system-ui,sans-serif';
    ctx.fillText('자료 수집 완료 후 그래프가 표시됩니다',width/2,height/2+15);
    tooltip.hidden=true;
    cap.textContent='자료 없음 · 공개 API가 제공하지 않는 구간은 임의 보정하지 않습니다.';
    return;
  }
  // 세로 눈금: 두 선이 함께 쓰므로 왼쪽에만 적는다.
  ctx.font=AXIS_FONT;ctx.lineWidth=1;
  for(let i=0;i<=4;i++){
    const yp=space.top+plotH*i/4;
    const label=formatForAxis(range.yMax-(range.yMax-range.yMin)*i/4);
    ctx.beginPath();ctx.strokeStyle='#e7ebf0';ctx.moveTo(space.left,yp);ctx.lineTo(width-space.right,yp);ctx.stroke();
  }
  // 세로 눈금 숫자는 선을 다 그린 뒤 그래프 안에 적는다 (아래 drawAxisLabels).
  const drawAxisLabels=()=>{
    ctx.font=AXIS_FONT;ctx.textAlign='left';
    for(let i=0;i<=4;i++){
      const yp=space.top+plotH*i/4;
      const label=formatForAxis(range.yMax-(range.yMax-range.yMin)*i/4);
      const ty=i===0?yp+15:yp-5;              // 맨 위 숫자는 줄 아래, 나머지는 줄 위
      const tw=ctx.measureText(label).width;
      ctx.fillStyle='rgba(255,255,255,.8)';ctx.fillRect(space.left+2,ty-12,tw+6,16);
      ctx.fillStyle='#5f6d80';ctx.fillText(label,space.left+5,ty);
    }
  };
  // 회색 띠: 단기 선이 보여 주는 기간이 장기 그래프(위쪽 날짜)에서 어디인지 표시한다.
  // 단기를 6개월로 줄이면 띠도 6개월만큼으로 줄어든다. 세로로는 그래프 칸 전체를 칠한다.
  if(scale.daily&&scale.hourly){
    const from=Math.max(scale.hourly.minT,scale.daily.minT),to=Math.min(scale.hourly.maxT,scale.daily.maxT);
    if(to>=from){
      const x1=Math.min(scale.daily.x(from),space.left+plotW-4),x2=Math.max(scale.daily.x(to),x1+4);
      ctx.fillStyle='rgba(120,132,150,.18)';
      ctx.fillRect(x1,space.top,Math.min(x2,space.left+plotW)-x1,plotH);
    }
  }
  // 날짜: 위쪽은 장기, 아래쪽은 단기 기준.
  // 날짜: 아래쪽은 장기(검정), 위쪽은 단기(빨강). 겹치는 글자는 건너뛴다.
  for(const chart of ['daily','hourly']){
    const s=scale[chart];if(!s)continue;
    const rule=tickRule(chart);
    const y=chart==='daily'?height-10:space.top-11;
    ctx.fillStyle=SERIES[chart].color;
    let lastRight=-Infinity;
    for(const t of makeTicks(s.minT,s.maxT,rule)){
      const label=tickLabel(t,rule,chart);
      const w=ctx.measureText(label).width;
      const xp=s.x(t);
      let left=xp-w/2;
      left=Math.max(space.left,Math.min(left,width-space.right-w));   // 양 끝에서 잘리지 않게
      if(left<lastRight+8)continue;
      ctx.textAlign='left';ctx.fillText(label,left,y);
      // 눈금 자리를 짧은 선으로 표시
      ctx.beginPath();ctx.strokeStyle=SERIES[chart].soft;ctx.lineWidth=1;
      const y0=chart==='daily'?space.top+plotH:space.top;
      ctx.moveTo(xp,y0);ctx.lineTo(xp,y0+(chart==='daily'?5:-5));ctx.stroke();
      lastRight=left+w;
    }
  }
  // 이동평균선(점선, 선과 같은 색)과 관심 기준선(보라색).
  for(const chart of ['daily','hourly']){
    const s=scale[chart];if(!s||!ma[chart].length)continue;
    let previous=null;
    ctx.beginPath();ctx.strokeStyle=SERIES[chart].soft;ctx.setLineDash([5,4]);ctx.lineWidth=1.4;
    for(const [t,v] of ma[chart]){
      if(previous===null || t-previous>SERIES[chart].gap)ctx.moveTo(s.x(t),s.y(v));
      else ctx.lineTo(s.x(t),s.y(v));
      previous=t;
    }
    ctx.stroke();ctx.setLineDash([]);
  }
  const userTarget=targetValue();
  let targetDrawn=false;
  if(userTarget && userTarget>=range.yMin && userTarget<=range.yMax){
    const yy=space.top+(range.yMax-userTarget)/(range.yMax-range.yMin)*plotH;targetDrawn=true;
    ctx.beginPath();ctx.strokeStyle='#ad74ca';ctx.lineWidth=1.4;ctx.setLineDash([2,4]);
    ctx.moveTo(space.left,yy);ctx.lineTo(space.left+plotW,yy);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle='#8d4fb0';ctx.font='12px system-ui,sans-serif';ctx.textAlign='left';
    ctx.fillText('관심 기준선',space.left+4,yy-4);
    ctx.font=AXIS_FONT;
  }
  // 선: 빠진 날짜·시간은 잇지 않는다.
  for(const chart of ['daily','hourly']){
    const s=scale[chart];if(!s)continue;
    let previous=null;
    ctx.beginPath();ctx.lineWidth=chart==='daily'?1.9:1.6;ctx.strokeStyle=SERIES[chart].color;ctx.lineJoin='round';
    for(const [t,v] of rows[chart]){
      if(previous===null || t-previous>SERIES[chart].gap)ctx.moveTo(s.x(t),s.y(v));
      else ctx.lineTo(s.x(t),s.y(v));
      previous=t;
    }
    ctx.stroke();
    if(rows[chart].length===1){
      ctx.beginPath();ctx.arc(s.x(rows[chart][0][0]),s.y(rows[chart][0][1]),3,0,Math.PI*2);ctx.fillStyle=SERIES[chart].color;ctx.fill();
    }
  }
  drawAxisLabels();
  // 터치한 위치: 손가락에 가까운 선 하나에만 동그라미와 값을 표시한다.
  const hoverChart=scale[state.hoverChart]?state.hoverChart:(scale.daily?'daily':'hourly');
  if(state.hoverP!==null&&scale[hoverChart]){
    const s=scale[hoverChart];
    const r=rows[hoverChart][nearestIndex(rows[hoverChart],s.minT+(s.maxT-s.minT)*state.hoverP)];
    const xx=s.x(r[0]),yy=s.y(r[1]);
    ctx.beginPath();ctx.strokeStyle='#8898aa';ctx.lineWidth=1;ctx.setLineDash([3,4]);
    ctx.moveTo(xx,space.top);ctx.lineTo(xx,space.top+plotH);ctx.stroke();ctx.setLineDash([]);
    ctx.beginPath();ctx.arc(xx,yy,4.6,0,2*Math.PI);ctx.fillStyle='#fff';ctx.fill();
    ctx.strokeStyle=SERIES[hoverChart].color;ctx.lineWidth=2.2;ctx.stroke();
    tooltip.replaceChildren();
    const line=document.createElement('div');
    const dot=document.createElement('i');dot.style.background=SERIES[hoverChart].color;
    line.append(dot,`${SERIES[hoverChart].label} ${inKorea(new Date(r[0]).toISOString(),SERIES[hoverChart].withTime)} · ${(item.kind==='fx'||item.kind==='market'||item.kind==='etf')?prettyRate(r[1]):prettyValue(r[1])}${item.suffix}`);
    tooltip.appendChild(line);
    tooltip.hidden=false;
    const tw=tooltip.offsetWidth||200;
    tooltip.style.left=Math.max(2,Math.min(width-tw-2,xx+(xx>width/2?-tw-10:10)))+'px';
    tooltip.style.top=(space.top+4)+'px';
  } else tooltip.hidden=true;
  const span=(chart)=>{
    const s=scale[chart];
    return s?`${inKorea(new Date(s.minT).toISOString())} ~ ${inKorea(new Date(s.maxT).toISOString(),SERIES[chart].withTime)}`:'자료 없음';
  };
  cap.textContent=`장기(검정): ${SERIES.daily.source} · ${span('daily')} / 단기(빨강): ${SERIES.hourly.source} · ${span('hourly')} · 회색 띠는 장기 그래프에서 단기 구간의 위치 · 점선은 이동평균(장기 ${MA_DAYS.daily}일, 단기 ${MA_DAYS.hourly}일)${targetDrawn?' · 보라색 점선은 관심 기준선':''} · 터치하여 시점 확인`;
}
function updateStats(chart,rows){
  const cells=id(chart+'-stats').querySelectorAll('strong');
  if(!rows.length){cells.forEach(x=>x.textContent='—');return}
  let min=Infinity,max=-Infinity,total=0;
  for(const [,v] of rows){min=Math.min(min,v);max=Math.max(max,v);total+=v}
  const f=['fx','market','etf'].includes(state.sel.kind)?prettyRate:prettyValue;
  const vals=[f(min),f(total/rows.length),f(max),rows.length.toLocaleString('ko-KR')];
  cells.forEach((cell,index)=>cell.textContent=vals[index]);
}
function onPointer(e){
  const info=state.combo;if(!info||(!info.scale.daily&&!info.scale.hourly))return;
  const rect=e.currentTarget.getBoundingClientRect();
  const p=Math.max(0,Math.min(1,(e.clientX-rect.left-info.space.left)/info.plotW));
  // 손가락 높이에 더 가까운 선을 고른다.
  const py=e.clientY-rect.top;
  let best=null,bestGap=Infinity;
  for(const chart of ['daily','hourly']){
    const s=info.scale[chart];if(!s)continue;
    const rows=info.rows[chart];
    const r=rows[nearestIndex(rows,s.minT+(s.maxT-s.minT)*p)];
    const gap=Math.abs(s.y(r[1])-py);
    if(gap<bestGap){bestGap=gap;best=chart}
  }
  if(state.hoverP!==p||state.hoverChart!==best){state.hoverP=p;state.hoverChart=best;renderCombo()}
}


// ---------------- 부동산 가격 분포 (네모 지도, v2 2026-11-26) ----------------
// 부동산의 기본 화면. 아파트·연립·다세대·토지 각각:
// 왼쪽: 네모 칸(시도 → 시군구 → 법정동 → 단지/건물/지목). 칸 크기는 고른 연도의 거래 건수.
// 오른쪽: ㎡당 가격 분포 곡선(가로 ㎡당 가격, 세로 거래 비중). 곡선 아래 점 하나가 거래 하나(연도마다 색·모양이 다름).
// 아래: 점을 누르거나 맨 아래 칸을 고르면 그 단지(건물·지목)의 장기 추이. 환율 그래프처럼 아래 날짜는 전체 기간,
//       위 날짜는 최근 구간, 회색 띠는 최근 구간의 위치.
const RMAP_PREFIX='rmap:';
// 소분류: [자료 이름, 이름, 맨 아래 단계 이름]. 단독·다가구는 이름이 없어 맨 아래가 주택 유형(단독/다가구)
// 주택 종류(소분류)와 거래 유형(매매·전세·월세)을 따로 고른다 (2026-11-26). 마지막 단계 이름(단독·다가구는 법정동까지)
const RMAP_BASES=[['apt','아파트','단지'],['offi','오피스텔','건물'],['rh','빌라(연립·다세대)','건물'],['sh','단독·다가구',null],['land','토지','지목']];
const RMAP_DEALS=[['trade','매매'],['jeonse','전세'],['wolse','월세']];
const rmapKindOf=(b,d)=>b==='land'?'land':`${b}_${d}`;
const rmapUnitWon=()=>state.rmap.deal==='wolse'?1:10000;          // 분포 값 1 = 몇 원 (월세는 원/㎡, 나머지는 만원/㎡)
const isRmap=c=>String(c).startsWith(RMAP_PREFIX);
const RMAP_CAT=RMAP_PREFIX+'price';                   // 중분류 '가격'
const RMAP_COLORS=['#1f6feb','#d1495b','#2a9d8f','#e9a03b','#7b5ea7','#5c677d'];
const RMAP_SHAPES=['circle','triangle','square','diamond','ring','cross'];
state.rmap={kind:'apt_trade',base:'apt',deal:'trade',path:[],years:null,idx:null,pop:null,cache:new Map(),view:null,hoverX:null,dots:[],
  long:null,longMode:'price',longShort:12,longHide:new Set(),longHover:null};
const rmapKindLabel=()=>{const r=state.rmap;return (RMAP_BASES.find(x=>x[0]===r.base)?.[1]||r.base)+(r.base==='land'?'':' '+(RMAP_DEALS.find(x=>x[0]===r.deal)?.[1]||''))};
const rmapLeafLabel=()=>RMAP_BASES.find(x=>x[0]===state.rmap.base)?.[2];
const rmapMaxDepth=()=>rmapLeafLabel()?4:3;          // 단독·다가구는 법정동까지
async function rmapGet(path){
  const c=state.rmap.cache;
  if(c.has(path))return c.get(path);
  const p=requestJSON(path).catch(()=>{c.delete(path);return null});   // 실패는 기억하지 않는다 (자료가 나중에 생기면 다시 받음)
  c.set(path,p);
  return p;
}
function rmapCounts(){return state.rmap.idx?.counts?.[state.rmap.kind]||{}}
function rmapYearsOf(path){
  const counts=rmapCounts();
  const sggs=path.length>=2?[path[1]]:Object.keys(counts).filter(c=>!path.length||c.slice(0,2)===path[0]);
  const ys=new Set();
  for(const s of sggs)for(const [y,n] of Object.entries(counts[s]||{}))if(n)ys.add(y);
  return [...ys].sort();
}
function rmapCount(sggs,years){
  const counts=rmapCounts();
  let n=0;for(const s of sggs)for(const y of years)n+=counts[s]?.[y]||0;
  return n;
}
function rmapSel(path){
  const all=rmapYearsOf(path);
  let ys=[...(state.rmap.years||[])].filter(y=>all.includes(y)).sort();
  if(!ys.length&&all.length){const last=all.at(-1);ys=[last];const back=String(+last-5);if(all.includes(back))ys.unshift(back)}
  return {all,ys};
}
// 네모 칸 배치 (squarified treemap)
function squarify(items,x,y,w,h){
  const out=[];const total=items.reduce((a,b)=>a+b.v,0);
  if(!total||w<=0||h<=0)return out;
  let rest=items.filter(i=>i.v>0).map(i=>({...i,a:i.v/total*w*h}));
  const worst=(row,len)=>{const s=row.reduce((a,b)=>a+b.a,0);const mx=Math.max(...row.map(r=>r.a)),mn=Math.min(...row.map(r=>r.a));return Math.max(len*len*mx/(s*s),s*s/(len*len*mn))};
  while(rest.length){
    const len=Math.min(w,h);let row=[rest[0]];let i=1;
    while(i<rest.length&&worst([...row,rest[i]],len)<=worst(row,len)){row.push(rest[i]);i++}
    const s=row.reduce((a,b)=>a+b.a,0);
    if(w>=h){const cw=s/h;let cy=y;for(const r of row){const rh=r.a/cw;out.push({...r,x,y:cy,w:cw,h:rh});cy+=rh}x+=cw;w-=cw}
    else{const rh=s/w;let cx=x;for(const r of row){const cw=r.a/rh;out.push({...r,x:cx,y,w:cw,h:rh});cx+=cw}y+=rh;h-=rh}
    rest=rest.slice(i);
  }
  return out;
}
// 거래 점 파일 (H-039): 옛 해는 (단지, 달, 가격 구간, 면적 구간)별 건수(v:2)로 올라온다. 시군구 이름 파일(names.json)과 합쳐 점으로 펼친다.
// 건수는 정확, 가격은 구간 가운데 값(2% 구간이면 ±1%), 면적은 구간 값. 일·층·거래 유형은 없다.
async function rmapDist(kind,sgg,y){
  const path=`./data/realty/dist/${kind}/${sgg}/${y}.json`,f=await rmapGet(path);
  if(f?.v!==2)return f;
  const c=state.rmap.cache,key='v2:'+path;if(c.has(key))return c.get(key);
  const nm=await rmapGet(`./data/realty/dist/${kind}/${sgg}/names.json`);if(!nm)return null;
  const k=[],m=[],p=[],a=[];
  for(let i=0;i<f.n.length;i++){const pv=Math.round(Math.exp(f.b[i]*f.w)),av=f.ab[i]*f.aw;for(let j=0;j<f.n[i];j++){k.push(f.k[i]);m.push(f.m[i]);p.push(pv);a.push(av)}}
  const out={d:nm.d,c:nm.c,k,m,p,a,approx:{w:f.w,aw:f.aw}};c.set(key,out);return out;
}
async function rmapSggData(sgg,years){
  const k=state.rmap.kind;
  const files=await Promise.all(years.map(y=>rmapDist(k,sgg,y)));
  return years.map((y,i)=>({year:y,f:files[i]})).filter(x=>x.f);
}
// 고른 지역의 해별 ㎡당 가격 목록과, 다음 단계 칸 목록 (칸 크기 = 거래 건수)
// ---- 월 고르기 (2026-11-26): 고른 달을 고른 해마다 똑같이 적용 ----
const RMAP_ALL_MONTHS=[1,2,3,4,5,6,7,8,9,10,11,12];
const rmapMonthSet=()=>state.rmap.months||new Set(RMAP_ALL_MONTHS);
function rmapRecentMonths(){                         // 신고가 덜 끝난 최근 두 달 (이번 달·지난달)
  const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',month:'numeric'}).formatToParts(new Date());
  const m=+p.find(x=>x.type==='month').value;return new Set([m,m===1?12:m-1]);
}
// 시도·전국 칸용 분포 파일: 지역 → 월 → 로그 칸 건수
async function rmapHist(y,file){return rmapGet(`./data/realty/dist/${state.rmap.kind}/area/kids_${y}_${file}.json`)}
function rmapHistStat(h,w,months){                    // 고른 달을 합친 분포 → {n, md(㎡당 중위)}
  if(!h)return null;
  const cnt=new Map();let n=0;
  for(const m of months){const x=h[m];if(!x)continue;let b=0;for(let i=0;i<x.length;i+=2){b+=x[i];cnt.set(b,(cnt.get(b)||0)+x[i+1]);n+=x[i+1]}}
  if(!n)return {n:0,md:null};
  const bins=[...cnt.keys()].sort((a,b)=>a-b);let acc=0;const half=n/2;let md=null;
  for(const b of bins){acc+=cnt.get(b);if(acc>=half){md=Math.exp(b*w);break}}
  return {n,md};
}
// 고른 지역의 해별 ㎡당 가격 목록(오른쪽 곡선), 다음 단계 칸 목록(칸 크기 = 고른 해·달의 거래 건수), 칸별 통계(색·글자)
async function rmapNode(path,years){
  const r=state.rmap,idx=r.idx,months=rmapMonthSet();
  const counts=rmapCounts();
  const nm=c=>idx?.regions?.[c]||c;
  // 기준 (2026-11-26): 칸 크기·건수·가격 = 고른 해 중 마지막 해, 비교 = 한 해면 전년, 여러 해면 처음 고른 해 (같은 달)
  const Y=years.at(-1),P=rmapBaseYear(years);
  const st=new Map();
  if(path.length<2){
    const region=path.length?path[0]:'all';
    const file=path.length?path[0]:'all';
    const allYears=[...new Set([...years,P])];
    const [areas,hAll,hKid]=await Promise.all([
      Promise.all(years.map(y=>rmapGet(`./data/realty/dist/${r.kind}/area/${region}_${y}.json`))),
      Promise.all(allYears.map(y=>rmapHist(y,'all'))),
      Promise.all(allYears.map(y=>rmapHist(y,file)))]);
    const H=y=>hAll[allYears.indexOf(y)],K=y=>hKid[allYears.indexOf(y)];
    const series=years.map((y,i)=>{
      const a=areas[i],mo=a?.mo;
      const keep=(a?.s||[]).map((_,j)=>!mo||months.has(mo[j]));
      const vals=(a?.s||[]).filter((_,j)=>keep[j]);
      const refs=(a?.s||[]).map((_,j)=>a.G?[a.G[a.g[j]],a.x[j]]:null).filter((_,j)=>keep[j]);
      const hs=H(y)?rmapHistStat(H(y).r?.[region],H(y).w,months):null;
      return {year:y,vals,refs,n:hs?hs.n:(a?.n||0),md:hs?.md,sample:(hs?hs.n:(a?.n||0))>vals.length,noMonth:!mo&&months.size<12};
    });
    const keys=path.length?Object.keys(counts).filter(s=>s.slice(0,2)===path[0]):[...new Set(Object.keys(counts).map(c=>c.slice(0,2)))];
    const kids=keys.map(k=>{
      const tot=(y=>{const f=K(y);const x=f?rmapHistStat(f.r?.[k],f.w,months):null;return x?x.n:(path.length?rmapCount([k],[y]):rmapCount(Object.keys(counts).filter(s=>s.slice(0,2)===k),[y]))})(Y);
      const ce=K(Y)?.r?.[k],same=rmapMonthsWith(ce,months);           // 올해 자료가 있는 달만 전해와 비교 (올해는 아직 12월이 없다)
      const cur=K(Y)?rmapHistStat(ce,K(Y).w,months):null,prev=K(P)?rmapHistStat(K(P).r?.[k],K(P).w,same):null;
      st.set(k,rmapYoy(cur,prev));
      return {key:k,label:path.length?nm(k):(idx.sido?.[k]||k),n:tot};
    });
    return {series,kids,st};
  }
  const data=await rmapSggData(path[1],[...new Set([...years,P])]);
  const series=[],kidN=new Map(),cur=new Map(),prev=new Map();
  const kl=Math.min(path.length,rmapMaxDepth()-1);
  const fY=data.find(x=>x.year===Y)?.f,sameM=new Set((fY?.m||[]).filter(x=>months.has(x)));   // 올해 자료가 있는 달만 전해와 비교
  for(const {year,f} of data){
    const vals=[],refs=[],inSel=years.includes(year);
    for(let i=0;i<f.p.length;i++){
      if(!months.has(f.m?.[i]))continue;
      const c=f.c[f.k[i]],d=f.d[c[1]];
      if(kl>=3&&d!==path[2])continue;                  // 칸 단계: 2 = 법정동, 3 = 단지(고른 법정동 안)
      const key=kl===2?d:c[0];
      if(year===Y)(cur.get(key)||cur.set(key,[]).get(key)).push(f.p[i]);
      if(year===P&&sameM.has(f.m[i]))(prev.get(key)||prev.set(key,[]).get(key)).push(f.p[i]);
      if(year===Y)kidN.set(key,(kidN.get(key)||0)+1);  // 칸 크기 = 마지막 해 건수
      if(!inSel)continue;
      if(path.length>=3&&d!==path[2])continue;         // 오른쪽 곡선은 고른 지역만
      if(path.length>=4&&c[0]!==path[3])continue;
      vals.push(f.p[i]);refs.push([path[1],f.k[i]]);
    }
    if(inSel)series.push({year,vals,refs,n:vals.length,md:rmapMedian(vals),sample:false});
  }
  for(const k of kidN.keys()){const a=cur.get(k)||[],b=prev.get(k)||[];st.set(k,rmapYoy({n:a.length,md:rmapMedian(a)},{n:b.length,md:rmapMedian(b)}))}
  return {series,kids:[...kidN.entries()].map(([k,n])=>({key:k,label:k,n})),st};
}
// 칸 글자 모양 (정보가 많은 것부터). 지역명 · 건수 · 가격 변동 · ㎡당 중위가격, 단위를 붙여서 (2026-11-26 21시)
function rmapLayouts(t,st,ys){
  const cnt=`${t.n.toLocaleString('ko-KR')}건`,arr=st?.few?null:rmapArrow(st?.yoy),pct=st?.few?'표본 적음':pctText(st?.yoy);
  const lab=ys.length>1?`${ys[0]}년 대비 `:'전년 대비 ';
  const price=st?.md!=null?`㎡당 ${rmapNum(st.md)} 원`:'',pr2=st?.md!=null?`㎡당 ${rmapNum(st.md)}`:'';
  const nm={cls:'nm',text:t.label},big={cls:'big',text:cnt};
  const chg={cls:'ch',text:st?.few?pct:lab+pct,el:st?.few?[pct]:[lab,arr]};
  const short=()=>st?.few?[pct]:[rmapArrow(st?.yoy)];
  const chS={cls:'ch',text:pct,el:short()},mixA={cls:'mix',text:`${cnt} · ${pct}`,el:[`${cnt} · `,...short()]};
  const B=rmapBaseYear(ys),old=st?.pmd!=null&&!st?.few?`${B}년 ㎡당 ${rmapNum(st.pmd)} 원`:'';
  const tiny=n=>n>=1e4?(n/1e4).toFixed(1).replace(/\.0$/,'')+'만':n>=1e3?(n/1e3).toFixed(1).replace(/\.0$/,'')+'천':String(n);
  const L=[[nm,big,chg,{cls:'sub',text:price},{cls:'sub',text:old}],   // 다섯 줄: 큰 칸은 비교 해의 ㎡당 가격까지 (2026-11-26 23시)
    [nm,big,chg,{cls:'sub',text:price}],                 // 네 줄 (긴 글)
    [nm,big,chS,{cls:'sub',text:pr2}],                   // 네 줄 (짧은 글)
    [nm,mixA,{cls:'sub',text:pr2}],                      // 세 줄: 건수·변동을 한 줄로
    [nm,big,{cls:'mix',text:`${pct} · ${pr2}`,el:[...short(),` · ${pr2}`]}],
    [nm,big,chS],
    [nm,mixA],
    [nm,big],
    [{cls:'mix',text:`${t.label} ${cnt}`}],              // 아주 좁은 칸도 숫자 한 줄은 (이름·건수를 한 줄로)
    [{cls:'mix',text:`${tmShort(t.label)} ${cnt}`}],
    [nm,chS],
    [nm,{cls:'big',text:tiny(t.n)}],
    [{cls:'mix',text:`${tmShort(t.label)} ${tiny(t.n)}`}],
    [{cls:'big',text:tiny(t.n)}],
    [nm]];
  return L.map(l=>l.filter(x=>x.text&&x.text!=='㎡당 ')).filter(l=>l.length);
}
function rmapBaseYear(ys){return ys.length>1?ys[0]:String(+ys.at(-1)-1)}
const rmapCmpLabel=ys=>ys.length>1?`${ys[0]}→ `:'전년 ';
function rmapYoy(cur,prev){                           // 고른 해(가장 늦은 해)와 그 전해의 같은 달끼리 ㎡당 중위가격 비교
  const few=!(cur?.n>=RMAP_MIN_N&&prev?.n>=RMAP_MIN_N);
  return {n:cur?.n||0,md:cur?.md??null,pn:prev?.n||0,pmd:prev?.md??null,few,yoy:!few&&prev.md?(cur.md/prev.md-1)*100:null};
}
function rmapMonthsWith(h,months){const m=new Set();for(const x of months)if(h?.[x]?.length)m.add(x);return m}   // 그 해에 자료가 있는 달만 (같은 기간 비교)
function rmapQuant(sorted,q){if(!sorted.length)return null;const i=(sorted.length-1)*q,lo=Math.floor(i),hi=Math.min(lo+1,sorted.length-1);return sorted[lo]+(sorted[hi]-sorted[lo])*(i-lo)}
function rmapNice(hi,bins=45){const raw=Math.max(hi,1)/bins;for(const w of [1,2,5,10,20,25,50,100,200,250,500,1000])if(w>=raw)return w;return 2000}
function rmapShape(g,shape,x,y,r){
  g.beginPath();
  if(shape==='triangle'){g.moveTo(x,y-r*1.2);g.lineTo(x+r*1.1,y+r*0.8);g.lineTo(x-r*1.1,y+r*0.8);g.closePath();g.fill()}
  else if(shape==='square'){g.rect(x-r*0.9,y-r*0.9,r*1.8,r*1.8);g.fill()}
  else if(shape==='diamond'){g.moveTo(x,y-r*1.3);g.lineTo(x+r*1.1,y);g.lineTo(x,y+r*1.3);g.lineTo(x-r*1.1,y);g.closePath();g.fill()}
  else if(shape==='ring'){g.arc(x,y,r,0,6.283);g.lineWidth=1;g.strokeStyle=g.fillStyle;g.stroke()}
  else if(shape==='cross'){g.lineWidth=1.2;g.strokeStyle=g.fillStyle;g.moveTo(x-r,y-r);g.lineTo(x+r,y+r);g.moveTo(x+r,y-r);g.lineTo(x-r,y+r);g.stroke()}
  else{g.arc(x,y,r,0,6.283);g.fill()}
}
function rmapKindTabs(){
  const box=id('rmap-kinds');if(!box)return;box.replaceChildren();
  const r=state.rmap,have=r.idx?.kinds||{};
  const row=(list,cur,on)=>{const d=document.createElement('div');d.className='rmap-kind-row';
    for(const [k,label] of list){const b=document.createElement('button');b.type='button';b.textContent=label;b.className=k===cur?'on':'';b.addEventListener('click',()=>on(k));d.appendChild(b)}
    box.appendChild(d)};
  const go=()=>{r.kind=rmapKindOf(r.base,r.deal);r.path=[];r.long=null;id('rmap-long').hidden=true;renderTiles()};
  row(RMAP_BASES.map(x=>[x[0],x[1]]),r.base,k=>{if(k===r.base)return;r.base=k;if(k==='land')r.deal='trade';go()});
  if(r.base!=='land')row(RMAP_DEALS,r.deal,k=>{if(k===r.deal)return;r.deal=k;go()});   // 토지는 매매만
}
// ---- 네모 칸 색·글자 (2026-11-26): 색 = 고른 해(가장 늦은 해) 중위 거래가격의 전년 대비 변동률 ----
// 거래가격 = ㎡당 가격 × 면적 (분포 파일 값의 반올림 때문에 실제 금액과 조금 다를 수 있음). 단위 만원.
function rmapMedian(a){if(!a.length)return null;const v=[...a].sort((x,y)=>x-y),n=v.length;return n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2}
const RMAP_MIN_N=10;                                  // 비교하는 두 해 중 한쪽이라도 이보다 적으면 '표본 적음' (2026-11-26)
const RMAP_TONES=[['rc-up2','+3% 이상'],['rc-up1','+1~3%'],['rc-flat','-1~+1%'],['rc-dn1','-1~-3%'],['rc-dn2','-3% 이하'],['rc-few','표본 적음(10건 미만)']];
function rmapTone(p,few){return few?'rc-few':p==null?'rc-na':p>=3?'rc-up2':p>=1?'rc-up1':p>-1?'rc-flat':p>-3?'rc-dn1':'rc-dn2'}
function rmapNum(v){                              // 칸 안 가격: 단위 없이 숫자만 (만·억은 붙임). v 는 분포 값
  if(v==null)return '';const w=v*rmapUnitWon();
  return w>=1e8?`${(w/1e8).toFixed(w>=1e9?1:2)}억`:w>=1e5?`${Math.round(w/1e4).toLocaleString('ko-KR')}만`:w>=1e4?`${(w/1e4).toFixed(1)}만`:Math.round(w).toLocaleString('ko-KR');
}
function rmapPy(v){if(v==null)return '—';const p=v*3.3058;return p>=10000?`평당 ${(p/10000).toFixed(2)}억`:`평당 ${Math.round(p).toLocaleString('ko-KR')}만`}   // ㎡당(만원) → 평당
function rmapArrow(p,dg=1){                           // 외환 칸처럼 ▲ 빨강 · ▼ 파랑 · – 보합
  const s=document.createElement('b');
  if(p==null){s.textContent='–';s.className='flat';return s}
  const k=10**dg,r=Math.round(p*k)/k;
  s.className=r>0?'up':r<0?'down':'flat';
  s.textContent=`${r>0?'▲':r<0?'▼':'–'}${Math.abs(r).toFixed(dg)}%`;return s;
}
function pctText(p,dg=1){if(p==null)return '비교 자료 없음';const k=10**dg,r=Math.round(p*k)/k;return `${r>0?'▲':r<0?'▼':'–'}${Math.abs(r).toFixed(dg)}%`}
// 네모 칸 그리기 (부동산·인구 공통). 칸 크기에 따라 글자 단계: 3 큰 칸, 2 중간, 1 작은 칸, 0 아주 작은 칸(누르면 정보)
// 네모 칸 그리기 (부동산·인구·공급·재고 공통, 2026-11-26).
// 칸에는 이름과 대표 수치부터 담고, 공간에 따라 부가 정보를 줄인다. 숫자는 자르지 않는다.
// 이름이 들어가지 않는 작은 칸은 줄임말이나 점으로 표시하고, 지도 아래에서 전체 정보를 볼 수 있다.
// 누르면 바로 아래 단계로 들어간다. '기타 N곳' 칸은 묶인 지역 목록을 보인다.
const TM_MEASURE=document.createElement('canvas').getContext('2d');
function tmWidth(text,px,weight){TM_MEASURE.font=`${weight} ${px}px ${getComputedStyle(document.body).fontFamily}`;return TM_MEASURE.measureText(text).width}
// 줄 모양: [크기 배율, 굵기, 줄 높이, 넓은 화면 상한 px, 휴대전화 상한 px]. 상한이 있어 칸마다 글자 크기가 너무 달라지지 않는다
const TM_STYLE={nm:[1,700,1.2,15,13],big:[1.3,800,1.15,22,20],ch:[0.87,600,1.25,13,12],mix:[0.87,700,1.25,13,12],sub:[0.87,400,1.25,13,12]};
const TM_SIDO_SHORT={'전북특별자치도':'전북','강원특별자치도':'강원','제주특별자치도':'제주','세종특별자치시':'세종','전남광주통합특별시':'전남광주','충청북도':'충북','충청남도':'충남','경상북도':'경북','경상남도':'경남','전라북도':'전북','전라남도':'전남','경기도':'경기'};
function tmShort(name){name=String(name);return TM_SIDO_SHORT[name]||name.replace(/(특별자치시|특별자치도|특별시|광역시)$/,'').replace(/(.{2,})(구|군|시)$/,'$1')}
function tmPx(cls,fs,mob){const [k,,,c1,c2]=TM_STYLE[cls];return Math.max(11,Math.min(mob?c2:c1,fs*k))}
// 정보를 많이 넣는 것이 먼저 (2026-11-26): 줄이 가장 많은 모양부터, 그 모양이 들어가는 가장 큰 글자로
function tmFit(layouts,cw,ch,mob){
  const tight=cw<56||ch<34;                           // 아주 좁은 칸은 안쪽 여백을 2px 로 (tmCells 와 같게)
  const W=cw-(tight?4:12),H=ch-(tight?4:6);                                // 칸 안쪽 여백을 빼고
  for(let li=0;li<layouts.length;li++){
    const lines=layouts[li];
    for(let fs=16;fs>=8;fs--){                       // 글자 최솟값은 11px
      let h=lines.length-1,ok=true;
      for(const L of lines){const [,wt,lh]=TM_STYLE[L.cls];const px=tmPx(L.cls,fs,mob);h+=px*lh;if(tmWidth(L.text,px,wt)*1.06>W){ok=false;break}}
      if(ok&&h<=H)return {li,fs};
    }
  }
  return null;
}
function tmTapNote(){return window.matchMedia('(hover:none),(pointer:coarse)').matches?'칸을 한 번 누르면 정보, 한 번 더 누르면 아래 단계로 들어갑니다. 위에서 지역을 골라도 됩니다.':'칸을 누르거나 위에서 지역을 고르면 아래 단계로 들어갑니다. 칸에 마우스를 올리면 정보가 보입니다.'}
function tmCells(tree,shown,o){
  const W=tree.clientWidth||600,H=tree.clientHeight||480;
  const mob=window.matchMedia('(max-width:540px),(pointer:coarse)').matches;
  const touch=window.matchMedia('(hover:none),(pointer:coarse)').matches;
  const tip=document.createElement('div');tip.className='rmap-cell-tip';tip.hidden=true;
  let tipKey=null;
  const previousList=tree.nextElementSibling;
  const replacement=previousList?.classList.contains('rmap-small-cells')?previousList:null;
  const details=document.createElement('details');details.className='rmap-small-cells';
  const summary=document.createElement('summary'),list=document.createElement('ul');
  details.append(summary,list);
  for(const t of squarify(shown,0,0,W,H)){
    const b=document.createElement('button');b.type='button';
    const st=t.etc?null:o.stOf(t);
    b.className='rmap-cell '+(t.etc?'rc-etc':o.tone(st))+(o.isOn(t)?' on':'');
    const cw=Math.max(0,t.w-2),ch=Math.max(0,t.h-2);
    b.style.left=t.x+'px';b.style.top=t.y+'px';b.style.width=cw+'px';b.style.height=ch+'px';
    const etcN=t.etc?(o.etcText?o.etcText(t):t.n.toLocaleString('ko-KR')+(o.unit||'')):'';
    const base=t.etc?[[{cls:'nm',text:t.label},{cls:'big',text:etcN}],[{cls:'nm',text:t.label}]]:o.layouts(t,st);
    const shortName=tmShort(t.label),name={cls:'nm',text:t.label};
    const variants=base.filter(lines=>lines.some(line=>line.cls==='nm'||
      (line.cls==='mix'&&(line.text.startsWith(t.label+' ')||line.text.startsWith(shortName+' ')))));
    const layouts=[...variants.flatMap(lines=>shortName===t.label?[lines]:
      [lines,lines.map(line=>line.cls==='nm'?{cls:'nm',text:shortName}:line)]),[name]];
    const tight=cw<56||ch<34;
    b.style.padding=tight?'2px':'3px 6px';
    const available=cw-(tight?4:12);
    const chars=Array.from(shortName);
    while(chars.length>1&&tmWidth(chars.join('')+'…',11,700)*1.06>available)chars.pop();
    if(chars.length>1)layouts.push([{cls:'nm',text:chars.join('')+'…'}]);
    const fit=tmFit(layouts,cw,ch,mob);
    if(!fit)b.classList.add('rmap-compact-mark');
    if(fit)for(const L of layouts[fit.li]){
      const [,wt,lineHeight]=TM_STYLE[L.cls];const e=document.createElement('span');e.className=L.cls;
      e.style.fontSize=tmPx(L.cls,fit.fs,mob)+'px';e.style.fontWeight=wt;e.style.lineHeight=String(lineHeight);
      if(L.el)e.append(...L.el);else e.textContent=L.text;b.appendChild(e);
    }
    const lines2=t.etc?[t.label,etcN,...(t.names||[]).slice(0,8),(t.names||[]).length>8?'…':''].filter(Boolean):o.tipLines(t,st);
    b.title=lines2.join('\n');b.setAttribute('aria-label',lines2.join(', '));
    if(o.oneClick&&!t.etc){b.dataset.tmKey=t.key;b.setAttribute('aria-pressed',String(o.isOn(t)))}
    if(!fit||!layouts[fit.li].some(line=>line.text===t.label||line.text.startsWith(t.label+' '))){
      const item=document.createElement('li');
      const label=document.createElement(t.etc?'strong':'button');
      label.textContent=lines2[0];
      if(!t.etc){label.type='button';label.addEventListener('click',()=>o.go(t))}
      const metrics=document.createElement('span');metrics.textContent=lines2.slice(1).join(' · ');
      item.append(label,metrics);list.appendChild(item);
    }
    b.addEventListener('click',()=>{
      // 마우스: 누르면 바로 아래 단계로 (정보는 올려 두면 보임). 손가락(휴대전화): 첫 누름은 정보, 같은 칸을 한 번 더 누르면 아래 단계로 (2026-11-26 23시)
      if(!t.etc&&(o.oneClick||!touch||tipKey===t.key)){o.go(t);return}
      tipKey=t.key;tip.replaceChildren(...lines2.map((l,i)=>{const e=document.createElement(i?'span':'strong');e.textContent=l;return e}));
      const hint=document.createElement('small');
      const showChart=!t.etc&&o.chartHint?.(t);
      if(showChart)hint.classList.add('rmap-chart-hint');
      hint.textContent=showChart?'한 번 더 누르면 아래에 그래프가 나옵니다':t.etc?'작은 지역을 묶은 칸입니다':(o.hint||'한 번 더 누르면 들어갑니다');
      tip.append(hint);
      tip.hidden=false;
      const tipWidth=tip.offsetWidth,tipHeight=tip.offsetHeight;
      tip.style.left=Math.max(4,Math.min(t.x,W-tipWidth-4))+'px';
      tip.style.top=Math.max(4,Math.min(t.y+t.h+4>H-tipHeight-4?t.y-tipHeight-4:t.y+t.h+4,H-tipHeight-4))+'px';
    });
    tree.appendChild(b);
  }
  tree.appendChild(tip);
  replacement?.remove();
  if(list.childElementCount&&!o.noSmallList){             // 인구 화면은 작은 칸 목록을 두지 않는다 (12-01 사용자)
    summary.textContent=`작은 칸 세부 정보 · ${list.childElementCount}개`;
    tree.after(details);
  }
  tree.onclick=e=>{if(!e.target.closest('.rmap-cell')){tip.hidden=true;tipKey=null}};
}
// 표시 개수를 넘는 지역은 '기타 N곳' 칸 하나로
function tmLimit(items,limit){
  if(items.length<=limit)return items;
  const keep=items.slice(0,limit-1),rest=items.slice(limit-1);
  return [...keep,{key:'__etc',label:`기타 ${rest.length}곳`,etc:true,n:rest.reduce((a,x)=>a+x.n,0),v:rest.reduce((a,x)=>a+x.v,0),names:rest.map(x=>`${x.label} ${x.n.toLocaleString('ko-KR')}`)}];
}
// 위치 줄 (2026-11-26): 처음부터 모든 단계를 보이고, 단계마다 펼침 목록으로 지역을 고른다. 안 고른 단계는 옅게.
// levels: [{name:'전국'}, {name:'시도', options: async()=>[[값, 이름], …]}, …], path: 고른 값들
function tmCrumbs(box,levels,path,go){
  box.replaceChildren();
  levels.forEach((L,i)=>{
    if(i){const sep=document.createElement('span');sep.className='sep';sep.textContent='›';box.appendChild(sep)}
    if(!i){const b=document.createElement('button');b.type='button';b.className='crumb'+(path.length?'':' cur');b.textContent=L.name;b.addEventListener('click',()=>go([]));box.appendChild(b);return}
    const chosen=path[i-1]!=null,open=i<=path.length+1;
    const wrap=document.createElement('span');wrap.className='crumb-sel'+(chosen?' chosen':'')+(open?'':' future')+(i===path.length?' cur':'');
    if(chosen){const b=document.createElement('button');b.type='button';b.className='crumb';b.textContent=L.label||path[i-1];b.title='이 단계로 돌아가기';b.addEventListener('click',()=>go(path.slice(0,i)));wrap.appendChild(b)}
    const sel=document.createElement('select');sel.disabled=!open;sel.setAttribute('aria-label',L.name+' 고르기');
    const ph=document.createElement('option');ph.value='';ph.textContent=chosen?'▾':L.name;sel.appendChild(ph);
    if(open)L.options().then(opts=>{for(const [v,t] of opts){const op=document.createElement('option');op.value=v;op.textContent=t;if(v===path[i-1])op.selected=false;sel.appendChild(op)}}).catch(()=>{});
    sel.addEventListener('change',()=>{if(sel.value)go([...path.slice(0,i-1),sel.value])});
    wrap.appendChild(sel);box.appendChild(wrap);
  });
}

function tmLegend(box,tones,note){
  box.replaceChildren();
  const sw=document.createElement('div');sw.className='rmap-legend-sw';
  for(const [c,l] of tones){const x=document.createElement('span');x.className='sw '+c;x.textContent=l;sw.appendChild(x)}
  const p=document.createElement('p');p.textContent=note;box.append(sw,p);
}
function rmapLine(cls,...parts){const d=document.createElement('span');d.className=cls;for(const x of parts)d.append(x);return d}
function rmapMonthText(){const m=rmapMonthSet();return m.size===12?'전체 달':[...m].sort((a,b)=>a-b).map(x=>x+'월').join('·')}
function rmapTipText(t,st,ys,path){
  const Y=ys.at(-1),B=rmapBaseYear(ys);
  const n=x=>x.toLocaleString('ko-KR'),r=state.rmap,won=rmapUnitWon();
  const unit=won===1?'원':'만원';
  const out=[`${t.label}`,`${Y}년 ${rmapMonthText()} ㎡당 중위 ${st?.md!=null?n(Math.round(st.md))+unit:'—'}${st?.md!=null&&won>1?` (평당 약 ${n(Math.round(st.md*3.3058))}만원)`:''}`,
    st?.few?`${B}년 같은 달 대비: 표본 적음 (${Y}년 ${n(st.n||0)}건 · ${B}년 ${n(st.pn||0)}건)`:`가격 ${B}년 같은 달 대비 ${pctText(st?.yoy)}`,`${Y}년 거래 ${n(st?.n||0)}건`];
  // 예전 '지역 통계'의 전세가율·전국 대비·10년 중 위치 (시도·시군구 칸, 신고가 마감된 달 기준)
  const type={apt:'apt',rh:'rh',land:'land'}[r.base],code=path&&path.length<2?t.key:null;
  const it=type&&code?state.realty?.items?.[type]?.[code]:null;
  if(it){
    if(typeof it.jeonse_ratio==='number')out.push(`전세가율 ${it.jeonse_ratio}% (㎡당 전세 ÷ 매매)`);
    if(typeof it.rel_ppm==='number')out.push(`전국 대비 ${Math.round(it.rel_ppm)} (전국 = 100)`);
    if(typeof it.rel_pct==='number')out.push(`10년 중 위치: ${it.rel_pct>=50?`상위 ${100-it.rel_pct}%`:`하위 ${it.rel_pct}%`}`);
    if(state.realty?.settled_month)out.push(`(위 세 값은 ${state.realty.settled_month} 기준)`);
  }
  return out;
}
function rmapLegend(ys){
  const box=id('rmap-legend');if(!box)return;
  const unit=rmapUnitWon()===1?'원':'만 원',Y=ys.at(-1),B=rmapBaseYear(ys);
  tmLegend(box,RMAP_TONES,`칸 크기: ${Y}년 거래 건수 · 색: ㎡당 중위가격, ${B}년 대비 ${Y}년 (${rmapMonthText()}, 같은 달끼리). ${ys.length>2?` 가운데 해(${ys.slice(1,-1).join('·')})는 오른쪽 분포 그래프에만 씁니다.`:''}`);
}
// ---- 공급·재고 (건축HUB): 자료가 모이기 전 안내 ----
async function renderHub(){
  const sup=state.cat==='hub:supply';
  const tree=id('hub-tree');
  id('hub-crumbs').hidden=sup;
  id('hub-legend').hidden=sup;
  tree.classList.toggle('flow-supply-host',sup);
  if(sup){showSupplyFlow(tree);return}
  tmCrumbs(id('hub-crumbs'),[{name:'전국'},{name:'시도',options:async()=>[['11','서울']]},{name:'시군구',options:async()=>[]},{name:'읍면동',options:async()=>[]}],[],()=>{});
  tree.textContent=`건축HUB ${sup?'주택인허가·건축인허가':'건축물대장'} 자료를 서울부터 받을 준비를 하고 있습니다. 자료가 차기 전에는 서울만 보입니다.`;
  tmLegend(id('hub-legend'),sup?RMAP_TONES.slice(0,5):[['rc-up2','30% 이상'],['rc-up1','20~30%'],['rc-flat','10~20%'],['rc-dn1','5~10%'],['rc-dn2','5% 미만']],
    sup?'칸 크기: 인허가 세대수 · 색: 전년 대비 증감. 단추로 인허가·착공·준공·순공급을 바꿔 봅니다.':'칸 크기: 주택 수 · 색: 30년 이상 노후 주택 비율.');
}
// ---- 인구 지도 (2026-11-26): 칸 크기 = 인구수, 색 = 1년 전 같은 달 대비 증감률 ----
const KOREA_CAT='korea:relations', POP_AGE_CAT='pop:age', POP_MOVE_CAT='pop:move';
const POP_AGE_COLORS={'선택 연령대':'#176a86','남성':'#176a86','여성':'#a74758','0~14세':'#176a86','15~64세':'#42566c','65세 이상':'#a74758'};
const POP_AGE_VIEWS=[['band','선택 연령대'],['sex','남녀'],['groups','연령 3구간']];
state.popAge={sido:'00',district:'',year:'latest',comparison:null,interval:5,band:60,view:'band',request:0};
const ageMonth=month=>month.slice(0,4)+'.'+month.slice(4);
const ageMonthIndex=month=>Number(month.slice(0,4))*12+Number(month.slice(4));
const validPopulation=(men,women)=>Number.isFinite(men)&&Number.isFinite(women)&&men+women>0?men+women:null;

function ageOptions(label,items,selected,onChange){
  const wrapper=rateEl('label','pop-age-filter',label);
  const field=rateEl('select',null);
  for(const [key,value] of items){const option=rateEl('option',null,value);option.value=key;field.append(option);}
  field.value=selected;
  field.addEventListener('change',()=>onChange(field.value));
  wrapper.append(field);
  return wrapper;
}

function ageCounts(row,groups,index){
  const men=row.m?.[index],women=row.f?.[index];
  if(!Array.isArray(men)||!Array.isArray(women)||men.length!==women.length||
    !men.length||!men.every(Number.isFinite)||!women.every(Number.isFinite))return null;
  const total=validPopulation(men.reduce((n,v)=>n+v,0),women.reduce((n,v)=>n+v,0));
  if(!total)return null;
  const sum=(series,group)=>series.slice(group.first,group.last+1).reduce((n,v)=>n+v,0);
  return {total,groups:groups.map(group=>({m:sum(men,group),f:sum(women,group)}))};
}

function agePyramid(container,groups,latest,reference,selected,onSelect){
  const share=(value,whole)=>value/whole*100;
  const values=groups.map((_,i)=>({
    m:share(latest.groups[i].m,latest.total),f:share(latest.groups[i].f,latest.total),
    refM:reference?share(reference.groups[i].m,reference.total):0,
    refF:reference?share(reference.groups[i].f,reference.total):0,
  }));
  const axis=Math.max(1,Math.ceil(Math.max(...values.flatMap(row=>Object.values(row)))));
  const labels=rateEl('div','pop-age-row pop-age-labels');
  labels.setAttribute('aria-hidden','true');
  for(const name of ['남성','연령','여성'])labels.append(rateEl('span',null,name));
  container.append(labels);
  const room=74;                                       // 막대 끝 인구 수 자리를 남긴다 (트랙의 74%까지만)
  const bar=(fill,outline,side,count)=>{
    const track=rateEl('span','pop-age-track '+side);
    const mark=rateEl('i','pop-age-fill');mark.style.width=(fill/axis*room)+'%';
    const label=rateEl('span','pop-age-count',popText(count,''));
    label.style.setProperty('--at',(Math.max(fill,reference?outline:0)/axis*room)+'%');   // 막대와 비교 점선 중 긴 쪽 바로 바깥
    track.append(mark,label);
    if(reference){const border=rateEl('i','pop-age-reference');border.style.width=(outline/axis*room)+'%';track.append(border);}
    track.setAttribute('aria-hidden','true');
    return track;
  };
  for(let i=groups.length-1;i>=0;i--){
    const group=groups[i],row=values[i],count=latest.groups[i];
    const button=rateEl('button','pop-age-row pop-age-band');
    button.type='button';button.dataset.band=group.start;
    button.setAttribute('aria-pressed',String(i===selected));
    button.setAttribute('aria-label',group.label+' · 남성 '+count.m.toLocaleString('ko-KR')+'명 · 여성 '+count.f.toLocaleString('ko-KR')+'명');
    button.append(bar(row.m,row.refM,'left',count.m),rateEl('span','pop-age-bin',group.label),bar(row.f,row.refF,'right',count.f));
    button.addEventListener('click',()=>onSelect(group.start));container.append(button);
  }
  container.append(rateEl('p','pop-age-scale','막대 길이: 해당 지역 전체 인구 대비 비중 · 숫자: 인구 수(명)'));
}

// 인구 구조 추세 (12-01 사용자): 연령 자료(해마다 한 시점)만 써서 모든 보기를 연 단위로 그린다.
function ageTrend(container,data,region,groups,index,view,selectedMonth){
  const group=groups[index],dates=data.months;
  const totals=i=>{
    const m=region.m?.[i],f=region.f?.[i];
    if(!Array.isArray(m)||!Array.isArray(f)||m.length!==f.length||!m.every(Number.isFinite)||!f.every(Number.isFinite))return null;
    const sm=m.reduce((a,b)=>a+b,0),sf=f.reduce((a,b)=>a+b,0);
    return sm+sf>0?{m,f,sm,sf,t:sm+sf}:null;
  };
  const span=(x,a,b)=>{let s=0;for(let k=a;k<=Math.min(b,x.m.length-1);k++)s+=x.m[k]+x.f[k];return s/x.t*100};
  const line=fn=>dates.map((month,i)=>{const x=totals(i);return [month,x?fn(x,i):null]});
  let lines,title;
  if(view==='sex'){
    lines={'남성':line(x=>x.sm/x.t*100),'여성':line(x=>x.sf/x.t*100)};title='남녀 인구 비중';
  }else if(view==='groups'){
    lines={'0~14세':line(x=>span(x,0,2)),'15~64세':line(x=>span(x,3,12)),'65세 이상':line(x=>span(x,13,x.m.length-1))};title='연령 3구간 인구 비중';
  }else{
    lines={'선택 연령대':dates.map((month,i)=>{
      const age=ageCounts(region,[group],i);
      return [month,age?(age.groups[0].m+age.groups[0].f)/age.total*100:null];
    })};
    title=group.label+' 인구 비중';
  }
  const values=Object.values(lines).flatMap(rows=>rows.map(([,value])=>value)).filter(Number.isFinite);
  if(!values.length){container.append(rateEl('p','rmap-note','선택한 지역의 추이 자료를 불러오지 못했습니다.'));return;}
  const digits=Math.max(...values)-Math.min(...values)<0.6?2:1;
  const pct=value=>value.toFixed(digits)+'%';
  const labels=Object.keys(lines);
  const options={dates,formatAxis:pct,formatValue:pct,formatDate:date=>date.slice(0,4),position:ageMonthIndex,minTickGap:44,selectedDate:selectedMonth,marker:true,height:200};
  const chart=incSvg(lines,labels,'A',container.clientWidth||320,POP_AGE_COLORS,options);
  chart.setAttribute('role','img');chart.setAttribute('aria-label',title+' (%)');
  const legend=rateEl('div','inc-legend pop-age-legend');
  for(const label of labels){
    const row=lines[label].find(([month])=>month===selectedMonth);
    if(!row||!Number.isFinite(row[1]))continue;
    const item=rateEl('span',null,label+' '+pct(row[1])+' ('+ageMonth(row[0])+')');
    item.style.setProperty('--c',POP_AGE_COLORS[label]);legend.append(item);
  }
  container.append(rateEl('h3','rate-h',title+' 추이 · 연 단위'),chart);
  if(labels.length>1)container.append(legend);              // 선이 하나면 범례를 두지 않는다 (12-01 사용자)
}

const AGE_TONES=[['rc-up2','+10% 이상'],['rc-up1','+3~10%'],['rc-flat','-3~+3%'],['rc-dn1','-3~-10%'],['rc-dn2','-10% 이하'],['rc-na','비교 자료 없음']];
function ageTone(p){return p==null?'rc-na':p>=10?'rc-up2':p>=3?'rc-up1':p>-3?'rc-flat':p>-10?'rc-dn1':'rc-dn2'}

// 지역 네모 칸: 칸 크기 = 선택 연령대 인구, 색 = 그 지역 안 선택 연령대 비중이 위 단계 평균보다 몇 % 높고 낮은지
function ageTreemap(wrap,national,local,S,group,month,go){
  const atLocal=S.sido!=='00';
  const source=atLocal?local:national;
  const parent=national.regions[atLocal?S.sido:'00'];
  const parentIndex=national.months.indexOf(month),index=source?.months?.indexOf(month)??-1;
  const base=parent&&parentIndex>=0?ageCounts(parent,[group],parentIndex):null;
  const average=base?(base.groups[0].m+base.groups[0].f)/base.total*100:null;
  const items=index<0?[]:Object.entries(source?.regions||{}).filter(([key])=>key!=='00').map(([key,r])=>{
    const c=ageCounts(r,[group],index);if(!c)return null;
    const n=c.groups[0].m+c.groups[0].f,share=n/c.total*100;
    return {key,label:r.name,n,v:n,share,rel:average?(share/average-1)*100:null};
  }).filter(x=>x&&x.v>0).sort((a,b)=>b.v-a.v);
  const head=rateEl('h3','rate-h',(atLocal?parent?.name+' 시군구':'시도')+'별 '+group.label+' 인구');
  const tree=rateEl('div','rmap-tree pop-age-tree');tree.setAttribute('aria-label','지역별 '+group.label+' 인구 네모 칸');
  const legend=rateEl('div','rmap-legend');
  wrap.replaceChildren(head,tree,legend);
  if(!items.length){tree.textContent='표시할 지역 자료가 없습니다.';return;}
  const parentName=parent?.name||'전국';
  tmCells(tree,tmLimit(items,120),{
    stOf:t=>t,tone:t=>ageTone(t?.rel),isOn:t=>atLocal&&t.key===S.district,unit:'명',noSmallList:true,
    layouts:t=>{
      const nm={cls:'nm',text:t.label},big={cls:'big',text:popText(t.n)},sh={cls:'ch',text:'비중 '+t.share.toFixed(1)+'%'};
      return [[nm,big,sh],[nm,big],[{cls:'mix',text:`${t.label} ${popText(t.n,'')}`}],[{cls:'mix',text:`${tmShort(t.label)} ${popText(t.n,'')}`}],[nm]];
    },
    tipLines:t=>[t.label,`${group.label} ${popText(t.n)} (${ageMonth(month)})`,`지역 인구의 ${t.share.toFixed(1)}%`,
      average==null?'':`${parentName} 평균 ${average.toFixed(1)}%보다 ${t.rel>=0?'높음':'낮음'} (${t.share-average>=0?'+':''}${(t.share-average).toFixed(1)}%p)`].filter(Boolean),
    hint:atLocal?'한 번 더 누르면 이 시군구를 봅니다':undefined,
    go:t=>go(atLocal?[S.sido,t.key]:[t.key])});
  tmLegend(legend,AGE_TONES,`칸 크기: ${group.label} 인구 · 색: 그 지역 인구 중 ${group.label} 비중이 ${parentName} 평균${average==null?'':`(${average.toFixed(1)}%)`}보다 몇 % 높고 낮은지 (${ageMonth(month)}). `+tmTapNote());
}

async function renderPopAge(focus){
  const S=state.popAge,request=++S.request,box=id('pop-age-section');
  const active=()=>state.cat===POP_AGE_CAT&&S.request===request;
  box.setAttribute('aria-busy','true');
  const national=await rmapGet('./data/pop/age/pyramid_00.json');
  if(!active())return;
  if(!national?.regions){
    box.replaceChildren(rateEl('p','rmap-note','연령·성별 자료를 불러오지 못했습니다. 자료 새로 고침을 눌러 다시 시도해 주세요.'));
    box.setAttribute('aria-busy','false');return;
  }
  const local=S.sido==='00'?null:await rmapGet('./data/pop/age/pyramid_'+S.sido+'.json');
  if(!active())return;
  const regionData=S.district?local:national;
  const regionId=S.district||S.sido;
  const region=regionData?.regions?.[regionId];
  box.replaceChildren();
  const controls=rateEl('div','pop-age-controls');
  const sort=items=>items.sort((a,b)=>a[1].localeCompare(b[1],'ko'));
  const path=S.sido==='00'?[]:S.district?[S.sido,S.district]:[S.sido];
  const goRegion=next=>{S.sido=next[0]||'00';S.district=next[1]||'';renderPopAge('region');};
  const crumbs=rateEl('nav','rmap-crumbs pop-age-crumbs');crumbs.setAttribute('aria-label','지역 경로');
  tmCrumbs(crumbs,[{name:'전국'},
    {name:'시도',label:national.regions[S.sido]?.name,options:async()=>sort(Object.entries(national.regions).filter(([key])=>key!=='00').map(([key,r])=>[key,r.name]))},
    {name:'시군구',label:local?.regions?.[S.district]?.name,options:async()=>{const f=await rmapGet('./data/pop/age/pyramid_'+path[0]+'.json');return sort(Object.entries(f?.regions||{}).map(([key,r])=>[key,r.name]));}}],
    path,goRegion);
  controls.append(crumbs);
  box.append(controls);
  const restore=target=>{if(target)box.querySelector(target)?.focus({preventScroll:true});};
  if(!region||!Array.isArray(regionData.bins)||!Array.isArray(regionData.months)){
    box.append(rateEl('p','rmap-note','선택한 지역의 연령 자료를 불러오지 못했습니다.'));box.setAttribute('aria-busy','false');
    restore('[data-age-field="'+focus+'"]');return;
  }
  const groups=[];
  for(let i=0;i<regionData.bins.length;i+=S.interval/5){
    const last=Math.min(i+S.interval/5-1,regionData.bins.length-1),start=i*5;
    groups.push({first:i,last,start,label:i===last?regionData.bins[i]:start+'~'+(last*5+4)+'세'});
  }
  const selected=Math.max(0,groups.findIndex(x=>S.band>=x.start&&S.band<=x.last*5+4));
  const available=regionData.months.map((month,i)=>[month,ageCounts(region,groups,i)]).filter(([,row])=>row);
  if(!available.length){box.append(rateEl('p','rmap-note','이 지역에는 표시할 연령 자료가 없습니다.'));box.setAttribute('aria-busy','false');restore('[data-age-field="'+focus+'"]');return;}
  const years=new Map(available.map(([month,row])=>[month.slice(0,4),[month,row]]));
  const picked=years.get(S.year)||available.at(-1);
  const [latestMonth,latest]=picked;
  const yearChoices=[['latest','최신 연도'],...Array.from(years.entries()).reverse().map(([year,[month]])=>[year,year+'년 ('+Number(month.slice(4))+'월)'])];
  const year=ageOptions('기준 연도',yearChoices,years.has(S.year)?S.year:'latest',key=>{S.year=key;renderPopAge('year');});
  year.querySelector('select').dataset.ageField='year';controls.append(year);
  const previous=available.filter(([month])=>month<latestMonth);
  const tenYears=String(Number(latestMonth.slice(0,4))-10)+latestMonth.slice(4);
  const defaultMonth=previous.findLast(([month])=>month<=tenYears)?.[0]||previous[0]?.[0]||'none';
  const refMonth=S.comparison==='none'?'none':previous.some(([month])=>month===S.comparison)?S.comparison:defaultMonth;
  const reference=previous.find(([month])=>month===refMonth)?.[1];
  const compare=ageOptions('비교 시점',[['none','비교 안 함'],...previous.slice().reverse().map(([month])=>[month,ageMonth(month)])],refMonth,key=>{S.comparison=key;renderPopAge('comparison');});
  compare.querySelector('select').dataset.ageField='comparison';controls.append(compare);
  const interval=ageOptions('연령 간격',[['10','10세'],['5','5세']],String(S.interval),key=>{S.interval=Number(key);renderPopAge('interval');});
  interval.querySelector('select').dataset.ageField='interval';controls.append(interval);
  const grid=rateEl('div','population-grid pop-age-grid');
  const overview=rateEl('div','pop-age-overview'), detail=rateEl('div','pop-age-detail');
  grid.append(overview,detail);box.append(grid);
  overview.append(rateEl('h3','rate-h',region.name+' 연령별 인구'));
  const legend=rateEl('div','pop-age-key');
  const current=rateEl('span','pop-age-key-item');
  current.append(rateEl('span','pop-age-swatch men'),rateEl('span','pop-age-swatch women'),
    document.createTextNode('기준 '+ageMonth(latestMonth)+' 채움'));
  legend.append(current);
  if(reference){
    const comparison=rateEl('span','pop-age-key-item');
    comparison.append(rateEl('span','pop-age-swatch comparison'),document.createTextNode('비교 '+ageMonth(refMonth)+' 점선'));
    legend.append(comparison);
  }
  overview.append(legend);
  const jump=rateEl('a','pop-age-jump','추이 보기 ↓');
  jump.href='#pop-age-selected';
  overview.append(jump);
  const pyramid=rateEl('div','pop-age-pyramid');
  agePyramid(pyramid,groups,latest,reference,selected,start=>{S.band=start;S.view='band';renderPopAge('band:'+start);});
  overview.append(pyramid);
  const group=groups[selected],pairs=latest.groups[selected];
  const share=(pairs.m+pairs.f)/latest.total*100;
  const prior=reference?(reference.groups[selected].m+reference.groups[selected].f)/reference.total*100:null;
  const delta=prior==null?null:Number((share-prior).toFixed(1));
  const summary=rateEl('p','pop-age-summary',group.label+' · 남 '+pairs.m.toLocaleString('ko-KR')+'명 · 여 '+pairs.f.toLocaleString('ko-KR')+'명 · 인구의 '+share.toFixed(1)+'%'+(delta==null?'':' · 비교 시점 대비 '+(delta>=0?'+':'')+delta.toFixed(1)+'%p'));
  summary.id='pop-age-selected';summary.tabIndex=-1;summary.setAttribute('aria-live','polite');
  // 보기 단추(선택 연령대·남녀·3구간)는 없앴다 (12-01 사용자): 선택 연령대 추이만, 수치는 그래프 밑 각주로
  const chart=rateEl('div','pop-age-trend');detail.append(chart);
  ageTrend(chart,regionData,region,groups,selected,'band',latestMonth);
  chart.append(summary);
  const map=rateEl('section','pop-age-map');detail.append(map);
  ageTreemap(map,national,local,S,group,latestMonth,goRegion);
  const notes=rateEl('details','pop-age-notes');notes.append(rateEl('summary',null,'자료와 계산 기준'),rateEl('p','rmap-note',(regionData.source?regionData.source+' · ':'')+'피라미드의 막대는 각 연령·성별 인구를 해당 지역 전체 인구로 나눈 비율입니다. '+(regionData.note||'')));box.append(notes);
  box.setAttribute('aria-busy','false');
  if(focus?.startsWith('band:'))restore('[data-band="'+focus.slice(5)+'"]');
  else if(focus?.startsWith('view:'))restore('[data-age-view="'+focus.slice(5)+'"]');
  else if(focus)restore('[data-age-field="'+focus+'"]');
}

const FOOD_PREFIX='macro:생활 물가 ';
const isFood=category=>category.startsWith(FOOD_PREFIX);
// These KAMIS collector items use no fixed retail variety code. Their public history has no daily variety field.
const FOOD_VARIABLE_SPEC=new Set(['cabbage','radish','potato','tangerine','strawberry']);
const FOOD_DAY=86400000;
state.food={week:null,selected:{},expanded:{},request:0};

function foodWeekDay(date){
  const value=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(value.getTime()))return null;
  const weekday=(value.getUTCDay()+6)%7;
  const thursday=new Date(value.getTime()+(3-weekday)*FOOD_DAY);
  const year=thursday.getUTCFullYear();
  const week=1+Math.floor((thursday.getTime()-Date.UTC(year,0,1))/(7*FOOD_DAY));
  return {year,week,weekday};
}
function foodMonday(year,week){
  const jan4=new Date(Date.UTC(year,0,4));
  return new Date(jan4.getTime()+((week-1)*7-(jan4.getUTCDay()+6)%7)*FOOD_DAY);
}
function foodWeekLabel(year,week){
  const monday=foodMonday(year,week),sunday=new Date(monday.getTime()+6*FOOD_DAY);
  const date=d=>(d.getUTCMonth()+1)+'.'+d.getUTCDate();
  return week+'주 · '+date(monday)+'~'+date(sunday);
}
function foodWeekData(rows){
  const calendar=new Map();
  for(const [date,price] of rows||[]){
    const key=foodWeekDay(date);
    if(!key||!Number.isFinite(price)||price<=0)continue;
    const stamp=key.year*100+key.week;
    if(!calendar.has(stamp))calendar.set(stamp,new Map());
    calendar.get(stamp).set(key.weekday,price);
  }
  return calendar;
}
const foodMean=values=>values.length?values.reduce((sum,n)=>sum+n,0)/values.length:null;
function foodCompare(item,year,week){
  const current=item.days.get(year*100+week)||new Map();
  const prior=item.days.get((year-1)*100+week)||new Map();
  const same=[...current.keys()].filter(day=>prior.has(day));
  const matched=item.fixed&&same.length>=2;
  const now=foodMean(matched?same.map(day=>current.get(day)):[...current.values()]);
  const prev=item.fixed?foodMean(matched?same.map(day=>prior.get(day)):[...prior.values()]):null;
  const change=matched&&prev>0?100*(now/prev-1):null;
  return {now,prev,change,paired:matched?same.length:0,days:current.size,priorDays:prior.size};
}
const foodMoney=value=>value==null?'자료 없음':Math.round(value).toLocaleString('ko-KR')+'원';
function foodDelta(value){
  const n=Number(value.toFixed(1));
  return (n>0?'+':'')+n.toFixed(1)+'%';
}
function foodMissing(item,point){
  if(!item.fixed)return '품종 대조 필요';
  if(!point.days)return '선택 주 자료 없음';
  return '비교 관측 부족';
}

function foodOverview(host,ranked,selected,expanded,onSelect,onExpand){
  const max=Math.max(1,...ranked.map(x=>Math.abs(x.point.change??0)));
  const first=expanded?ranked:ranked.slice(0,5);
  const hiddenSelected=!expanded&&ranked.slice(5).find(x=>x.item.id===selected);
  const visible=hiddenSelected?[...first,hiddenSelected]:first;
  const rows=rateEl('div','food-change-list');
  const title=rateEl('h3','rate-h','전년 같은 주 대비');
  const labels=rateEl('p','rmap-note food-axis-labels','하락 ← 0% → 상승');
  host.append(title,labels,rows);
  for(const {item,point} of visible){
    const button=rateEl('button','food-change-row');button.type='button';button.dataset.foodItem=item.id;
    button.setAttribute('aria-pressed',String(item.id===selected));
    const name=rateEl('span','food-change-label',item.name);
    const value=rateEl('strong','food-change-value',point.change==null?foodMissing(item,point):foodDelta(point.change));
    if(point.change!=null)value.classList.add(point.change<0?'down':point.change>0?'up':'flat');
    const axis=rateEl('span','food-change-axis');axis.setAttribute('aria-hidden','true');
    if(point.change!=null){
      const bar=rateEl('i',point.change<0?'food-change-down':point.change>0?'food-change-up':'food-change-zero');
      bar.style.width=Math.abs(point.change)/max*50+'%';axis.append(bar);
    }
    button.append(name,axis,value);rows.append(button);
    button.addEventListener('click',()=>onSelect(item.id));
  }
  if(ranked.length>5){
    const more=rateEl('button','rate-btn food-more',expanded?'품목 접기':'전체 '+ranked.length+'개 품목');
    more.type='button';more.setAttribute('aria-expanded',String(expanded));
    more.addEventListener('click',onExpand);host.append(more);
  }
}

function foodSeason(host,item,year,week,lastWeek,onWeek){
  const point=foodCompare(item,year,week);
  host.append(rateEl('h3','rate-h',item.name+' 소매가격'));
  const titles=[item.meta.kind,item.meta.rank,item.meta.retail_unit].filter(Boolean);
  if(titles.length)host.append(rateEl('p','rmap-note',titles.join(' · ')));
  const summary=rateEl('p','food-current');
  summary.setAttribute('aria-live','polite');
  const current=year+'년 '+foodMoney(point.now),previous=(year-1)+'년 '+foodMoney(point.prev);
  summary.textContent=foodWeekLabel(year,week)+' · '+current+
    (point.change==null?' · '+foodMissing(item,point):' / '+previous+' · '+foodDelta(point.change)+' · 공통 '+point.paired+'일');
  host.append(summary);
  const dates=Array.from({length:53},(_,i)=>String(i+1).padStart(2,'0'));
  const now=String(year),prior=String(year-1),series={};
  const comparisons=dates.map(value=>foodCompare(item,year,Number(value)));
  series[now]=dates.map((date,i)=>[date,i<lastWeek?comparisons[i].now:null]);
  if(item.fixed&&comparisons.some(p=>p.prev!=null))series[prior]=dates.map((date,i)=>[date,comparisons[i].prev]);
  const labels=Object.keys(series);
  if(labels.some(label=>series[label].some(([,value])=>value!=null))){
    const colors={[now]:'#206ca2',[prior]:'#a64b35'};
    const options={dates,position:Number,formatAxis:value=>Math.max(0,Math.round(value)).toLocaleString('ko-KR'),formatDate:value=>Number(value)+'주',minTickGap:45,selectedDate:String(week).padStart(2,'0')};
    const chart=incSvg(series,labels,'W',host.clientWidth||320,colors,options);
    chart.setAttribute('role','img');chart.setAttribute('aria-label',item.name+' 전국 평균 소매가격 주차별 추이, 단위 원');
    host.append(chart);
    const legend=rateEl('div','inc-legend');
    for(const label of labels){const mark=rateEl('span',null,label+'년');mark.style.setProperty('--c',colors[label]);legend.append(mark);}
    host.append(legend);
    const seek=rateEl('label','food-scrubber','주차 이동');
    const range=rateEl('input',null);range.type='range';range.min='1';range.max=String(lastWeek);range.step='1';range.value=String(week);
    range.setAttribute('aria-label','계절 그래프 주차');range.setAttribute('aria-valuetext',foodWeekLabel(year,week));
    range.addEventListener('change',()=>onWeek(Number(range.value)));seek.append(range);host.append(seek);
  }else host.append(rateEl('p','rate-empty','선택한 해에는 표시할 가격 자료가 없습니다.'));
  if(!item.fixed)host.append(rateEl('p','rmap-note','판매 품종이 시기에 따라 달라질 수 있고 날짜별 규격이 공개 시계열에 없어, 해당 연도의 소매가격만 표시합니다.'));
}

async function renderFood(focus){
  const S=state.food,category=state.cat,revision=++S.request;
  const panel=id('food-section');
  const source=state.kamis;
  const items=Object.entries(source?.items||{}).filter(([,m])=>m.group===category.slice(6));
  const asOf=foodWeekDay(source?.day||source?.generated_at?.slice(0,10)||'');
  panel.setAttribute('aria-busy','true');
  if(!panel.querySelector('button'))panel.replaceChildren(rateEl('p','rmap-note','생활 물가 자료를 불러오는 중…'));
  if(!asOf||!items.length){panel.replaceChildren(rateEl('p','rate-empty','게시된 생활 물가 자료가 없습니다.'));panel.setAttribute('aria-busy','false');return;}
  const files=await Promise.all(items.map(([key])=>rmapGet('./data/kamis/'+key+'.json')));
  if(revision!==S.request||category!==state.cat)return;
  const data=items.map(([key,meta],i)=>({
    id:key,name:meta.name,meta,fixed:!FOOD_VARIABLE_SPEC.has(key),days:foodWeekData(files[i]?.daily),
  }));
  const date=foodMonday(asOf.year,asOf.week);
  const done=foodWeekDay(new Date(date.getTime()-FOOD_DAY).toISOString().slice(0,10));
  const year=done.year,last=done.week;
  const week=Math.min(S.week??last,last);
  const ranked=data.map(item=>({item,point:foodCompare(item,year,week)}))
    .sort((a,b)=>(b.point.change??-Infinity)-(a.point.change??-Infinity));
  const selected=data.find(item=>item.id===S.selected[category])?.id||ranked[0].item.id;
  const item=data.find(row=>row.id===selected);
  panel.replaceChildren();
  const controls=rateEl('div','food-controls');
  const title=rateEl('label','food-week-label','비교 주차 ');
  const picker=rateEl('select','rates-select');
  picker.setAttribute('aria-label','생활 물가 비교 주차');
  for(let i=last;i>=1;i--)picker.append(new Option(year+'년 '+foodWeekLabel(year,i),String(i)));
  picker.value=String(week);
  const setWeek=(value,target)=>{S.week=value;renderFood(target);};
  picker.addEventListener('change',()=>setWeek(Number(picker.value),'week'));
  title.append(picker);controls.append(title,rateEl('p','rmap-note','전국 평균 소매 · '+(source?.day||source?.generated_at?.slice(0,10)||'—')+' 공시'));
  panel.append(controls);
  const overview=rateEl('div','food-overview'),detail=rateEl('div','food-detail');
  panel.append(overview,detail);
  foodOverview(overview,ranked,selected,S.expanded[category],key=>{S.selected[category]=key;renderFood('item:'+key);},
    ()=>{S.expanded[category]=!S.expanded[category];renderFood('more');});
  foodSeason(detail,item,year,week,last,value=>setWeek(value,'range'));
  const reference=rateEl('details','rates-source');
  reference.append(rateEl('summary',null,'비교 기준과 출처'),rateEl('p','rmap-note','KAMIS 전국 평균 소매가격. 두 해의 같은 ISO 주차에서 공통 관측 요일이 두 개 이상이면 그 요일의 평균으로 비교합니다. 공통 관측이 부족한 경우 개별 주간 평균만 그리고 증감률은 표시하지 않습니다. 공개 공시 단위를 유지합니다.'));
  panel.append(reference);panel.setAttribute('aria-busy','false');
  const target=focus==='week'?picker:focus==='more'?panel.querySelector('.food-more'):focus==='range'?panel.querySelector('.food-scrubber input'):
    focus?.startsWith('item:')?panel.querySelector('[data-food-item="'+focus.slice(5)+'"]'):null;
  target?.focus({preventScroll:true});
}

const PUBLIC_TREND_COLORS={'전체 지원':'#1d4ed8','한국 정부 지원':'#b45309','인구':'#1d4ed8','세대':'#0f766e'};

function publicTrend(container, title, unit, series, dates, freq, opts={}){
  const labels=Object.keys(series);
  if(!labels.some(label=>series[label].some(([,value])=>Number.isFinite(value)))){
    container.replaceChildren(rateEl('p','rmap-note','표시할 추이 자료가 없습니다.'));
    return;
  }
  const formatAxis=value=>new Intl.NumberFormat('ko-KR',{notation:'compact',maximumFractionDigits:1}).format(value);
  const chart=incSvg(series,labels,freq,container.clientWidth||640,PUBLIC_TREND_COLORS,{dates,formatAxis,floor0:true,height:opts.height,formatDate:freq==='M'?date=>date.slice(0,4)+'.'+date.slice(4):null});
  chart.setAttribute('role','img');
  chart.setAttribute('aria-label',title+' ('+unit+')');
  if(opts.legend===false){container.replaceChildren(chart);return;}
  const legend=rateEl('div','inc-legend');
  for(const label of labels){
    const item=rateEl('span',null,label);
    item.style.setProperty('--c',PUBLIC_TREND_COLORS[label]);
    legend.append(item);
  }
  container.replaceChildren(chart,legend);
}

async function renderKoreaRelations(){
  const output=id('korea-aid-chart');
  output.textContent='자료를 불러오는 중…';
  const data=await rmapGet('./data/unikor/fts_prk.json');
  if(state.cat!==KOREA_CAT)return;
  const years=Object.keys(data?.years||{}).filter(year=>/^\d{4}$/.test(year)).sort();
  const dates=years.length?Array.from({length:+years.at(-1)-+years[0]+1},(_,i)=>String(+years[0]+i)): [];
  const rows=key=>dates.map(year=>[year,data.years[year]?.[key]]);
  publicTrend(output,'대북 지원','USD',{'전체 지원':rows('total'),'한국 정부 지원':rows('korea_gov')},dates,'A');
  renderKoreaExtras();                                       // 통일부 예산·이산가족 연표 (12-02)
}

async function renderPopulationTrends(path, row, index, isCurrent){
  const summary=id('pmap-summary'), population=id('pmap-pop-chart'), households=id('pmap-hh-chart');
  const region=row?.[0]||'선택 지역';
  id('pmap-trend-title').textContent=region+' · 월별 추이';
  const figures=row?['인구 '+popText(row[1]),'세대 '+popText(row[2],'개')].join(' · '):'기준월 수치 없음';
  summary.textContent=ymText(index.month)+' 기준 · '+figures;
  id('pmap-trend-source').textContent='';
  if(path.length===3){
    population.textContent='읍면동은 기준월 수치를 제공합니다.';
    households.textContent='읍면동 월별 세대 추이 자료가 없습니다.';
    id('pmap-trend-source').textContent=index.source||'';
    return;
  }
  population.textContent='자료를 불러오는 중…';
  households.textContent='자료를 불러오는 중…';
  let pop=[], hh=[], source='';
  if(path.length===2){
    const panel=await rmapGet('./data/pop/sgg_month/panel.json');
    source=panel?.source||'';
    const align=values=>Array.isArray(values)?(panel.months||[]).map((month,i)=>[month,values[i]]):[];
    pop=align(panel?.pop?.[path[1]]);
    hh=align(panel?.hh?.[path[1]]);
  }else{
    const [people, homes]=await Promise.all([
      rmapGet('./data/pop/pop_'+(path[0]||'all')+'.json'),
      path.length===0?rmapGet('./data/pop/hh_all.json'):null,
    ]);
    const scale=series=>(series?.daily||[]).map(([date,value])=>[
      date.slice(0,7).replace('-',''),Number.isFinite(value)?Math.round(value*1000):null,
    ]);
    pop=scale(people);
    hh=scale(homes);
    source=people?.source||homes?.source||'';
  }
  if(!isCurrent())return;
  const dates=[...new Set([...pop,...hh].map(([date])=>date))].sort();
  const trendOpts={height:160,legend:false};
  publicTrend(population,region+' 인구','명',{'인구':pop},dates,'M',trendOpts);
  if(path.length===1)households.textContent='시도 월별 세대 추이 자료가 준비되면 표시합니다.';
  else publicTrend(households,region+' 세대','개',{'세대':hh},dates,'M',trendOpts);
  id('pmap-trend-source').textContent=source?'월별 추이 출처 · '+source:'';
}

// ===== 인구 이동 (12-06): KOSIS 국내인구이동 요약 data/kosis/move (관측소 변환 프로그램 make_pop_move.py, 자료 부문이 만듦) =====
// 어디로 쏠리나(시도·시군구 순이동률 칸 지도 + 순위), 나이별로 어떻게 다른가(나이 × 달 색표), 어디서 와서 어디로 가나(상대 지역 막대).
state.pmove={sd:'',sg:'',t:null,win:12,age:'all',play:null,req:0};
const PMV_AGES=[['all','전체'],['k','0~19세'],['y','20~34세'],['m','35~59세'],['o','60세 이상']];
const PMV_AGE_IX={k:[0,1,2,3],y:[4,5,6],m:[7,8,9,10,11],o:[12,13,14,15,16]};
const PMV_CAP=['11','28','41'];                                   // 수도권
const pmvGet=p=>rmapGet('./data/kosis/move/'+p);
const pmvYm=m=>m.slice(0,4)+'.'+m.slice(4);
const pmvFmt=v=>v==null?'–':(v>0?'+':v<0?'−':'')+Math.abs(Math.round(v)).toLocaleString('ko-KR');
const pmvRate=v=>v==null?'–':(v>0?'+':v<0?'−':'')+Math.abs(v).toFixed(Math.abs(v)<10?1:0)+'‰';
function pmvWin(arr,t,w){let s=0,n=0;for(let i=Math.max(0,t-w+1);i<=t;i++){const v=arr?.[i];if(v!=null){s+=v;n++}}return n?s:null}
function pmvAgeRow(rows,age){                                      // 나이 묶음 합 계열
  if(!rows)return null;const ix=PMV_AGE_IX[age];const T=rows[0].length,out=new Array(T).fill(null);
  for(let t=0;t<T;t++){let s=null;for(const i of ix){const v=rows[i]?.[t];if(v!=null)s=(s||0)+v}out[t]=s}return out;
}
function pmvPop(P,code,ym){                                         // 주민등록 인구(pop/sgg_month, 2017-01~). 그 앞 달은 2017-01 값
  if(!P?.months)return null;let i=P.months.indexOf(ym);if(i<0)i=ym<P.months[0]?0:P.months.length-1;
  const one=c=>P.pop?.[c]?.[i]??P.old_pop?.[c]?.[i]??null;
  if(code.length===5)return one(code);
  const key=code+'|'+i;P._sum??=new Map();if(P._sum.has(key))return P._sum.get(key);
  let s=0;for(const src of [P.pop,P.old_pop])for(const [c,a] of Object.entries(src||{}))if(c.startsWith(code)&&a?.[i]!=null)s+=a[i];
  P._sum.set(key,s||null);return s||null;
}
async function renderPopMove(){
  const S=state.pmove,req=++S.req,box=id('pop-move-section');
  const active=()=>state.cat===POP_MOVE_CAT&&S.req===req;
  box.setAttribute('aria-busy','true');
  const [B,P]=await Promise.all([pmvGet('sgg.json'),rmapGet('./data/pop/sgg_month/panel.json')]);
  if(!active())return;
  if(!B?.data){
    box.replaceChildren(rateEl('h3',null,'국내 인구 이동'),rateEl('p','rmap-note','인구 이동 요약 자료가 아직 게시되지 않았습니다(자료 부문 준비 중). 그동안은 국가통계포털에서 볼 수 있습니다.'));
    const a=rateEl('a','pop-move-link','KOSIS 국내인구이동통계 보기');a.href='https://kosis.kr/statisticsList/statisticsListIndex.do?vwcd=MT_ZTITLE&menuId=M_01_01';box.append(a);
    box.setAttribute('aria-busy','false');return;
  }
  if(!B._clean){for(const k of Object.keys(B.names))B.names[k]=String(B.names[k]).replace(/\s+/g,'');B._clean=true}   // KOSIS 이름의 '남 구' 같은 빈칸
  const M=B.months,T=M.length;if(S.t==null||S.t>=T)S.t=T-1;
  const t=S.t,w=S.win,ym=M[t],age=S.age;
  // 나이 자료: 전체가 아니면 시도 묶음 + (시도 안이면 그 시도 파일, 순위는 모든 시도 파일)
  const needAll=age!=='all';
  const AS=needAll?await pmvGet('age_sido.json'):null;
  const ageFiles=needAll?Object.fromEntries(await Promise.all(Object.keys(B.sido).map(async sd=>[sd,await pmvGet('age/'+sd+'.json')]))):{};
  if(!active())return;
  const series=c=>{                                                  // 지역 c 의 달마다 순이동(나이 고름 반영)
    if(age==='all')return B.data[c]?.[2]||null;
    const rows=c.length===2?AS?.data?.[c]:ageFiles[c.slice(0,2)]?.data?.[c];return pmvAgeRow(rows,age);
  };
  const capSeries=()=>{const a=PMV_CAP.map(series);return M.map((_,i)=>a.some(x=>x?.[i]!=null)?a.reduce((s,x)=>s+(x?.[i]||0),0):null)};
  const nameOf=c=>c.length===2?B.sido[c]||c:`${B.sido[c.slice(0,2)]||''} ${B.names[c]||c}`.trim();
  const rateOf=(c,net)=>{const p=pmvPop(P,c,ym);return net==null||!p?null:net/p*1000};
  box.replaceChildren();
  box.append(rateEl('h3',null,'국내 인구 이동 · 어디로 쏠리나'));
  // 조절: 경로, 기간, 나이, 달
  const path=[['','전국']];if(S.sd)path.push([S.sd,B.sido[S.sd]]);if(S.sg)path.push([S.sg,B.names[S.sg]||S.sg]);
  const crumbs=rateEl('nav','rmap-crumbs');crumbs.setAttribute('aria-label','지역 경로');
  path.forEach(([c,n],i)=>{const b=rateEl('button','rmap-crumb'+(i===path.length-1?' on':''),n);b.type='button';
    b.addEventListener('click',()=>{S.sd=i===0?'':path[1][0];S.sg=i===2?S.sg:'';if(i===0)S.sg='';renderPopMove()});crumbs.append(b)});
  const ctl=rateEl('div','pmv-controls');
  ctl.append(crumbs,rateBtns([[1,'그달'],[12,'최근 12개월 합']],w,v=>{S.win=Number(v);renderPopMove()}),rateBtns(PMV_AGES,age,v=>{S.age=v;renderPopMove()}));
  const tl=rateEl('div','pmv-time');
  const play=rateEl('button','rate-btn pmv-play',S.play?'■ 멈춤':'▶ 재생');play.type='button';
  play.addEventListener('click',()=>{if(S.play){clearInterval(S.play);S.play=null;renderPopMove();return}
    if(S.t>=T-1)S.t=Math.min(T-1,S.win-1);
    S.play=setInterval(()=>{if(state.cat!==POP_MOVE_CAT||S.t>=T-1){clearInterval(S.play);S.play=null;if(state.cat===POP_MOVE_CAT)renderPopMove();return}S.t++;renderPopMove()},450);renderPopMove()});
  const rg=document.createElement('input');rg.type='range';rg.min=0;rg.max=T-1;rg.value=t;rg.className='pmv-range';rg.setAttribute('aria-label','달 고르기');
  rg.addEventListener('input',()=>{S.t=Number(rg.value);renderPopMove()});
  tl.append(play,rg,rateEl('strong','pmv-month',(w>1?pmvYm(M[Math.max(0,t-w+1)])+'~':'')+pmvYm(ym)));
  ctl.append(tl);box.append(ctl);
  // ① 칸 지도: 지금 단계의 아래 지역. 크기 = 인구, 색 = 인구 1,000명당 순이동
  const level=S.sd?Object.keys(B.data).filter(c=>c.length===5&&c.startsWith(S.sd)):Object.keys(B.sido).filter(c=>B.data[c]);
  const items=level.map(c=>{const net=pmvWin(series(c),t,w);if(net==null)return null;const pop=pmvPop(P,c,ym);
    const sz=pop||Math.abs(net)||1;return {key:c,label:c.length===2?B.sido[c]:B.names[c]||c,n:sz,v:sz,st:{net,r:rateOf(c,net),pop}}}).filter(Boolean).sort((a,b)=>b.n-a.n);
  const scale=(w===1?0.5:5)*(S.sd?1:0.2);                          // 시도는 차이가 작아 단계를 1/5 로
  const tree=rateEl('div','rmap-tree pmap-tree pmv-tree');box.append(tree);
  tmCells(tree,items,{stOf:x=>x.st,tone:st=>rmapTone(st?.r==null?null:st.r/scale),isOn:x=>x.key===S.sg,unit:'',
    layouts:(x,st)=>{const nm={cls:'nm',text:x.label},b={cls:'big',text:pmvRate(st.r)},sub={cls:'sub',text:pmvFmt(st.net)+'명'};return [[nm,b,sub],[nm,b],[{cls:'mix',text:`${x.label} ${pmvRate(st.r)}`}],[nm]]},
    tipLines:(x,st)=>[nameOf(x.key),`순이동 ${pmvFmt(st.net)}명 (${w>1?'12개월 합':'그달'})`,`인구 1,000명당 ${pmvRate(st.r)}`,st.pop?`인구 ${st.pop.toLocaleString('ko-KR')}명`:'인구 자료 없음'],
    hint:'누르면 그 지역으로 들어갑니다',
    go:x=>{if(x.key.length===2){S.sd=x.key;S.sg=''}else S.sg=S.sg===x.key?'':x.key;renderPopMove()}});
  const lg=rateEl('div','rmap-legend');box.append(lg);
  const g=v=>+(v*scale).toFixed(2),u=[`+${g(3)}‰ 이상`,`+${g(1)}~${g(3)}‰`,`±${g(1)}‰`,`−${g(1)}~${g(3)}‰`,`−${g(3)}‰ 이하`];
  tmLegend(lg,[['rc-up2',u[0]],['rc-up1',u[1]],['rc-flat',u[2]],['rc-dn1',u[3]],['rc-dn2',u[4]]],
    `칸 크기: 주민등록 인구 · 색: 인구 1,000명당 순이동(전입 − 전출${age==='all'?'':', '+PMV_AGES.find(a=>a[0]===age)[1]+'만'}). 빨강 = 들어온 사람이 많음. 2017년 앞 달은 2017-01 인구로 나눔. 출처: KOSIS 국내인구이동통계.`);
  // 전국 순위: 인구 2만 이상 시군구
  const all=Object.keys(B.data).filter(c=>c.length===5).map(c=>{const net=pmvWin(series(c),t,w),p=pmvPop(P,c,ym);return net==null||!p||p<20000?null:{c,net,r:net/p*1000}}).filter(Boolean);
  const rank=rateEl('div','pmv-rank');
  for(const [title,list] of [['많이 들어온 시군구',[...all].sort((a,b)=>b.r-a.r).slice(0,10)],['많이 빠져나간 시군구',[...all].sort((a,b)=>a.r-b.r).slice(0,10)]]){
    const col=rateEl('div','pmv-rank-col');col.append(rateEl('h4',null,title+' (인구 1,000명당)'));
    const mx=Math.max(...list.map(x=>Math.abs(x.r)),1e-9);
    for(const x of list){const b=rateEl('button','pmv-bar');b.type='button';
      const f=rateEl('span','pmv-fill '+(x.r>=0?'up':'dn'));f.style.width=(Math.abs(x.r)/mx*100).toFixed(1)+'%';
      b.append(f,rateEl('span','pmv-lab',nameOf(x.c)),rateEl('span','pmv-val',`${pmvRate(x.r)} · ${pmvFmt(x.net)}명`));
      b.addEventListener('click',()=>{S.sd=x.c.slice(0,2);S.sg=x.c;renderPopMove()});col.append(b)}
    rank.append(col)}
  box.append(rank);
  // 지금 보는 지역(전국이면 수도권)
  const focus=S.sg||S.sd||'';const fName=focus?nameOf(focus):'수도권(서울·인천·경기)';
  const fs=focus?series(focus):capSeries();
  // 추이: 12개월 합 순이동
  box.append(rateEl('h4','pmv-h',`${fName} · 순이동 추이 (12개월 합, 명${age==='all'?'':', '+PMV_AGES.find(a=>a[0]===age)[1]})`));
  box.append(pmvLine(M,fs,t,box.clientWidth));
  // ② 나이 × 달 색표
  const ageRows=focus?(focus.length===2?(await pmvGet('age_sido.json'))?.data?.[focus]:(await pmvGet('age/'+focus.slice(0,2)+'.json'))?.data?.[focus])
    :await (async()=>{const A=await pmvGet('age_sido.json');const rs=PMV_CAP.map(c=>A?.data?.[c]).filter(Boolean);return rs.length?rs[0].map((_,a)=>M.map((_,i)=>rs.reduce((s,r)=>s+(r[a]?.[i]||0),0))):null})();
  const AL=(await pmvGet('age_sido.json'))?.ages||[];
  if(!active())return;
  box.append(rateEl('h4','pmv-h',`${fName} · 나이별 순이동 (달마다, 명)`));
  box.append(ageRows?pmvHeat(M,AL,ageRows,t,box.clientWidth):rateEl('p','rmap-note','나이별 자료 없음'));
  // ④ 어디서 와서 어디로
  box.append(rateEl('h4','pmv-h',`${fName} · 어디서 와서 어디로 가나 (${w>1?'최근 12개월 합':'그달'}, 명, 전체 나이)`));
  box.append(await pmvFlows(focus,t,w,nameOf));
  if(!active())return;
  box.append(rateEl('p','rmap-note','순이동 = 전입 − 전출(KOSIS 기준). 나이 색표는 그달 값, 빨강 = 들어옴·파랑 = 나감, 진하기는 그 지역 안에서 견줌. 흐름은 다른 시군구(시도 화면은 다른 시도)와 오간 사람 수, 상위 15곳 밖은 "그 밖"에 합침. 출처: KOSIS 국내인구이동통계(DT_1B26001_A01·A03, DT_1B26003_A02).'));
  box.setAttribute('aria-busy','false');
}
function pmvLine(M,s,t,bw){
  // 12-15: 화면 폭에 맞춰 그림(고정 720 을 줄이면 휴대전화 글자가 4px), 세로축 숫자는 안쪽, 가로축은 첫 12개월 합이 있는 달부터
  const W=Math.max(300,Math.min(1400,bw||720)),H=170,l=6,r=W-6,tp=10,b=H-22,roll=M.map((_,i)=>i<11?null:pmvWin(s,i,12));
  const vals=roll.filter(v=>v!=null);const svg=obsSvg(W,H,'순이동 추이');if(!vals.length)return svg;
  let lo=Math.min(0,...vals),hi=Math.max(0,...vals);const pad=(hi-lo)*0.06||1;lo-=pad;hi+=pad;
  const i0=Math.max(0,roll.findIndex(v=>v!=null)),X=i=>l+(Math.max(i0,i)-i0)/Math.max(1,M.length-1-i0)*(r-l),Y=v=>tp+(hi-v)/(hi-lo)*(b-tp);
  obsMk(svg,'line',{x1:l,x2:r,y1:Y(0),y2:Y(0),stroke:'#98a2b3','stroke-width':1});
  const ys=W<520?4:2;for(let i=i0;i<M.length;i++)if(M[i].endsWith('01')&&(+M[i].slice(0,4))%ys===0){obsMk(svg,'text',{x:X(i),y:H-6,'font-size':10,'text-anchor':'middle',fill:'#667085'},M[i].slice(0,4))}
  for(const v of [hi-pad,lo+pad])obsMk(svg,'text',{x:l+2,y:Y(v)+(v>0?10:-4),class:'obs-ax obs-ax-in','font-size':10,'text-anchor':'start',fill:'#667085'},pmvFmt(v));
  let d='';roll.forEach((v,i)=>{if(v==null)return;d+=(d?'L':'M')+X(i).toFixed(1)+','+Y(v).toFixed(1)});
  obsMk(svg,'path',{d,fill:'none',stroke:'#0f2742','stroke-width':1.6});
  obsMk(svg,'line',{x1:X(t),x2:X(t),y1:tp,y2:b,stroke:'#d03b3b','stroke-dasharray':'3 3'});
  if(roll[t]!=null){const rt=X(t)>(l+r)/2;obsMk(svg,'text',{x:X(t)+(rt?-4:4),y:tp+10,class:'oil-lab','font-size':11,fill:'#d03b3b','text-anchor':rt?'end':'start'},pmvFmt(roll[t]))}
  return svg;
}
function pmvHeat(M,AL,rows,t,bw){
  // 12-15: 화면 폭에 맞춰 그림, 왼쪽 나이 칸은 글자 폭만큼
  const W=Math.max(300,Math.min(1400,bw||720)),rowH=12,l=Math.ceil(Math.max(20,...AL.map(a=>svgTextW(String(a||'').replace(/\s/g,''),9))))+6,r=W-6,tp=4,H=tp+rows.length*rowH+18,cw=(r-l)/M.length;
  const svg=obsSvg(W,H,'나이별 순이동 색표');const all=rows.flat().filter(v=>v!=null).map(Math.abs).sort((a,b)=>a-b);
  const mx=all[Math.floor(all.length*0.98)]||1;
  rows.forEach((row,a)=>{obsMk(svg,'text',{x:l-4,y:tp+a*rowH+rowH-3,'font-size':9,'text-anchor':'end',fill:'#475467'},(AL[a]||'').replace(/\s/g,''));
    row.forEach((v,i)=>{if(v==null)return;const k=Math.min(1,Math.abs(v)/mx);
      const c=obsMix('#f2f4f7',v>=0?'#d03b3b':'#2563c9',k);const rc=obsMk(svg,'rect',{x:l+i*cw,y:tp+a*rowH,width:cw+0.3,height:rowH-1,fill:c});
      obsMk(rc,'title',{},`${(AL[a]||'').replace(/\s/g,'')} ${pmvYm(M[i])} 순이동 ${pmvFmt(v)}명`)})});
  for(let i=0;i<M.length;i++)if(M[i].endsWith('01')&&(+M[i].slice(0,4))%(W<520?4:2)===0)obsMk(svg,'text',{x:l+i*cw,y:H-5,'font-size':9,fill:'#667085'},M[i].slice(0,4));
  obsMk(svg,'rect',{x:l+t*cw-0.5,y:tp-1,width:cw+1,height:rows.length*rowH+1,fill:'none',stroke:'#101828','stroke-width':1});
  return svg;
}
async function pmvFlows(focus,t,w,nameOf){
  const wrap=rateEl('div','pmv-rank');
  const bars=(title,list,cls,signed)=>{const col=rateEl('div','pmv-rank-col');col.append(rateEl('h4',null,title));
    const mx=Math.max(...list.map(x=>Math.abs(x.v)),1);
    for(const x of list){const row=rateEl('div','pmv-bar');const f=rateEl('span','pmv-fill '+(cls||(x.v>=0?'up':'dn')));f.style.width=(Math.abs(x.v)/mx*100).toFixed(1)+'%';
      row.append(f,rateEl('span','pmv-lab',x.n),rateEl('span','pmv-val',(signed?pmvFmt(x.v):Math.round(x.v).toLocaleString('ko-KR'))+(x.net!=null?` (순 ${pmvFmt(x.net)})`:'')));col.append(row)}
    if(!list.length)col.append(rateEl('p','rmap-note','자료 없음'));return col};
  if(!focus){                                                       // 전국: 시도 → 수도권 순유입
    const O=await pmvGet('od_sido.json');if(!O?.flows)return rateEl('p','rmap-note','흐름 자료 없음');
    const list=Object.keys(O.names).filter(c=>!PMV_CAP.includes(c)).map(c=>{let inn=0,out=0;for(const k of PMV_CAP){inn+=pmvWin(O.flows[c]?.[k],t,w)||0;out+=pmvWin(O.flows[k]?.[c],t,w)||0}return {n:O.names[c],v:inn-out,net:null}}).sort((a,b)=>b.v-a.v);
    wrap.append(bars('수도권으로 순유입(그 시도 → 수도권 − 수도권 → 그 시도)',list,null,true));return wrap;
  }
  const F=await pmvGet('od/'+focus+'.json');if(!F?.in)return rateEl('p','rmap-note','흐름 자료 없음');
  const side=k=>{const P=F[k].partners;const l=Object.keys(P).map(p=>({p,n:String(F.names?.[p]||p).replace(/\s+/g,''),v:pmvWin(P[p],t,w)||0}));l.push({p:'',n:'그 밖',v:pmvWin(F[k].rest,t,w)||0});return l};
  const inn=side('in'),out=side('out'),om=new Map(out.map(x=>[x.p,x.v])),im=new Map(inn.map(x=>[x.p,x.v]));
  for(const x of inn)x.net=x.p&&om.has(x.p)?x.v-om.get(x.p):null;
  for(const x of out)x.net=x.p&&im.has(x.p)?im.get(x.p)-x.v:null;
  const fmtN=x=>({...x,n:x.p&&x.p.length===5&&x.p.slice(0,2)!==focus.slice(0,2)?nameOf(x.p):x.n});
  wrap.append(bars('들어온 곳',inn.filter(x=>x.p).sort((a,b)=>b.v-a.v).slice(0,10).concat(inn.filter(x=>!x.p)).map(fmtN),'up'),
              bars('나간 곳',out.filter(x=>x.p).sort((a,b)=>b.v-a.v).slice(0,10).concat(out.filter(x=>!x.p)).map(fmtN),'dn'));
  return wrap;
}
const PMAP_CAT='pmap:pop';
const isPmap=c=>String(c).startsWith('pmap:');
state.pmap={path:[],idx:null,revision:0};
const PMAP_TONES=[['rc-up2','+2% 이상'],['rc-up1','+0.5~2%'],['rc-flat','-0.5~+0.5%'],['rc-dn1','-0.5~-2%'],['rc-dn2','-2% 이하'],['rc-na','비교 자료 없음']];
function pmapTone(p){return p==null?'rc-na':p>=2?'rc-up2':p>=0.5?'rc-up1':p>-0.5?'rc-flat':p>-2?'rc-dn1':'rc-dn2'}
function popText(v,unit='명'){if(v==null)return '—';const t=v>=10000?`${(v/10000).toFixed(1)}만`:Math.round(v).toLocaleString('ko-KR');return unit?`${t} ${unit}`:t}
function pmapStat(row){                               // [이름, 인구, 세대, 전달 인구, 1년 전 인구, …]
  if(!row)return null;
  const rel=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&b!==0?(a/b-1)*100:null;   // 빈 값이면 -100%·NaN 대신 null (D-관측소-261208-2)
  return {nm:row[0],p:row[1],h:row[2],yoy:rel(row[1],row[4]),mom:rel(row[1],row[3])};
}
function ymText(ym){return ym?`${ym.slice(0,4)}년 ${+ym.slice(4)}월`:''}
async function renderPmap(){
  const P=state.pmap,box=id('pmap-section');if(!box)return;
  const tree=id('pmap-tree'),revision=++P.revision;
  const isCurrent=()=>state.cat===PMAP_CAT&&P.revision===revision;
  if(!P.idx){
    tree.textContent='자료를 불러오는 중…';
    const index=await rmapGet('./data/pop/tree/index.json');
    if(!isCurrent())return;
    P.idx=index;
    if(!P.idx){
      tree.textContent='인구 지도 자료를 불러오지 못했습니다.';
      id('pmap-crumbs').replaceChildren();
      id('pmap-trends').hidden=true;
      renderStatus();return;
    }
    renderStatus();
  }
  const idx=P.idx,path=P.path;
  id('pmap-trends').hidden=false;
  let rows=[],dong={};
  if(!path.length)rows=Object.entries(idx.sido).map(([k,v])=>[k,v]);
  else if(path.length===1)rows=Object.entries(idx.sgg).filter(([k,v])=>v[5]===path[0]);
  else{
    const f=await rmapGet(`./data/pop/tree/${path[0]}.json`);
    if(!isCurrent())return;
    dong=f?.dong||{};
    rows=Object.entries(dong).filter(([,v])=>v[5]===path[1]);
  }
  const row=[idx.nat,idx.sido?.[path[0]],idx.sgg?.[path[1]],dong[path[2]]][path.length];
  const names=['전국',idx.sido?.[path[0]]?.[0],idx.sgg?.[path[1]]?.[0],dong[path[2]]?.[0]];
  const byName=o=>Object.entries(o).sort((a,b)=>a[1][0].localeCompare(b[1][0],'ko')).map(([k,v])=>[k,v[0]]);
  tmCrumbs(id('pmap-crumbs'),[{name:'전국'},
    {name:'시도',label:names[1],options:async()=>byName(idx.sido)},
    {name:'시군구',label:names[2],options:async()=>byName(Object.fromEntries(Object.entries(idx.sgg).filter(([k,v])=>v[5]===path[0])))},
    {name:'읍면동',label:names[3],options:async()=>{const f=await rmapGet(`./data/pop/tree/${path[0]}.json`);return byName(Object.fromEntries(Object.entries(f?.dong||{}).filter(([k,v])=>v[5]===path[1])))}}],
    path,np=>{P.path=np;renderPmap()});
  const here=pmapStat(row);
  id('pmap-note').textContent=`${ymText(idx.month)} 기준${here?` · ${names[path.length]} 인구 ${popText(here.p)} · 1년 전보다 ${pctText(here.yoy,2)}`:''}`;
  const leaf=path.length>=2;
  const items=rows.map(([k,v])=>({key:k,label:v[0],n:v[1]||0,v:v[1]||0,row:v})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v);
  tree.replaceChildren();
  tmCells(tree,tmLimit(items,leaf?120:300),{
    stOf:t=>pmapStat(t.row),tone:st=>pmapTone(st?.yoy),isOn:t=>leaf&&t.key===path[2],
    unit:'명',noSmallList:true,
    layouts:(t,st)=>{                                 // 지역명 · 인구 · 전년 대비 · 세대수 (정보가 많은 것부터)
      const nm={cls:'nm',text:t.label},pp=popText(st?.p),pct=pctText(st?.yoy,2),hh=`세대 ${popText(st?.h,'')}`;
      const big={cls:'big',text:pp},chg={cls:'ch',text:'전년 대비 '+pct,el:['전년 대비 ',rmapArrow(st?.yoy,2)]};
      const chS={cls:'ch',text:pct,el:[rmapArrow(st?.yoy,2)]};
      return [[nm,big,chg,{cls:'sub',text:hh}],[nm,big,chS,{cls:'sub',text:hh}],
        [nm,{cls:'mix',text:`${pp} · ${pct}`,el:[`${pp} · `,rmapArrow(st?.yoy,2)]},{cls:'sub',text:hh}],
        [nm,big,{cls:'mix',text:`${pct} · ${hh}`,el:[rmapArrow(st?.yoy,2),` · ${hh}`]}],
        [nm,big,chg],[nm,{cls:'mix',text:`${pp} · ${pct}`,el:[`${pp} · `,rmapArrow(st?.yoy,2)]}],[nm,big],
        [{cls:'mix',text:`${t.label} ${pp}`}],[{cls:'mix',text:`${tmShort(t.label)} ${pp}`}],   // 아주 좁은 칸도 숫자 한 줄은
        [nm,{cls:'ch',text:pct,el:[rmapArrow(st?.yoy,2)]}],[{cls:'big',text:popText(st?.p,'')}],[nm]];
    },
    tipLines:(t,st)=>[t.label,`인구 ${popText(st?.p)} (${ymText(idx.month)})`,`전년 같은 달 대비 ${pctText(st?.yoy,2)}`,`전달 대비 ${pctText(st?.mom,2)}`,`세대 ${popText(st?.h,'개')}`],
    hint:leaf?'읍면동이 마지막 단계입니다':undefined,
    go:t=>{P.path=leaf?[path[0],path[1],t.key]:[...path,t.key];renderPmap()}});
  if(!items.length)tree.textContent='자료가 없습니다.';
  tmLegend(id('pmap-legend'),PMAP_TONES,`칸 크기: 인구수 · 색: 전년 같은 달 대비 인구 증감률 (${ymText(idx.month)} ↔ ${ymText(idx.yago)}). 읍면동은 행정동 기준이고, 그사이 이름·경계가 바뀐 곳은 비교하지 않습니다.`);
  id('pmap-note2').textContent=tmTapNote();
  renderPopulationTrends(path,row,idx,isCurrent);
}
async function renderRmap(){
  const r=state.rmap;
  const box=id('rmap-section');if(!box)return;
  if(!r.idx){
    id('rmap-tree').textContent='자료를 불러오는 중…';
    r.idx=await rmapGet('./data/realty/dist/index.json');
    if(!r.idx){id('rmap-tree').textContent='가격 분포 자료가 아직 없습니다. 관제기가 만드는 중입니다.';return}
    rmapKindTabs();
  }
  if(!r.idx.kinds?.[r.kind]||!Object.keys(r.idx.counts?.[r.kind]||{}).length){   // 단추는 모두 켜 두고, 자료가 없으면 안내만
    id('rmap-tree').textContent=`${rmapKindLabel()} 자료는 관제기가 수집 중입니다. 모이는 대로 이 화면에 나타납니다.`;
    id('rmap-crumbs').replaceChildren();id('rmap-legend').replaceChildren();id('rmap-chart').getContext('2d').clearRect(0,0,9999,9999);id('rmap-stats').replaceChildren();return}
  const path=r.path;
  const {all,ys}=rmapSel(path);
  r.years=new Set(ys);
  const node=await rmapNode(path,ys);
  if(r.path!==path)return;                          // 그사이 다른 칸을 눌렀다
  // 위치 줄: 전국 › 시도 › 시군구 › 법정동 › 단지 (단독·다가구는 법정동까지). 단계마다 펼침 목록
  const counts=rmapCounts(),maxD=rmapMaxDepth();
  const sggData=async()=>path[1]?rmapSggData(path[1],ys):[];
  const levels=[{name:'전국'},
    {name:'시도',label:r.idx.sido?.[path[0]],options:async()=>[...new Set(Object.keys(counts).map(c=>c.slice(0,2)))].sort().map(c=>[c,r.idx.sido?.[c]||c])},
    {name:'시군구',label:r.idx.regions?.[path[1]],options:async()=>Object.keys(counts).filter(c=>c.slice(0,2)===path[0]).sort().map(c=>[c,r.idx.regions?.[c]||c])},
    {name:'법정동',label:path[2],options:async()=>{const ds=new Set();for(const {f} of await sggData())for(const d of f.d)ds.add(d);return [...ds].sort().map(d=>[d,d])}}];
  if(maxD>=4)levels.push({name:rmapLeafLabel(),label:path[3],options:async()=>{const cs=new Set();for(const {f} of await sggData())for(const c of f.c)if(f.d[c[1]]===path[2])cs.add(c[0]);return [...cs].sort().map(c=>[c,c])}});
  tmCrumbs(id('rmap-crumbs'),levels,path,np=>{r.path=np;renderRmap()});
  // 네모 칸: 크기는 거래 건수, 색은 ㎡당 중위가격 전년 같은 기간 대비, 글자는 칸 크기에 맞춰 (2026-11-26)
  const ks=node.st;
  const Y=ys.at(-1);
  const tree=id('rmap-tree');tree.replaceChildren();
  const leaf=path.length>=maxD;
  const items=node.kids.map(k=>({...k,v:k.n})).filter(k=>k.v>0).sort((a,b)=>b.v-a.v);
  const shown=tmLimit(items,leaf||path.length>=3?80:400);
  tmCells(tree,shown,{
    stOf:t=>ks.get(t.key),tone:st=>rmapTone(st?.yoy,st?.few),isOn:t=>leaf&&t.key===path[maxD-1],
    unit:'건',
    layouts:(t,st)=>rmapLayouts(t,st,ys),
    tipLines:(t,st)=>rmapTipText(t,st,ys,path),
    hint:leaf?'마지막 단계입니다':undefined,
    go:t=>{r.path=leaf?[...path.slice(0,maxD-1),t.key]:[...path,t.key];renderRmap()}});
  rmapLegend(ys);
  if(!items.length)tree.textContent='고른 연도·달에 거래가 없습니다.';
  const sidoN=new Set(Object.keys(counts).map(c=>c.slice(0,2))).size;
  id('rmap-size-note').textContent='';
  id('rmap-note').textContent=`${tmTapNote()}${!path.length&&sidoN<16?` 수집된 시도만 표시 (${sidoN}곳).`:''}${items.length>shown.length?` 작은 ${items.length-shown.length+1}곳은 '기타' 칸 하나로 묶었습니다.`:''}`;
  // 연도 범례
  const yb=id('rmap-years');yb.replaceChildren();
  all.forEach(y=>{
    const b=document.createElement('button');b.type='button';
    const k=ys.indexOf(y);
    b.className='rmap-year'+(k>=0?' on':'');
    if(k>=0){b.style.setProperty('--c',RMAP_COLORS[k%RMAP_COLORS.length]);b.textContent=`${'●▲■◆○✕'[k%6]} ${y}`}else b.textContent=y;
    b.addEventListener('click',()=>{
      const set=new Set(r.years||[]);
      if(set.has(y)){if(set.size>1)set.delete(y)}else{if(set.size>=6)set.delete([...set].sort()[0]);set.add(y)}
      r.years=set;renderRmap();
    });
    yb.appendChild(b);
  });
  // 월 단추 (여러 개 고르기, 고른 해마다 같은 달). 최근 두 달은 신고가 덜 끝나 흐리게
  const mb=id('rmap-months');
  if(mb){
    mb.replaceChildren();const ms=rmapMonthSet(),recent=rmapRecentMonths();
    const all=document.createElement('button');all.type='button';all.textContent='전체';all.className='rmap-month'+(ms.size===12?' on':'');
    all.addEventListener('click',()=>{r.months=null;renderRmap()});mb.appendChild(all);
    for(const m of RMAP_ALL_MONTHS){
      const b=document.createElement('button');b.type='button';b.textContent=m+'월';
      b.className='rmap-month'+(ms.size<12&&ms.has(m)?' on':'')+(recent.has(m)?' recent':'');
      if(recent.has(m))b.title='최근 두 달: 신고가 덜 끝나 건수가 적습니다';
      b.addEventListener('click',()=>{
        let set=r.months?new Set(r.months):new Set();
        if(!r.months)set=new Set([m]);                  // 전체 상태에서 누르면 그 달만
        else if(set.has(m)){set.delete(m);if(!set.size)set=null}else set.add(m);
        r.months=set&&set.size<12?set:null;renderRmap();
      });
      mb.appendChild(b);
    }
  }
  r.view={series:node.series,ys};
  drawRmap();
  if(path.length>=4)rmapOpenLong(path[1],path[2],path[3]);
}
function drawRmap(){
  const r=state.rmap,v=r.view;if(!v)return;
  const cv=id('rmap-chart'),wrap=cv.parentElement;
  const dpr=Math.min(window.devicePixelRatio||1,2);
  const W=wrap.clientWidth,H=wrap.clientHeight;
  cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';
  const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
  const pad={l:44,r:12,t:12,b:34};const pw=W-pad.l-pad.r,ph=H-pad.t-pad.b;
  const series=v.series.filter(s=>s.vals.length);
  const stats=id('rmap-stats');stats.replaceChildren();
  r.dots=[];
  if(!series.length){g.fillStyle='#667';g.font='13px sans-serif';g.fillText('고른 연도·달에 거래가 없습니다.',pad.l,pad.t+20);return}
  const allv=series.flatMap(s=>s.vals).sort((a,b)=>a-b);
  const lo=Math.max(0,rmapQuant(allv,0.005)),hi=rmapQuant(allv,0.995);
  const w=rmapNice(hi-lo,Math.max(10,Math.min(45,Math.round(Math.sqrt(allv.length/series.length)*1.3)))),x0=Math.floor(lo/w)*w,nb=Math.max(1,Math.ceil((hi-x0)/w)+1);
  const X=val=>pad.l+(val-x0)/(nb*w)*pw;
  const colorOf=s=>RMAP_COLORS[v.ys.indexOf(s.year)%RMAP_COLORS.length];
  const shapeOf=s=>RMAP_SHAPES[v.ys.indexOf(s.year)%RMAP_SHAPES.length];
  const curves=series.map(s=>{
    const b=new Array(nb).fill(0);for(const val of s.vals){const i=Math.floor((val-x0)/w);if(i>=0&&i<nb)b[i]++}
    const n=s.vals.length;const share=b.map(c=>c/n*100);
    const sm=share.map((_,i)=>{let a=0,t=0;for(let j=-2;j<=2;j++){const k=i+j;if(k<0||k>=nb)continue;const wt=[1,4,6,4,1][j+2];a+=share[k]*wt;t+=wt}return a/t});
    return {s,sm};
  });
  const ymax=Math.max(...curves.flatMap(c=>c.sm))*1.1||1;
  const Y=val=>pad.t+ph-val/ymax*ph;
  const at=(sm,val)=>{const f=(val-x0)/w-0.5;const i=Math.floor(f),t=f-i;const a=sm[Math.max(0,Math.min(nb-1,i))],b=sm[Math.max(0,Math.min(nb-1,i+1))];return a+(b-a)*t};
  g.strokeStyle='#e3e7ee';g.fillStyle='#667085';g.font='11px sans-serif';g.lineWidth=1;
  const tstep=[1,2,5,10,20,25,50,100,200,250,500,1000,2000,5000].find(t=>nb*w/t<=7)||10000;
  for(let t=Math.ceil(x0/tstep)*tstep;t<=x0+nb*w;t+=tstep){const x=X(t);g.beginPath();g.moveTo(x,pad.t);g.lineTo(x,pad.t+ph);g.stroke();g.textAlign='center';g.fillText(t.toLocaleString('ko-KR'),x,pad.t+ph+14)}
  const ystep=[0.1,0.2,0.5,1,2,5,10,20,25,50].find(t=>ymax/t<=5)||100;
  g.textAlign='right';for(let val=0;val<=ymax+1e-9;val+=ystep){const y=Y(val);g.beginPath();g.moveTo(pad.l,y);g.lineTo(pad.l+pw,y);g.stroke();g.fillText((ystep<1?val.toFixed(1):Math.round(val))+'%',pad.l-4,y+4)}
  g.textAlign='center';g.fillText('㎡당 가격 (만원)',pad.l+pw/2,H-4);
  // 점: 거래 하나 = 점 하나, 곡선 아래 무작위 높이. 연도마다 색과 모양이 다르다.
  curves.forEach((c,ci)=>{
    g.fillStyle=colorOf(c.s);g.globalAlpha=c.s.vals.length>3000?0.25:0.45;
    let seed=7+ci*1009;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
    const rad=c.s.vals.length>3000?1.3:1.9;const shape=shapeOf(c.s);
    c.s.vals.forEach((val,j)=>{const ry=rnd();if(val<x0||val>x0+nb*w)return;const x=X(val),y=Y(at(c.sm,val)*ry*0.96);rmapShape(g,shape,x,y,rad);
      if(c.s.refs?.[j])r.dots.push({x,y,year:c.s.year,ref:c.s.refs[j]})});
    g.globalAlpha=1;
  });
  curves.forEach(c=>{
    g.strokeStyle=colorOf(c.s);g.lineWidth=2.2;g.beginPath();
    c.sm.forEach((val,i)=>{const x=X(x0+(i+0.5)*w),y=Y(val);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();
  });
  if(r.hoverX!=null){
    const val=x0+(r.hoverX-pad.l)/pw*nb*w;
    if(val>=x0&&val<=x0+nb*w){
      const x=X(val);g.strokeStyle='#111827';g.setLineDash([3,3]);g.beginPath();g.moveTo(x,pad.t);g.lineTo(x,pad.t+ph);g.stroke();g.setLineDash([]);
      const tip=id('rmap-tip');tip.hidden=false;
      tip.innerHTML=`<strong>㎡당 ${Math.round(val).toLocaleString('ko-KR')}만원</strong> (평당 약 ${Math.round(val*3.3058).toLocaleString('ko-KR')}만원)<br>`+
        curves.map(c=>`<span style="color:${colorOf(c.s)}">${c.s.year}년</span> 이 가격대(폭 ${w}만원) 비중 ${at(c.sm,val).toFixed(1)}%`).join('<br>');
      tip.style.left=Math.min(Math.max(0,x+10),W-230)+'px';tip.style.top='8px';
    }
  }else id('rmap-tip').hidden=true;
  for(const c of curves){
    const s=c.s;const sv=[...s.vals].sort((a,b)=>a-b);
    const q=[0.25,0.5,0.75].map(p=>Math.round(rmapQuant(sv,p)));
    const md=Math.round(s.md??q[1]),n=s.n||s.vals.length;
    const d=document.createElement('div');d.className='rmap-stat';
    d.style.setProperty('--c',colorOf(s));
    d.innerHTML=`<b>${'●▲■◆○✕'[v.ys.indexOf(s.year)%6]} ${s.year}년</b> 거래 ${n.toLocaleString('ko-KR')}건${n<10?' <em class="few">표본 적음</em>':''} · 중위 ㎡당 ${md.toLocaleString('ko-KR')}만원(${rmapPy(md)}) · 가운데 절반 ${q[0].toLocaleString('ko-KR')}~${q[2].toLocaleString('ko-KR')}만원${s.sample?` · 점은 표본 ${s.vals.length.toLocaleString('ko-KR')}건`:''}${s.noMonth?' · 이 지역 점에는 아직 달 정보가 없어 전체 달':''}`;
    stats.appendChild(d);
  }
}
// ---- 단지(건물·지목) 장기 추이: 환율 그래프처럼 장기(아래 날짜)와 최근 구간(위 날짜), 회색 띠 ----
async function rmapOpenLong(sgg,dong,name){
  const r=state.rmap;
  const counts=rmapCounts()[sgg]||{};
  const years=Object.keys(counts).filter(y=>counts[y]).sort();
  const files=await Promise.all(years.map(y=>rmapDist(r.kind,sgg,y)));
  const pts=[];
  files.forEach((f,i)=>{
    if(!f||!f.a)return;
    const y=+years[i];
    for(let j=0;j<f.p.length;j++){
      const c=f.c[f.k[j]];
      if(c[0]!==name||f.d[c[1]]!==dong)continue;
      const dd=f.dd?.[j]||0;                          // 계약일·층·거래 유형·동 (관제기 0.6.4부터, 없으면 빈 값)
      pts.push({t:y+(f.m[j]-1+(dd?Math.min(dd,28)/30:0.5))/12,ym:`${y}.${String(f.m[j]).padStart(2,'0')}`,dd,fl:f.fl?.[j]??null,gb:f.gb?.[j]||0,dn:f.dn?.[j]||'',ppm:f.p[j],area:f.a[j]});
    }
  });
  pts.sort((a,b)=>a.t-b.t);
  r.long={sgg,dong,name,pts};r.longHide=new Set();
  if(r.kind==='land')r.longMode='ppm';
  document.querySelectorAll('#rmap-long-mode button').forEach(x=>x.classList.toggle('on',x.dataset.mode===r.longMode));
  id('rmap-long').hidden=false;
  drawRmapLong();
  id('rmap-long').scrollIntoView({behavior:'smooth',block:'nearest'});
}
async function rmapOpenFromDot(d){
  const [sgg,k]=d.ref;
  const f=await rmapDist(state.rmap.kind,sgg,d.year);
  const c=f?.c?.[k];if(!c)return;
  const sido=sgg.slice(0,2),dong=f.d[c[1]];
  state.rmap.path=[sido,sgg,dong,c[0]];                  // 왼쪽 칸도 그 단지로 내려간다
  renderRmap();
}
function drawRmapLong(){
  const r=state.rmap,L=r.long;if(!L)return;
  const cv=id('rmap-long-chart'),wrap=cv.parentElement;
  const dpr=Math.min(window.devicePixelRatio||1,2);
  const W=wrap.clientWidth,H=wrap.clientHeight;
  cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';
  const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
  const land=r.kind==='land';
  const price=r.longMode==='price';
  const val=p=>price?p.ppm*p.area/10000:p.ppm;                       // 거래가·보증금은 억 원(만원/㎡×㎡÷1만), 월세는 만 원(원/㎡×㎡÷1만). ㎡당은 그대로
  const gkey=p=>land?0:p.area;                                        // 토지는 면적별로 나누지 않는다
  const sgName=`${r.idx?.sido?.[L.sgg.slice(0,2)]||''} ${r.idx?.regions?.[L.sgg]||''}`.trim();
  id('rmap-long-title').textContent=`${L.name} · ${sgName} ${L.dong}`;
  id('rmap-long-note').textContent=L.pts.length?`거래 ${L.pts.length.toLocaleString('ko-KR')}건 · ${L.pts[0].ym}~${L.pts.at(-1).ym}`:'거래가 없습니다.';
  const by=new Map();for(const p of L.pts)by.set(gkey(p),(by.get(gkey(p))||0)+1);
  const groups=[...by.entries()].sort((a,b)=>b[1]-a[1]);
  const colorOf=new Map();groups.slice(0,6).forEach(([a],i)=>colorOf.set(a,land?'#1f3b63':RMAP_COLORS[i]));
  const lg=id('rmap-long-legend');lg.replaceChildren();
  if(!land)for(const [a,n] of [...groups].sort((x,y)=>x[0]-y[0])){
    const b=document.createElement('button');b.type='button';
    const col=colorOf.get(a)||'#98a2b3';const off=r.longHide.has(a);
    b.className='rmap-year'+(off?'':' on');b.style.setProperty('--c',col);
    b.textContent=`전용 ${a}㎡ · ${n}건`;
    b.addEventListener('click',()=>{off?r.longHide.delete(a):r.longHide.add(a);drawRmapLong()});
    lg.appendChild(b);
  }
  const pts=L.pts.filter(p=>!r.longHide.has(gkey(p)));
  r.longScale=null;
  if(!pts.length)return;
  const pad={l:52,r:14,t:10,b:28};const pw=W-pad.l-pad.r,ph=H-pad.t-pad.b;
  // 가로축 하나 (2026-11-26): 그 단지 거래 전체 기간. 실선 = 면적별 월 중위값, 점 = 거래 하나 (실제 날짜 위치에 옅게)
  const t0=Math.floor(pts[0].t),t1=Math.ceil(pts.at(-1).t+0.001);
  const vs=pts.map(val);let v0=Math.min(...vs),v1=Math.max(...vs);const pd=(v1-v0||v1||1)*0.08;v0=Math.max(0,v0-pd);v1+=pd;
  const X=t=>pad.l+(t-t0)/(t1-t0)*pw,Y=v=>pad.t+ph-(v-v0)/(v1-v0)*ph;
  // 위 분포 그래프에서 고른 해: 옅은 배경
  g.fillStyle='rgba(31,111,235,.07)';
  for(const y of r.years||[]){const a=+y;if(a+1<=t0||a>=t1)continue;g.fillRect(X(Math.max(a,t0)),pad.t,X(Math.min(a+1,t1))-X(Math.max(a,t0)),ph)}
  g.strokeStyle='#e3e7ee';g.fillStyle='#475467';g.font='11px sans-serif';g.lineWidth=1;
  const ystep=Math.max(1,Math.ceil((t1-t0)/10));
  for(let y=t0;y<=t1;y+=ystep){const x=X(y);g.beginPath();g.moveTo(x,pad.t);g.lineTo(x,pad.t+ph);g.stroke();g.textAlign='center';g.fillText(String(y),x,pad.t+ph+14)}
  const wolse=r.deal==='wolse'&&!land;
  const raw=(v1-v0)/5;const mag=10**Math.floor(Math.log10(raw||1));const st=[1,2,2.5,5,10].map(k=>k*mag).find(k=>k>=raw)||mag*10;
  const yl=v=>price?(wolse?Math.round(v).toLocaleString('ko-KR')+'만':(v>=10?Math.round(v):v.toFixed(1))+'억'):Math.round(v).toLocaleString('ko-KR');
  g.fillStyle='#667085';g.textAlign='right';for(let v=Math.ceil(v0/st)*st;v<=v1;v+=st){const y=Y(v);g.strokeStyle='#e3e7ee';g.beginPath();g.moveTo(pad.l,y);g.lineTo(pad.l+pw,y);g.stroke();g.fillText(yl(v),pad.l-4,y+4)}
  // 면적별 월 중위값: 거래가 3개월 넘게 없으면 선을 끊는다
  const monthly=(list,a)=>{const m=new Map();for(const p of list)if(gkey(p)===a)(m.get(p.ym)||m.set(p.ym,[]).get(p.ym)).push(p);return [...m.values()].map(ps=>{const v=ps.map(val).sort((x,y)=>x-y);return [ps[0].t,v[Math.floor((v.length-1)/2)]]}).sort((x,y)=>x[0]-y[0])};
  const line=(rows,col)=>{g.strokeStyle=col;g.lineWidth=1.8;g.beginPath();rows.forEach(([t,v],i)=>{const x=X(t),y=Y(v);if(!i||t-rows[i-1][0]>3.01/12)g.moveTo(x,y);else g.lineTo(x,y)});g.stroke()};
  for(const p of pts){g.fillStyle=colorOf.get(gkey(p))||'#98a2b3';g.globalAlpha=0.28;g.beginPath();g.arc(X(p.t),Y(val(p)),2.3,0,6.283);g.fill()}
  g.globalAlpha=1;
  for(const [a,col] of colorOf){if(r.longHide.has(a))continue;line(monthly(pts,a),col)}
  r.longScale={XS:X,Y,val,pts};
  const tip=id('rmap-long-tip');
  if(r.longHover&&pts.includes(r.longHover)){
    const p=r.longHover;tip.hidden=false;
    const won=rmapUnitWon(),amt=p.ppm*p.area*won;
    const what=land||r.deal==='trade'?'거래가':r.deal==='jeonse'?'전세 보증금':'월세';
    const date=p.dd?`${p.ym}.${String(p.dd).padStart(2,'0')}`:p.ym;
    const extra=[p.fl!=null&&!land?`${p.fl}층`:'',p.gb===1?'중개거래':p.gb===2?'직거래':''].filter(Boolean).join(' · ');
    tip.innerHTML=`<strong>${date}</strong>${land?'':` 전용 ${p.area}㎡`}${p.dn?` (${/동$/.test(p.dn)?p.dn:p.dn+'동'})`:''}${extra?`<br>${extra}`:''}<br>${what} ${amt>=1e8?(amt/1e8).toFixed(2)+'억':Math.round(amt/1e4).toLocaleString('ko-KR')+'만'} 원 · ㎡당 ${p.ppm.toLocaleString('ko-KR')}${won===1?'':'만'} 원`;
    tip.style.left=Math.min(Math.max(0,X(p.t)+10),W-220)+'px';tip.style.top='8px';
    g.strokeStyle='#111827';g.lineWidth=1.5;g.beginPath();g.arc(X(p.t),Y(val(p)),5,0,6.283);g.stroke();
  }else tip.hidden=true;
}
id('rmap-chart').addEventListener('pointermove',e=>{const rc=e.currentTarget.getBoundingClientRect();state.rmap.hoverX=e.clientX-rc.left;drawRmap()});
id('rmap-chart').addEventListener('pointerleave',()=>{state.rmap.hoverX=null;drawRmap()});
id('rmap-chart').addEventListener('click',e=>{
  const rc=e.currentTarget.getBoundingClientRect(),x=e.clientX-rc.left,y=e.clientY-rc.top;
  let best=null,bd=144;for(const d of state.rmap.dots){const dd=(d.x-x)**2+(d.y-y)**2;if(dd<bd){bd=dd;best=d}}
  if(best)rmapOpenFromDot(best);
});
id('rmap-long-chart').addEventListener('pointermove',e=>{
  const s=state.rmap.longScale;if(!s)return;const rc=e.currentTarget.getBoundingClientRect(),x=e.clientX-rc.left,y=e.clientY-rc.top;
  let best=null,bd=400;for(const p of s.pts){const dd=(s.XS(p.t)-x)**2+(s.Y(s.val(p))-y)**2;if(dd<bd){bd=dd;best=p}}
  if(best!==state.rmap.longHover){state.rmap.longHover=best;drawRmapLong()}
});
id('rmap-long-chart').addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'){state.rmap.longHover=null;drawRmapLong()}});
id('rmap-long-chart').addEventListener('click',e=>{              // 휴대전화: 점을 누르면 정보 (2026-11-26)
  const s=state.rmap.longScale;if(!s)return;const rc=e.currentTarget.getBoundingClientRect(),x=e.clientX-rc.left,y=e.clientY-rc.top;
  let best=null,bd=900;for(const p of s.pts){const dd=(s.XS(p.t)-x)**2+(s.Y(s.val(p))-y)**2;if(dd<bd){bd=dd;best=p}}
  state.rmap.longHover=best;drawRmapLong();
});
document.querySelectorAll('#rmap-long-mode button').forEach(b=>b.addEventListener('click',()=>{
  state.rmap.longMode=b.dataset.mode;document.querySelectorAll('#rmap-long-mode button').forEach(x=>x.classList.toggle('on',x===b));drawRmapLong();
}));
let rmapResize=null;
window.addEventListener('resize',()=>{if(isPmap(state.cat)){clearTimeout(rmapResize);rmapResize=setTimeout(renderPmap,200);return}if(!isRmap(state.cat))return;clearTimeout(rmapResize);rmapResize=setTimeout(()=>{renderRmap();drawRmapLong()},200)});

// ---- 검색 칸 (2026-11-26): 지표·환율·ETF·주식·부동산 지역·단지·인구 지역·예금 기관 ----
// 이름 목록: 지표·환율은 이미 받은 요약 파일에서, 나머지는 관제기가 게시 때 만드는 data/search/index.json·places.json (검색 칸을 처음 누를 때 받음)
const SEARCH={idx:null,places:null,loading:null,entries:null,built:0};
const CHO='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
function choOf(t){let o='';for(const ch of String(t)){const c=ch.charCodeAt(0);o+=c>=0xAC00&&c<=0xD7A3?CHO[Math.floor((c-0xAC00)/588)]:ch}return o}
const normS=t=>String(t||'').toLowerCase().replace(/\s+/g,'');
// 영문 별칭 → 한글 검색어
const SEARCH_ALIAS={kospi:'코스피',kosdaq:'코스닥',krx:'KRX',fed:'연방기금',fomc:'연방기금',ffr:'연방기금',sp500:'S&P',spx:'S&P',nasdaq:'나스닥',dow:'다우',
  nikkei:'니케이',gold:'금',silver:'은',oil:'유가',wti:'WTI',brent:'브렌트',cpi:'소비자물가',ppi:'생산자물가',gdp:'GDP',m2:'M2',bitcoin:'비트코인',btc:'비트코인',eth:'이더리움',
  usd:'달러',dollar:'달러',eur:'유로',jpy:'엔',yen:'엔',cny:'위안',yuan:'위안',gbp:'파운드',vix:'VIX',treasury:'국채',bond:'채권',ktb:'국고채',etf:'ETF',
  rate:'금리',apt:'아파트',pop:'인구',seoul:'서울',busan:'부산',gangnam:'강남'};
async function searchLoad(){
  if(SEARCH.loading)return SEARCH.loading;
  SEARCH.loading=Promise.all([requestJSON('./data/search/index.json').catch(()=>null),requestJSON('./data/search/places.json').catch(()=>null)])
    .then(([a,b])=>{SEARCH.idx=a;SEARCH.places=b;SEARCH.entries=null;if(!a)SEARCH.loading=null});
  return SEARCH.loading;
}
function searchEntries(){
  if(SEARCH.entries)return SEARCH.entries;
  const E=[],add=(g,label,sub,ref,extra)=>{const n=normS(label);E.push({g,label,sub,ref,n,c:choOf(n),x:String(extra||'').split(/\s+/).map(normS).filter(Boolean)})};
  for(const {code,name} of FX)if(state.fx?.currencies?.[code])add('환율',`${name} (${code})`,'환율',{t:'ind',kind:'fx',id:code},code);
  for(const [k,m] of Object.entries(state.market?.items||{})){const cat=marketCat(m);add(GROUPS.find(g=>g[0]===groupOf(cat))?.[1]||'지표',m.name||k,categories().find(c=>c.id===cat)?.label||cat.replace('macro:',''),{t:'ind',kind:'market',id:k},`${k} ${m.symbol||''}`)}
  for(const kind of MACRO)for(const [k,m] of Object.entries(state[kind]?.items||{})){const cat=catOfSel(kind,k);add(GROUPS.find(g=>g[0]===groupOf(cat))?.[1]||'지표',m.name||k,macroGroup(m),{t:'ind',kind,id:k},k)}
  const I=SEARCH.idx||{};
  for(const [code,name] of I.etf||[])add('ETF',name,code,{t:'etf',id:code},code);
  for(const [code,name,mkt] of I.stock||[])add('주식',name,`${code} · ${mkt||''}`,{t:'stock',id:code,name},code);
  const sidoName=Object.fromEntries(I.realty_sido||[]);
  for(const [c,n] of I.realty_sido||[])add('부동산',n,'시도',{t:'realty',path:[c]});
  for(const [c,n] of I.realty_sgg||[])add('부동산',n,sidoName[c.slice(0,2)]||'',{t:'realty',path:[c.slice(0,2),c]});
  const sggName=Object.fromEntries(I.realty_sgg||[]),B={apt:'아파트',offi:'오피스텔',rh:'빌라'};
  for(const [sg,d] of SEARCH.places?.dong||[])add('부동산',d,`${sggName[sg]||sg} 법정동`,{t:'realty',path:[sg.slice(0,2),sg,d]});
  for(const [sg,d,nm,b] of SEARCH.places?.cx||[])add('부동산',nm,`${B[b]||''} · ${sggName[sg]||''} ${d}`,{t:'realty',path:[sg.slice(0,2),sg,d,nm],base:b});
  const popName=Object.fromEntries((I.pop||[]).map(x=>[x[0],x[1]]));
  const popPar=Object.fromEntries((I.pop||[]).map(x=>[x[0],x[2]]));
  for(const [c,n,par] of I.pop||[]){
    const path=!par?[c]:!popPar[par]?[par,c]:[popPar[par],par,c];   // 시도 → 시군구 → 읍면동
    add('인구',n,!par?'시도 인구':`${popName[par]||''} 인구`,{t:'pop',path});
  }
  for(const [n,type,sd] of I.inst||[])add(PRODUCT_LABEL,n,`${type}${sd?' · '+(sidoName[sd]||''):''}`,{t:'inst'});
  SEARCH.entries=E;return E;
}
function searchFind(q){
  q=normS(q);if(!q)return [];
  const qs=[q];const al=SEARCH_ALIAS[q]||Object.entries(SEARCH_ALIAS).find(([k])=>k.startsWith(q)&&q.length>=3)?.[1];if(al)qs.push(normS(al));
  const choOnly=/^[ㄱ-ㅎ]+$/.test(q);
  const hits=[];
  for(const e of searchEntries()){
    let sc=99;
    for(const k of qs){
      if(e.x.includes(k))sc=Math.min(sc,0);                       // 종목코드·기호가 딱 맞음
      else if(e.n===k)sc=Math.min(sc,0.5);
      else if(e.n.startsWith(k)||(k.length>=3&&e.x.some(x=>x.startsWith(k))))sc=Math.min(sc,1);   // 앞부분 일치 (코드는 3자 이상)
      else if(e.n.includes(k))sc=Math.min(sc,2);
    }
    if(sc===99&&choOnly&&e.c.includes(q))sc=e.c.startsWith(q)?2.5:3;
    if(sc<99)hits.push([sc,e]);
  }
  hits.sort((a,b)=>a[0]-b[0]||a[1].n.length-b[1].n.length);
  return hits.slice(0,8).map(h=>h[1]);
}
function searchRecent(){try{return JSON.parse(localStorage.getItem('mr_search_recent')||'[]')}catch(e){return []}}
function searchRemember(e){try{const r=searchRecent().filter(x=>x.label!==e.label||x.sub!==e.sub);r.unshift({g:e.g,label:e.label,sub:e.sub,ref:e.ref});localStorage.setItem('mr_search_recent',JSON.stringify(r.slice(0,5)))}catch(_){}}
function searchShow(list,title){
  const box=id('search-results');box.replaceChildren();
  if(title){const h=document.createElement('div');h.className='search-head';h.textContent=title;box.appendChild(h)}
  if(!list.length){const d=document.createElement('div');d.className='search-empty';d.textContent=title?'최근 검색이 없습니다':'찾는 항목이 없습니다';box.appendChild(d)}
  const groups=[];for(const e of list){let g=groups.find(x=>x[0]===e.g);if(!g)groups.push(g=[e.g,[]]);g[1].push(e)}
  for(const [g,es] of groups){
    const h=document.createElement('div');h.className='search-group';h.textContent=g;box.appendChild(h);
    for(const e of es){const b=document.createElement('button');b.type='button';b.className='search-item';b.setAttribute('role','option');
      const l=document.createElement('span');l.textContent=e.label;const s2=document.createElement('small');s2.textContent=e.sub||'';b.append(l,s2);
      b.addEventListener('click',()=>{searchRemember(e);searchGo(e.ref);searchClose()});box.appendChild(b)}
  }
  box.hidden=false;
}
function searchGo(ref){
  if(ref.t==='ind'){
    if(ref.kind==='pop'){
      const code=/^pop_(\d+)$/.exec(ref.id)?.[1];
      searchGo({t:'pop',path:code?[code]:[]});
      return;
    }
    const cat=catOfSel(ref.kind,ref.id);selectCategory(cat);
    const it=itemsOf(cat).find(i=>i.kind===ref.kind&&String(i.id)===String(ref.id));if(it)selectItem(it);
  }else if(ref.t==='etf'){selectCategory(ETF_CAT);if(state.etf?.items?.[ref.id])selectItem(etfItem(ref.id))}
  else if(ref.t==='realty'){
    const r=state.rmap;if(ref.base&&ref.base!==r.base){r.base=ref.base;r.deal='trade'}
    r.kind=rmapKindOf(r.base,r.deal);r.path=ref.path;r.long=null;id('rmap-long').hidden=true;
    if(state.cat===RMAP_CAT)renderTiles();else selectCategory(RMAP_CAT);
  }else if(ref.t==='pop'){state.pmap.path=ref.path;if(state.cat===PMAP_CAT)renderTiles();else selectCategory(PMAP_CAT)}
  else if(ref.t==='inst')selectCategory(PRODUCT_CAT);
  else if(ref.t==='stock'){                         // 주식 화면으로 (D-관측소-261208-2)
    if(!categories().some(c=>c.id===SMAP_CAT)){selectCategory(FX_CAT);showNotice(`${ref.name}(${ref.id}): 주식 시세 자료를 읽지 못했습니다.`)}
    else{selectCategory(SMAP_CAT);if((state.fsc?.stock_detail||[]).includes(ref.id))selectItem(stockItem(ref.id));else showNotice(`${ref.name}(${ref.id}): 이 종목은 일별 그래프를 아직 만들지 않았습니다.`)}
  }
  window.scrollTo({top:0,behavior:'smooth'});
}
function searchClose(){const w=id('search');w.classList.remove('open');id('search-results').hidden=true;id('search-input').value='';id('search-input').blur()}
(function initSearch(){
  const w=id('search'),inp=id('search-input');if(!w)return;
  let t=null;
  const run=()=>{const q=inp.value.trim();if(!q){searchShow(searchRecent(),'최근 검색');return}
    if(!SEARCH.idx)searchLoad().then(()=>{SEARCH.entries=null;if(inp.value.trim()===q)searchShow(searchFind(q))});
    searchShow(searchFind(q))};
  id('search-open').addEventListener('click',()=>{w.classList.add('open');inp.focus()});
  id('search-close').addEventListener('click',searchClose);
  inp.addEventListener('focus',()=>{searchLoad();run()});
  inp.addEventListener('input',()=>{clearTimeout(t);t=setTimeout(run,80)});
  inp.addEventListener('keydown',e=>{if(e.key==='Escape')searchClose();if(e.key==='Enter'){const f=id('search-results').querySelector('.search-item');if(f)f.click()}});
  document.addEventListener('pointerdown',e=>{if(!w.contains(e.target)){w.classList.remove('open');id('search-results').hidden=true}});
})();

initControls();
renderCategories();renderSelected();renderTiles();renderCombo();
refresh();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
