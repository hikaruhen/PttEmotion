#!/bin/bash
# 平日收盤後（台灣 13:50–19:00），印出更新範圍和還沒有今天資料的檔案；沒缺或不在時段內就什麼都不印。
# 部署前用這支替 GitHub 排程補抓：13:50 起只補加權、櫃買；15:35 起也檢查其他盤後來源。
# 違約公告是成交日後第 2 個營業日才公布、融資晚上才公布，不在檢查範圍。測試用：NOW_U（1–7）、NOW_HM（例如 1540）、TODAY（YYYY-MM-DD）。
export TZ=Asia/Taipei
D="${1:-data}"
U="${NOW_U:-$(date +%u)}"; HM="${NOW_HM:-$(date +%H%M)}"; T="${TODAY:-$(date +%F)}"
time_hm=$((10#$HM))
[ "$U" -le 5 ] && [ "$time_hm" -ge 1350 ] && [ "$time_hm" -lt 1900 ] || exit 0

mode=indices
sources=(taiex tpex)
if [ "$time_hm" -ge 1535 ]; then
  mode=all
  sources+=(taifex_pc foreign_inst turnover futures_foreign)
fi
missing=()
for source in "${sources[@]}"; do
  if [ "$(tail -n 1 "$D/$source.csv" 2>/dev/null | cut -d, -f1)" != "$T" ]; then
    missing+=("$source")
  fi
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "$mode ${missing[*]}"
fi
