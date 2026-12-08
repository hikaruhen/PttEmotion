import type { Family, LampSignal } from './data.ts';

// 燈號的短名：首頁燈號列、手機燈號明細、圖表、圖下燈號列與分享圖卡都用這一個；完整名稱在提示框與桌機的燈號明細。
// 「|」標出窄欄時的斷行位置，顯示時拿掉（plainLabel）
export const FAM: Record<Family, readonly (readonly [LampSignal, string])[]> = {
  bottom: [['vix_high', 'VIX 高'], ['pc_high', 'P/C 高'], ['foreign', '外資大賣'], ['margin', '融資大減'], ['default', '違約爆量'], ['loss', '畢業文'], ['creative', '創作文']],
  top: [['vix_low', 'VIX 低'], ['pc_low', 'P/C 低'], ['fut_long', '外資多單'], ['foreign_buy', '外資大買'], ['margin_up', '融資大增'], ['turnover', '量能爆量'], ['hot_ptt', '過熱文'], ['stretch', '乖離過大']],
  warn: [['fut_short', '空單大增'], ['fut_ratio_short', '佔比升高'], ['fut_chg_short', '5日|增空單']],
};
export const plainLabel = (label: string) => label.replace('|', '');

export const temperatureLevels = [[0, '平常', '<80'], [80, '留意', '80–85'], [85, '偏恐慌', '85–90'], [90, '恐慌', '90–95'], [95, '極度恐慌', '≥95']] as const;

// 雙重確認：固定用語。網頁、圖卡與連結預覽都用這個名稱，括號裡的白話說明它看哪三項
export const dualName = '雙重確認';
export const dualDetail = 'PTT 畢業文、創作文與大盤跌幅';
// 雙重確認的門檻（同 scripts/build_dashboard_data.py 的 DUAL_LOSS、DUAL_DD）：2026/12/3 起畢業文 5 日 2 篇、加權距 60 日高點跌 10%，
// 之前是 3 篇、5%。首頁「查看達標條件」、方法頁、README 也寫了這兩個數字，改門檻要一起改。
// 2026/12/4 起畢業文燈號也用同一個篇數（build_dashboard_data.py 的 LOSS_N；之前燈號是 3 篇），燈號說明與 PTT 趨勢頁的虛線都讀 dualLoss
export const dualLoss = 2;
export const dualDrop = 10;
// 寫明是哪一天：非交易時段（例如週一早上）看到的是上一個交易日，「本交易日」容易被讀成今天
export const shortDay = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z');
  return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '（' + '日一二三四五六'[d.getUTCDay()] + '）';
};
export const dualStatus = (value: 0 | 1, asof: string) => shortDay(asof) + (value === 1 ? ' 同時達標' : ' 未同時達標');
