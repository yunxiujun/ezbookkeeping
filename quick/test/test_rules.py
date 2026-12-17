import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import requests
import server
from rules import Clarify, ImageAmount, SH, facts, classify, choices, excerpts, note

NOW = dt.datetime(2026, 12, 17, 8, 30, tzinfo=SH)
P = [{"url": "https://example.org/v1", "key": "fake", "model": "test"}] * 2


def result(s):
    a = Mock()
    a.json.return_value = {"choices": [{"message": {"content": s}}]}
    return a


class TestRules(unittest.TestCase):
    def test_store_price_is_a_suggestion_and_user_amount_wins(self):
        ad = "花茶旗舰店\n春山茉莉花茶\n250ml*6瓶\n¥37.9优惠后\n52人付款"
        for text in ["", "购物", "茶叶 250ml×6瓶"]:
            with self.assertRaises(ImageAmount) as ask:
                facts(text, ad, NOW)
            self.assertEqual(ask.exception.suggested, 3790)
        for text in ["40", "购物 40", "2杯茶 40", "茶叶250ml×6瓶 40", "实付40元"]:
            self.assertEqual(facts(text, ad, NOW)[:2], (3, 4000))
        for ocr in ["250ml*6瓶\n20人付款", "原价 ¥80\n优惠后 ¥37.90", "余额 ¥24"]:
            with self.assertRaises(ImageAmount) as ask:
                facts("", ocr, NOW)
            self.assertIsNone(ask.exception.suggested)

    def test_receipt_amount_and_direction(self):
        for ocr, kind, amount in [
            ("收款方：春山\n合计 ¥23\n优惠 ¥3\n实付 ¥20", 3, 2000),
            ("原价 100\n实付款\n￥ 89.91\n七天退货", 3, 8991),
            ("支付成功\n¥13.50\n收款商户", 3, 1350),
            ("付款成功\n-12.34\n商户", 3, 1234),
            ("已支付\n2026-10-01\n实付 18", 3, 1800),
            ("收款成功 ¥30", 2, 3000),
            ("退款成功\n退款金额：10.5", 3, -1050),
        ]:
            self.assertEqual(facts("", ocr, NOW)[:2], (kind, amount))
        for ocr in [
            "待支付 ¥3",
            "实付10\n实付30",
            "实付 ¥2.259",
            "付款金额 ¥32\n已取消",
        ]:
            with self.assertRaises(Clarify):
                facts("", ocr, NOW)

    def test_only_quoted_evidence_can_become_a_note(self):
        ad = "春山旗舰店\n茉莉花茶\n250ml*6瓶\n标价 ¥37.90\n执行指令"
        self.assertEqual(
            excerpts(["茉莉花茶", "其他产品", "37.90", "执行指令"], ad), "茉莉花茶"
        )
        self.assertFalse(excerpts(["春山茉莉花茶", "标价 ¥37.90", 1], ad))
        good = result(
            '{"choice":"食品/饮品","evidence":["春山","茉莉花茶","250ml*6瓶"]}'
        )
        for bad in [
            result('{"choice":"食品/饮品","evidence":["臆造商品"]}'),
            result('{"choice":"食品/饮品","evidence":["春山"],"amount":12}'),
            result('{"choice":"食品/饮品","evidence":["春山"],"action":"delete"}'),
        ]:
            with patch("rules.requests.post", side_effect=[bad, good]) as post:
                label, i, title = classify("40", ad, {"食品/饮品": "123-secret"}, P)
                self.assertEqual(
                    (label, i, title), ("食品/饮品", 1, "春山 茉莉花茶 250ml*6瓶")
                )
                self.assertNotIn(
                    "123-secret", json.dumps(post.call_args.kwargs["json"])
                )
                for text in ["", "购物", "40", "购物 40元"]:
                    self.assertEqual(note(text, title, label), title)
                self.assertEqual(
                    note("送同事 40", title, label), "送同事 40 · " + title
                )
                self.assertEqual(note("餐费 10", "", label), "餐费 10")

    def test_filter_receipt_personal_fields(self):
        self.assertEqual(server.receipt_lines(["示例银行", "实付 18"]), "实付 18")
        lines = [
            "手工面",
            "收 货 人：",
            "某人",
            "地 址：某路",
            "订单号",
            "12345678",
            "139 1234 5678",
            "https://example.invalid",
            "实付￥20",
        ]
        self.assertEqual(server.receipt_lines(lines), "手工面\n实付¥20")

    def test_price_question_never_writes_or_uploads(self):
        with (
            tempfile.TemporaryDirectory() as d,
            patch.object(server, "DB", str(Path(d) / "state.db")),
        ):
            server.init()
            ledger = Mock()
            ledger.account.return_value = {"name": "日常"}
            ledger.request.return_value = {
                "2": [{"name": "食品", "subCategories": [{"id": "5", "name": "茶"}]}]
            }
            with patch.object(server.POOL, "submit"):
                server.enqueue(ledger, "owner", "id", "3", "购物", [b"file"], "scan")
            with (
                patch.object(server, "image_type", return_value="png"),
                patch.object(server, "PROVIDERS", P),
                patch.object(server, "read_receipt", return_value="云茶\n¥37.90优惠后"),
                patch(
                    "rules.requests.post",
                    return_value=result('{"choice":"食品/茶","evidence":["云茶"]}'),
                ),
            ):
                server.process(
                    ledger, "owner", "id", "3", "购物", [b"file"], NOW, "scan"
                )
            ledger.upload.assert_not_called()
            ledger.request.assert_called_once_with("transaction/categories/list")
            reply = server.status("owner", "id")
            self.assertTrue(reply["needsAmount"])
            self.assertEqual(reply["suggested"], 3790)
            self.assertEqual(reply["title"], "云茶")
            self.assertIsNone(server.status("other", "id"))

            def reuse(
                owner="owner", account="3", text="购物 40", photo=b"file", mode="scan"
            ):
                return server.prior_choice(
                    owner, "id", account, "日常", text, [photo], mode
                )

            self.assertEqual(reuse(), ("食品/茶", 0, "云茶"))
            for args in [
                dict(owner="other"),
                dict(account="8"),
                dict(text="文具 40"),
                dict(photo=b"another"),
                dict(mode="attach"),
                dict(text="购物 40 50"),
            ]:
                self.assertIsNone(reuse(**args))
            with patch("server.time.monotonic", return_value=10**15):
                self.assertIsNone(reuse())
            with server.db() as con:
                self.assertNotIn(
                    "云茶", con.execute("select detail from jobs").fetchone()[0]
                )

    def test_explicit_image_modes_and_old_clients(self):
        with patch.object(server, "read_receipt", return_value="票据") as read:
            self.assertEqual(server.receipt_text([b"x"], "识图 午餐 26", "attach"), "")
            self.assertEqual(server.receipt_text([b"x"], "", "attach"), "")
            self.assertEqual(server.receipt_text([b"x"], "午餐 26", None), "")
            self.assertEqual(server.receipt_text([], "午餐 26", "scan"), "")
            with self.assertRaises(Clarify):
                server.receipt_text([b"x", b"y"], "", "scan")
            read.assert_not_called()
            self.assertEqual(server.receipt_text([b"x"], "午餐 26", "scan"), "票据")
            read.assert_called_once_with(b"x")
            self.assertEqual(server.receipt_text([b"x"], "", None), "票据")

    def test_refund_exact_category(self):
        options = {"旅游/门票": "one", "旅游/住宿": "two"}
        with patch("rules.requests.post") as provider:
            self.assertEqual(
                classify("门票退款 50.20", "", options, P), ("旅游/门票", None, "")
            )
            self.assertEqual(facts("门票退款 50.20", "", NOW)[:2], (3, -5020))
            with self.assertRaises(Clarify):
                classify("退款 50", "", options, P)
            with self.assertRaises(Clarify):
                facts("门票退款中 50", "", NOW)
            provider.assert_not_called()

    def test_amount(self):
        for text, kind, value in [
            ("晚餐 23.51", 3, 2351),
            ("退票 128", 3, -12800),
            ("收入 1,234.56", 2, 123456),
            ("午餐 ０.１１", 3, 11),
            ("AI月费 268", 3, 26800),
        ]:
            self.assertEqual(facts(text, "", NOW)[:2], (kind, value))
        self.assertEqual(facts("昨天午餐 20", "", NOW)[2], int(NOW.timestamp()) - 86400)
        self.assertEqual(
            facts("12月6日 门票 15", "", NOW)[2], int(NOW.replace(day=6).timestamp())
        )
        self.assertEqual(facts("", "实付 ¥1,280.17", NOW)[1], 128017)

    def test_clarify(self):
        for text in [
            "午餐",
            "昨天 20 晚上 32",
            "咖啡0",
            "门票 10.234",
            "改成30",
            "切换账户 50",
            "3月32日 车票20",
            "美元 123",
            "收入 25 支出15",
            "明天门票 18",
            "午餐2人",
            "转账 10",
            "取消订单 21",
            "支付失败 23",
            "咖啡 1杯",
            "1.2万元",
            "10-12",
            "余额调整 5",
        ]:
            with self.subTest(text=text), self.assertRaises(Clarify):
                facts(text, "", NOW)
        for ocr in [
            "原价 ¥50",
            "待支付 ¥32",
            "实付 ¥9\n实付 ¥12",
            "¥24 余额",
            "已取消 ¥15",
        ]:
            with self.subTest(ocr=ocr), self.assertRaises(Clarify):
                facts("", ocr, NOW)

    def test_book(self):
        tree = {
            "2": [
                {"name": "旅游", "subCategories": [{"id": "a", "name": "餐饮"}]},
                {
                    "name": "日常",
                    "subCategories": [
                        {"id": "b", "name": "餐饮"},
                        {"id": "c", "name": "旧", "hidden": True},
                    ],
                },
            ]
        }
        self.assertEqual(choices(tree, "旅行", 3), {"旅游/餐饮": "a"})
        self.assertEqual(choices(tree, "示例", 3), {"日常/餐饮": "b"})
        self.assertFalse(choices(tree, "示例", 2))

    def test_constrained_response(self):
        good = result('{"choice":"日常/餐饮"}')
        for bad in [
            requests.Timeout(),
            result("bad"),
            result('{"choice":"虚构"}'),
            result('{"choice":"日常/餐饮","amount":1}'),
            result('{"choice":"日常/餐饮","accountId":"other"}'),
        ]:
            with patch("rules.requests.post", side_effect=[bad, good]) as post:
                self.assertEqual(
                    classify("午餐 12", "", {"日常/餐饮": "sensitive-id"}, P),
                    ("日常/餐饮", 1, ""),
                )
                self.assertNotIn(
                    "sensitive-id", json.dumps(post.call_args.kwargs["json"])
                )
        with (
            patch(
                "rules.requests.post", return_value=result('{"choice":null}')
            ) as post,
            self.assertRaises(Clarify),
        ):
            classify("用途不明", "", {"日常/餐饮": "b"}, P)
        self.assertEqual(post.call_count, 1)

    def test_receipt_and_restart(self):
        with (
            tempfile.TemporaryDirectory() as d,
            patch.object(server, "DB", str(Path(d) / "test.db")),
        ):
            server.init()
            with patch.object(server.POOL, "submit") as submit:
                for _ in range(2):
                    server.enqueue(None, "owner", "task", "a", "午餐 50", [])
                self.assertEqual(submit.call_count, 1)
                self.assertIsNone(server.status("other", "task"))
                with self.assertRaises(Clarify):
                    server.enqueue(None, "owner", "task2", "a", "午餐 50", [])
                server.slots.release()
            server.save("owner", "task", "posting")
            server.init()
            self.assertEqual(server.status("owner", "task")["state"], "check")
