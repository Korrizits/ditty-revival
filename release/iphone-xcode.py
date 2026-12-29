"""Package a ready-to-sign iPhone project that builds without npm or a network."""

import json
import plistlib
from pathlib import Path
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent.parent
IOS = ROOT / "ios"
NAME = "Ditty for iPhone"
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
FRAMEWORK = Path("Inference/vendor/onnxruntime.xcframework")


def files():
    for pattern in [
        "Ditty.xcconfig", "PrivacyInfo.xcprivacy", "Ditty.xcodeproj/project.pbxproj",
        "Ditty.xcodeproj/xcshareddata/xcschemes/Ditty.xcscheme",
        "App/*.swift", "Video/*.swift", "Video/Tests/*.swift",
        "Inference/DittyInference.h", "Inference/DittyInference.mm",
        "Inference/vendor/Notices/*.txt", "Inference/vendor/Headers/*.h",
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
        # Keep the unmodified device and simulator libraries. This project
        # has no Mac Catalyst target, so omit its framework and index entry.
        spec = plistlib.loads((IOS / FRAMEWORK / "Info.plist").read_bytes())
        spec["AvailableLibraries"] = [
            lib for lib in spec["AvailableLibraries"]
            if lib["SupportedPlatform"] == "ios"
            and lib.get("SupportedPlatformVariant") in (None, "simulator")
        ]
        if {lib.get("SupportedPlatformVariant") for lib in spec["AvailableLibraries"]} != {None, "simulator"}:
            raise ValueError("Missing device or simulator runtime")
        for lib in spec["AvailableLibraries"]:
            directory = IOS / FRAMEWORK / lib["LibraryIdentifier"]
            if not (directory / lib["BinaryPath"]).is_file():
                raise FileNotFoundError(lib["BinaryPath"])
            for path in sorted(directory.rglob("*")):
                if path.is_file():
                    add(path)
        out.writestr(f"{NAME}/{FRAMEWORK}/Info.plist", plistlib.dumps(spec))
        out.write(ROOT / "LICENSE", f"{NAME}/LICENSE")
        out.write(ROOT / "release/Install on iPhone.txt", f"{NAME}/Start Here.txt")

    with zipfile.ZipFile(target) as result:
        names = set(result.namelist())
        for item in ["engine.js", "singers.json", "web/index.html", "web/export-canvas.js",
                     "backend/assets/english/cmudict.dict", "Notices/ONNXRuntime-LICENSE.txt"]:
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
