import * as v from 'valibot';

const score = v.object({ bullish:v.number(), bearish:v.number(), neutral:v.number(), net:v.number(), disagreement:v.number() });
const counts=v.record(v.string(),v.number());
const group = v.object({category:v.string(),weight:v.number(),articles:v.number(),total_articles:v.number(),units:v.number(),label_counts:counts,included_units:v.number(),excluded_units:v.number(),bullish:v.nullable(v.number()),bearish:v.nullable(v.number()),neutral:v.nullable(v.number()),contribution:v.nullable(v.number())});
const day = v.object({date:v.string(),window_start:v.string(),window_end:v.nullable(v.string()),weighted:v.nullable(score),equal:v.nullable(score),categories:v.array(group),units:v.number(),accounts:v.number(),articles:v.number(),unknown_rate:v.number(),missing_rate:v.number(),top_account_share:v.number(),classification_complete:v.boolean(),label_counts:counts,market_counts:counts,included_units:v.number(),scorable_units:v.number(),excluded_units:v.number()});
const studyRow = v.object({scheme:v.string(),index:v.string(),side:v.string(),split:v.string(),horizon:v.number(),n:v.number(),mean_return:v.nullable(v.number()),uncertainty:v.nullable(v.object({blocks:v.number(),ci95:v.nullable(v.array(v.number()))}))});
const payload = v.object({version:v.literal('push-direction-v1'),daily:v.array(day),weights:counts,validation:v.object({classification_complete:v.boolean(),independently_validated:v.boolean(),research_ready:v.boolean(),annotation_source:v.string()}),annotation:v.object({batches:v.optional(v.number(),0),max_batch_size:v.optional(v.number(),0),reviewed_units:v.optional(v.number(),0),label_changes:v.optional(v.number(),0),annotation_version:v.optional(v.string(),'未分類')}),coverage:v.object({listed_posts:v.optional(v.number(),0),pages:v.optional(v.number(),0),traversal_complete:v.optional(v.boolean(),false),posts_by_status:v.optional(counts,{}),pushes_by_time_status:v.optional(counts,{})}),research:v.object({split_date:v.nullable(v.string()),rows:v.array(studyRow),note:v.optional(v.string(),'')}),examples:v.array(v.object({date:v.string(),title:v.string(),text:v.string(),post_id:v.string(),label:v.string(),target:v.string(),market:v.string(),reason:v.string()}))});
type Payload = v.InferOutput<typeof payload>;
const el = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
const pct = (n:number|null) => n === null ? '—' : `${(100*n).toFixed(1)}%`;
const num = (n:number|null) => n === null ? '—' : n.toFixed(1);
function tableRow(parent:HTMLElement, values:string[]) { const row=document.createElement('tr'); for(const value of values){const cell=document.createElement('td');cell.textContent=value;row.append(cell);} parent.append(row); }
const labelNames:Record<string,string>={bullish:'樂觀／看多',bearish:'悲觀／看空',neutral:'中性',mixed:'混合',unknown:'不明',unrelated:'無關'};
const marketNames:Record<string,string>={taiwan:'台股／台灣市場',overseas:'海外市場',cross_market:'跨市場',unspecified:'未明市場'};
const targetNames:Record<string,string>={market:'整體市場',stock:'個股',sector:'產業',other:'其他資產／對象'};
function render(data:Payload) {
 const c=data.coverage, days=data.daily, select=el<HTMLSelectElement>('ps-day');
 el('ps-validation-status').textContent=`分類完成：${data.validation.classification_complete?'是':'否'}；獨立驗證完成：${data.validation.independently_validated?'是':'否'}；歷史績效研究：${data.validation.research_ready?'已解鎖':'封鎖'}。`;
 const total=days.reduce((n,d)=>n+d.units,0),included=days.reduce((n,d)=>n+d.included_units,0);
 el('ps-status').textContent=data.validation.classification_complete ? `首批 ${total.toLocaleString('zh-TW')} 個單位已全部分類。AI 分類、未經獨立驗證、僅為部分文章樣本。` : '分類尚未完成；目前資料不能代表整個股票版。';
 for (const [label,value] of [['已分類單位',days.reduce((n,d)=>n+d.units*(1-d.missing_rate),0)],['樣本文章',days.reduce((n,d)=>n+d.articles,0)],['納入加權總分',included]] as const) {const p=document.createElement('p'),strong=document.createElement('strong');p.textContent=label;strong.textContent=Math.round(value).toLocaleString('zh-TW');p.append(strong);el('ps-coverage').append(p);}
 el('ps-archive-status').textContent=`目前盤點 ${c.pages} 頁、列出 ${c.listed_posts} 篇、擷取 ${c.posts_by_status.ok??0} 篇；完整歷史回補尚未完成。本次只分析其中已收齊的30篇，不代表其餘文章。`;
 const a=data.annotation;
 el('ps-audit').textContent=`由目前助理逐筆分 ${a.batches} 批分類，每批最多 ${a.max_batch_size} 個；同一助理自我查核 ${a.reviewed_units} 個，修訂 ${a.label_changes} 個方向標記。版本 ${a.annotation_version}。這不是獨立驗證或準確率測量；底層模型精確版本未提供，亦未驗證原文新聞事實。`;
 for(const d of days){const o=document.createElement('option');o.value=d.date;o.textContent=d.date;select.append(o);}
 select.value=days.at(-1)?.date??'';
 function redraw(){
  const scheme=el<HTMLSelectElement>('ps-scheme').value==='equal'?'equal':'weighted', row=days.find(d=>d.date===select.value), s=row?.[scheme];
  el('ps-reading').textContent=s ? `${row!.date} 樣本｜${scheme==='weighted'?'固定權重':'類別等權'}：樂觀 ${pct(s.bullish)}、悲觀 ${pct(s.bearish)}、中性 ${pct(s.neutral)}；多空淨值 ${num(s.net)}；分歧 ${pct(s.disagreement)}。${row!.classification_complete?'AI分類完成，尚未獨立驗證。':'分類尚未完成，僅供檢查。'}` : '沒有可計分資料；不補成中性。';
  el('ps-window').textContent=row ? `統計交易日 ${row.date}：區間為 ${row.window_start.slice(0,16).replace('T',' ')} 至 ${row.window_end?.slice(0,16).replace('T',' ')??'未收齊'}（台灣時間，截止點不含）。包含週末與開盤前留言，不是該日期24小時的完整發文母體。` : '';
  el('ps-comparison').textContent=row?.weighted&&row.equal ? `同一批資料：固定權重淨值 ${num(row.weighted.net)}，等權淨值 ${num(row.equal.net)}，差 ${num(row.weighted.net-row.equal.net)} 點。兩者都是描述統計，不是價格預測。` : '';
  const body=el('ps-categories');body.replaceChildren();
  const eligible=row?.categories.filter(g=>g.weight>0&&g.articles>0)??[];
  for(const g of row?.categories??[]) tableRow(body,[g.category,String(scheme==='equal'&&g.weight?1:g.weight),String(g.units),`${g.articles} / ${g.total_articles}`,String(g.included_units),String(g.excluded_units),pct(g.bullish),pct(g.bearish),pct(g.neutral),g.weight===0?'不納入':num(scheme==='equal'&&g.bullish!==null&&g.bearish!==null?100*(g.bullish-g.bearish)/eligible.length:g.contribution)]);
  const missing=Object.keys(data.weights).filter(k=>!eligible.some(g=>g.category===k)),single=eligible.filter(g=>g.total_articles===1),denom=eligible.reduce((n,g)=>n+g.weight,0);
  el('ps-sample-limit').textContent=`此樣本缺少：${missing.join('、')||'無'}。${single.length?`${single.map(g=>g.category).join('、')}各只有1篇，合計占固定類別權重 ${single.reduce((n,g)=>n+g.weight,0)}/${denom}（${pct(single.reduce((n,g)=>n+g.weight,0)/denom)}），不能視為穩健的全版估計。`:''}`;
  el('ps-quality').textContent=row ? `單位 ${row.units}；帳號 ${row.accounts}；文章 ${row.articles}。可判定三類共 ${row.scorable_units}；納入總分 ${row.included_units}（${pct(row.included_units/row.units)}）；排除 ${row.excluded_units}（含權重為零及混合／不明／無關）。尚未分類 ${pct(row.missing_rate)}；最高單帳號占單位 ${pct(row.top_account_share)}。時間不符或不明推文另排除，未當作中性。` : '沒有有效日期；不以零值填補。';
  for(const id of ['ps-label-counts','ps-market-counts','ps-category-counts'])el(id).replaceChildren();
  if(row){for(const [key,name] of Object.entries(labelNames))tableRow(el('ps-label-counts'),[name,String(row.label_counts[key]??0),pct((row.label_counts[key]??0)/row.units)]);for(const [key,name] of Object.entries(marketNames))tableRow(el('ps-market-counts'),[name,String(row.market_counts[key]??0),pct((row.market_counts[key]??0)/row.units)]);for(const g of row.categories){const p=document.createElement('p');p.textContent=`${g.category}：${Object.entries(labelNames).map(([key,name])=>`${name} ${g.label_counts[key]??0}`).join('、')}`;el('ps-category-counts').append(p);}}
  const svg=document.getElementById('ps-chart')!;svg.replaceChildren();
  svg.setAttribute('aria-label',days.length>1?'多空淨值走勢':'只有單日樣本，不繪製歷史趨勢');
  svg.style.display=days.length>1?'':'none';
  el('ps-analysis-title').textContent=days.length>1?'每日樣本分析與類別貢獻':'單日樣本分析與類別貢獻（不繪製歷史趨勢）';
  const zero=document.createElementNS('http://www.w3.org/2000/svg','path');zero.setAttribute('d','M 30 110 H 870');zero.setAttribute('stroke','currentColor');zero.setAttribute('opacity','.25');svg.append(zero);
  let segment:string[]=[];
  const flush=()=>{if(!segment.length)return;const line=document.createElementNS('http://www.w3.org/2000/svg','polyline');line.setAttribute('points',segment.join(' '));svg.append(line);segment=[];};
  days.forEach((d,i)=>{const value=d[scheme];if(!value){flush();return;}segment.push(`${30+i/Math.max(1,days.length-1)*840},${110-value.net*.9}`);});flush();
  const caption=document.createElementNS('http://www.w3.org/2000/svg','text');caption.setAttribute('x','30');caption.setAttribute('y','215');caption.setAttribute('fill','currentColor');caption.textContent=days.length?`${days[0].date} — ${days.at(-1)!.date}（上+100／中0／下−100）`:'尚無歷史資料';svg.append(caption);
 }
 select.addEventListener('change',redraw);el('ps-scheme').addEventListener('change',redraw);redraw();
 const full=data.validation.independently_validated&&data.validation.research_ready&&c.traversal_complete&&days.every(d=>d.classification_complete);
 const results=data.research.rows.filter(r=>r.n>0);
 if(full&&results.length){el('ps-research-note').textContent=`時間切分日 ${data.research.split_date}。${data.research.note}`;for(const r of results)tableRow(el('ps-research'),[`${r.scheme==='weighted'?'固定權重':'等權'}／${r.index}`,`${r.split==='holdout'?'保留驗證':'探索'}／${r.side==='bullish'?'樂觀':'悲觀'}`,String(r.horizon),String(r.n),pct(r.mean_return),r.uncertainty?.ci95?.map(pct).join('～')??'區塊不足']);}
 for(const example of data.examples){const p=document.createElement('p'),a=document.createElement('a');p.className='ps-example';a.href=`https://www.ptt.cc/bbs/Stock/${encodeURIComponent(example.post_id)}.html`;a.textContent=example.title;p.append(a,document.createElement('br'),document.createTextNode(`短摘錄：「${example.text}${example.text.length>=32?'…':''}」 → ${labelNames[example.label]}／${targetNames[example.target]}／${marketNames[example.market]}。${example.reason}`));el('ps-examples').append(p);}
 if(!data.examples.length)el('ps-examples').textContent='尚未完成分類；不放入合成案例作為研究證據。';
}

const reviewSchema=v.array(v.looseObject({id:v.string(),input_hash:v.string(),title:v.string(),text:v.string(),body:v.string(),context:v.array(v.unknown()),split:v.picklist(['development','holdout']),human_label:v.nullable(v.string()),human_target:v.nullable(v.string()),reviewer:v.nullable(v.string()),review_note:v.string()}));
type Review=v.InferOutput<typeof reviewSchema>[number];
let review:Review[]=[], index=0, dirty=false, activeSplit='development';
const current=()=>review.filter(r=>r.split===activeSplit);
function saveReview(){const r=current()[index];if(!r)return;const label=el<HTMLSelectElement>('ps-label').value,target=el<HTMLSelectElement>('ps-target').value;r.human_label=label||null;r.human_target=target||null;r.reviewer=el<HTMLInputElement>('ps-reviewer').value.trim()||null;r.review_note=el<HTMLInputElement>('ps-note').value;dirty=true;}
function showReview(){const rows=current(),r=rows[index];el('ps-review-position').textContent=r?`${index+1} / ${rows.length}；已複核 ${rows.filter(x=>x.human_label&&x.human_target&&x.reviewer).length}`:'此組沒有樣本。';el('ps-review-title').textContent=r?.title??'';el('ps-review-text').textContent=r?.text??'';el('ps-review-context').textContent=r?`${r.body}\n\n${JSON.stringify(r.context,null,2)}`:'';el<HTMLSelectElement>('ps-label').value=r?.human_label??'';el<HTMLSelectElement>('ps-target').value=r?.human_target??'';el<HTMLInputElement>('ps-note').value=r?.review_note??'';}
el('ps-file').addEventListener('change',async()=>{try{if(dirty){el('ps-review-position').textContent='請先下載目前複核結果，再載入其他檔案。';return;}const file=el<HTMLInputElement>('ps-file').files?.[0];if(!file)return;const parsed=v.parse(reviewSchema,(await file.text()).split(/\r?\n/).filter(s=>s.trim()).map(s=>JSON.parse(s)));if(new Set(parsed.map(r=>r.id)).size!==parsed.length)throw Error('重複樣本ID');review=parsed;index=0;dirty=false;showReview();}catch{el('ps-review-position').textContent='樣本格式錯誤，未載入。';}});
el('ps-split').addEventListener('change',()=>{activeSplit=el<HTMLSelectElement>('ps-split').value;index=0;showReview();});
for(const id of ['ps-label','ps-target','ps-reviewer','ps-note'])el(id).addEventListener('input',saveReview);
el('ps-next').addEventListener('click',()=>{saveReview();index=Math.min(index+1,current().length-1);showReview();});
el('ps-prev').addEventListener('click',()=>{saveReview();index=Math.max(0,index-1);showReview();});
el('ps-download').addEventListener('click',()=>{if(!review.length)return;saveReview();const url=URL.createObjectURL(new Blob([review.map(r=>JSON.stringify(r)).join('\n')+'\n'],{type:'application/x-ndjson'})),a=document.createElement('a');a.href=url;a.download='push-sentiment-reviewed.jsonl';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);dirty=false;});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
fetch('../data/push_sentiment.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('load');return r.json();}).then(raw=>render(v.parse(payload,raw))).catch(()=>{el('ps-status').textContent='研究資料無法讀取或格式不符，請重新建置研究資料。';});
