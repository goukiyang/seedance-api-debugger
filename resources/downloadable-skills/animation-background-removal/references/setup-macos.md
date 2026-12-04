# 在 Apple 芯片 Mac 上安装

解压 ZIP，把整个 `animation-background-removal` 文件夹放到用户目录的 `~/.agents/skills/`。打开新的 Codex 对话后，可以这样使用。

> 用 $animation-background-removal 把这条视频里的角色抠出来，导出带透明底的 PNG 序列帧。

## 首次运行

需要 Apple 芯片 Mac（macOS 14 或更新版本）、原生 arm64 Python 3.12、FFmpeg（含 ffprobe）、Git 和可用的 PyTorch MPS。使用 Homebrew 时，可以运行 `brew install python@3.12 ffmpeg`。三个处理阶段各自使用一个 Python 环境，首次安装要下载依赖和模型。

```sh
RUNTIME="$HOME/.cache/animation-background-removal"
mkdir -p "$RUNTIME/vendor" "$RUNTIME/checkpoints"

python3.12 -m venv "$RUNTIME/seed-env"
"$RUNTIME/seed-env/bin/python" -m pip install numpy==2.5.1 Pillow==12.3.0 onnxruntime==1.28.0

python3.12 -m venv "$RUNTIME/track-env"
"$RUNTIME/track-env/bin/python" -m pip install numpy==2.5.3 Pillow==12.3.0 opencv-python==5.0.0.93 torch==2.14.1 torchvision==0.29.1 tqdm==4.70.1

python3.12 -m venv "$RUNTIME/edge-env"
"$RUNTIME/edge-env/bin/python" -m pip install numpy==2.5.3 Pillow==12.3.0 PyMatting==1.1.16 numba==0.68.0 scipy==1.18.1

git clone https://github.com/Zarxrax/Sammie-Roto-2.git "$RUNTIME/vendor/Sammie-Roto-2"
git -C "$RUNTIME/vendor/Sammie-Roto-2" checkout --detach 200f3c09f21a199c3270db647d532401ba9ed12f
```

模型由各自的项目提供。[MatAnyone2 的许可](https://github.com/pq-yang/MatAnyone2/blob/main/LICENSE.txt)适用于非商业用途。模型下载完成后核对文件校验值。

```sh
cd "$RUNTIME/checkpoints"
curl -fL https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx -o birefnet-general-lite.onnx
curl -fL https://github.com/pq-yang/MatAnyone2/releases/download/v1.0.0/matanyone2.pth -o matanyone2.pth
shasum -a 256 -c <<'SHA256'
5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333  birefnet-general-lite.onnx
5e9821e4087231427376b437c85bb6e072b41e582314f06fd524f75bc4af5914  matanyone2.pth
SHA256

"$RUNTIME/track-env/bin/python" -c 'import torch; assert torch.backends.mps.is_available(), "PyTorch MPS unavailable"'
```

已有同样目录结构的运行环境可用 `ANIMATION_MATTE_RUNTIME` 指向其位置。首帧自动选错时，可用 `--seed-mask` 提供原尺寸的黑白遮罩，白色保留、黑色透明。
