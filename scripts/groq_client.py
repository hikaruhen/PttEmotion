"""Groq 呼叫（畢業文判斷 analyze_loss_groq.py 與國安基金偵測 nsf_watch.py 共用）：金鑰、挑模型、額度、只回 JSON 的問答。
金鑰：環境變數 GROQ_API_KEY，或 ~/.config/ptt-indicator/groq.env 裡的 GROQ_API_KEY=...（不要放進 repo）
模型：環境變數 GROQ_MODEL；沒有設定時從 PREFER 依序挑帳號裡有的第一個。
"""
import sys, os, re, json, urllib.request, urllib.error

# 2026/11/27 畢業文試跑 60 篇對照樣本（loss-v4 提示詞、當時的參考標記）：qwen3.8-27b 跟參考標記一致 59/60（原文 35/35），gpt-oss-120b 35/40。
# 2026/12/1 改成 loss-v5 後還沒重新量（對照只比 35 篇原文）。
# Qwen3.8 在 Groq 是預覽版，可能臨時下架；下架後自動改用 gpt-oss-120b（額度各自分開）。
PREFER = ["qwen/qwen3.8-27b", "openai/gpt-oss-120b"]
API = "https://api.groq.com/openai/v1"


def key():
    k = os.environ.get("GROQ_API_KEY")
    if k: return k
    f = os.path.expanduser("~/.config/ptt-indicator/groq.env")
    if os.path.exists(f):
        for ln in open(f, encoding="utf-8"):
            if ln.startswith("GROQ_API_KEY="): return ln.split("=", 1)[1].strip()
    sys.exit("找不到 Groq 金鑰：請設定環境變數 GROQ_API_KEY，或寫在 ~/.config/ptt-indicator/groq.env")


class RateLimited(Exception):
    def __init__(self, msg, wait):
        super().__init__(msg); self.wait = wait


class AuthError(RuntimeError):
    """金鑰無效或沒有權限（HTTP 401／403）：重試也不會好，要換金鑰。"""


LIMITS = {}   # 最近一次回應的額度資訊（x-ratelimit-*）


def call(path, k, body=None):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body else None,
                                 headers={"Authorization": "Bearer " + k, "Content-Type": "application/json", "User-Agent": "ptt-indicator/1"})
    try:
        r = urllib.request.urlopen(req, timeout=90)
        LIMITS.update({h: r.headers.get(h) for h in ("x-ratelimit-limit-requests", "x-ratelimit-remaining-requests", "x-ratelimit-limit-tokens", "x-ratelimit-remaining-tokens") if r.headers.get(h)})
        return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        msg = e.read().decode("utf-8", "replace")[:300]
        if e.code == 429:
            try: wait = float(e.headers.get("retry-after") or 60)
            except ValueError: wait = 60
            raise RateLimited(msg, wait)
        if e.code in (401, 403):
            raise AuthError(f"Groq HTTP {e.code}: {msg}")
        raise RuntimeError(f"Groq HTTP {e.code}: {msg}")


def pick_model(k):
    have = {x["id"] for x in call("/models", k).get("data", [])}
    m = os.environ.get("GROQ_MODEL")
    if m:
        if m in have: return m
        sys.exit(f"帳號裡沒有 {m}；可用的模型：" + ", ".join(sorted(have)))
    for p in PREFER:
        if p in have: return p
    sys.exit("帳號裡沒有預設的模型，請用 GROQ_MODEL 指定（可用的模型：" + ", ".join(sorted(have)[:12]) + "…）")


def chat_json(k, model, system, user, max_tokens=1024):
    """問一次、只要一個 JSON 物件；回傳 (解析後的 dict, 用掉的 tokens)。"""
    body = {"model": model, "temperature": 0, "max_tokens": max_tokens, "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "response_format": {"type": "json_object"}}
    if "gpt-oss" in model: body["reasoning_effort"] = "low"   # 推理模型：思考少一點，避免 token 用完卻沒有答案
    if "qwen" in model: body["reasoning_format"] = "hidden"   # Qwen 會先思考：只回答案，思考過程不放進內容
    def ask(b):
        try:
            return call("/chat/completions", k, b)
        except AuthError:
            raise
        except RuntimeError as e:
            low = str(e).lower()
            for f in ("reasoning_effort", "reasoning_format"):
                if f in low and f in b:
                    b = dict(b); b.pop(f); return ask(b)
            if ("response_format" in low or "json" in low) and "response_format" in b:
                b = dict(b); b.pop("response_format"); return ask(b)   # 有些模型不支援 JSON 模式
            raise
    r = ask(body)
    txt = (r["choices"][0]["message"].get("content") or "").strip()
    if not txt:   # 推理模型偶爾把 token 都花在思考上：放寬上限再問一次
        r = ask(dict(body, max_tokens=max_tokens * 2)); txt = (r["choices"][0]["message"].get("content") or "").strip()
    txt = re.sub(r"<think>.*?</think>", "", txt, flags=re.S).strip()   # 有些模型把思考過程放在 <think> 裡
    m = re.search(r"\{.*\}", txt, re.S)
    return json.loads(m.group(0) if m else txt), (r.get("usage") or {}).get("total_tokens")
