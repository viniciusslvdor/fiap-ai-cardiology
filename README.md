# FIAP - Faculdade de Informática e Administração Paulista

<p align="center">
<a href= "https://www.fiap.com.br/"><img src="assets/branding/logo-fiap.png" alt="FIAP - Faculdade de Informática e Admnistração Paulista" border="0" width=40% height=40%></a>
</p>

<br>

# CardioIA


## Member:
- Vinicius Salvador

## Professors:
### Tutor
- Leonardo Ruiz Orabona
### Coordinator
- André Godoi

## Description

**CardioIA** is the academic project of FIAP's AI course (PBL methodology) that progressively builds a digital platform simulating a modern cardiology practice. It combines clinical data, Natural Language Processing, Machine Learning, deep learning and a web portal to support triage, diagnosis and patient follow-up.

## What is in the project

### Datasets

- **Numeric patient data:** 920 patients from the 4 databases of the [UCI Heart Disease Data Set](https://archive.ics.uci.edu/dataset/45/heart+disease) (Cleveland, Hungary, Switzerland and Long Beach), combined into `data/processed/cardioai_numeric_dataset.csv` (age, sex, chest pain type, blood pressure, cholesterol, max heart rate, exercise-induced angina, ST depression and diagnosis). The most clinically relevant variables are the classic risk factors (age, sex, blood pressure, cholesterol), the ischemia symptoms (chest pain type, exercise-induced angina) and the stress-test results (max heart rate, ST depression). An exploratory analysis is in `notebooks/eda_numeric_dataset.ipynb`.
- **Medical texts:** William Harvey's *Motion of the Heart* (1628, Project Gutenberg) and the ERICO study editorial on coronary disease in Brazil (Arq. Bras. Cardiol., 2021, via PubMed Central), in `data/text/`.
- **Chest X-rays:** 150 images (PA/AP views) from the [COVID-19 Image Data Collection](https://github.com/ieee8023/covid-chestxray-dataset), with metadata (finding, sex, age, license) in `data/images/images_metadata.csv`. The images themselves are in the [shared folder](https://drive.google.com/drive/folders/1Rnyb5qoJ4UAI7IpOl44qkLuWHbx4s8Bs?usp=sharing).
- **ECG heartbeats:** [ECG Heartbeat Categorization](https://www.kaggle.com/datasets/shayanfazeli/heartbeat) (MIT-BIH and PTB), downloaded by script into `data/raw/ecg/` (~580 MB, not versioned).
- **Chest X-rays for cardiomegaly:** 6,940 images from [NIH ChestX-ray14](https://nihcc.app.box.com/v/ChestXray-NIHCC) (2,776 with cardiomegaly and 4,164 with no finding). They are extracted from the official files and resized by `notebooks/cxr_preprocessing.ipynb` into `data/images/nih_cxr/` (~210 MB, not versioned). The split per patient is in `data/processed/cxr_manifest.csv`, and 8 test images are in `data/images/samples/`.
- **Simulated NLP data:** 10 patient reports, a 43-row symptom → condition knowledge map, a table of symptom spelling variants and 121 sentences labeled `low risk` / `high risk`, all in `data/text/`.

### Symptom extraction (NLP)

`src/nlp/symptom_extraction.py` reads the patient reports, normalizes the text (lowercase, no accents or punctuation, simple plural handling), finds the symptoms of the knowledge map and their variants as word sequences, and ranks the most likely conditions by the number of matching symptoms. It is rule-based, with no external library or LLM. In the 10 reports it found 2 to 4 symptoms each and gave at least one suggestion for all of them (output in `results/nlp/extraction_results.csv`). It does not handle negation and only recognizes the registered expressions.

### Risk classifier (TF-IDF + Logistic Regression)

`notebooks/risk_classifier.ipynb` turns each sentence into a TF-IDF vector (unigrams + bigrams) and trains a Logistic Regression to predict whether a patient's description is **low risk** or **high risk**. With a stratified 80/20 split it reached **0.920 accuracy** and **1.000 recall for high risk** on the test set, and **0.867 mean accuracy** in 5-fold cross-validation. The notebook also tests new sentences, analyzes the decision threshold and shows the model's bias: it learns writing patterns (its strongest high-risk word is "and"), not medicine. `src/nlp/risk_classifier.py` runs the same pipeline from the terminal.

### ECG heartbeat classifier (Keras MLP)

`notebooks/ecg_mlp_classifier.ipynb` classifies single ECG heartbeats, each represented by 187 signal values (the dataset has signals, not images). Two MLP neural networks are trained (`Dense 128 → 64 → Dropout → 32`, with normalization, class weights and early stopping):

| Model | Predicts | Accuracy | F1 |
|---|---|---|---|
| PTB | whether a heartbeat is **normal or abnormal** (sigmoid output) | 0.9615 | 0.9733 |
| MIT-BIH | the **heartbeat type**: normal, supraventricular, ventricular, fusion or unknown (softmax output) | 0.9728 | 0.865 (macro) |

Charts and metrics are saved in `results/ecg/`. The PTB model shows mild overfitting (99.2% train vs 96.2% test accuracy), and in MIT-BIH the rare classes are harder (22% of supraventricular beats are classified as normal).

### Web portal (React)

`apps/portal/` is a React + Vite app with a simulated login (fake JWT in `localStorage`) and protected routes, a dashboard (total patients, scheduled appointments, appointments today, high-risk cases), a patient table with search and risk filter, an appointment form with validation, a real-time monitoring page for the wearable and a chest X-ray analysis page. It uses Context API, `useState`, `useEffect`, `useContext` and `useReducer`, a fake API backed by local JSON, CSS Modules and a responsive layout.

<p align="center">
<img src="assets/demo.png" alt="CardioIA portal dashboard" width="100%">
</p>

### IoT wearable (ESP32 + Wokwi)

A simulated cardiac wearable built on an ESP32 in Wokwi. Sensors: DHT22 (temperature and humidity), a push button
used as a pulse sensor (each press is a heartbeat, key `B`), a potentiometer that sets a simulated heart rate while
the button is idle, and an MPU6050 accelerometer (movement and falls). A slide switch simulates the network, and two
LEDs show the connection and alert states.

- `iot/esp32-edge/` processes the data on the device. Each reading is checked against the limits (above 120 or below
  50 bpm, 38 °C or more, below 35 °C, fall) and stored in a 4,000-reading buffer (16 bytes each). When the simulated
  Wi-Fi is on, the stored readings are sent through `Serial.println` and removed. During long outages the buffer
  lowers its resolution instead of dropping the oldest data: 24 h offline are kept at about one reading every 32 s,
  with every alert. An optional SPIFFS copy (`USE_SPIFFS 1`) is available for a physical ESP32.
- `iot/esp32-mqtt/` publishes the readings over MQTT (PubSubClient, `broker.hivemq.com`):
  - JSON readings go to `cardioia/vs26/P001/vitals`;
  - `online`/`offline` (Last Will) goes to `.../status`.

  Readings recorded while offline are published when the connection returns, with their age, so they are plotted
  at the right time.

Details: [edge computing](docs/phase3/edge_computing.md) · [MQTT and dashboard](docs/phase3/mqtt_dashboard.md).

Wokwi: [*edge project link*](https://wokwi.com/projects/479792054499838977) and [*MQTT project link*](https://wokwi.com/projects/479792384566470657)

### Real-time monitoring

The wearable data can be followed in two places, both subscribed to the same MQTT topics:

- **Portal page** (`/monitoring` in `apps/portal/`). It connects to the broker from the browser (MQTT over WebSocket) and shows:
  - an alert banner;
  - heart rate, temperature, movement and device status cards;
  - heart rate and temperature charts with limit lines (1, 5 or 15 min);
  - the list of recent alerts.

  Readings recorded while offline are placed at their capture time.
- **Node-RED dashboard** (`iot/node-red/flows.json`, Node-RED 4 + `@flowfuse/node-red-dashboard`). It validates the
  messages, checks the limits again and shows charts, gauges, an alert indicator and notifications
  ([screenshot](assets/phase3/node-red-dashboard.png)).

<p align="center">
<img src="assets/phase3/portal-monitoring.png" alt="CardioIA portal monitoring page with an active alert" width="100%">
</p>

### Monitoring API and e-mail alerts

`src/monitoring/` has a FastAPI service that stores the readings (`POST /api/vitals`, duplicates ignored), a REST
client and a monitor that:

- reads the new readings (`GET /api/vitals?after_id=`);
- evaluates each patient's recent history (tachycardia, bradycardia, fever, hypothermia, fall, no movement);
- sends an e-mail on high risk (SMTP, or a `.eml` file in `results/monitoring/outbox/`);
- records the alert (`POST /api/alerts`).

In the demo with 5 simulated patients it generated 7 e-mails and ignored an isolated 126 bpm spike. Node-RED can
forward the ESP32 readings to the same API. Details: [REST API and alerts](docs/phase3/rest_api_alerts.md).

### Neuromorphic ECG classifier (LIF)

`notebooks/neuromorphic_lif_vs_logreg.ipynb` compares a logistic regression with a 200-neuron leaky
integrate-and-fire network on the PTB heartbeats:

| Model | Clean test data | Noise σ = 0.2 |
|---|---|---|
| Logistic regression | 0.786 accuracy | 0.603 |
| LIF network | 0.867 accuracy (ROC-AUC 0.937) | 0.706 |
| Same features without spikes | 0.946 accuracy | 0.411 |

The LIF network was the most robust model under noise, with under 1% of neurons active per step. The model without
spikes scored higher on clean data but collapsed with noise. Details:
[comparison](docs/phase3/neuromorphic_comparison.md) · video: *YouTube link*.

### Chest X-ray classifier (CNN)

Detects **cardiomegaly** (enlarged heart) in chest X-rays from NIH ChestX-ray14, with PyTorch on the GPU. The
notebooks also run on Google Colab.

- `notebooks/cxr_preprocessing.ipynb` builds the dataset:
  - cleans the metadata;
  - selects the subset and splits it **by patient** (70/15/15);
  - extracts only the selected images from the 42 GB of official files;
  - converts them to 8-bit grayscale and resizes them from 1024 to 256 px;
  - computes the normalization and defines the augmentation (rotation, zoom, shift, brightness and contrast, without
    horizontal flip).
- `notebooks/cxr_cnn_classification.ipynb` trains and compares three models on the same test set (970 images):

| Model | Accuracy | Precision | Recall | F1 | ROC-AUC |
|---|---|---|---|---|---|
| CNN from scratch (5 conv blocks, 2.4 M weights) | 0.825 | 0.724 | 0.842 | 0.779 | 0.915 |
| ResNet50, frozen (feature extraction) | 0.684 | 0.550 | 0.749 | 0.634 | 0.767 |
| ResNet50, fine-tuned (transfer learning) | **0.835** | **0.735** | **0.859** | **0.792** | **0.915** |

- **ResNet50, fine-tuned.** The best model, but only after strong regularization: it memorized the training set within a few epochs.
- **CNN from scratch.** It reached the same ROC-AUC with 10 times fewer weights.
- **Grad-CAM.** The maps show the models focusing on the cardiac silhouette.
- **Outputs.** The weights and thresholds are in `models/`, and the figures and metrics in `results/vision/`.

Details: [preprocessing](docs/phase4/preprocessing.md) · [CNN classification](docs/phase4/cnn_classification.md).

### Bias and fairness of the X-ray model

`notebooks/cxr_fairness.ipynb` analyses the dataset's limitations and the fine-tuned ResNet50's performance by sex,
age group and view position.

- **Metrics.** Demographic parity, disparate impact, equal opportunity, equalized odds and predictive parity, with bootstrap confidence intervals.
- **Largest disparity: age.** Patients aged 60+ have their cardiomegaly missed 3 times more often than those under 40 (sensitivity 0.763 vs 0.921).
- **View position.** AP (bedside) images double the false alarms.
- **Mitigation.** A threshold per age group, chosen on validation, cut the sensitivity gap from 0.157 to 0.089 without losing accuracy.

Details: [fairness report](docs/phase4/fairness.md).

### Imaging page and mobile app

A Flask API (`src/vision/api.py`) loads both models. It returns the probability of cardiomegaly, the decision and a
Grad-CAM map for any X-ray sent to it. Two front ends use it:

- **Portal page** (`/imaging` in `apps/portal/`):
  - upload or one of the test images;
  - choice of model;
  - result with a probability bar and a Grad-CAM toggle;
  - the test metrics of both models.
- **Mobile app** (`apps/mobile/`, React Native with Expo): the same analysis from the phone's gallery or camera. On a phone, it finds the API on the same Wi-Fi network automatically.

<p align="center">
<img src="assets/phase4/portal-imaging.png" alt="CardioIA portal imaging page" width="100%">
</p>

<p align="center">
<img src="assets/phase4/mobile-app.png" alt="CardioIA mobile app" width="60%">
</p>

Details: [API, portal page and app](docs/phase4/imaging_app.md) · video: *YouTube link*.

## Folder structure

```
cardioai/
├── data/
│   ├── raw/              # original sources (UCI heart-disease files; ECG CSVs, not versioned)
│   ├── processed/        # combined numeric dataset, chest X-ray manifest and preprocessing settings
│   ├── text/             # medical texts and NLP datasets
│   └── images/           # chest X-ray samples + metadata (NIH subset not versioned)
├── src/
│   ├── data_collection/  # scripts that download/build the datasets
│   ├── nlp/              # symptom extraction and risk classifier
│   ├── monitoring/       # REST API, client, risk rules and e-mail alerts
│   └── vision/           # Flask API and inference (CNN + Grad-CAM)
├── iot/
│   ├── esp32-edge/       # ESP32 sketch + Wokwi diagram: local processing and offline buffer
│   ├── esp32-mqtt/       # ESP32 sketch + Wokwi diagram: MQTT
│   └── node-red/         # Node-RED flow (dashboard)
├── notebooks/            # EDA, risk, ECG, LIF and chest X-ray (preprocessing, CNNs, fairness) notebooks
├── models/               # trained chest X-ray CNNs (weights + thresholds)
├── apps/
│   ├── portal/           # React + Vite portal
│   └── mobile/           # React Native (Expo) app
├── docs/                 # reports (phase3/: IoT and API; phase4/: computer vision)
├── results/              # generated outputs (nlp/, ecg/, monitoring/, neuromorphic/, vision/)
├── assets/               # FIAP logo and screenshots
├── pyproject.toml        # Python dependencies (uv)
└── uv.lock
```

## How to run

Requirements: Python 3.13+, [uv](https://docs.astral.sh/uv/) and, for the portal, Node.js 18+. Run everything from the repository root.

```bash
uv sync                                                  # installs the Python environment

uv run python src/data_collection/build_dataset.py       # builds the numeric dataset from the UCI files
uv run python src/data_collection/download_images.py     # downloads the chest X-ray sample
uv run python src/data_collection/download_ecg.py        # downloads the ECG dataset

uv run python src/nlp/symptom_extraction.py              # symptom extraction (--csv saves results/nlp/)
uv run python src/nlp/risk_classifier.py                 # risk classifier (--sentence "..." to test a sentence)
uv run jupyter notebook                                  # opens the notebooks (saved already executed)

cd apps/portal && npm install && npm run dev             # portal at http://localhost:5173

uv run python src/monitoring/run_demo.py                 # monitoring API + risk rules + e-mail demo

uv run python src/vision/api.py --host 0.0.0.0           # chest X-ray API at http://localhost:5001
cd apps/mobile && npm install && npx expo start          # mobile app (Expo Go, or press w for the browser)
```

**Chest X-ray notebooks.** Run them in order: `cxr_preprocessing` (extracts the 6,940 images, about 10 minutes
with a good connection), `cxr_cnn_classification` (a few minutes on a GPU) and `cxr_fairness`. The API and the
portal page only need the trained models already saved in `models/`. On Colab, use a GPU runtime and run the three
notebooks in the same session.

**ESP32 in Wokwi.** On [wokwi.com](https://wokwi.com) create a new ESP32 project and replace `sketch.ino` and
`diagram.json` with the files of `iot/esp32-edge/` (or `iot/esp32-mqtt/`), and add the libraries listed in
`libraries.txt` (Library Manager). Slide the switch left to go offline and right to sync; type `s` in the Serial
Monitor for buffer statistics. Locally, `pio run -d iot/esp32-mqtt` builds the firmware for the Wokwi VS Code
extension (`wokwi.toml`).

**Node-RED.** `npm install -g node-red`, run `node-red`, install `@flowfuse/node-red-dashboard` in *Manage palette*,
import `iot/node-red/flows.json` and open `http://localhost:1880/dashboard/cardioia`. To also send the readings to the
REST API, start the API (`uv run python src/monitoring/api.py`) and Node-RED with `CARDIOIA_API_URL=http://127.0.0.1:8000`.

**Real e-mails.** Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `ALERT_EMAIL_TO` before running the
monitor (e.g. Gmail with an app password); without them the e-mails are saved as `.eml` files.

If the ECG download fails with a credentials error, an invalid `~/.kaggle/kaggle.json` is usually the cause: fix it with a valid Kaggle token or download the dataset manually into `data/raw/ecg/`.

## Ethics, governance and limitations

- **Simulated or public data only.** The NLP reports, labeled sentences and portal patients were written for teaching purposes; no real patient data is collected.
- **No clinical validation.** High metrics on academic datasets do not mean clinical performance, and any real use would need medical supervision and regulatory approval.
- **Bias.** The UCI data mixes 4 institutions with very different disease prevalence (from about 36% in Hungary to 93% in Switzerland) and has missing values; the X-ray sample is ~75% COVID-19/viral pneumonia; the ECG data comes from few patients and is split by heartbeat, not by patient (optimistic results); the risk classifier learns writing patterns from a small, non-diverse set of sentences.
- **Errors matter.** False negatives (a severe case treated as mild) are the most dangerous error, which is why the high-risk recall is analyzed; false positives cause unnecessary alarms.
- **Privacy.** Health data is sensitive personal data under Brazil's LGPD; the portal's authentication is simulated and offers no real security.
- **Medical images.** The chest X-ray models were trained on one US hospital's data, with labels mined from reports. They perform worse for older patients and give more false alarms on AP images (see the fairness report), and the API, portal page and app are demos without authentication. They support, and never replace, a radiologist.
- **IoT security.** The IoT prototype uses the public HiveMQ broker without TLS or login, so anyone can read or publish on its topics; only a pseudonymous patient ID is sent. Real use would need TLS (port 8883), per-device credentials and topic ACLs, as discussed in the MQTT report. The REST API and the Node-RED dashboard have no authentication either.

## Data sources and licenses

- UCI Heart Disease — Janosi, A., Steinbrunn, W., Pfisterer, M., & Detrano, R. (1989), CC BY 4.0. https://doi.org/10.24432/C52P4X
- Harvey, W. *An Anatomical Disquisition on the Motion of the Heart & Blood in Animals* — Project Gutenberg, public domain. https://www.gutenberg.org/ebooks/67065
- Marinho, F. (2021). ERICO study editorial, *Arquivos Brasileiros de Cardiologia* 117(5) — CC BY. https://pmc.ncbi.nlm.nih.gov/articles/PMC8682102/
- Cohen, J. P., Morrison, P., & Dao, L. (2020). COVID-19 Image Data Collection — per-image licenses (mostly CC BY-NC-SA / CC BY-NC-ND), listed in the metadata CSV. https://arxiv.org/abs/2003.11597
- Kachuee, M., Fazeli, S., & Sarrafzadeh, M. (2018). ECG Heartbeat Categorization, derived from the MIT-BIH Arrhythmia and PTB Diagnostic ECG databases (PhysioNet) — not redistributed here.
- Wang, X., Peng, Y., Lu, L., Lu, Z., Bagheri, M., & Summers, R. M. (2017). ChestX-ray8: Hospital-scale chest X-ray database and benchmarks. *CVPR 2017*. Data provided by the NIH Clinical Center (https://nihcc.app.box.com/v/ChestXray-NIHCC); only 8 resized test images are redistributed here.
- ResNet50 ImageNet weights from torchvision (BSD-3-Clause).

## License

<img style="height:22px!important;margin-left:3px;vertical-align:text-bottom;" src="https://mirrors.creativecommons.org/presskit/icons/cc.svg?ref=chooser-v1"><img style="height:22px!important;margin-left:3px;vertical-align:text-bottom;" src="https://mirrors.creativecommons.org/presskit/icons/by.svg?ref=chooser-v1"><p xmlns:cc="http://creativecommons.org/ns#" xmlns:dct="http://purl.org/dc/terms/"><a property="dct:title" rel="cc:attributionURL" href="https://github.com/agodoi/template">FIAP GIT MODEL</a> by <a rel="cc:attributionURL dct:creator" property="cc:attributionName" href="https://fiap.com.br">Fiap</a> is licensed under <a href="http://creativecommons.org/licenses/by/4.0/?ref=chooser-v1" target="_blank" rel="license noopener noreferrer" style="display:inline-block;">Attribution 4.0 International</a>.</p>
