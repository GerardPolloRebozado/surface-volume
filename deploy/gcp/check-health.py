import json
import os
import sys

body = json.loads(os.environ["BODY"])
if body.get("status") != "ok":
    sys.exit("health status is not ok")
commit = body.get("commit")
version = body.get("version")
if not commit or commit == "unknown":
    sys.exit("health commit is missing")
if not version or version == "unknown":
    sys.exit("health version is missing")
expect_commit = os.environ.get("EXPECT_COMMIT", "")
expect_version = os.environ.get("EXPECT_VERSION", "")
if expect_commit and commit != expect_commit:
    sys.exit(f"commit {commit} != {expect_commit}")
if expect_version and version != expect_version:
    sys.exit(f"version {version} != {expect_version}")
