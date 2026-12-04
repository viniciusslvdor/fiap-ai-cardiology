# Imaging API, portal page and mobile app

Code: [`src/vision/`](../../src/vision/) · [`apps/portal/src/pages/Imaging/`](../../apps/portal/src/pages/Imaging/) ·
[`apps/mobile/`](../../apps/mobile/)

## Architecture

```mermaid
flowchart LR
    P[Portal page /imaging<br/>React] -- "POST /api/predict" --> A
    M[Mobile app<br/>React Native / Expo] -- "POST /api/predict" --> A
    A[Flask API<br/>src/vision/api.py] --> I[inference.py<br/>preprocessing + model + Grad-CAM]
    I --> W[(models/*.pt<br/>cxr_models.json)]
```

The trained weights and the decision thresholds come from `notebooks/cxr_cnn_classification.ipynb`. The API
loads both models once at startup (GPU if available, CPU otherwise).

## API

| Route | Use |
|---|---|
| `GET /api/health` | status, device and available models |
| `GET /api/model` | task, dataset, thresholds and test metrics of each model |
| `GET /api/samples` | test images from the NIH dataset for quick demos (`data/images/samples/`) |
| `POST /api/predict` | multipart form: `image` (PNG/JPEG, up to 10 MB) or `sample` (file name), and `model` (`resnet50` or `cnn`) |

Response of `/api/predict` for the sample `cardiomegaly_1.png` (images shortened):

```json
{"model": "ResNet50 fine-tuned", "probability": 0.951, "threshold": 0.501,
 "prediction": "cardiomegaly", "borderline": false,
 "image": "data:image/png;base64,iVBORw0K...", "heatmap": "data:image/png;base64,iVBORw0K...",
 "elapsed_ms": 103.9, "disclaimer": "Academic prototype. Not a medical diagnosis."}
```

The uploaded image goes through the same steps used in training:

1. Converted to grayscale and cropped to a square.
2. Resized to 256 px and then to 224 px.
3. Normalized with the training statistics (or the ImageNet ones for ResNet50).

The Grad-CAM map comes from the last convolutional stage and is returned already blended with the X-ray.
`borderline` is true when the probability is within 0.10 of the threshold. Invalid files, unknown models and
images over 10 MB return a 4xx error with a message.

## Portal page

`/imaging` in the React portal. The user drops an X-ray or chooses one of the test images and selects the model. The page shows:

- the result (*cardiomegaly suspected* or *no cardiomegaly detected*);
- a probability bar with the threshold marked;
- the Grad-CAM map, which can be switched off to see the image exactly as the model received it;
- a table with the test metrics of both models.

The page is loaded only when opened, and the API address comes from `VITE_VISION_API_URL` (default
`http://localhost:5001`).

![Portal imaging page](../../assets/phase4/portal-imaging.png)

## Mobile app

`apps/mobile/` is an Expo (React Native) app with a single screen:

- **API address.** On a phone it is filled in automatically with the IP of the computer running the Expo dev server.
- **Model selection.** ResNet50 or CNN from scratch.
- **Image input.** *Choose image* (gallery), *Take photo* (camera) or one of the test images.
- **Result.** The prediction, the probability bar and the image with or without Grad-CAM.

Permissions for photos and camera are declared in `app.json`. The colors follow the web portal.

<p align="center"><img src="../../assets/phase4/mobile-app.png" alt="Mobile app" width="70%"></p>

*Screens from the web build of the app (`npx expo start --web`), with one of the test images.*

## Tests

- **API.** All routes were tested, including the errors:
  - missing file;
  - text file sent as an image;
  - unknown sample;
  - unknown model;
  - corrupted image.
- **Consistency with training.** For the 8 sample images, the probabilities returned by the API match the
  notebook's test predictions to the third decimal place. The small difference comes from the half-precision
  weights.
- **Speed.** After the first request, which warms up the GPU, a prediction with Grad-CAM takes about 50–110 ms.
- **Front ends.** The portal page and the web build of the mobile app were opened in a browser, analysing a sample
  without console errors (screenshots above). The native app was bundled with Expo, but was not run on a physical
  phone here.

## How to run

```bash
uv run python src/vision/api.py --host 0.0.0.0        # API on port 5001 (0.0.0.0 = reachable from the phone)

cd apps/portal && npm install && npm run dev           # portal → Imaging

cd apps/mobile && npm install && npx expo start        # scan the QR code with Expo Go
```

The phone and the computer must be on the same Wi-Fi network, and the firewall must allow port 5001. To point the
app to another address, set `EXPO_PUBLIC_API_URL` or edit the field on the screen. `npx expo start --web` opens the
same app in the browser.

## Limitations

- No authentication or HTTPS: the API is meant for local demos only.
- Photos of a screen or of printed film differ from the original digital X-rays (glare, perspective, cropping), so
  results on them are less reliable than on the test images.
- The model only answers "cardiomegaly or not". Other findings in the image are ignored.
