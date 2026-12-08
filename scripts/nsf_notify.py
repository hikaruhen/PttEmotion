"""把 data/nsf_watch.json 裡還沒開過 issue 的國安基金事件開成 GitHub issue，指派給 repo 擁有者（GitHub 會寄通知）。
由 .github/workflows/nsf-notify.yml 在 nsf_watch.json 有變動時執行。每個 issue 最後一行是「事件代碼：…」，
用它判斷開過沒有，重跑不會重複開。
用法: python3 -I scripts/nsf_notify.py data/nsf_watch.json [--dry-run]
需要 gh（GitHub Actions 的 runner 內建）與 GH_TOKEN、GH_REPO 環境變數；--dry-run 只印出要開的 issue。
"""
import sys, os, json, argparse, subprocess

KIND = {"entry": "決議進場", "exit": "決議停止護盤（退場）"}
MOF_LIST = "https://www.mof.gov.tw/multiplehtml/383"


def gh(*args, stdin=None):
    return subprocess.run(["gh", *args], check=True, capture_output=True, text=True, input=stdin).stdout


def title(e):
    if e["kind"] == "health": return f"國安基金偵測失效：{e['title']}"
    how = e.get("how", "fixed")
    if e["source"] == "mof" and how == "fixed": return f"國安基金{KIND[e['kind']]}（財政部 {e['date']} 新聞稿）"
    if e["source"] == "mof":
        note = ("；目前已在護盤中" if e["kind"] == "entry" else "；目前沒有護盤") if e.get("same_state") else ""
        return f"國安基金可能{KIND[e['kind']]}（財政部 {e['date']} 新聞稿，{'AI ' if how == 'ai' else '標題關鍵字'}判斷{note}）"
    return f"國安基金可能已{KIND[e['kind']]}（PTT {e['date']}，財政部尚未公告）"


def body(e):
    L = []
    if e["kind"] == "health":
        L += [f"{e['date']} 起：{e.get('message', '')}", ""]
        if e["source"] == "mof":
            L += ["財政部的國安基金新聞稿列表一直讀不到或解析不出內容（上一行是最後的錯誤）。可能是網址或網頁格式改了，或網站擋掉了抓 PTT 的電腦。",
                  "先用瀏覽器打開下面的列表網址：網址改了就更新 `scripts/nsf_watch.py` 的 `MOF_LIST`，格式改了就更新 `mof_releases()`。",
                  f"列表網址：{MOF_LIST}"]
        else:
            L += ["Groq 拒絕金鑰：PTT 國安文章、標題不是固定寫法的財政部新聞稿，都無法用 AI 判斷。",
                  "固定寫法的財政部新聞稿照常偵測；其他的先看標題關鍵字，判斷不出來的等金鑰修好再判斷。",
                  "請在負責抓 PTT 的電腦更新 `~/.config/ptt-indicator/groq.env`；畢業文判斷用同一把金鑰，也會一起停。"]
        L += ["", "修好後偵測會自動恢復，不會再開新的 issue；確認後把這個 issue 關掉即可。"]
    else:
        if e["source"] == "mof":
            L += [f"財政部國安基金新聞稿列表出現：[{e['title']}]({e['url']})（{e['date']}）。", ""]
            if e.get("how") == "ai":
                L += [f"標題不是以往的固定寫法，由 AI 讀標題與內文判斷為{KIND[e['kind']]}（信心 {e.get('confidence', '?')}）：{e.get('reason', '')}",
                      "請打開原文確認是不是國安基金委員會這次新做的決議。", ""]
            elif e.get("how") == "keyword":
                L += ["標題不是以往的固定寫法，當時 Groq 不能用，只看標題關鍵字判斷。請打開原文確認是不是國安基金委員會這次新做的決議。", ""]
            if e.get("same_state"):
                L += [("偵測記錄的狀態是「護盤中」，所以這篇可能只是護盤期間的後續說明（判斷錯了），也可能之前漏抓了一次退場、這次是新的進場決議。"
                       if e["kind"] == "entry" else
                       "偵測記錄的狀態是「沒有護盤」，所以這篇可能只是說明過去的退場（判斷錯了），也可能之前漏抓了一次進場、這次是新的退場決議。"),
                      "看完原文，如果只是說明，把這個 issue 關掉即可，不用改任何東西。", ""]
        else:
            L += [f"PTT 有 {len(e['ptt'])} 篇文章經 AI 判斷為國安基金{KIND[e['kind']]}，但 6 小時後重讀財政部的國安基金新聞稿列表，仍沒有對應的公告。",
                  "請自行查證，也可能是媒體誤傳或財政部網頁改版（見下方列表網址）。", ""]
        if e.get("ptt"):
            L += ["PTT 相關文章（AI 判斷，僅供參考）：", ""]
            L += [f"- {p['time']} [{p['title']}]({p['url']})：{p['reason']}" for p in e["ptt"]]
            L += [""]
        if e["kind"] == "entry":
            L += ["以財政部新聞稿確認後：在 `scripts/build_dashboard_data.py` 的 `NSF` 加一列（決議日、第幾次、說明），出處寫在註解；",
                  "推上 main 後網站走勢圖會標出菱形。網站不會自動加。"]
        else:
            L += ["網站只標進場的決議日，退場不需要改網站；可在 `NSF` 上方的註解補上停止日。"]
        L += ["", f"財政部國安基金新聞稿列表：{MOF_LIST}"]
    L += ["", f"事件代碼：{e['key']}"]
    return "\n".join(L)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("path"); ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    events = json.load(open(a.path, encoding="utf-8")).get("events", []) if os.path.exists(a.path) else []
    if not events:
        print("沒有事件"); return
    opened = "" if a.dry_run else gh("issue", "list", "--state", "all", "--limit", "1000", "--json", "body", "--jq", ".[].body")
    owner = os.environ.get("GITHUB_REPOSITORY_OWNER", "")
    for e in events:
        if f"事件代碼：{e['key']}" in opened:
            continue
        t, b = title(e), body(e)
        if a.dry_run:
            print("=" * 60, f"\n標題：{t}\n\n{b}\n"); continue
        args = ["issue", "create", "--title", t, "--body-file", "-"]
        try:
            url = gh(*args, *(["--assignee", owner] if owner else []), stdin=b)
        except subprocess.CalledProcessError:   # 指派失敗（例如組織擁有的 repo）就不指派
            url = gh(*args, stdin=b)
        print("已開 issue：", url.strip())


if __name__ == "__main__":
    main()
