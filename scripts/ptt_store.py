"""PTT 標題檔（JSON 陣列，每篇 ts, id, title, nrec）的合併寫入。
PTT 看板篇數滿了會自動刪掉最舊、沒被板主標記的文章（股票版 2019/3 以前的一般文章已經被刪），
刪掉的就再也抓不回來，所以一律跟既有檔案合併、不覆蓋：同一篇以新抓的為準，舊檔有、這次沒抓到的保留。
要真的從頭重抓，請先自己刪掉舊檔。"""
import json, os


def merge(path, new):
    """把 new 併進 path，回傳 (合併後依時間排序的全部文章, 原本篇數)"""
    old = {p["id"]: p for p in (json.load(open(path, encoding="utf-8")) if os.path.exists(path) else [])}
    n0 = len(old)
    for p in new: old[p["id"]] = p                                   # 同一篇以新抓的推文數為準
    rows = sorted(old.values(), key=lambda p: p["ts"])
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:                       # 一篇一行，存進 git 時每次只多幾行
        f.write("[\n" + ",\n".join(json.dumps(p, ensure_ascii=False) for p in rows) + "\n]\n")
    os.replace(tmp, path)                                             # 寫到一半中斷也不會弄壞舊檔
    return rows, n0
