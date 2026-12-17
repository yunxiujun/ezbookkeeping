import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import requests
import server
from rules import Clarify, SH, facts, classify, choices

NOW = dt.datetime(2026, 12, 17, 8, 30, tzinfo=SH)
P = [{"url": "https://example.org/v1", "key": "fake", "model": "test"}] * 2


def result(s):
    a = Mock()
    a.json.return_value = {"choices": [{"message": {"content": s}}]}
    return a


class TestRules(unittest.TestCase):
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
                classify("门票退款 50.20", "", options, P), ("旅游/门票", None)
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
                    ("日常/餐饮", 1),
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
