"""PTT 創作文：哪些〔創作〕原文算進鄉民恐慌溫度與創作文燈號（build_dashboard_data.py 與研究腳本共用）。
2026/12/7 起看內文（creative-v2，站長決定）：〔創作〕分類裡的創作作品才算，看多、看空的都算；發在股票版的作品都當成跟股市有關，
內容沒寫到股市的、照貼別人的作品也算。自製程式、App、網站、廣告、教學、分析評論這類不是作品的不算。判斷規則在 analyze_creative_groq.py 的 SYSTEM。
歷史用參考標記 creative_labels_ref.json（Claude 判讀），之後的新文章用 creative_labels.json（Groq 判斷）；
兩邊都還沒有的文章（剛發、Groq 還沒判斷到）暫時照標題分類計入，網站的文章列表會標出來。讀到刪文的不算。"""
import os, re, json, datetime as dt
from loss_rules import CAT

REPLY = re.compile(r"(Re|RE|Fw|FW):")
TZ = dt.timezone(dt.timedelta(hours=8))
SINCE = dt.datetime(2019, 3, 1, tzinfo=TZ).timestamp()   # PTT 正式資料的起點（同 build_dashboard_data.py 的 PTT_SINCE），更早的〔創作〕不判斷


def is_creative(title):
    """〔創作〕原文：不是 Re／Fw 回文、標題分類是〔創作〕（半形 [ ] 與全形［］都算）"""
    return not REPLY.match(title) and CAT(title) == "創作"


def counts(lab):
    """算進創作文的條件：讀到內文、是創作作品。market（內容有沒有直接寫到股市）只做紀錄，不影響算不算（creative-v2）"""
    return lab.get("status") == "ok" and lab.get("kind") == "work"


def load_labels(D):
    """回傳 (參考標記 rows, Groq 標記)；沒有參考標記檔時 rows 是 None（照舊只看標題）"""
    ref_path, ai_path = os.path.join(D, "creative_labels_ref.json"), os.path.join(D, "creative_labels.json")
    rows = json.load(open(ref_path, encoding="utf-8"))["rows"] if os.path.exists(ref_path) else None
    ai = json.load(open(ai_path, encoding="utf-8")) if os.path.exists(ai_path) else {}
    return rows, ai


def select(posts, D):
    """posts 是〔創作〕原文；回傳 (計入的文章, {文章 id: 判斷來源})。判斷來源：ref 參考標記、ai Groq、title 暫按標題計入。
    算不算一律用 counts() 重新算，不用檔案裡記的 counts（規則改版前判斷的結果也照現在的規則算）"""
    rows, ai = load_labels(D)
    if rows is None: return list(posts), {}
    keep, judge = [], {}
    for p in posts:
        r = rows.get(p["id"])
        if r is not None:
            if counts(r): keep.append(p); judge[p["id"]] = "ref"
            continue
        a = ai.get(p["id"]) or {}
        if a.get("status") == "ok" and a.get("kind"):
            if counts(a): keep.append(p); judge[p["id"]] = "ai"
        elif a.get("status") == "deleted":
            continue
        else:
            keep.append(p); judge[p["id"]] = "title"
    return keep, judge
