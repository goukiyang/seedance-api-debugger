"""Extract a foreground animation to straight-alpha PNGs on the native timeline."""

import argparse
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

RUNTIME = Path(os.environ.get("ANIMATION_MATTE_RUNTIME", Path.home() / ".cache/animation-background-removal")).expanduser().resolve()
SEED_RUNTIME = RUNTIME / "seed-env/bin/python"
TRACK_RUNTIME = RUNTIME / "track-env/bin/python"
EDGE_RUNTIME = RUNTIME / "edge-env/bin/python"
SEED_MODEL = RUNTIME / "checkpoints/birefnet-general-lite.onnx"
TRACK_MODEL = RUNTIME / "checkpoints/matanyone2.pth"
TRACK_SOURCE = RUNTIME / "vendor/Sammie-Roto-2"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument("output_zip", type=Path)
    parser.add_argument("--seed-mask", type=Path, help="Optional approved first-frame mask at native size")
    args = parser.parse_args()
    source = args.video.resolve(strict=True)
    target = args.output_zip.resolve()
    if target.exists():
        parser.error(f"Output already exists: {target}")
    seed_mask = args.seed_mask.resolve(strict=True) if args.seed_mask else None

    dependencies = [TRACK_RUNTIME, EDGE_RUNTIME, TRACK_MODEL, TRACK_SOURCE / "matanyone/config.py"]
    if seed_mask is None:
        dependencies.extend([SEED_RUNTIME, SEED_MODEL])
    missing = [str(path) for path in dependencies if not path.is_file()]
    if missing:
        parser.error("Complete the setup in references/setup-macos.md. Missing:\n" + "\n".join(missing))

    probe = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_frames",
        "-show_entries", "stream=width,height,time_base,avg_frame_rate:frame=best_effort_timestamp,duration",
        "-of", "json", str(source),
    ]))
    stream = probe["streams"][0]
    frames = probe["frames"]
    source_digest = hashlib.sha256()
    with source.open("rb") as original:
        for block in iter(lambda: original.read(1024 * 1024), b""):
            source_digest.update(block)

    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="animation-matte-", dir=target.parent) as directory:
        workspace = Path(directory)
        (workspace / "rgb").mkdir()
        (workspace / "matte").mkdir()
        subprocess.run([
            "ffmpeg", "-nostdin", "-v", "error", "-noautorotate", "-i", str(source),
            "-map", "0:v:0", "-fps_mode", "passthrough", "-pix_fmt", "rgb24", "-start_number", "0",
            str(workspace / "rgb/%05d.png"),
        ], check=True)
        if len(list((workspace / "rgb").glob("*.png"))) != len(frames):
            raise RuntimeError("Source frame timestamps do not match the decoded frames")

        seed = workspace / "seed.png"
        if seed_mask:
            seed.write_bytes(seed_mask.read_bytes())
        else:
            run_in(SEED_RUNTIME, "predict_seed", workspace / "rgb/00000.png", seed)
        run_in(TRACK_RUNTIME, "track_matte", workspace)

        metadata = {
            "source": source.name,
            "source_sha256": source_digest.hexdigest(),
            "width": stream["width"],
            "height": stream["height"],
            "time_base": stream["time_base"],
            "average_frame_rate": stream["avg_frame_rate"],
            "alpha": "straight RGBA, 8 bit",
            "seed": "provided mask" if seed_mask else "BiRefNet General Lite",
            "matting": "MatAnyone2 and PyMatting edge foreground estimation",
            "frames": [
                {"file": f"rgba/{index:05d}.png", "pts": int(frame["best_effort_timestamp"]),
                 "duration": frame.get("duration")}
                for index, frame in enumerate(frames)
            ],
        }
        manifest = workspace / "sequence.json"
        manifest.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n")
        package = workspace / "complete.zip"
        run_in(EDGE_RUNTIME, "export_archive", workspace, package)
        package.rename(target)
    print(target)


def run_in(python, operation, *args):
    # Each stage uses its existing local runtime rather than mixing binary packages.
    subprocess.run([
        str(python), "-B", "-c",
        "import runpy, sys; runpy.run_path(sys.argv[1])[sys.argv[2]](*sys.argv[3:])",
        __file__, operation, *map(str, args),
    ], check=True)


def predict_seed(frame_path, output_path):
    import numpy as np
    import onnxruntime as ort
    from PIL import Image

    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    model = ort.InferenceSession(str(SEED_MODEL), sess_options=options, providers=["CPUExecutionProvider"])
    with Image.open(frame_path) as frame:
        native_size = frame.size
        rgb = np.array(frame.resize((1024, 1024), Image.Resampling.LANCZOS), dtype=np.float32) / 255
    mean = np.array([.485, .456, .406], dtype=np.float32)
    deviation = np.array([.229, .224, .225], dtype=np.float32)
    tensor = np.ascontiguousarray(((rgb - mean) / deviation).transpose(2, 0, 1)[None])
    logits = model.run(None, {model.get_inputs()[0].name: tensor})[0][0, 0]
    probability = 1 / (1 + np.exp(-logits))
    spread = probability.max() - probability.min()
    if spread <= 0:
        raise ValueError("BiRefNet returned a uniform mask")
    grayscale = Image.fromarray(((probability - probability.min()) / spread * 255).astype(np.uint8))
    seed = grayscale.resize(native_size, Image.Resampling.LANCZOS).point(lambda value: 255 if value >= 128 else 0)
    seed.save(output_path)
    print("First frame mask ready", flush=True)


def track_matte(directory):
    os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
    sys.path.insert(0, str(TRACK_SOURCE))
    import numpy as np
    import torch
    from PIL import Image
    from matanyone.config import MatAnyoneConfig
    from matanyone.inference.inference_core import InferenceCore
    from matanyone.model.matanyone import MatAnyone

    workspace = Path(directory)
    paths = sorted((workspace / "rgb").glob("*.png"))
    with Image.open(workspace / "seed.png") as mask, Image.open(paths[0]) as first:
        mask = mask.convert("L").point(lambda value: 255 if value >= 128 else 0)
        if mask.size != first.size or mask.getextrema() != (0, 255):
            raise ValueError("The first-frame mask must match the native size and contain foreground and background")
        seed = np.array(mask)

    if not torch.backends.mps.is_available():
        raise RuntimeError("MatAnyone2 requires PyTorch MPS on an Apple silicon Mac for this package")
    device = torch.device("mps")
    config = MatAnyoneConfig()
    config.model.pretrained_resnet = False
    model = MatAnyone(config, single_object=True).to(device).eval()
    model.load_weights(torch.load(TRACK_MODEL, map_location=device, weights_only=True))
    processor = InferenceCore(model, cfg=model.cfg, device=device)
    seed_tensor = torch.from_numpy(seed).float().to(device)
    with torch.inference_mode():
        for index, path in enumerate(paths):
            with Image.open(path) as frame:
                rgb = np.array(frame)
            pixels = torch.from_numpy(rgb).permute(2, 0, 1).to(device).float() / 255
            if index == 0:
                processor.step(pixels, seed_tensor, objects=[1])
                for _ in range(10):
                    probability = processor.step(pixels, first_frame_pred=True)
            else:
                probability = processor.step(pixels)
            alpha = np.rint(processor.output_prob_to_mask(probability).float().cpu().numpy() * 255)
            Image.fromarray(np.dstack([rgb, alpha.clip(0, 255).astype(np.uint8)])).save(workspace / "matte" / path.name)
            if index == 0 or (index + 1) % 24 == 0:
                print(f"Tracked {index + 1}/{len(paths)} frames", flush=True)


def export_archive(directory, archive_path):
    import numpy as np
    from PIL import Image
    from pymatting import estimate_foreground_ml

    workspace = Path(directory)
    manifest_path = workspace / "sequence.json"
    manifest = json.loads(manifest_path.read_text())
    png = workspace / "checked.png"
    with ZipFile(archive_path, "x") as archive:
        archive.write(manifest_path, "sequence.json")
        for frame in manifest["frames"]:
            with Image.open(workspace / "matte" / Path(frame["file"]).name) as raw:
                rgba = np.array(raw)
                bounds = raw.getchannel("A").point(lambda value: 255 if value > 4 else 0).getbbox()
            if bounds is None or rgba[:, :, 3].max() < 128:
                raise ValueError(f"No usable foreground: {frame['file']}")
            left, top, right, bottom = bounds
            width, height = manifest["width"], manifest["height"]
            crop = rgba[max(0, top - 16):bottom + 16, max(0, left - 16):right + 16]
            alpha = crop[:, :, 3]
            edge = (alpha > 0) & (alpha < 255)
            estimated = estimate_foreground_ml(
                crop[:, :, :3].astype(np.float64) / 255, alpha.astype(np.float64) / 255,
                regularization=1e-5, n_small_iterations=10, n_big_iterations=2, small_size=32, gradient_weight=1.0,
            )
            crop[:, :, :3][edge] = np.rint(estimated[edge] * 255).clip(0, 255).astype(np.uint8)
            Image.fromarray(rgba).save(png)
            with Image.open(png) as checked:
                if checked.mode != "RGBA" or checked.size != (width, height) or not np.array_equal(rgba, np.array(checked)):
                    raise RuntimeError(f"RGBA readback failed: {frame['file']}")
            archive.write(png, frame["file"])
    with ZipFile(archive_path) as archive:
        if archive.testzip() is not None:
            raise RuntimeError("ZIP CRC verification failed")


if __name__ == "__main__":
    main()
