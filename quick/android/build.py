"""Build with JDK 17 + Android SDK 35/36. Signing material stays outside the repository."""

import os
import sys
import secrets
import subprocess
import tempfile
import ipaddress
import shutil
import contextlib
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile, ZIP_STORED

here = Path(__file__).resolve().parent
origin = sys.argv[1].rstrip("/")
url = urlsplit(origin)
host = str(ipaddress.IPv4Address(url.hostname))
assert (
    url.scheme in ("http", "https")
    and url.port
    and origin == f"{url.scheme}://{host}:{url.port}"
)
sdk = Path(os.environ["ANDROID_HOME"])
tools = sdk / "build-tools" / "36.0.0"
platform = sdk / "platforms" / "android-35" / "android.jar"
keydir = Path(os.environ["LOCALAPPDATA"]) / "EBK-Quick-Signing"
keydir.mkdir(exist_ok=True)
store = keydir / "release.p12"
secret = keydir / "signing.private.txt"
if not store.exists() and not secret.exists():
    secret.write_text(secrets.token_hex(32), encoding="ascii")
os.environ["EBQ_PASS"] = secret.read_text(encoding="ascii").strip()


def run(*args):
    subprocess.run(list(map(str, args)), check=True)


if not store.exists():
    run(
        "keytool",
        "-genkeypair",
        "-keystore",
        store,
        "-alias",
        "quick",
        "-storetype",
        "PKCS12",
        "-storepass:env",
        "EBQ_PASS",
        "-keypass:env",
        "EBQ_PASS",
        "-keyalg",
        "RSA",
        "-keysize",
        "3072",
        "-validity",
        "10000",
        "-dname",
        "CN=Quick Entry",
    )
out = Path(sys.argv[2]).resolve()
out.parent.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(prefix="ebq-") as td, contextlib.chdir(td):
    shutil.copytree(here / "res", "res")
    Path("res/xml/network_security_config.xml").write_text(
        '<network-security-config><base-config cleartextTrafficPermitted="false"/>'
        f'<domain-config cleartextTrafficPermitted="{str(url.scheme == "http").lower()}"><domain includeSubdomains="false">{host}</domain>'
        "</domain-config></network-security-config>",
        encoding="utf8",
    )
    Path("Site.java").write_text(
        'package app.ebk.fastentry; final class Site {static final String ORIGIN="'
        + origin
        + '";}',
        encoding="utf8",
    )
    run(tools / "aapt2.exe", "compile", "--dir", "res", "-o", "compiled.zip")
    run(
        tools / "aapt2.exe",
        "link",
        "-o",
        "unsigned.apk",
        "-I",
        platform,
        "--manifest",
        here / "AndroidManifest.xml",
        "compiled.zip",
    )
    run(
        "javac",
        "-encoding",
        "UTF-8",
        "--release",
        "8",
        "-classpath",
        platform,
        "-d",
        "classes",
        "Site.java",
        here / "MainActivity.java",
        here / "CaptureProvider.java",
    )
    run(
        "java",
        "-cp",
        tools / "lib/d8.jar",
        "com.android.tools.r8.D8",
        "--release",
        "--min-api",
        "26",
        "--lib",
        platform,
        "--output",
        ".",
        *Path("classes").rglob("*.class"),
    )
    with ZipFile("unsigned.apk", "a", ZIP_STORED) as z:
        z.write("classes.dex")
    run(tools / "zipalign.exe", "-f", "-p", "4", "unsigned.apk", "aligned.apk")
    signer = ["java", "-jar", tools / "lib/apksigner.jar"]
    run(
        *signer,
        "sign",
        "--ks",
        store,
        "--ks-pass",
        "env:EBQ_PASS",
        "--v4-signing-enabled",
        "false",
        "--out",
        out,
        "aligned.apk",
    )
    run(*signer, "verify", "--verbose", out)
