"""「畢業文＋創作文同時亮燈」穩不穩：(1) 前後兩段分開看 (2) 相鄰門檻的格子
條件跟儀表板的雙重確認一樣：畢業文 5 日篇數、創作文 5 日熱度（〔創作〕出現後滿 250 個交易日才算），加上加權距 60 日高點跌 ≥10%
（2026/12/3 起網站用畢業文 ≥2 篇、跌 ≥10%；之前是 ≥3 篇、跌 ≥5%）
事件跟儀表板一樣：每次熄燈後再亮都算一次
欄位：次數、後 20 日報酬、超額（同年度、前 5 日漲跌最接近的 10 天）、贏過配對、低點在 ±5 天內
用法: python3 -I dual_robustness.py data"""
import sys, os, statistics as st
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import window_sensitivity as w
LOSS, DD = 2, -0.10      # 網站現行的畢業文篇數與大盤跌幅門檻（build_dashboard_data.py 的 DUAL_LOSS、DUAL_DD）
L5, C5 = w.roll(w.loss_d, 5), w.roll(w.crea_d, 5)
ch = w.heat(C5, w.CREATIVE_SINCE)
def dd(i):
    c = w.PX["加權"][1]; return c[i] / max(c[max(0, i - 60):i + 1]) - 1
cond = lambda k, hc: (lambda i: L5[i] >= k and ch[i] is not None and ch[i] >= hc and dd(i) <= DD)
show = lambda ev, ix: w.stats(ev, ix, min_n=1) or "沒有可算 20 日報酬的事件"
print(f"創作文熱度從 {w.days[w.CREATIVE_SINCE + 250]} 起才有（〔創作〕第一篇 {w.days[w.CREATIVE_SINCE]}）\n")
print(f"== 前後兩段（畢業文 ≥{LOSS}、創作文熱度 ≥90、加權距高點 ≤{DD * 100:.0f}%）")
ev = w.events(cond(LOSS, 0.90), every=True)
for name, lo, hi in [("2019–2022", "2019", "2022-12-31"), ("2023–2026", "2023", "2026-12-31")]:
    e = [i for i in ev if lo <= w.days[i] <= hi]
    print(f"  {name}：{len(e)} 次 {' '.join(w.days[i] for i in e)}\n    加權 {show(e, '加權')}\n    櫃買 {show(e, '櫃買')}")
print(f"\n== 相鄰門檻（列＝畢業文 5 日篇數，欄＝創作文熱度；加權距高點 ≤{DD * 100:.0f}%；全期、2019–2022、2023–2026）")
for k in [1, 2, 3, 4]:
    for h in [0.80, 0.85, 0.90, 0.95]:
        ev = w.events(cond(k, h), every=True)
        for name, lo, hi in [("全期", "2019", "2026-12-31"), ("2019–2022", "2019", "2022-12-31"), ("2023–2026", "2023", "2026-12-31")]:
            e = [i for i in ev if lo <= w.days[i] <= hi]
            print(f"  畢業文≥{k} 熱度≥{int(h * 100)} {name:<9}｜加權 {show(e, '加權'):<34}｜櫃買 {show(e, '櫃買')}")
r_all = [w.PX['加權'][1][i + 21] / w.PX['加權'][1][i + 1] - 1 for i in range(w.start, w.N - 21)]
print(f"\n對照：任一天隔天收盤買進，後 20 日平均 {st.mean(r_all)*100:+.2f}%")
