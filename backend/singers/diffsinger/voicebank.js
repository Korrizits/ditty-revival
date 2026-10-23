import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseYaml } from './yaml.js';

// Reads an OpenUtau-format DiffSinger voicebank (the folder holding
// dsconfig.yaml) and its vocoder (the folder holding vocoder.yaml).
export function loadVoicebank(dir, { vocoderDir, speaker, language } = {}) {
  const configPath = join(dir, 'dsconfig.yaml');
  if (!existsSync(configPath)) throw new Error(`No dsconfig.yaml in ${dir}`);
  const config = parseYaml(readFileSync(configPath, 'utf8'));

  const vocDir = findVocoder(dir, config, vocoderDir);
  const vocoder = parseYaml(readFileSync(join(vocDir, 'vocoder.yaml'), 'utf8'));

  const sampleRate = Number(config.sample_rate ?? vocoder.sample_rate ?? 44100);
  const hopSize = Number(config.hop_size ?? vocoder.hop_size ?? 512);
  if (Number(vocoder.sample_rate ?? sampleRate) !== sampleRate || Number(vocoder.hop_size ?? hopSize) !== hopSize) {
    throw new Error('Vocoder sample_rate/hop_size do not match the voicebank');
  }

  return {
    dir,
    config,
    acousticPath: join(dir, config.acoustic ?? 'acoustic.onnx'),
    vocoderPath: join(vocDir, vocoder.model ?? 'model.onnx'),
    sampleRate,
    hopSize,
    frameSec: hopSize / sampleRate,
    phonemes: loadPhonemes(join(dir, config.phonemes ?? 'phonemes.txt')),
    languageId: loadLanguageId(dir, config, language),
    speakerEmbed: loadSpeaker(dir, config, speaker),
  };
}

function findVocoder(dir, config, override) {
  const candidates = [override, join(dir, 'dsvocoder'), config.vocoder && join(dir, String(config.vocoder))].filter(Boolean);
  for (const c of candidates) if (existsSync(join(c, 'vocoder.yaml'))) return c;
  throw new Error(
    `No vocoder found. The voicebank asks for "${config.vocoder}". Set DS_VOCODER to the folder containing its vocoder.yaml ` +
      '(OpenUtau keeps shared vocoders in its Dependencies folder).',
  );
}

// phonemes.txt has one phoneme per line (line number = token id);
// newer voicebanks use phonemes.json ({"phoneme": id}).
function loadPhonemes(path) {
  const map = new Map();
  if (path.endsWith('.json')) {
    for (const [ph, id] of Object.entries(JSON.parse(readFileSync(path, 'utf8')))) map.set(ph, id);
  } else {
    readFileSync(path, 'utf8')
      .split(/\r?\n/)
      .forEach((ph, i) => {
        if (ph.trim()) map.set(ph.trim(), i);
      });
  }
  return map;
}

function loadLanguageId(dir, config, language = 'en') {
  if (!config.use_lang_id) return null;
  const path = join(dir, config.languages ?? 'languages.json');
  const langs = JSON.parse(readFileSync(path, 'utf8'));
  if (!(language in langs)) throw new Error(`Voicebank has no "${language}" language; it has: ${Object.keys(langs).join(', ')}`);
  return langs[language];
}

// Speaker embeddings are raw float32 files named <speaker>.emb.
function loadSpeaker(dir, config, speaker) {
  const speakers = config.speakers ?? [];
  if (speakers.length === 0) return null;
  const name = speaker ?? speakers[0];
  if (!speakers.includes(name)) throw new Error(`Unknown speaker "${name}"; available: ${speakers.join(', ')}`);
  const buf = readFileSync(join(dir, `${name}.emb`));
  return new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

// Maps an ARPAbet phoneme to the voicebank's token id, trying the
// language-prefixed form ("en/aa") multilingual voicebanks use.
export function tokenFor(vb, ph, language = 'en') {
  const tries = ph === 'SP' || ph === 'AP' ? [ph] : [`${language}/${ph}`, ph, ...(FALLBACKS[ph] ?? []).flatMap((f) => [`${language}/${f}`, f])];
  for (const t of tries) if (vb.phonemes.has(t)) return vb.phonemes.get(t);
  throw new Error(`Voicebank has no phoneme for "${ph}" (tried ${tries.join(', ')})`);
}

const FALLBACKS = { ax: ['ah'], dx: ['t', 'd'], hh: ['h'], er: ['r'], zh: ['sh'] };
