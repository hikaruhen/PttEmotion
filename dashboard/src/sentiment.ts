import * as v from 'valibot';

const score = v.object({ bullish:v.number(), bearish:v.number(), neutral:v.number(), net:v.number(), disagreement:v.number() });
const group = v.object({category:v.string(),weight:v.number(),articles:v.number(),bullish:v.number(),bearish:v.number(),neutral:v.number(),contribution:v.nullable(v.number())});
const day = v.object({date:v.string(),weighted:v.nullable(score),equal:v.nullable(score),categories:v.array(group),units:v.number(),accounts:v.number(),articles:v.number(),unknown_rate:v.number(),missing_rate:v.number(),top_account_share:v.number(),classification_complete:v.boolean()});
const studyRow = v.object({scheme:v.string(),index:v.string(),side:v.string(),split:v.string(),horizon:v.number(),n:v.number(),mean_return:v.nullable(v.number()),uncertainty:v.nullable(v.object({blocks:v.number(),ci95:v.nullable(v.array(v.number()))}))});
const payload = v.object({version:v.literal('push-direction-v1'),daily:v.array(day),coverage:v.object({listed_posts:v.optional(v.number(),0),pages:v.optional(v.number(),0),traversal_complete:v.optional(v.boolean(),false),posts_by_status:v.optional(v.record(v.string(),v.number()),{}),pushes_by_time_status:v.optional(v.record(v.string(),v.number()),{})}),research:v.object({split_date:v.nullable(v.string()),rows:v.array(studyRow),note:v.optional(v.string(),'')}),examples:v.array(v.object({date:v.string(),title:v.string(),text:v.string(),post_id:v.string(),label:v.string(),target:v.string(),reason:v.string()}))});
type Payload = v.InferOutput<typeof payload>;
const el = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
const pct = (n:number|null) => n === null ? '—' : `${(100*n).toFixed(1)}%`;
const num = (n:number|null) => n === null ? '—' : n.toFixed(1);
function tableRow(parent:HTMLElement, values:string[]) { const row=document.createElement('tr'); for(const value of values){const cell=document.createElement('td');cell.textContent=value;row.append(cell);} parent.append(row); }
function render(data:Payload) {
 const c=data.coverage, days=data.daily, select=el<HTMLSelectElement>('ps-day');
 el('ps-status').textContent=c.traversal_complete ? '列表遍歷已完成；仍須檢查文章擷取與分類覆蓋。' : '歷史回補尚未完成；目前資料不能代表整個股票版。';
 for (const [label,value] of [['已盤點列表頁',c.pages],['已列出文章',c.listed_posts],['已擷取文章',c.posts_by_status.ok??0]] as const) {const p=document.createElement('p'),strong=document.createElement('strong');p.textContent=label;strong.textContent=value.toLocaleString('zh-TW');p.append(strong);el('ps-coverage').append(p);}
 for(const d of days){const o=document.createElement('option');o.value=d.date;o.textContent=d.date;select.append(o);}
 select.value=days.at(-1)?.date??'';
 function redraw(){
  const scheme=el<HTMLSelectElement>('ps-scheme').value==='equal'?'equal':'weighted', row=days.find(d=>d.date===select.value), s=row?.[scheme];
  el('ps-reading').textContent=s ? `${row!.date}：樂觀 ${pct(s.bullish)}、悲觀 ${pct(s.bearish)}、中性 ${pct(s.neutral)}；多空淨值 ${num(s.net)}；分歧 ${pct(s.disagreement)}。${row!.classification_complete?'':'分類尚未完成，僅供檢查。'}` : '尚無可計分資料。完成擷取、人工複核與模型評估後才建立歷史結論。';
  const body=el('ps-categories');body.replaceChildren();
  const eligible=row?.categories.filter(g=>g.weight>0)??[];
  for(const g of row?.categories??[]) tableRow(body,[g.category,String(scheme==='equal'&&g.weight?1:g.weight),String(g.articles),pct(g.bullish),pct(g.bearish),pct(g.neutral),num(scheme==='equal'&&g.weight?100*(g.bullish-g.bearish)/eligible.length:g.contribution)]);
  el('ps-quality').textContent=row ? `分類單位 ${row.units}；帳號 ${row.accounts}；文章 ${row.articles}；已標記但不計分 ${pct(row.unknown_rate)}；尚未分類 ${pct(row.missing_rate)}；最高單帳號占單位 ${pct(row.top_account_share)}。時間無法判定的推文：${Object.entries(c.pushes_by_time_status).filter(([k])=>k!=='ok').map(([k,n])=>`${k} ${n}`).join('、')||'0'}。` : '沒有有效日期；不以零值填補。';
  const svg=document.getElementById('ps-chart')!;svg.replaceChildren();
  const zero=document.createElementNS('http://www.w3.org/2000/svg','path');zero.setAttribute('d','M 30 110 H 870');zero.setAttribute('stroke','currentColor');zero.setAttribute('opacity','.25');svg.append(zero);
  let segment:string[]=[];
  const flush=()=>{if(!segment.length)return;const line=document.createElementNS('http://www.w3.org/2000/svg','polyline');line.setAttribute('points',segment.join(' '));svg.append(line);segment=[];};
  days.forEach((d,i)=>{const value=d[scheme];if(!value){flush();return;}segment.push(`${30+i/Math.max(1,days.length-1)*840},${110-value.net*.9}`);});flush();
  const caption=document.createElementNS('http://www.w3.org/2000/svg','text');caption.setAttribute('x','30');caption.setAttribute('y','215');caption.setAttribute('fill','currentColor');caption.textContent=days.length?`${days[0].date} — ${days.at(-1)!.date}（上+100／中0／下−100）`:'尚無歷史資料';svg.append(caption);
 }
 select.addEventListener('change',redraw);el('ps-scheme').addEventListener('change',redraw);redraw();
 const full=c.traversal_complete&&Object.keys(c.posts_by_status).every(k=>k==='ok'||k==='deleted')&&days.length>0&&days.every(d=>d.classification_complete);
 const results=data.research.rows.filter(r=>r.n>0);
 if(full&&results.length){el('ps-research-note').textContent=`時間切分日 ${data.research.split_date}。${data.research.note}`;for(const r of results)tableRow(el('ps-research'),[`${r.scheme==='weighted'?'固定權重':'等權'}／${r.index}`,`${r.split==='holdout'?'保留驗證':'探索'}／${r.side==='bullish'?'樂觀':'悲觀'}`,String(r.horizon),String(r.n),pct(r.mean_return),r.uncertainty?.ci95?.map(pct).join('～')??'區塊不足']);}
 for(const example of data.examples){const p=document.createElement('p'),a=document.createElement('a');a.href=`https://www.ptt.cc/bbs/Stock/${encodeURIComponent(example.post_id)}.html`;a.textContent=example.title;p.append(a,document.createTextNode(`：${example.text} → ${example.label}／${example.target}（${example.reason}）`));el('ps-examples').append(p);}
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
