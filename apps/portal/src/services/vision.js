/** Client for the imaging API (src/vision/api.py). */

export const VISION_API = (import.meta.env.VITE_VISION_API_URL ?? 'http://localhost:5001').replace(/\/$/, '');

async function request(path, options) {
  const response = await fetch(`${VISION_API}${path}`, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
  return body;
}

export const getModelInfo = () => request('/api/model');
export const getSamples = () => request('/api/samples');
export const sampleUrl = (sample) => `${VISION_API}${sample.url}`;

/** source: a File chosen by the user or a sample { file } from getSamples(). */
export function analyzeImage(source, model) {
  const form = new FormData();
  form.append('model', model);
  if (source instanceof File) form.append('image', source);
  else form.append('sample', source.file);
  return request('/api/predict', { method: 'POST', body: form });
}
