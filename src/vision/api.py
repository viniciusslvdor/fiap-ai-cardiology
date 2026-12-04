"""CardioIA imaging API (Flask): chest X-ray classification for the portal and the mobile app.

Run: uv run python src/vision/api.py [--port 5001] [--host 0.0.0.0]
"""

from __future__ import annotations

import argparse
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from PIL import Image, UnidentifiedImageError

from inference import MODEL_KEYS, ROOT, Classifier

SAMPLES_DIR = ROOT / "data/images/samples"
ALLOWED = {"png", "jpg", "jpeg"}
DISCLAIMER = "Academic prototype. Not a medical diagnosis."

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024
classifier = Classifier()


@app.after_request
def cors(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


@app.errorhandler(413)
def too_large(_):
    return jsonify(error="Image larger than 10 MB"), 413


@app.get("/api/health")
def health():
    return jsonify(status="ok", device=str(classifier.device), models=list(MODEL_KEYS))


@app.get("/api/model")
def model_info():
    models = {key: {k: v for k, v in entry.items() if k not in ("model", "layer")}
              for key, entry in classifier.models.items()}
    return jsonify(task=classifier.prep["task"], dataset=classifier.prep["dataset"], models=models,
                   disclaimer=DISCLAIMER)


@app.get("/api/samples")
def samples():
    items = []
    for path in sorted(SAMPLES_DIR.glob("*.png")):
        label = "cardiomegaly" if path.stem.startswith("cardiomegaly") else "no finding"
        items.append({"file": path.name, "label": label, "url": f"/api/samples/{path.name}"})
    return jsonify(items)


@app.get("/api/samples/<path:name>")
def sample_file(name):
    return send_from_directory(SAMPLES_DIR, name)


@app.route("/api/predict", methods=["POST", "OPTIONS"])
def predict():
    if request.method == "OPTIONS":
        return "", 204
    model_key = request.form.get("model", "resnet50")
    if model_key not in MODEL_KEYS:
        return jsonify(error=f"Unknown model. Use one of: {', '.join(MODEL_KEYS)}"), 400

    if "image" in request.files:
        upload = request.files["image"]
        if Path(upload.filename or "").suffix.lower().lstrip(".") not in ALLOWED:
            return jsonify(error="Send a PNG or JPEG image"), 400
        source = upload.stream
    elif request.form.get("sample"):
        path = (SAMPLES_DIR / Path(request.form["sample"]).name)
        if not path.exists():
            return jsonify(error="Sample not found"), 404
        source = path
    else:
        return jsonify(error="Send an image file in the 'image' field"), 400

    try:
        with Image.open(source) as image:
            result = classifier.predict(image, model_key)
    except (UnidentifiedImageError, OSError):
        return jsonify(error="Could not read the image"), 400
    return jsonify(**result, disclaimer=DISCLAIMER)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="CardioIA imaging API")
    parser.add_argument("--host", default="127.0.0.1", help="use 0.0.0.0 to reach it from a phone on the same network")
    parser.add_argument("--port", type=int, default=5001)
    args = parser.parse_args()
    app.run(host=args.host, port=args.port)
