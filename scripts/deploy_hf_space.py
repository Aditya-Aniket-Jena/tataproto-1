"""Create (if needed) and update the Hugging Face Docker Space for VoltTwin Studio.

Usage (after `uvx --from huggingface_hub hf auth login` with a Write token):
    uv run --no-project --with huggingface_hub python scripts/deploy_hf_space.py [owner/space-name]
Uploads only what the Dockerfile needs: no deck, videos or local data.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parents[1]
FILES = ["Dockerfile", ".dockerignore", "package.json", "package-lock.json", "tsconfig.json", "vite.config.mjs",
         "requirements.txt", "pyproject.toml"]
FOLDERS = ["apps", "packages", "services", "data"]
CARD = """---
title: VoltTwin Studio
emoji: 🔋
colorFrom: blue
colorTo: yellow
sdk: docker
app_port: 7860
pinned: false
short_description: Battery-module design and electro-thermal simulation
---

"""


def main() -> None:
    api = HfApi()
    repo_id = sys.argv[1] if len(sys.argv) > 1 else f"{api.whoami()['name']}/volttwin"
    tracked = set(subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True)
                  .stdout.splitlines())
    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        for name in FILES:
            shutil.copy2(ROOT / name, stage / name)
        for path in sorted(tracked):
            if path.split("/")[0] in FOLDERS:
                (stage / path).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(ROOT / path, stage / path)
        (stage / "README.md").write_text(CARD + (ROOT / "README.md").read_text(encoding="utf-8"), encoding="utf-8")
        api.create_repo(repo_id, repo_type="space", space_sdk="docker", exist_ok=True)
        api.upload_folder(repo_id=repo_id, repo_type="space", folder_path=stage, delete_patterns=["*"],
                          commit_message="Deploy VoltTwin Studio")
    owner, name = repo_id.split("/")
    print(f"Space:   https://huggingface.co/spaces/{repo_id}")
    print(f"App URL: https://{owner.lower()}-{name.lower().replace('_', '-')}.hf.space")


if __name__ == "__main__":
    main()
