import { useEffect, useRef, useState } from 'react';
import Card from '../../components/Card/Card.jsx';
import EmptyState from '../../components/EmptyState/EmptyState.jsx';
import Icon from '../../components/Icon.jsx';
import { analyzeImage, getModelInfo, getSamples, sampleUrl } from '../../services/vision.js';
import styles from './Imaging.module.css';

const MODELS = [
  { key: 'resnet50', label: 'ResNet50 (transfer learning)' },
  { key: 'cnn', label: 'CNN from scratch' },
];

const METRICS = [
  ['accuracy', 'Accuracy'],
  ['precision', 'Precision'],
  ['recall', 'Recall'],
  ['f1', 'F1'],
  ['roc_auc', 'ROC-AUC'],
];

const percent = (value) => `${(value * 100).toFixed(1)}%`;

export default function Imaging() {
  const [model, setModel] = useState('resnet50');
  const [info, setInfo] = useState(null);
  const [samples, setSamples] = useState([]);
  const [apiError, setApiError] = useState('');
  const [source, setSource] = useState(null);
  const [preview, setPreview] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    Promise.all([getModelInfo(), getSamples()])
      .then(([modelInfo, sampleList]) => {
        setInfo(modelInfo);
        setSamples(sampleList);
      })
      .catch(() => setApiError('Imaging API not reachable. Start it with: uv run python src/vision/api.py'));
  }, []);

  useEffect(() => {
    if (!source) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    analyzeImage(source, model)
      .then((data) => !cancelled && setResult(data))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [source, model]);

  useEffect(() => () => preview.startsWith('blob:') && URL.revokeObjectURL(preview), [preview]);

  function chooseFile(file) {
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setError('Choose a PNG or JPEG image.');
      return;
    }
    setResult(null);
    setPreview(URL.createObjectURL(file));
    setSource(file);
  }

  function chooseSample(sample) {
    setResult(null);
    setPreview(sampleUrl(sample));
    setSource(sample);
  }

  const positive = result?.prediction === 'cardiomegaly';

  return (
    <div className={styles.page}>
      {apiError && (
        <p className={styles.apiError}>
          <Icon name="alert" size={18} />
          {apiError}
        </p>
      )}

      <div className={styles.toolbar}>
        <span>
          Chest X-ray classification · <strong>cardiomegaly</strong> vs no finding
        </span>
        <div className={styles.models} role="group" aria-label="Model">
          {MODELS.map((m) => (
            <button
              key={m.key}
              type="button"
              className={m.key === model ? styles.modelActive : undefined}
              onClick={() => setModel(m.key)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.grid}>
        <Card title="Chest X-ray">
          <button
            type="button"
            className={`${styles.dropzone} ${dragging ? styles.dragging : ''}`}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              chooseFile(e.dataTransfer.files[0]);
            }}
          >
            {preview ? (
              <img src={preview} alt="Selected chest X-ray" />
            ) : (
              <span className={styles.dropHint}>
                <Icon name="upload" size={28} />
                <strong>Drop a chest X-ray here</strong>
                <span>or click to choose a PNG / JPEG file</span>
              </span>
            )}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg"
            hidden
            onChange={(e) => chooseFile(e.target.files[0])}
          />

          {samples.length > 0 && (
            <>
              <p className={styles.samplesTitle}>Or try a test image from the NIH dataset</p>
              <div className={styles.samples}>
                {samples.map((s) => (
                  <button
                    key={s.file}
                    type="button"
                    className={source?.file === s.file ? styles.sampleActive : undefined}
                    onClick={() => chooseSample(s)}
                    title={s.label}
                  >
                    <img src={sampleUrl(s)} alt={s.label} />
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </Card>

        <Card
          title="Result"
          actions={
            result && (
              <label className={styles.toggle}>
                <input type="checkbox" checked={showHeatmap} onChange={(e) => setShowHeatmap(e.target.checked)} />
                Grad-CAM
              </label>
            )
          }
        >
          {loading && <p className={styles.muted}>Analyzing…</p>}
          {error && <p className={styles.error}>{error}</p>}
          {!loading && !error && !result && (
            <EmptyState title="No image analyzed" description="Choose an X-ray to see the model's prediction." />
          )}
          {result && !loading && (
            <div className={styles.result}>
              <div className={`${styles.verdict} ${positive ? styles.positive : styles.negative}`}>
                <Icon name={positive ? 'alert' : 'check'} size={22} />
                <div>
                  <strong>{positive ? 'Cardiomegaly suspected' : 'No cardiomegaly detected'}</strong>
                  <span>
                    {result.borderline
                      ? 'Close to the decision threshold: review with care.'
                      : `${result.model} · ${result.elapsed_ms} ms`}
                  </span>
                </div>
              </div>

              <div className={styles.probability}>
                <div className={styles.probabilityLabel}>
                  <span>Probability of cardiomegaly</span>
                  <strong>{percent(result.probability)}</strong>
                </div>
                <div className={styles.track}>
                  <div
                    className={`${styles.fill} ${positive ? styles.fillPositive : ''}`}
                    style={{ width: percent(result.probability) }}
                  />
                  <div className={styles.threshold} style={{ left: percent(result.threshold) }} />
                </div>
                <small>Decision threshold {percent(result.threshold)} (chosen on the validation set)</small>
              </div>

              <img
                className={styles.heatmap}
                src={showHeatmap ? result.heatmap : result.image}
                alt={showHeatmap ? 'Grad-CAM heatmap' : 'Preprocessed X-ray (224 px)'}
              />
              <p className={styles.muted}>
                {showHeatmap
                  ? 'Warmer areas had more influence on the prediction.'
                  : 'Image as seen by the model: grayscale, 224 × 224 px.'}
              </p>
            </div>
          )}
        </Card>
      </div>

      {info && (
        <Card title="Test set performance" noPadding>
          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Model</th>
                  {METRICS.map(([, label]) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries(info.models).map(([key, m]) => (
                  <tr key={key} className={key === model ? styles.rowActive : undefined}>
                    <td>{m.architecture === 'resnet50' ? 'ResNet50 (transfer learning)' : 'CNN from scratch'}</td>
                    {METRICS.map(([metric]) => (
                      <td key={metric}>{m.test_metrics[metric].toFixed(3)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <p className={styles.caption}>
        Models trained on a subset of the NIH ChestX-ray14 dataset. Academic prototype: it does not replace a radiologist
        and must not be used for diagnosis.
      </p>
    </div>
  );
}
