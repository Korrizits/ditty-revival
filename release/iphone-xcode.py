"""Package a ready-to-sign iPhone project that builds without npm or a network."""

import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent.parent
IOS = ROOT / "ios"
NAME = "Ditty for iPhone"
VERSION = json.loads((ROOT / "package.json").read_text())["version"]


def files():
    for pattern in [
        "Ditty.xcconfig", "PrivacyInfo.xcprivacy", "Ditty.xcodeproj/project.pbxproj",
        "Ditty.xcodeproj/xcshareddata/xcschemes/Ditty.xcscheme",
        "App/*.swift", "Video/*.swift", "Video/Tests/*.swift",
        ".build/resources/**/*", ".build/Assets.xcassets/**/*",
    ]:
        matches = sorted(p for p in IOS.glob(pattern) if p.is_file())
        if not matches:
            raise RuntimeError(f"Missing iOS project input {pattern}")
        yield from matches


def archive(target):
    if f"MARKETING_VERSION = {VERSION}\n" not in (IOS / "Ditty.xcconfig").read_text():
        raise ValueError("iPhone and package versions disagree")
    with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=5) as out:
        def add(path):
            relative = path.relative_to(IOS)
            if path.name == ".DS_Store":
                return
            if path.is_symlink() or path.resolve() != path or relative.suffix in {".onnx", ".emb"}:
                raise ValueError(f"Unexpected build artifact {relative}")
            out.write(path, f"{NAME}/{relative}")

        for path in files():
            add(path)
        out.write(ROOT / "LICENSE", f"{NAME}/LICENSE")
        out.write(ROOT / "release/Install on iPhone.txt", f"{NAME}/Start Here.txt")

    with zipfile.ZipFile(target) as result:
        names = set(result.namelist())
        for item in ["engine.js", "web/index.html", "web/export-canvas.js",
                     "backend/assets/english/cmudict.dict", "Notices/Classic.txt"]:
            if f"{NAME}/.build/resources/{item}" not in names:
                raise FileNotFoundError(item)
        failed = result.testzip()
        if failed:
            raise ValueError(f"Failed to read {failed}")


if __name__ == "__main__":
    subprocess.run(["bash", "ios/build.sh", "prepare"], cwd=ROOT, check=True)
    dest = ROOT / f"dist/Ditty-Revival-{VERSION}-iPhone-Xcode.zip"
    dest.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as directory:
        package = Path(directory) / dest.name
        archive(package)
        package.replace(dest)
    print(dest)
