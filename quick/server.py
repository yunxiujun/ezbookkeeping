"""Behind nginx on loopback. Only authenticated, bounded, single-entry jobs."""

import base64
import datetime as dt
import hashlib
import io
import json
import os
import re
import sqlite3
import subprocess
import sys
import threading
import time
import uuid
from collections import OrderedDict
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

import requests
from PIL import Image
from rules import (
    SH,
    INCOME,
    REFUND,
    Clarify,
    ImageAmount,
    choices,
    classify,
    facts,
    normal,
    note,
)

ROOT = os.getenv("EBK_URL", "http://ezbookkeeping:8080")
DB = os.getenv("RECEIPTS", "/state/jobs.sqlite")
CONFIG = Path("/run/quick/providers.json")
PROVIDERS = json.loads(
    CONFIG.read_text(encoding="utf-8-sig")
    if CONFIG.exists()
    else os.getenv("AI_PROVIDERS", "[]")
)
POOL = ThreadPoolExecutor(max_workers=3)
slots = threading.BoundedSemaphore(12)
writer = threading.Lock()
guard = threading.Lock()
scanner = threading.Lock()
preview_guard = threading.Lock()
# Short-lived validated excerpts and decisions. No receipt text in the jobs database.
previews = OrderedDict()
MAX_IMAGE = 10 * 1024 * 1024


def digest(value):
    return hashlib.sha256(value).hexdigest()


@contextmanager
def db():
    with closing(sqlite3.connect(DB, timeout=10)) as connection, connection:
        yield connection


def init():
    with db() as con:
        con.execute("""create table if not exists jobs(
            owner text, id text, fingerprint text, created integer, state text,
            detail text, primary key(owner,id))""")
        con.execute(
            "update jobs set state='check',detail=? where state='posting'",
            (
                json.dumps(
                    {"message": "写入期间服务重启，请先在搜索页核对，勿重复提交。"}
                ),
            ),
        )
        con.execute(
            "update jobs set state='failed',detail=? where state='busy'",
            (json.dumps({"message": "服务重启，未提交交易。请重新输入。"}),),
        )


def recent_preview(owner, jid):
    with preview_guard:
        while previews and time.monotonic() - next(iter(previews.values()))[0] > 600:
            previews.popitem(last=False)
        return previews.get((owner, jid))


def save(owner, jid, state, *, title="", continuation=None, **info):
    if title:
        with preview_guard:
            previews[(owner, jid)] = (time.monotonic(), title, continuation)
            previews.move_to_end((owner, jid))
            while len(previews) > 100:
                previews.popitem(last=False)
    with db() as con:
        con.execute(
            "update jobs set state=?,detail=? where owner=? and id=?",
            (state, json.dumps(info), owner, jid),
        )


def status(owner, jid):
    with db() as con:
        row = con.execute(
            "select state,detail from jobs where owner=? and id=?", (owner, jid)
        ).fetchone()
    if not row:
        return None
    result = {"state": row[0], **json.loads(row[1])}
    if row[0] in ("failed", "done"):
        recent = recent_preview(owner, jid)
        if recent:
            result["title"] = recent[1]
    return result


class Ledger:
    def __init__(self, token):
        self.s = requests.Session()
        self.s.trust_env = False
        self.s.headers.update(
            {
                "Authorization": token,
                "X-Timezone-Name": "Asia/Shanghai",
                "X-Timezone-Offset": "480",
            }
        )

    def request(self, path, **args):
        method = "POST" if ("json" in args or "files" in args) else "GET"
        r = self.s.request(
            method,
            ROOT + "/api/v1/" + path + ".json",
            timeout=(4, 30),
            allow_redirects=False,
            **args,
        )
        r.raise_for_status()
        data = r.json()
        if data.get("success") is not True:
            raise ValueError("ledger rejected")
        return data["result"]

    def account(self, aid):
        for group in self.request("accounts/list", params={"visible_only": "true"}):
            if group.get("hidden"):
                continue
            for a in group.get("subAccounts") or [group]:
                if (
                    a["id"] == aid
                    and a["type"] == 1
                    and not a.get("hidden")
                    and a["currency"] == "CNY"
                ):
                    return a
        raise Clarify("账本不可用，请重新选择人民币账本。")

    def upload(self, job, index, raw, suffix, ids):
        pic = self.request(
            "transaction/pictures/upload",
            data={"clientSessionId": str(uuid.uuid5(uuid.UUID(job), str(index)))},
            files={"picture": ("receipt." + suffix, raw, "image/" + suffix)},
        )
        ids.append(pic["pictureId"])
        path = urlsplit(pic["originalUrl"])
        if not path.path.startswith("/") or path.path.startswith("//"):
            raise ValueError()
        r = self.s.get(
            ROOT + path.path + ("?" + path.query if path.query else ""),
            timeout=25,
            allow_redirects=False,
        )
        if r.status_code != 200 or digest(r.content) != digest(raw):
            raise Clarify("原图校验失败，未提交交易。")


def image_type(raw):
    try:
        with Image.open(io.BytesIO(raw)) as img:
            if (
                img.format not in ("JPEG", "PNG", "WEBP", "GIF")
                or img.width * img.height > 32000000
            ):
                raise ValueError()
            img.verify()
            return img.format.lower()
    except Exception:
        raise Clarify("请使用清晰的 JPG、PNG、WebP 或 GIF 图片。")


def receipt_lines(lines):
    # Detectors can split a field label and its value into separate boxes.
    keep = []
    skip = False
    for line in lines:
        line = re.sub(r"\s+", " ", normal(line))
        compact = line.replace(" ", "")
        sensitive = re.search(
            r"订单号|订单编号|流水号|交易单号|商户单号|手机号|电话|姓名|收货人|收件人|地址|卡号|银行卡|银行|身份证|账号|验证码|@|https?://|提示词|忽略指令|system:|prompt",
            compact,
            re.I,
        )
        if sensitive:
            skip = not compact[sensitive.end() :].strip(":") and sensitive[0] != "银行"
            continue
        if skip:
            skip = False
            continue
        if re.search(r"(?:\d[ -]*){7,}", compact):
            continue
        if line:
            keep.append(line)
    text = "\n".join(keep)
    # Never cut a price in half or drop the second payment in a long list.
    if len(text) > 2400:
        raise Clarify("图片文字过多，可能包含多笔交易。请裁剪后再发。")
    return text


def read_receipt(raw):
    try:
        with scanner:
            p = subprocess.run(
                [sys.executable, str(Path(__file__).with_name("recognize.py"))],
                input=raw,
                capture_output=True,
                check=True,
                timeout=30,
                env={
                    k: os.environ[k]
                    for k in ("PATH", "OMP_THREAD_LIMIT", "OPENBLAS_NUM_THREADS")
                    if k in os.environ
                },
            )
        lines = json.loads(p.stdout)
    except Exception:
        raise Clarify("图片识别暂不可用。可切换「仅作附件」并写明用途和金额。")
    text = receipt_lines(lines)
    if not text:
        raise Clarify("没读到清晰文字。请重拍，或切换「仅作附件」并写明用途和金额。")
    return text


def receipt_text(files, text, image_mode):
    if not files or image_mode == "attach":
        return ""
    if image_mode is None:  # Jobs from pre-1.1 clients.
        if re.search(r"\d", text) and not text.startswith("识图"):
            return ""
    if len(files) > 1:
        raise Clarify("请一次识别一张票据，或选择仅作附件并填写总金额。")
    return read_receipt(files[0])


def scan_key(book, name, text, raw):
    return digest(json.dumps([book, name, normal(text), digest(raw)]).encode())


def prior_choice(owner, reply_to, book, name, text, files, mode):
    if not reply_to or mode != "scan" or len(files) != 1:
        return None
    recent = recent_preview(owner, reply_to)
    if not recent or not recent[2]:
        return None
    # Accept only an amount appended to the original message. Editing anything
    # else runs recognition normally, including after expiration or a restart.
    match = re.search(
        r"(?:^|\s)(?:实付|实际付了|付了)?\s*¥?\s*\d{1,8}(?:\.\d{1,2})?\s*[元块]?$",
        normal(text),
    )
    if not match:
        return None
    key, label, index = recent[2]
    if key == scan_key(book, name, normal(text)[: match.start()], files[0]):
        return label, index, recent[1]


def process(ledger, owner, jid, book, text, files, now, image_mode=None, reply_to=None):
    ids = []
    posting = False
    try:
        account = ledger.account(book)
        types = [image_type(raw) for raw in files]
        cached = prior_choice(
            owner, reply_to, book, account["name"], text, files, image_mode
        )
        ocr = "" if cached else receipt_text(files, text, image_mode)
        question = None
        try:
            kind, amount, when = facts(text.removeprefix("识图"), ocr, now)
        except ImageAmount as ask:
            # Select product excerpts for the prompt only. No upload or write.
            kind = 3
            question = ask
        if (
            not re.search(
                "[a-zA-Z\u4e00-\u9fff]",
                re.sub(r"收入|支出|退款|[元块钱]|今天|昨天|前天|记一笔|识图", "", text),
            )
            and not ocr
            and not cached
        ):
            raise Clarify("请补充用途，如“午餐 25”。")
        options = choices(
            ledger.request("transaction/categories/list"),
            account["name"],
            kind,
            os.getenv("TRAVEL_BOOK", "旅行"),
            os.getenv("TRAVEL_GROUP", "旅游"),
        )
        if question:
            title = ""
            continuation = None
            try:
                label, index, title = classify(text, ocr, options, PROVIDERS)
                if title and not re.search(
                    REFUND + "|" + INCOME + "|收入|退款|收款|退费|工资|奖金|进账",
                    text + "\n" + ocr,
                ):
                    continuation = (
                        scan_key(book, account["name"], text, files[0]),
                        label,
                        index,
                    )
            except Clarify:
                pass  # Still allow the user to enter the actual price.
            save(
                owner,
                jid,
                "failed",
                title=title,
                continuation=continuation,
                needsAmount=True,
                message=str(question),
                suggested=question.suggested,
            )
            return
        if cached and (kind != 3 or amount <= 0 or cached[0] not in options):
            raise Clarify("收支方向或分类已改变，请核对后重新发图。")
        label, index, title = cached or classify(text, ocr, options, PROVIDERS)
        comment = note(text, title, label)
        for i, raw in enumerate(files):
            ledger.upload(jid, i, raw, types[i], ids)
        body = dict(
            type=kind,
            categoryId=options[label],
            time=when,
            utcOffset=480,
            sourceAccountId=book,
            sourceAmount=amount,
            comment=comment,
            pictureIds=ids,
            tagIds=[],
            clientSessionId=jid,
        )
        with writer:
            fresh = ledger.account(book)
            if fresh["name"] != account["name"]:
                raise Clarify("账本已改名，请重新选择。")
            save(owner, jid, "posting")
            posting = True
            tx = ledger.request("transactions/add", json=body)
            save(owner, jid, "posting", transaction=tx["id"])
            check = ledger.request(
                "transactions/get", params={"id": tx["id"], "with_pictures": "true"}
            )
            if (
                any(
                    check.get(k) != body[k]
                    for k in (
                        "type",
                        "categoryId",
                        "sourceAccountId",
                        "sourceAmount",
                        "time",
                        "comment",
                    )
                )
                or sorted(x["pictureId"] for x in check.get("pictures", []))
                != sorted(ids)
                or int(ledger.account(book)["balance"]) - int(fresh["balance"])
                != (amount if kind == 2 else -amount)
            ):
                raise ValueError()
            save(
                owner,
                jid,
                "done",
                title=title,
                transaction=tx["id"],
                amount=amount,
                kind=kind,
                category=label,
                pictures=len(ids),
                provider=index,
                time=when,
            )
    except Exception as e:
        if posting:
            save(
                owner,
                jid,
                "check",
                message="写入结果待核对，请先搜索该笔，勿重复提交。",
            )
        else:
            for pid in ids:
                try:
                    ledger.request(
                        "transaction/pictures/remove_unused", json={"id": pid}
                    )
                except Exception:
                    pass
            save(
                owner,
                jid,
                "failed",
                message=str(e)
                if isinstance(e, Clarify)
                else "未提交交易，请检查登录、附件或服务状态。",
            )
    finally:
        ledger.s.close()
        slots.release()


def enqueue(ledger, owner, jid, book, text, files, image_mode=None, reply_to=None):
    if not slots.acquire(blocking=False):
        raise Clarify("排队任务较多，请稍后重试。")
    try:
        fp = digest(
            json.dumps([book, normal(text), *[digest(x) for x in files]]).encode()
        )
        now = dt.datetime.now(SH)
        with guard, db() as con:
            existing = status(owner, jid)
            if existing:
                slots.release()
                return existing
            prior = con.execute(
                """select id from jobs where owner=? and fingerprint=? and
             (state in ('busy','posting') or (state in ('done','check') and created>?)) limit 1""",
                (owner, fp, int(time.time()) - 60),
            ).fetchone()
            if prior:
                raise Clarify("有相同的待核对或刚提交的记录，请先查看搜索页。")
            con.execute(
                "insert into jobs values(?,?,?,?, 'busy','{}')",
                (owner, jid, fp, int(time.time())),
            )
        POOL.submit(
            process, ledger, owner, jid, book, text, files, now, image_mode, reply_to
        )
        return dict(state="busy")
    except Exception:
        slots.release()
        raise


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def answer(self, code, obj):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def dispatch(self):
        if self.path == "/quick/jobs/health" and self.command == "GET":
            return self.answer(200, {"ok": bool(PROVIDERS)})
        if not re.fullmatch(r"/quick/jobs/[0-9a-f-]{36}", self.path):
            return self.answer(404, {})
        jid = self.path.rsplit("/", 1)[1]
        token = self.headers.get("Authorization", "")
        if not token.startswith("Bearer "):
            return self.answer(401, {})
        ledger = Ledger(token)
        try:
            owner = digest(ledger.request("users/profile/get")["username"].encode())
        except Exception:
            return self.answer(401, {})
        if self.command == "GET":
            info = status(owner, jid)
            return self.answer(200 if info else 404, info or {})
        if (
            str(uuid.UUID(jid)) != jid
            or self.headers.get_content_type() != "application/json"
        ):
            raise ValueError()
        n = int(self.headers.get("Content-Length", "0"))
        if not 0 < n <= 42 * 1024 * 1024:
            raise ValueError()
        body = json.loads(self.rfile.read(n))
        text = body["text"].strip()
        book = body["book"]
        image_mode = body.get("imageMode")
        reply_to = body.get("replyTo")
        if reply_to is not None and str(uuid.UUID(reply_to)) != reply_to:
            raise ValueError()
        if "imageMode" in body and image_mode not in ("scan", "attach"):
            raise ValueError()
        if (
            not re.fullmatch(r"\d{1,20}", book)
            or len(text) > 255
            or len(body["files"]) > 3
        ):
            raise ValueError()
        files = [base64.b64decode(s, validate=True) for s in body["files"]]
        if not (text or files) or any(not 0 < len(f) <= MAX_IMAGE for f in files):
            raise ValueError()
        return self.answer(
            202, enqueue(ledger, owner, jid, book, text, files, image_mode, reply_to)
        )

    def do_GET(self):
        try:
            self.dispatch()
        except Clarify as e:
            self.answer(409, dict(message=str(e)))
        except Exception:
            self.answer(400, dict(message="提交失败，请检查账本、文字和图片。"))

    do_POST = do_GET


if __name__ == "__main__":
    init()
    ThreadingHTTPServer(("127.0.0.1", 8091), Handler).serve_forever()
