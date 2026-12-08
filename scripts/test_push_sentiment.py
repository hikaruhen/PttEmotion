"""可重現的推文研究邊界測試；不連線、不使用真實帳號或模型。"""
import argparse
import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import push_sentiment as s


def unit(id, cat='新聞', post='p', uid='u', day='2026-01-02'):
    return {'id': id, 'input_hash': id, 'category': cat, 'post_id': post, 'uid': uid, 'date': day}


def label(id, value):
    return {'id': id, 'input_hash': id, 'label': value, 'target': 'market', 'reason': 'fixture'}


class SentimentTests(unittest.TestCase):
    def test_push_with_link_and_arrow(self):
        raw = '<div class="push"><span class="hl push-tag">→ </span><span class="push-userid">id</span><span class="push-content">: 明天漲 <a href="https://example.org">連結</a> &amp; 資料</span><span class="push-ipdatetime"> 01/02 10:00</span></div>'
        self.assertEqual(s.parse_pushes(raw), [('→','id',': 明天漲 連結 & 資料','01/02 10:00')])

    def test_category(self):
        self.assertEqual(s.category('Re: [閒聊] 2026/12/07 盤中閒聊'), ('盤中閒聊', True))
        self.assertEqual(s.category('[閒聊] 盤後閒聊'), ('盤後閒聊', False))
        self.assertEqual(s.category('[閒聊] 今天吃什麼'), ('其他市場閒聊', False))
        self.assertEqual(s.category('Re: [新聞] 新聞標題'), ('新聞', True))

    def test_clock_and_holiday(self):
        days = ['2026-01-02', '2026-01-05', '2026-01-06']
        cuts = s.cuts_for(days)
        ts = lambda text: dt.datetime.fromisoformat(text).replace(tzinfo=s.TZ).timestamp()
        self.assertEqual(s.bucket(ts('2026-01-05T08:59'), days, cuts)[0], '2026-01-02')
        self.assertEqual(s.bucket(ts('2026-01-05T09:00'), days, cuts)[0], '2026-01-05')
        self.assertEqual(s.bucket(ts('2026-01-04T12:00'), days, cuts)[0], '2026-01-02')
        self.assertIsNone(s.bucket(ts('2026-01-06T12:00'), days, cuts))
        start, end = ts('2025-12-31T23:59'), ts('2026-01-02T12:00')
        self.assertEqual(s.resolve_time('01/01 00:01', start, end), (int(ts('2026-01-01T00:01')), 'ok'))
        self.assertEqual(s.resolve_time('01/01 00:01', start, ts('2027-01-02T12:00'))[1], 'ambiguous')
        self.assertEqual(s.resolve_time('', start, end)[1], 'missing')
        self.assertEqual(s.resolve_time('02/30 00:01', start, end)[1], 'invalid')

    def test_weighting_and_burst(self):
        rows = [unit('chat', '盤中閒聊', 'chat')] + [unit(str(i), post='news', uid=str(i)) for i in range(100)]
        labels = [label('chat', 'bullish')] + [label(str(i), 'bearish') for i in range(100)]
        row = s.aggregate(rows, labels)[0]
        self.assertAlmostEqual(row['weighted']['net'], 50)
        self.assertAlmostEqual(row['equal']['net'], 0)
        self.assertAlmostEqual(sum(c['contribution'] for c in row['categories']), 50)
        self.assertAlmostEqual(s.aggregate([unit('only')], [label('only', 'bullish')])[0]['weighted']['net'], 100)

    def test_no_data_neutral_mixed_and_unclassified(self):
        self.assertIsNone(s.aggregate([unit('x')], [label('x', 'unknown')])[0]['weighted'])
        row = s.aggregate([unit('x')], [label('x', 'neutral')])[0]
        self.assertEqual(row['weighted']['net'], 0)
        self.assertEqual(row['weighted']['disagreement'], 0)
        row = s.aggregate([unit('a'), unit('b', uid='v')], [label('a', 'bullish'), label('b', 'bearish')])[0]
        self.assertEqual(row['weighted']['disagreement'], 1)
        self.assertEqual(s.aggregate([unit('x')], [])[0]['missing_rate'], 1)
        self.assertIsNone(s.aggregate([unit('x', '創作')], [label('x', 'bullish')])[0]['weighted'])

    def test_database_idempotence_and_units(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = s.connect(Path(tmp) / 'db.sqlite')
            days = s.calendar()
            date = days[-3]
            stamp = int(dt.datetime.fromisoformat(date).replace(hour=10, tzinfo=s.TZ).timestamp())
            for _ in range(2):
                with db:
                    db.execute('INSERT OR IGNORE INTO posts(id,ts,title,category,reply,status,body) VALUES (?,?,?,?,?,?,?)', ('p', stamp-60, '[新聞] 測試', '新聞', 0, 'ok', '測試內文'))
                    for seq, tag in enumerate(('噓', '→')):
                        db.execute('INSERT OR REPLACE INTO pushes VALUES (?,?,?,?,?,?,?,?)', ('p', seq, 'same', tag, '明天漲', '', stamp+seq*60, 'ok'))
            out = Path(tmp) / 'units.jsonl'
            s.units(db, argparse.Namespace(start='2019-03-01', end='2026-12-07', out=out))
            result = s.read_jsonl(out)
            self.assertEqual(len(result), 1)
            self.assertEqual(len(result[0]['pushes']), 2)
            self.assertEqual(result[0]['date'], date)
            db.close()

    def test_future_context_exclusion_and_old_post_comment(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = s.connect(Path(tmp) / 'db.sqlite')
            days = s.calendar()
            d1, d2 = days[-4:-2]
            t1, t2 = [int(dt.datetime.fromisoformat(d).replace(hour=10, tzinfo=s.TZ).timestamp()) for d in (d1, d2)]
            with db:
                db.execute('INSERT INTO posts(id,ts,title,category,reply,body,status) VALUES (?,?,?,?,?,?,?)', ('p', t1-60, '[心得] 測試', '心得', 0, '內文','ok'))
                for seq, ts in enumerate((t1,t2)):
                    db.execute('INSERT INTO pushes VALUES (?,?,?,?,?,?,?,?)', ('p',seq,'u','推',str(seq),'',ts,'ok'))
            out=Path(tmp)/'units.jsonl'
            s.units(db,argparse.Namespace(start='2019-03-01',end='2026-12-07',out=out))
            rows=s.read_jsonl(out)
            self.assertEqual([r['date'] for r in rows],[d1,d2])
            self.assertEqual(len(rows[0]['context']),1)
            db.close()

    def test_constant_series_has_no_extremes(self):
        days=s.calendar()[:400]
        daily=[{'date':d,'weighted':{'net':0},'equal':{'net':0},'classification_complete':True} for d in days]
        study=s.study(daily, {'TAIEX':dict.fromkeys(days,100)},days)
        self.assertTrue(all(r['n']==0 for r in study['rows']))

    def test_warmup_and_continuous_extreme_dedup(self):
        days=s.calendar()[:400]
        values=list(range(250))+[1000]*150
        daily=[{'date':d,'weighted':{'net':n},'equal':{'net':n},'classification_complete':True} for d,n in zip(days,values)]
        result=s.study(daily,{'TAIEX':{d:100+i for i,d in enumerate(days)}},days)
        one=[r for r in result['rows'] if r['scheme']=='weighted' and r['side']=='bullish' and r['horizon']==1]
        self.assertEqual(sum(r['n'] for r in one),1)
        self.assertTrue(all(r['n']==0 for r in one if r['split']=='development'))

    def test_evaluation_thresholds_and_backend_identity(self):
        with tempfile.TemporaryDirectory() as tmp:
            truth=[]
            for i in range(600):
                truth.append({'id':str(i),'input_hash':str(i),'split':'development' if i<400 else 'holdout',
                              'human_label':s.VALID[i%3],'human_target':'market','reviewer':'fixture'})
            predictions=[dict(label(str(i),s.VALID[i%3]),model='fixture',backend='ollama',prompt_version=s.VERSION,seconds=1,tokens=10) for i in range(400,600)]
            a=argparse.Namespace(input=Path(tmp)/'truth.jsonl',predictions=Path(tmp)/'pred.jsonl',out=Path(tmp)/'gate.json')
            s.write_jsonl(a.input,truth);s.write_jsonl(a.predictions,predictions)
            s.evaluate(a)
            report=json.loads(a.out.read_text(encoding='utf-8'))
            self.assertTrue(report['passed'])
            self.assertEqual(report['macro_f1'],1)
            self.assertEqual(report['backend'],'ollama')
            for p in predictions:
                if p['label']=='bullish':p['label']='bearish'
            s.write_jsonl(a.predictions,predictions);s.evaluate(a)
            self.assertFalse(json.loads(a.out.read_text(encoding='utf-8'))['passed'])

    def test_gate_rejects_unreviewed_samples(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'samples.jsonl'
            s.write_jsonl(path,[{'id':str(i),'split':'development' if i<400 else 'holdout'} for i in range(600)])
            with self.assertRaisesRegex(ValueError,'人工'):
                s.evaluate(argparse.Namespace(input=path,predictions='not-read',out='not-written'))


if __name__ == '__main__':
    unittest.main()
