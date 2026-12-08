# 維護說明

給維護這個網站的人看：怎麼在本機跑、怎麼部署、負責抓 PTT 的 Mac 怎麼設定，以及重現研究用的指令。網站本身的介紹在 [README](../README.md)。

## 在自己的電腦上跑

需要 Python 3 與 Node.js 22.18 以上。

```bash
npm ci
python3 -I scripts/update_data.py data dashboard/data        # 抓上個月 1 日到今天的新資料，合併後重算（約 2–3 分鐘）
python3 -I scripts/build_site.py dashboard site              # 驗證 JSON、檢查型別並建置網站
python3 -m http.server 8000 --directory site                 # 預覽 http://localhost:8000/（另有 backtest/、posts/、method/ 三頁）
```

- 只更新 PTT：`python3 -I scripts/update_data.py data dashboard/data --only ptt`
- 只更新加權、櫃買收盤指數：`python3 -I scripts/update_data.py data dashboard/data --only taiex,tpex`
- 某個來源失敗會保留舊資料、繼續其他來源，最後列出成功／部分成功／失敗；新抓的資料比已存的少了日期（來源暫時回「沒有資料」或只給一部分），就報錯並保留舊檔，不讓已存的日子消失。
- 下一個交易日 09:00 之後的 PTT 文章，那天還沒有收盤資料，先列在文章表並標「尚未收盤，暫不計分」。
- 找不到網址時的 `404.html` 會把連結指到 `SITE_URL` 的路徑；本機要預覽它，用 `SITE_URL=http://localhost:8000/ python3 -I scripts/build_site.py dashboard site` 建置，再開 http://localhost:8000/404.html。
- 開發時可單獨跑 `npm run typecheck`。claude.ai 私人版用 `npm run build:fragment` 產生 `dashboard/.build/fragment.html`：各頁的內容依序排在同一頁，頁首導覽改成頁內連結。

## 自己架一份（GitHub Pages）

不需要任何帳號密碼或 API 金鑰。

1. 在 GitHub 建立一個**公開** repo（不要勾選自動建立 README）。
2. 在這個資料夾執行（網址換成自己的 repo）：
   ```bash
   git init -b main && git add -A && git commit -m "初始版本"
   git remote add origin https://github.com/你的帳號/你的repo.git && git push -u origin main
   ```
3. repo 的 Settings → Pages → Build and deployment → Source 選 **GitHub Actions**。
4. Actions 分頁 →「更新鄉民指標」→ Run workflow（範圍選 all）先手動跑一次。執行頁面下方有各來源的結果表；ptt 那列在雲端會失敗，屬預期。
5. 網址是 `https://你的帳號.github.io/你的repo/`。

注意：

- 公開 repo 裡的程式與資料（PTT 標題與連結、整理後的市場數據）任何人都看得到；FinMind 原始檔不會上傳（見 `.gitignore`）。
- GitHub 忙碌時排程會延遲，偶爾會被跳過；公開 repo 連續 60 天沒有活動，排程會被自動停用，到 Actions 分頁重新啟用即可。
- 平日 13:50 先抓加權、櫃買收盤指數，15:40 完整更新。若排程延遲，平日 PTT 推送在 13:50 到 15:35 前會檢查並補抓缺少的收盤指數，15:35 到 19:00 前則會檢查並補抓其他盤後資料。
- 「存回資料」步驟若出現權限錯誤：Settings → Actions → General → Workflow permissions 改成 Read and write。

### 讓 Google 收錄（Search Console）

網站在 `你的帳號.github.io` 的子資料夾，主機根目錄不歸這個 repo 管，放不了 `robots.txt`，所以 `sitemap.xml` 要自己到 Search Console 提交。每頁都有 canonical，首頁有結構化資料（WebSite、Dataset），這些建置時會自動產生。

1. 到 [Google Search Console](https://search.google.com/search-console) 新增資源，選「網址前置字元」，填網站網址（結尾要有 `/`）。
2. 驗證方式選「HTML 標記」，複製標記裡 `content="…"` 的值。
3. repo 的 Settings → Secrets and variables → Actions → Variables，新增 `GOOGLE_SITE_VERIFICATION`，值貼上剛才那串。
4. 等下一次網站更新部署（或到 Actions 分頁 →「更新鄉民指標」→ Run workflow，範圍選 all），部署完回 Search Console 按驗證。
5. 驗證後到「Sitemap」提交 `sitemap.xml`。

驗證標記不是密碼，放在 Variables 就好。之後移除這個變數，首頁就不會再有驗證標記，Search Console 也會失去驗證。

### 瀏覽統計（Google Analytics 4）

評估 ID 寫在 `scripts/build_site.py` 的 `GA_ID`（評估 ID 本來就會出現在網頁原始碼，不是密碼）。每頁 `<head>` 會在背景載入 GA4，頁尾寫明本站用 Google Analytics、會使用 cookie。

- 只在網址的主機跟 `SITE_URL` 一樣時才送出，所以本機預覽和別人自己架的那份都不會算進來。自己架一份的話，把 `GA_ID` 換成自己的評估 ID，或設成空字串不統計。
- 建置時設環境變數 `GA_MEASUREMENT_ID` 可以蓋過 `GA_ID`，設成空字串就不載入。
- GA4 管理介面建議設定：
  - 資料保留期限改成 14 個月（預設 2 個月，會影響「探索」報表）。
  - 「產品連結」接上 Search Console，就能在 GA4 看到搜尋關鍵字。
  - 回測頁的分段用網址的 `#` 切換。強化型評估的「依瀏覽記錄事件判斷網頁變更」開著時，每次切分段都會算一次瀏覽；只想算真正的瀏覽次數就關掉。

## 負責抓 PTT 的 Mac

那台 Mac 只要在一般網路（家用或公司）上，每小時的 00 分與 30 分抓一次 PTT（約 20 秒、30 MB 記憶體），推上 GitHub 後由 GitHub 重算網站。需要 macOS 內建的 git 與 Python 3（沒有的話先執行 `xcode-select --install`）。推送用只限這個 repo 的 deploy key，不需要帳號密碼。

```bash
curl -fsSL https://raw.githubusercontent.com/TrieKai/ptt-indicator/main/scripts/setup_mac_collector.sh -o /tmp/setup_ptt.sh && bash /tmp/setup_ptt.sh
```

- 第一次執行會印出一行公鑰：到 repo 的 Settings → Deploy keys → Add deploy key 貼上，**勾選 Allow write access**，再執行一次同一行指令。
- 已經裝好的 Mac，重新執行同一行指令就會換成新的排程（例如改成整點與半點）。
- 完成後 repo 在 `~/ptt-indicator`，排程是 launchd（`~/Library/LaunchAgents/com.ptt-indicator.collect.plist`），記錄檔在 `~/ptt-indicator/logs/collect.log`。
- Mac 睡眠時不會執行，醒來後補跑一次。要長時間不中斷，在「系統設定 → 電池／能源」打開「顯示器關閉時防止自動進入睡眠」（插電時）。
- 停止：`launchctl bootout gui/$(id -u)/com.ptt-indicator.collect`

### 畢業文內文判斷（Groq）

判斷規則與歷史標記見 README 的「畢業文怎麼判斷」。這裡是那台 Mac 上的設定：

- cutoff（記在 `data/loss_labels_ref.json`）之後的新文章，每輪抓完列表後交給 Groq 判斷（還沒收齊先用當時的推文暫時判斷，那一天收齊、下一個交易日 09:00 後再重判一次），結果存在 `data/loss_labels.json`，跟 `ptt_latest.json` 一起推上 GitHub。
- 每輪最多 10 篇（`ANALYZE_MAX` 可調），新文章優先；額度用完或判斷失敗都不影響抓文章，下一輪再補。
- `data/loss_overlap.json` 是 60 篇歷史對照樣本，用來量 Groq 跟參考標記的一致率。換模型試跑：`bash scripts/try_model.sh qwen/qwen3.8-27b`（結果存在 `data/model_trials/`，不影響網站分數；額度用完會先停，再執行一次會接著跑）。

設定 Groq 金鑰（用個人帳號在 console.groq.com 建立；只存在本機，不進 repo）：

```bash
mkdir -p ~/.config/ptt-indicator && chmod 700 ~/.config/ptt-indicator && read -rs "K?Groq API key: " && echo && printf 'GROQ_API_KEY=%s\n' "$K" > ~/.config/ptt-indicator/groq.env && chmod 600 ~/.config/ptt-indicator/groq.env && unset K && echo 已存好
```

另一台電腦若也裝過 `setup_mac_analyzer.sh` 的排程，請停掉，避免兩台同時判斷：`launchctl bootout gui/$(id -u)/com.ptt-indicator.analyze`

### 創作文內文判斷（Groq）

判斷規則與歷史標記見 README 的「創作文怎麼判斷」。跟畢業文用同一把 Groq 金鑰，也是 `collect_ptt.sh` 每輪抓完列表後執行：

- 參考標記（`data/creative_labels_ref.json`）裡沒有的〔創作〕原文，交給 Groq 判斷，結果存在 `data/creative_labels.json`，跟 `ptt_latest.json` 一起推上 GitHub。只看作者自己寫的內文、不看推文，所以文章一出現就判斷一次，不用等那一天收齊再重判；AI 還沒判斷到的暫時照標題計入，網站文章列表會標出來。
- 每輪最多 10 篇（`CREATIVE_MAX` 可調），新文章優先；額度用完或判斷失敗都不影響抓文章，下一輪再補。
- `data/creative_overlap.json` 是 80 篇歷史對照樣本（參考標記算與不算的各 40 篇），排在新文章後面判斷，用來量 Groq 跟參考標記的一致率：`python3 -I scripts/analyze_creative_groq.py data --eval`。換模型試跑：`GROQ_MODEL=… python3 -I scripts/analyze_creative_groq.py data --overlap-only --out data/model_trials/creative_….json`。

### 國安基金偵測

`scripts/nsf_watch.py` 每輪接在畢業文判斷後面執行，記下國安基金進場、退場的事件；有新事件時 GitHub Actions（`.github/workflows/nsf-notify.yml`）會開 issue 並指派給 repo 擁有者，GitHub 會寄通知。

- 財政部：每 6 小時讀一次「國家金融安定基金訊息 > 新聞稿」列表（<https://www.mof.gov.tw/multiplehtml/383>，約 80 KB；讀不到就下一輪再試）。列表上沒看過的新聞稿：
  - 標題是固定寫法就直接算：含「啟動安定市場任務」算進場、「停止執行安定市場任務」算退場（2020 年以來 4 次進場、3 次退場一字不差）。
  - 其他標題連同內文交給 Groq，判斷是不是委員會這次新做的進場或退場決定，是就開 issue。跟目前狀態不符的（護盤中又判斷為進場、沒在護盤時判斷為退場）也照樣開，標題註明「目前已在護盤中」或「目前沒有護盤」：可能是護盤期間的後續說明，也可能之前漏抓了一次決議。
  - Groq 不能用時先看標題關鍵字：符合狀態轉換的直接開 issue；判斷不出來或跟狀態不符的，等 Groq 恢復再判斷。
  - issue 標題註明是 AI 或關鍵字判斷的。每一篇的判斷都記在 `data/nsf_watch.json` 的 `mof_judged`。
- PTT：標題含「國安」的 `[新聞]`、`[情報]` 原文（不含 Re:），用同一把 Groq 金鑰讀內文，判斷是否報導「國安基金已決議進場或正在護盤」或「已決議退場」，結果存在 `data/nsf_labels.json`。24 小時內有 2 篇以上判斷為進場（護盤期間則看退場），6 小時後財政部仍沒有對應的新聞稿，也會開 issue，標明未經財政部確認；開之前會先重讀一次財政部列表。每輪最多 6 篇（`NSF_MAX` 可調）；沒有金鑰時只看財政部。
- 偵測本身壞掉也會開 issue：財政部列表超過 12 小時讀不到或解析不出內容（網址或網頁改版、網站擋掉這台電腦）、Groq 拒絕金鑰。修好後自動恢復，不會再開。
- 狀態與事件在 `data/nsf_watch.json`。第一次執行時，財政部列表上已有的新聞稿只記下、不通知；PTT 只看第一次執行之後發的文章。
- 通知只是提醒：以財政部新聞稿確認後，再到 `scripts/build_dashboard_data.py` 的 `NSF` 加一列，網站不會自動加。
- 準確度：`data/nsf_overlap.json` 是 161 篇歷史對照樣本（參考標記是 2026/11/30 用 Claude Haiku 讀同樣內文判斷的，不是標準答案），沒有新文章時每輪判斷 3 篇，約一天判斷完；結果用 `python3 -I scripts/nsf_eval.py data` 看。
- 財政部新聞稿判斷的回測：`python3 -I scripts/nsf_mof_eval.py data`（約 3 分鐘、3～4 萬 token）。樣本在 `data/nsf_mof_sample.json`：財政部列表上的 33 篇新聞稿（2020 年以來 4 次進場、3 次退場，其他都不是決議），加上 11 篇換過標題的（內文不動，測標題不是固定寫法時抓不抓得到）。2026/12/1 的結果：qwen3.8-27b 44 篇全對；gpt-oss-120b 7 次決議都抓到，但把 5 篇說明或澄清判成決議。改了 `MOF_SYSTEM` 或換模型後重跑。

## 重現研究

完整歷史資料（日常更新不需要）。回測 2015/1 起，250 個交易日的門檻要 2014 年起的資料，成交金額爆量與乖離的 120 日窗再早半年，所以市場資料從 2013/1 起：

```bash
python3 -I scripts/fetch_taiex.py 2013-01 2026-11 data/taiex.csv                 # 加權指數（約 7 分鐘）
python3 -I scripts/fetch_tpex.py 2013-01 2019-05 data/tpex_early.csv            # 早期櫃買指數
python3 -I scripts/fetch_tpex.py 2019-06 2026-11 data/tpex.csv                  # 櫃買指數（約 5 分鐘）
python3 -I scripts/fetch_taifex.py pc 2013-01 2026-11 data/taifex_pc.csv        # 選擇權 P/C 比（約 10 分鐘）
python3 -I scripts/fetch_default.py 2019-02 2026-11 data/default_daily.csv data/default_stocks.csv   # 違約交割（證交所 2019/2 起才公告）
python3 -I scripts/fetch_turnover.py 2013-01 2026-11 data/turnover.csv            # 成交金額（證交所 FMTQIK，約 7 分鐘）
python3 -I scripts/backfill_history.py data 2013-01                              # 已有的市場資料往前補到 2013/1（含 FinMind 的融資、三大法人、匯率，約 5 分鐘）
python3 -I scripts/fetch_ptt_search.py 創作 400 data/creative_search.json        # PTT 站內搜尋（約 2 分鐘）
python3 -I scripts/fetch_ptt_search.py 畢業 200 data/graduation_search.json
for q in 斷頭 違約交割 歸零 賠光 追繳 爆倉; do python3 -I scripts/fetch_ptt_search.py "$q" 200 "data/kw_$q.json"; done
for q in 財富自由 歐印 噴 翻倍 創新高 賺爛 上車; do python3 -I scripts/fetch_ptt_search.py "$q" 200 "data/greed_$q.json"; done
python3 -I scripts/fetch_ptt_latest.py 40 data/ptt_latest.json                   # PTT 最新文章（站內搜尋會延遲收錄）
curl -sL https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv -o data/cboe_vix.csv
python3 -I scripts/build_dashboard_data.py data dashboard/data                   # 產生網站資料與逐日文章檔 post_days.json
```

- `backfill_history.py`（2026/12/5 回測延伸到 2015 年時用）：每個檔案從指定月份補到原始檔第一天所在的月份，重疊的那個月逐列核對，有一個檔案不一致就全部不寫；原有的列一個字都不動。`update_data.py` 只換掉新資料涵蓋的日期，補進來的歷史會保留。違約交割與外資臺股期貨抓不到更早的資料（證交所 2019/2 起才公告違約；FinMind 的外資期貨 2018/6/5 以前是空的）。
- PTT 的兩支抓取腳本會併進既有檔案、不覆蓋。PTT 看板篇數滿了會自動刪掉最舊、沒被板主標記的文章（股票版 2019/3 以前的一般文章已經被刪），刪掉的就抓不回來，只剩這裡存的標題。要從頭重抓請先自己刪檔。
- 融資：FinMind `TaiwanStockTotalMarginPurchaseShortSale`；`scripts/fetch_margin.py` 可直接從證交所抓（較慢，每天一次請求）。融資當晚才公布，只用隔天進場。融資大減、融資大增都用金額（`margin_amount`）；張數會被低價股、ETF 短線融資與分割扭曲，`margin_units` 欄位保留但不用。
- 成交金額：證交所「市場成交資訊」FMTQIK（`scripts/fetch_turnover.py`），2026/12 起改抓證交所。之前用 FinMind `TaiwanStockPrice`（data_id=TAIEX）的 `Trading_money`，2017/12、2018/9、2026/2 整月是 0；`update_data.py` 每次更新都會檢查，加權指數有收盤、成交金額卻是 0 或缺漏的日子（檢查到加權最新一天的前一個交易日），會重抓那幾個月補上，補不到就把這一步記成「部分成功」。收盤後到約 18:00，證交所當天的成交金額是不含鉅額交易的暫定值，`fetch_turnover.py` 這時先不寫入當天，定稿後的下一次更新才補上。
- 三大法人：FinMind `TaiwanStockTotalInstitutionalInvestors`。收盤後才公布，只用隔天收盤進場；自營商受權證、ETF 避險影響大，未納入。
- 違約交割：證交所「違約公告專區」<https://www.twse.com.tw/zh/announcement/bfigtu.html>，申報日期 = 成交日後第 2 個營業日，金額單位為元；用成交日的成交金額正規化。
- 外資臺股期貨：期交所下載只提供近 3 年（`fetch_taifex.py fut 2017 2026 data/taifex_fut.csv` 用來核對），完整歷史用 FinMind `TaiwanFuturesInstitutionalInvestors`（data_id=TX）存成 `data/futures_foreign.csv`。
- 臺指 VIX 歷史要到期交所 E-Data Shop 付費申購，網站只提供近 3 個月，所以沒有放進回測。

研究腳本：

- 恐慌溫度單獨評估：先跑 `scripts/ptt_fear_greed.py data data/ptt_fear_greed.csv`，再跑 `scripts/eval_thermometer.py data`。這是最早的原型，仍用 13:30 分界、只看標題的畢業文，數字跟網站不同；網站的溫度與雙重確認以 `build_dashboard_data.py` 為準，下面幾支雙重確認的腳本（`window_sensitivity.py` 共用的定義）跟網站一致：09:00 分界、內文判斷的畢業文與創作文（半形與全形〔創作〕）、創作文熱度 2021/3/29 起，事件規則也跟網站一樣（`window_sensitivity.events()`，2026/12/2 起）：恐慌溫度、雙重確認與它們的變化版傳 `every=True`，每次熄燈後再亮都算；畢業文、創作文等單項要距上一筆滿 10 個交易日。
- 雙重確認：拆解測試 `scripts/loss_vs_creative.py`；前後兩段與相鄰門檻 `scripts/dual_robustness.py`；天數與篇數敏感度 `scripts/window_sensitivity.py`、`scripts/threshold_sensitivity.py`；大盤跌幅條件 `scripts/dual_drawdown.py`。這幾支跟網站一樣隔天收盤進場，跑得出網站上的數字；PTT 的事件從 2019 年起找，跌深配對的候選日跟網站一樣從 2015/1/5 起（`window_sensitivity.POOL_START`）。
- 畢業／虧損文：送內文判斷的候選是 `scripts/loss_rules.py` 的 `candidate()`（只排除空軍、債券、債券 ETF 代號與新聞等分類）；舊的嚴格規則 `classify()` 只用在內文還沒判斷到的新文章暫時計算。判斷規則（2026/12/1 站長訂定：真的賠錢賣出才算、沒賣不算、之前賺過不管、推文當輔助；12/2 補：沒寫方向的照其他條件判斷、玩笑文不算）寫在 `scripts/analyze_loss_groq.py` 的 `SYSTEM`（loss-v5）；推文只用到所屬那一天收齊（下一個交易日 09:00）為止（`ptt_content.bucket_close()`、`pushes_before()`）；Groq 先用當時的推文暫時判斷，過了那個時間再用收齊前的推文重判一次，以重判為準。結果在 `data/loss_labels_ref.json`（2026/11/26 以前，2026/12/1〔心得〕原文全部重判、12/2 複核）與 `data/loss_labels.json`（之後）；檔裡的 Re: 回文（`kind` = `reply`）另外判斷過，但網站不計入。
- 創作文：〔創作〕原文（`scripts/creative_rules.py` 的 `is_creative()`，半形、全形括號都算）全部讀內文判斷，創作作品才算（`counts()`：kind 是 work）。判斷規則（2026/12/7 站長訂定：看多、看空的作品都算，發在股票版就當成跟股市有關，內容沒寫到股市的、照貼別人的作品也算；自製程式、App、網站、廣告、教學、分析評論不算）寫在 `scripts/analyze_creative_groq.py` 的 `SYSTEM`（creative-v2；同一天稍早的 creative-v1 另外要求內容跟股市有關，站長決定拿掉，`market` 欄位只做紀錄），只看作者自己寫的內文（最多 1,200 字），不看推文。歷史的參考標記 `data/creative_labels_ref.json` 是 2026/12/7 由 Claude 看跟 Groq 一樣的內容判讀的（兩組獨立判讀時用 creative-v1，算不算不一致的 13 篇再整合；每篇記著兩組的判斷 `a`、`b`，整合過的標 `adjudicated`）。整合時補的細則也寫進 `SYSTEM`：只有介紹和連結、宣傳自己小說的算廣告；持股或排名的資料變化影片算資料整理；照貼別人的作品算作品。兩組一致但不合這些細則的改判標 `adjusted`。內文是一次性讀的，不存進 repo。哪些算進創作文、還沒判斷到的怎麼辦，見 `creative_rules.select()`；`build_dashboard_data.py` 與研究腳本（`window_sensitivity.py`）都用它。〔創作〕分類第一次出現的日子（`CREATIVE_SINCE`，2020/3/19）看全部〔創作〕原文，不管有沒有算進創作文。
- 2019/3 以前的畢業文（只當參考）：PTT 上的原文已被自動刪除，2026/12/4 從 PTT 備份網站 pttweb.cc 的股票版分頁讀出 2013/1–2019/3 的標題，照 `candidate()` 挑出 43 篇讀內文，由 Claude 照 loss-v5 獨立判讀兩次，意見不同的 2 篇再整合。結果只存判斷欄位（不存內文與作者）在 `data/ptt_pre2019_loss.json`，是一次性的整理，排程不會更新；`build_dashboard_data.py` 讀它產生 `history.json`、每日資料的 `l5_backup`（走勢圖燈號列的灰色畢業文）、2019/3 以前的試算溫度（`fear_ref`）與 `early` 參考事件。
- 外資期貨與匯率：`python3 -I scripts/analyze_futures_fx.py data`（需要 `data/tx_total_oi.csv`、`data/usdtwd.csv`）。
- 過熱研究（PTT 樂觀文、借錢文與發文時的大盤位置、看空文變少、背離、內文判斷）：`python3 -I scripts/overheat_research.py data`（仍用研究當時的隔天開盤進場，結論沒有重跑）。資料在 `data/overheat/`（站內搜尋的標題、753 篇候選文的內文判斷），判斷標準是腳本裡的 `RUBRIC`；補判斷新文章依序跑 `content` → 用 `prompt` 的標準判斷 → `merge`（見腳本檔頭）。結論：沒有一類能抓到高點；借錢文依發文時的大盤位置拆開、每段行情只算一次，也跟一般交易日差不多。網站不採用。
- 事件說明的順序：人工註記（`build_dashboard_data.py` 的 NOTES）→ 當時 PTT 標題最常出現的主題（THEMES）。
- 國安基金決議進場日在 `build_dashboard_data.py` 的 `NSF`（決議日、第幾次、說明），退場日在 `NSF_EXIT`（第幾次 → 決議日、說明），出處都寫在註解。走勢圖頂端畫成實心（進場）、空心（退場）菱形，中間連一條細線；回測頁落底訊號分段最後的表格列出每次之後的報酬。再進場時在 `NSF` 加一列，退場時在 `NSF_EXIT` 加一筆；決議日不是交易日會標在下一個交易日。`scripts/nsf_watch.py` 開的 issue 就是提醒要加這兩處。

### 早期研究：創作文爆量 vs 加權指數（`scripts/backtest.py`）

這是專案最早的版本，跟網站的算法不同：

```bash
python3 -I scripts/backtest.py data/taiex.csv data/creative_search.json data/main 5 4     # 一般門檻
python3 -I scripts/backtest.py data/taiex.csv data/creative_search.json data/strong 8 5   # 嚴格門檻
python3 -I scripts/backtest_signals.py data                                              # 畢業文、違約交割新聞、融資增減
```

- 訊號歸屬：前一交易日 13:30 後到當天 13:30 的 `[創作]` 原文算當天（網站改用 09:00 分界）。
- 爆量：當天篇數 ≥ N 且 ≥ M 倍前 60 交易日平均；10 個交易日內不重複。
- 對照：同年度隨機交易日（10,000 次抽樣）、單日跌 ≥3% 的交易日。
- 輸出：`data/*_events.csv`（每個事件的篇數與後續報酬）、`data/*_daily.csv`（每日篇數與收盤指數）。
- 事件數少（一般門檻 23 個、嚴格門檻 8 個），回測從 2020/4 起。
# 推文情緒研究（私人副本；手動執行）

此功能獨立於既有指標。研究規格及限制在 `research/push-sentiment/README.md`，本機研究頁為 `/sentiment/`，由 PTT 趨勢頁連入。以下命令在專案根目錄執行，Python一律使用 `-I`；不會發布或建立排程。

## 1. 逐頁盤點、抓取與覆蓋

```powershell
python -I -X utf8 scripts/push_sentiment.py inventory --max-pages 100
python -I -X utf8 scripts/push_sentiment.py fetch --max-posts 100
python -I -X utf8 scripts/push_sentiment.py report
```

重複手動執行即可續跑，已有頁面與成功文章不重抓。`--db` 放在子命令前，可分開管理其他研究快照。`inventory` 可設定 `--start`／`--end`，但同一資料庫不能變更期間。`fetch --refresh` 可重抓既有成功文章；保留壓縮HTML來源快照與雜湊。新管線不使用既有只取40則的推文摘要。HTTP403／429停止並保留進度，不繞過封鎖。

每次最多每秒一篇；歷史全版可能需長時間分批執行。`traversal_complete` 僅表示列表已遍歷至起點前，不表示刪除內容已復原。`pending`／`error` 必須處理；時間ambiguous／invalid／missing會另外計數。歷史推文沒有年份，多年回補會有大量年份不可唯一判斷的資料。

## 2. 分類單位與人工樣本

```powershell
python -I -X utf8 scripts/push_sentiment.py units --out research/push-sentiment/units.jsonl
python -I -X utf8 scripts/push_sentiment.py sample --input research/push-sentiment/units.jsonl --out research/push-sentiment/review-sample.jsonl
```

至少600個單位才可抽樣；首批試抓的600筆只是工作台驗證用，不能代表跨年度、跨行情的正式真值。歷史回補後再建立正式樣本，人工確認年份、行情與反串案例的代表性，鎖定樣本後不覆蓋。用研究頁載入JSONL，填寫方向、對象與複核者，再下載；頁面只在記憶體暫存，離開前務必下載。不要以模型填成人工標記。

## 3. 模型比較與全量門檻

本機介面為Ollama的 `http://127.0.0.1:11434/api/chat`，必須先有可用服務與模型。Groq沿用既有 `groq_client.py` 的金鑰設定；不要把金鑰寫進Git或命令列。下列模型名稱是需要替換的占位字串，並非已驗證推薦模型。

```powershell
python -I -X utf8 scripts/push_sentiment.py classify --input research/push-sentiment/reviewed.jsonl --out research/push-sentiment/local-predictions.jsonl --backend ollama --model MODEL_NAME --split development --limit 400
python -I -X utf8 scripts/push_sentiment.py classify --input research/push-sentiment/reviewed.jsonl --out research/push-sentiment/groq-predictions.jsonl --backend groq --model MODEL_ID --split development --limit 400
```

比較調整樣本、速度與token成本後鎖定模型／提示詞，才以相同命令改用 `--split holdout --limit 200` 執行封存評估。每模型、後端、提示詞版本分檔，封存結果不能拿來反覆挑參數。

調整樣本的評估使用 `evaluate --split development` 加上相同的 `--input`、`--predictions`、`--out`；其報告永遠不能作全量分類門檻。正式啟用只接受封存評估報告。

```powershell
python -I -X utf8 scripts/push_sentiment.py evaluate --input research/push-sentiment/reviewed.jsonl --predictions research/push-sentiment/local-predictions.jsonl --out research/push-sentiment/local-gate.json
python -I -X utf8 scripts/push_sentiment.py classify --input research/push-sentiment/units.jsonl --out research/push-sentiment/full-predictions.jsonl --backend ollama --model MODEL_NAME --gate research/push-sentiment/local-gate.json --limit 100
```

全量命令可續跑，但門檻報告的模型、後端、提示詞必須一致。分類保存單位ID、輸入雜湊、理由、模型、版本、用量與時間；輸入改動後會重新分類。未知與無關保持原狀，不硬改成中性。全量估時＝平均秒數×待分類單位，費用需另依實際費率計算。

## 4. 研究輸出與驗收

```powershell
python -I -X utf8 scripts/push_sentiment.py build --predictions research/push-sentiment/full-predictions.jsonl --gate research/push-sentiment/local-gate.json
python -I -X utf8 scripts/test_push_sentiment.py
$env:SITE_URL = 'http://127.0.0.1:8765/'
$env:GA_MEASUREMENT_ID = ''
$env:NODE_OPTIONS = '--experimental-strip-types'
python -I -X utf8 scripts/build_site.py dashboard site
```

尚無分類時可直接 `python -I -X utf8 scripts/push_sentiment.py build`，產生進度與空狀態，不產生績效。資料庫更新後須重跑 `units`，否則同步檢查阻止歷史研究。既有 `build-local.ps1` 不會自動抓推文或呼叫模型。原本七份指標JSON的計算與發布流程不變；Site的 `dist/` 不在本流程內更新。
# PttEmotion 公開部署（2026/12/08）

目前發布目標為 `https://github.com/hikaruhen/PttEmotion`，網站為 `https://hikaruhen.github.io/PttEmotion/`。原私人Site與 `dist/` 保持原狀。使用者已明確允許這次公開部署。

唯一啟用的workflow是 `deploy-pages.yml`：main推送或手動執行 → 還原 `snapshots/2026-12-07/*.json` → 測試／型別檢查／建置 → 分享圖卡 → GitHub Pages。沒有定時更新；不抓市場、PTT或呼叫模型，不commit資料。原作的 `update.yml` 及 `nsf-notify.yml` 以 `.disabled` 附檔名保留。

本機推送使用remote `pttemotion`；不要向原作者origin推送。Pages設定為GitHub Actions來源。`SITE_URL` 指向新網站，GA、GoatCounter及Search Console環境值均為空。原作來源與免責聲明仍保留。

`snapshots/` 為明確版本化的網站發布輸入；不追蹤產出目錄 `dashboard/data/`、`site/`，也不追蹤原始推文資料庫或人工複核JSONL。若要更新發布資料，先在本機驗證並明確更新快照；推文研究尚未完成時保留未完成狀態。
# 首批助理推文分類的重建（2026/12/08）

首批已完成3035個凍結單位。不要重抓或重建units來覆蓋它們。本機私有檔案在`research/push-sentiment/first-batch/`，不提交Git；`scripts/assistant_push_review.py`只協助匯出分批閱讀及保存助理決策，不會自行分類。初判、自我查核前後與公開選例均留存。獨立匯入與彙總：

```powershell
python -I scripts/push_sentiment.py import-assistant --input research/push-sentiment/first-batch/frozen.jsonl --labels research/push-sentiment/first-batch/assistant-labels.jsonl --manifest research/push-sentiment/first-batch/manifest.json --review-log research/push-sentiment/first-batch/self-review.jsonl --review-queue research/push-sentiment/first-batch/review-queue.json --initial-labels research/push-sentiment/first-batch/initial-labels.jsonl --out research/push-sentiment/first-batch/imported-labels.jsonl
python -I scripts/push_sentiment.py build --input research/push-sentiment/first-batch/frozen.jsonl --predictions research/push-sentiment/first-batch/imported-labels.jsonl --annotation-report research/push-sentiment/first-batch/imported-labels.jsonl.report.json --examples research/push-sentiment/first-batch/public-examples.json
```

核對後只將公開彙總`dashboard/data/push_sentiment.json`複製到`snapshots/2026-12-07/push_sentiment.json`；其餘七份快照不變。公開CI從快照重建，不需要API金鑰、模型或私人逐筆檔案。分類完成不解除獨立驗證及歷史研究門檻。
