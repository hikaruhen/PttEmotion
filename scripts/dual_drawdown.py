"""雙重確認的大盤條件：PTT 兩項都達標的日子，加權距 60 日高點跌了多少；大盤門檻從 5% 到 15% 各抓到哪幾次
網站 2026/12/3 起用畢業文 5 日 ≥2 篇、創作文熱度 ≥90、加權距 60 日高點跌 ≥10%（之前是 ≥3 篇、跌 ≥5%）
事件跟儀表板一樣：每次熄燈後再亮都算一次；隔天收盤進場，持有 20 個交易日
欄位：次數、後 20 日報酬、超額（同年度、前 5 日漲跌最接近的 10 天）、贏過配對、低點在 ±5 天內，
     最後一欄是跌深配對（2015 年以來距 60 日高點跌幅最接近的 10 天，排除前後 20 個交易日與亮燈日；同 build_dashboard_data.py）
用法: python3 -I dual_drawdown.py data"""
import sys, os, statistics as st
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import window_sensitivity as w
LOSS, DD = 2, 0.10      # 網站現行的畢業文篇數與大盤跌幅門檻（build_dashboard_data.py 的 DUAL_LOSS、DUAL_DD）
L5, C5 = w.roll(w.loss_d, 5), w.roll(w.crea_d, 5)
ch = w.heat(C5, w.CREATIVE_SINCE)
def drawdown(ix):
    c = w.PX[ix][1]; out = []
    for i in range(w.N):
        win = [x for x in c[max(0, i - 60):i + 1] if x]
        out.append(c[i] / max(win) - 1 if c[i] and win else None)
    return out
D = {ix: drawdown(ix) for ix in w.PX}
ptt = lambda k: (lambda i: L5[i] >= k and ch[i] is not None and ch[i] >= 0.90)
dual = lambda k, t: (lambda i: ptt(k)(i) and D["加權"][i] <= -t)
def f20(ix, i):
    c = w.PX[ix][1]
    return c[i + 21] / c[i + 1] - 1 if i + 21 < w.N and c[i + 1] and c[i + 21] else None
def deep(ev, lit, ix):
    pool = [j for j in range(w.POOL_START, w.N) if D[ix][j] is not None and f20(ix, j) is not None and not lit(j)]
    x = []
    for i in ev:
        if f20(ix, i) is None or D[ix][i] is None: continue
        near = sorted((j for j in pool if abs(j - i) > 20), key=lambda j: (abs(D[ix][j] - D[ix][i]), abs(j - i)))[:10]
        x.append(f20(ix, i) - st.mean(f20(ix, j) for j in near))
    return f"{st.mean(x)*100:+.2f}%" if x else "—"
pct = lambda v: f"{v*100:+.1f}%" if v is not None else "—"
for k in (LOSS, 3):
    days = [i for i in range(w.start, w.N) if ptt(k)(i)]
    print(f"== 畢業文 ≥{k} 篇、創作文熱度 ≥90 的日子共 {len(days)} 天（不看大盤）；每次亮燈當天距 60 日高點")
    for i in w.events(ptt(k), every=True):
        print(f"  {w.days[i]}  畢業文 {L5[i]} 篇  加權 {pct(D['加權'][i])}  櫃買 {pct(D['櫃買'][i])}  加權後 20 日 {pct(f20('加權', i))}")
    print(f"  加權距高點最少也跌了 {-max(D['加權'][i] for i in days)*100:.1f}%")
    for t in (0.05, 0.08, DD):
        cut = [w.days[i] for i in days if D["加權"][i] > -t]
        print(f"  大盤門檻 {t*100:.0f}% 擋掉 {len(cut)} 天{'：' + ' '.join(cut) if cut else ''}")
    print()
print("== 大盤門檻 5%–15%：抓到的事件與後 20 日（加權｜櫃買）")
for k in (LOSS, 3):
    for t in [x / 100 for x in range(5, 16)]:
        cond = dual(k, t); ev = w.events(cond, every=True)
        mark = "（網站）" if (k, t) == (LOSS, DD) else "（舊）" if (k, t) == (3, 0.05) else ""
        print(f"  畢業文≥{k} 跌≥{t*100:>2.0f}%{mark}：{' '.join(w.days[i][2:] for i in ev)}")
        print(f"    加權 {w.stats(ev, '加權', min_n=1) or '—'}  跌深 {deep(ev, cond, '加權')}"
              f"｜櫃買 {w.stats(ev, '櫃買', min_n=1) or '—'}  跌深 {deep(ev, cond, '櫃買')}")
    print()
