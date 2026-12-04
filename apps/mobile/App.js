import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

const COLORS = {
  primary: '#0f766e',
  primarySoft: '#e6f4f2',
  dark: '#0b1f2e',
  bg: '#f4f7fb',
  border: '#e3e8ef',
  text: '#1b2533',
  muted: '#64748b',
  danger: '#e11d48',
  dangerSoft: '#ffe4ea',
  success: '#15803d',
  successSoft: '#dcfce7',
};

const MODELS = [
  { key: 'resnet50', label: 'ResNet50' },
  { key: 'cnn', label: 'CNN (scratch)' },
];

// On a phone the API runs on the same computer as the Expo dev server, so its address is reused
function defaultApiUrl() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (Platform.OS !== 'web' && host) return `http://${host}:5001`;
  return 'http://localhost:5001';
}

const percent = (value) => `${(value * 100).toFixed(1)}%`;

export default function App() {
  return (
    <SafeAreaProvider>
      <Analyzer />
    </SafeAreaProvider>
  );
}

function Analyzer() {
  const [apiUrl, setApiUrl] = useState(defaultApiUrl());
  const [model, setModel] = useState('resnet50');
  const [samples, setSamples] = useState([]);
  const [image, setImage] = useState(null);
  const [result, setResult] = useState(null);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${apiUrl}/api/samples`)
      .then((r) => r.json())
      .then((list) => {
        setSamples(list);
        setError('');
      })
      .catch(() => setError(`API not reachable at ${apiUrl}`));
  }, [apiUrl]);

  async function analyze(selected, modelKey = model) {
    setLoading(true);
    setError('');
    setResult(null);
    const form = new FormData();
    form.append('model', modelKey);
    if (selected.sample) {
      form.append('sample', selected.sample);
    } else if (Platform.OS === 'web') {
      form.append('image', selected.file);
    } else {
      form.append('image', { uri: selected.uri, name: selected.name, type: selected.type });
    }
    try {
      const response = await fetch(`${apiUrl}/api/predict`, { method: 'POST', body: form });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Request failed');
      setResult(body);
    } catch (err) {
      setError(err.message === 'Network request failed' ? `API not reachable at ${apiUrl}` : err.message);
    } finally {
      setLoading(false);
    }
  }

  async function pick(fromCamera) {
    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Permission denied');
      return;
    }
    const options = { mediaTypes: ['images'], quality: 0.9 };
    const picked = fromCamera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    if (picked.canceled) return;
    const asset = picked.assets[0];
    const selected = {
      uri: asset.uri,
      file: asset.file,
      name: asset.fileName ?? 'xray.jpg',
      type: asset.mimeType ?? 'image/jpeg',
    };
    setImage(selected);
    analyze(selected);
  }

  function chooseSample(sample) {
    const selected = { uri: `${apiUrl}${sample.url}`, sample: sample.file };
    setImage(selected);
    analyze(selected);
  }

  function changeModel(key) {
    setModel(key);
    if (image) analyze(image, key);
  }

  const positive = result?.prediction === 'cardiomegaly';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View style={styles.logo}>
          <Text style={styles.logoText}>♥</Text>
        </View>
        <View>
          <Text style={styles.title}>CardioIA</Text>
          <Text style={styles.subtitle}>Chest X-ray analysis</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.label}>API address</Text>
          <TextInput
            style={styles.input}
            value={apiUrl}
            onChangeText={setApiUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <View style={styles.segment}>
            {MODELS.map((m) => (
              <Pressable
                key={m.key}
                onPress={() => changeModel(m.key)}
                style={[styles.segmentItem, model === m.key && styles.segmentActive]}
              >
                <Text style={[styles.segmentText, model === m.key && styles.segmentTextActive]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.row}>
          <Pressable style={[styles.button, styles.buttonPrimary]} onPress={() => pick(false)}>
            <Text style={styles.buttonPrimaryText}>Choose image</Text>
          </Pressable>
          {Platform.OS !== 'web' && (
            <Pressable style={styles.button} onPress={() => pick(true)}>
              <Text style={styles.buttonText}>Take photo</Text>
            </Pressable>
          )}
        </View>

        {samples.length > 0 && (
          <View>
            <Text style={styles.label}>Test images (NIH dataset)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.samples}>
              {samples.map((s) => (
                <Pressable
                  key={s.file}
                  onPress={() => chooseSample(s)}
                  style={[styles.sample, image?.sample === s.file && styles.sampleActive]}
                >
                  <Image source={{ uri: `${apiUrl}${s.url}` }} style={styles.sampleImage} />
                  <Text style={styles.sampleText} numberOfLines={1}>
                    {s.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {error !== '' && <Text style={styles.error}>{error}</Text>}

        {(image || loading) && (
          <View style={styles.card}>
            {loading && <ActivityIndicator color={COLORS.primary} size="large" style={styles.loading} />}
            {result && !loading && (
              <>
                <View style={[styles.verdict, positive ? styles.verdictPositive : styles.verdictNegative]}>
                  <Text style={[styles.verdictTitle, { color: positive ? '#881337' : '#14532d' }]}>
                    {positive ? 'Cardiomegaly suspected' : 'No cardiomegaly detected'}
                  </Text>
                  <Text style={[styles.verdictSub, { color: positive ? '#881337' : '#14532d' }]}>
                    {result.borderline ? 'Close to the threshold: review with care' : result.model}
                  </Text>
                </View>

                <View style={styles.probabilityRow}>
                  <Text style={styles.muted}>Probability of cardiomegaly</Text>
                  <Text style={styles.probability}>{percent(result.probability)}</Text>
                </View>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.fill,
                      { width: percent(result.probability), backgroundColor: positive ? COLORS.danger : '#22c55e' },
                    ]}
                  />
                  <View style={[styles.threshold, { left: percent(result.threshold) }]} />
                </View>
                <Text style={styles.small}>Threshold {percent(result.threshold)}</Text>

                <Image
                  source={{ uri: showHeatmap ? result.heatmap : result.image }}
                  style={styles.result}
                  resizeMode="contain"
                />
                <View style={styles.switchRow}>
                  <Text style={styles.muted}>Show Grad-CAM heatmap</Text>
                  <Switch
                    value={showHeatmap}
                    onValueChange={setShowHeatmap}
                    trackColor={{ true: COLORS.primary, false: COLORS.border }}
                  />
                </View>
              </>
            )}
            {!result && !loading && image && (
              <Image source={{ uri: image.uri }} style={styles.result} resizeMode="contain" />
            )}
          </View>
        )}

        <Text style={styles.disclaimer}>
          Academic prototype trained on the NIH ChestX-ray14 dataset. It does not replace a medical evaluation.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.dark },
  scroll: { backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
    backgroundColor: COLORS.dark,
  },
  logo: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.danger,
  },
  logoText: { color: '#fff', fontSize: 20 },
  title: { color: '#fff', fontSize: 18, fontWeight: '700' },
  subtitle: { color: '#cbd5e1', fontSize: 13 },
  content: { padding: 16, gap: 14 },
  card: {
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    backgroundColor: '#fff',
  },
  label: { fontSize: 13, fontWeight: '600', color: COLORS.muted, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: COLORS.text,
  },
  segment: { flexDirection: 'row', padding: 3, borderRadius: 999, backgroundColor: COLORS.bg },
  segmentItem: { flex: 1, paddingVertical: 8, borderRadius: 999, alignItems: 'center' },
  segmentActive: { backgroundColor: COLORS.primary },
  segmentText: { fontSize: 13, fontWeight: '600', color: COLORS.muted },
  segmentTextActive: { color: '#fff' },
  row: { flexDirection: 'row', gap: 10 },
  button: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: '#fff',
  },
  buttonPrimary: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  buttonText: { fontWeight: '600', color: COLORS.text },
  buttonPrimaryText: { fontWeight: '600', color: '#fff' },
  samples: { gap: 10 },
  sample: { width: 84, padding: 3, borderWidth: 2, borderColor: 'transparent', borderRadius: 10 },
  sampleActive: { borderColor: COLORS.primary },
  sampleImage: { width: 74, height: 74, borderRadius: 8, backgroundColor: '#000' },
  sampleText: { marginTop: 4, fontSize: 11, color: COLORS.muted, textAlign: 'center' },
  error: { color: COLORS.danger, fontSize: 14 },
  loading: { marginVertical: 40 },
  verdict: { padding: 12, borderRadius: 10, borderWidth: 1 },
  verdictPositive: { backgroundColor: COLORS.dangerSoft, borderColor: '#fecdd3' },
  verdictNegative: { backgroundColor: COLORS.successSoft, borderColor: '#bbf7d0' },
  verdictTitle: { fontSize: 17, fontWeight: '700' },
  verdictSub: { fontSize: 13, marginTop: 2 },
  probabilityRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  probability: { fontSize: 20, fontWeight: '700', color: COLORS.text },
  track: { height: 12, borderRadius: 999, backgroundColor: COLORS.bg },
  fill: { height: 12, borderRadius: 999 },
  threshold: { position: 'absolute', top: -4, width: 2, height: 20, backgroundColor: COLORS.text },
  small: { fontSize: 12, color: COLORS.muted },
  result: { width: '100%', aspectRatio: 1, borderRadius: 10, backgroundColor: '#000' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  muted: { fontSize: 14, color: COLORS.muted },
  disclaimer: { fontSize: 12, color: COLORS.muted, textAlign: 'center', marginTop: 4 },
});
