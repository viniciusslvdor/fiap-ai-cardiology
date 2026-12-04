"""Loads the trained chest X-ray models and runs predictions with Grad-CAM."""

from __future__ import annotations

import base64
import io
import json
import threading
import time
from pathlib import Path

import matplotlib
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image, ImageOps
from torchvision.models import resnet50

ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = ROOT / "models"


class SimpleCNN(nn.Module):
    def __init__(self):
        super().__init__()

        def block(cin, cout):
            return nn.Sequential(
                nn.Conv2d(cin, cout, 3, padding=1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(inplace=True),
                nn.Conv2d(cout, cout, 3, padding=1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(inplace=True),
                nn.MaxPool2d(2))

        self.features = nn.Sequential(block(1, 32), block(32, 64), block(64, 128), block(128, 256), block(256, 256))
        self.head = nn.Sequential(nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Dropout(0.3), nn.Linear(256, 1))

    def forward(self, x):
        return self.head(self.features(x))


def build_resnet():
    model = resnet50(weights=None)
    model.fc = nn.Sequential(nn.Dropout(0.3), nn.Linear(2048, 1))
    return model


MODEL_KEYS = {"resnet50": "ResNet50 fine-tuned", "cnn": "CNN scratch"}


class Classifier:
    def __init__(self, models_dir: Path = MODELS_DIR):
        self.card = json.loads((models_dir / "cxr_models.json").read_text(encoding="utf-8"))
        self.prep = self.card["preprocessing"]
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.lock = threading.Lock()  # hooks are attached per request
        self.models = {}
        for key, name in MODEL_KEYS.items():
            info = self.card["models"][name]
            model = build_resnet() if info["architecture"] == "resnet50" else SimpleCNN()
            state = torch.load(models_dir / info["file"], map_location="cpu")
            model.load_state_dict({k: v.float() if v.is_floating_point() else v for k, v in state.items()})
            model.to(self.device).eval()
            layer = model.layer4 if info["architecture"] == "resnet50" else model.features[-1]
            self.models[key] = {"name": name, "model": model, "layer": layer, **info}

    def preprocess(self, image: Image.Image) -> torch.Tensor:
        """Same steps as training: grayscale, square crop, 256 px storage size, 224 px model input."""
        image = ImageOps.exif_transpose(image).convert("L")
        side = min(image.size)
        image = ImageOps.fit(image, (side, side), method=Image.LANCZOS)
        size = self.prep["stored_size"]
        image = image.resize((size, size), Image.LANCZOS)
        x = torch.from_numpy(np.asarray(image, dtype=np.float32) / 255)[None, None]
        return F.interpolate(x, size=(self.prep["model_size"],) * 2, mode="bilinear", align_corners=False,
                             antialias=False)

    def _normalize(self, x: torch.Tensor, mode: str) -> torch.Tensor:
        if mode == "gray":
            return (x - self.prep["grayscale_mean"]) / self.prep["grayscale_std"]
        mean = torch.tensor(self.prep["imagenet_mean"], device=x.device).view(1, 3, 1, 1)
        std = torch.tensor(self.prep["imagenet_std"], device=x.device).view(1, 3, 1, 1)
        return (x.repeat(1, 3, 1, 1) - mean) / std

    def predict(self, image: Image.Image, model_key: str = "resnet50") -> dict:
        with self.lock:
            return self._predict(image, self.models[model_key])

    def _predict(self, image: Image.Image, entry: dict) -> dict:
        start = time.perf_counter()
        x = self.preprocess(image).to(self.device)
        store = {}

        def hook(_, __, output):
            store["act"] = output
            output.register_hook(lambda grad: store.__setitem__("grad", grad))

        handle = entry["layer"].register_forward_hook(hook)
        logit = entry["model"](self._normalize(x, entry["input"]))[0, 0]
        entry["model"].zero_grad()
        logit.backward()
        handle.remove()

        weights = store["grad"].mean(dim=(2, 3), keepdim=True)
        cam = F.relu((weights * store["act"]).sum(1, keepdim=True))
        cam = F.interpolate(cam, size=x.shape[-2:], mode="bilinear", align_corners=False)[0, 0]
        cam = (cam - cam.min()) / (cam.max() - cam.min() + 1e-8)

        probability = torch.sigmoid(logit).item()
        threshold = entry["threshold"]
        return {
            "model": entry["name"],
            "probability": round(probability, 4),
            "threshold": threshold,
            "prediction": "cardiomegaly" if probability >= threshold else "no finding",
            "borderline": abs(probability - threshold) < 0.1,
            "image": _to_data_url(x[0, 0].cpu().numpy()),
            "heatmap": _to_data_url(x[0, 0].cpu().numpy(), cam.detach().cpu().numpy()),
            "elapsed_ms": round((time.perf_counter() - start) * 1000, 1),
        }


def _to_data_url(gray: np.ndarray, cam: np.ndarray | None = None) -> str:
    rgb = np.repeat(gray[..., None], 3, axis=2)
    if cam is not None:
        colors = matplotlib.colormaps["jet"](cam)[..., :3]
        alpha = 0.45 * cam[..., None]
        rgb = rgb * (1 - alpha) + colors * alpha
    image = Image.fromarray((rgb * 255).clip(0, 255).astype(np.uint8)).resize((448, 448), Image.BICUBIC)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()
