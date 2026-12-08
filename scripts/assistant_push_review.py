"""首批助理逐筆標記工作台；不呼叫模型、不以關鍵字產生標籤。"""
import argparse
import collections
import datetime as dt
import hashlib
import json
import sqlite3
import random
import sys
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parent))
import push_sentiment as s

BASE=s.ROOT/'research/push-sentiment/first-batch'
LABELS={'B':'bullish','D':'bearish','N':'neutral','M':'mixed','U':'unknown','X':'unrelated'}
TARGETS={'m':'market','s':'stock','i':'sector','o':'other'}
MARKETS={'t':'taiwan','f':'overseas','c':'cross_market','u':'unspecified'}
REASONS={'B':'表達後續走強、看多或買進傾向','D':'表達後續走弱、看空或賣出傾向',
 'N':'相關評論、資訊或已發生行情，未明確表達後續多空','M':'多空或不同標的方向並存，無單一立場',
 'U':'省略、反串或語意不明，無法可靠判斷多空','X':'閒聊、玩笑或對人評價，未表達市場立場'}

def frozen(): return s.read_jsonl(BASE/'frozen.jsonl')

def batches(rows):
    articles=collections.defaultdict(list)
    for i,r in enumerate(rows): articles[r['post_id']].append((i,r))
    result=[]
    for pid,rs in sorted(articles.items()):
        rs.sort(key=lambda x:min(p['seq'] for p in x[1]['pushes']))
        for offset in range(0,len(rs),75):result.append(rs[offset:offset+75])
    return result

def freeze():
    BASE.mkdir(parents=True,exist_ok=True)
    if (BASE/'manifest.json').exists():raise ValueError('已凍結，不可覆蓋')
    source=s.ROOT/'research/push-sentiment/units.jsonl'
    rows=s.read_jsonl(source)
    if len(rows)!=3035 or len({r['id'] for r in rows})!=3035 or len({r['post_id'] for r in rows})!=30:raise ValueError('資料範圍不符')
    (BASE/'frozen.jsonl').write_bytes(source.read_bytes())
    s.write_json(BASE/'manifest.json',{'source_sha256':s.file_hash(source),'units':3035,'articles':30,'date':'2026-12-04',
      'annotation_version':'assistant-direction-v1','batches':len(batches(rows)), 'independent_validation':False})
    print(json.dumps(json.loads((BASE/'manifest.json').read_text(encoding='utf-8')),ensure_ascii=False))

def export(number):
    batch=batches(frozen())[number-1]
    r=batch[0][1]
    print(f'BATCH {number} N={len(batch)} ARTICLE={r["post_id"]} CATEGORY={r["category"]} TITLE={r["title"]}')
    with sqlite3.connect(s.ROOT/'research/push-sentiment/archive.sqlite') as db:
        body=db.execute('SELECT body FROM posts WHERE id=?',(r['post_id'],)).fetchone()[0] or ''
    if hashlib.sha256(body.encode()).hexdigest()!=r['body_hash']:raise ValueError('文章版本不符')
    previous=batches(frozen())[:number-1]
    print('BODY:', '(同前批已讀文章)' if previous and previous[-1][0][1]['post_id']==r['post_id'] else body[:6000])
    print('UNITS (同帳號同日留言合併；依首次留言順序):')
    for i,r in batch:print(f'{i}|{r["text"].replace(chr(10)," / ")}')

def save(number,codes):
    rows=frozen(); batch=batches(rows)[number-1]
    expanded=[]
    for token in codes.split():
        if '*' in token:
            token,count=token.rsplit('*',1);expanded.extend([token]*int(count))
        else:expanded.append(token)
    if len(expanded)!=len(batch):raise ValueError(f'需要{len(batch)}筆，收到{len(expanded)}筆')
    out=BASE/f'batch-{number:03d}.jsonl'
    if out.exists():raise ValueError('該批已保存；修正使用review命令')
    labels=[]
    for (i,r),code in zip(batch,expanded):
        code,sep,reason=code.partition(':')
        if len(code)!=3:raise ValueError(code)
        lab={'id':r['id'],'input_hash':r['input_hash'],'label':LABELS[code[0]],'target':TARGETS[code[1]],'market':MARKETS[code[2]],
             'reason':reason if sep else REASONS[code[0]],'backend':'assistant_session','model':'current-assistant-not-version-exposed',
             'prompt_version':'assistant-direction-v1','annotation_version':'assistant-direction-v1','classified_at':dt.datetime.now(s.TZ).isoformat(),
             'batch':number,'source_index':i,'independent_validation':False}
        labels.append(lab)
    s.write_jsonl(out,labels);print(f'SAVED batch {number}: {len(labels)}')

def combined():
    return sorted([r for p in sorted(BASE.glob('batch-*.jsonl')) for r in s.iter_jsonl(p)],key=lambda r:r['source_index'])

def status():
    rows=combined()
    print(json.dumps({'labelled':len(rows),'total':3035,'batches':len(list(BASE.glob('batch-*.jsonl'))),
       'labels':dict(collections.Counter(r['label'] for r in rows)), 'next_batches':[i for i in range(1,len(batches(frozen()))+1) if not (BASE/f'batch-{i:03d}.jsonl').exists()][:12]},ensure_ascii=False))

def context(indices):
    rows=frozen()
    for i in indices:
        r=rows[i];print(f'INDEX {i} {r["title"]}\nTEXT {r["text"]}\nCONTEXT')
        for c in r['context']:print(c['text'])

def review(index,code,reason):
    # 每次複查皆留before/after，即使標籤未改也記錄自我查核。
    allrows=combined();old=next(r for r in allrows if r['source_index']==index)
    new=dict(old,label=LABELS[code[0]],target=TARGETS[code[1]],market=MARKETS[code[2]],reason=reason,
             self_reviewed=True)
    path=BASE/f'batch-{old["batch"]:03d}.jsonl'
    s.write_jsonl(path,[new if r['id']==old['id'] else r for r in s.iter_jsonl(path)])
    with open(BASE/'self-review.jsonl','a',encoding='utf-8') as f:
        f.write(json.dumps({'id':old['id'],'source_index':index,'before':old,'after':new,'kind':'same_assistant_self_review',
                            'reviewed_at':dt.datetime.now(s.TZ).isoformat()},ensure_ascii=False)+'\n')

def finish():
    rows=combined()
    if len(rows)!=3035 or len({r['id'] for r in rows})!=3035:raise ValueError('分類未完成')
    s.write_jsonl(BASE/'assistant-labels.jsonl',rows)
    status()

def prepare_review():
    path=BASE/'review-queue.json'
    if path.exists():raise ValueError('查核樣本已凍結')
    rows=combined();uncertain=[r['source_index'] for r in rows if r['label'] in ('unknown','mixed')]
    source=frozen();groups=collections.defaultdict(list)
    for r in rows:
        if r['label'] not in ('unknown','mixed'):groups[(source[r['source_index']]['category'],r['label'])].append(r['source_index'])
    rng=random.Random(42)
    for group in groups.values():rng.shuffle(group)
    sample=[]
    while len(sample)<120 and any(groups.values()):
        for key in sorted(groups):
            if groups[key] and len(sample)<120:sample.append(groups[key].pop())
    queue=sorted(set(uncertain+sample))
    s.write_json(path,{'uncertain':uncertain,'sample':sample,'queue':queue,'kind':'same_assistant_self_review'})
    print({'uncertain':len(uncertain),'sample':len(sample),'total':len(queue)})

def review_queue(offset,limit):
    queue=json.loads((BASE/'review-queue.json').read_text(encoding='utf-8'))['queue'][offset:offset+limit]
    labs={r['source_index']:r for r in combined()};rows=frozen()
    for i in queue:
        r=rows[i];lab=labs[i]
        code=next(k for k,v in LABELS.items() if v==lab['label'])+next(k for k,v in TARGETS.items() if v==lab['target'])+next(k for k,v in MARKETS.items() if v==lab['market'])
        print(f'{i} [{code}] {r["title"]}\nTEXT:{r["text"]}')
        print('CTX:'+ ' | '.join(c['text'] for c in r['context']))

def save_review(offset,codes):
    queue=json.loads((BASE/'review-queue.json').read_text(encoding='utf-8'))['queue']
    tokens=codes.split()
    if offset+len(tokens)>len(queue):raise ValueError('超出查核範圍')
    for i,code in zip(queue[offset:offset+len(tokens)],tokens):
        code,sep,reason=code.partition(':')
        review(i,code,reason if sep else '同一助理依留言及鄰近上下文複查：'+REASONS[code[0]])
    print(f'REVIEWED {offset}..{offset+len(tokens)-1}')

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='cmd',required=True)
    sub.add_parser('freeze');sub.add_parser('status');sub.add_parser('finish')
    sub.add_parser('prepare-review')
    a=sub.add_parser('review-queue');a.add_argument('offset',type=int);a.add_argument('--limit',type=int,default=25)
    a=sub.add_parser('save-review');a.add_argument('offset',type=int);a.add_argument('codes')
    a=sub.add_parser('export');a.add_argument('number',type=int)
    a=sub.add_parser('save');a.add_argument('number',type=int);a.add_argument('codes')
    a=sub.add_parser('context');a.add_argument('indices',nargs='+',type=int)
    a=sub.add_parser('review');a.add_argument('index',type=int);a.add_argument('code');a.add_argument('reason')
    args=p.parse_args()
    if args.cmd in ('freeze','status','finish'):globals()[args.cmd]()
    elif args.cmd=='prepare-review':prepare_review()
    elif args.cmd=='review-queue':review_queue(args.offset,args.limit)
    elif args.cmd=='save-review':save_review(args.offset,args.codes)
    elif args.cmd=='export':export(args.number)
    elif args.cmd=='save':save(args.number,args.codes)
    elif args.cmd=='context':context(args.indices)
    else:review(args.index,args.code,args.reason)
