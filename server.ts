import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_TEXT = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum tersedia di Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 503, message: 'Kunci API Gemini belum dikonfigurasi di panel Settings > Secrets.' };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return { status: 403, message: 'Akses API Gemini ditolak. Periksa API key di Settings > Secrets.' };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return { status: 429, message: 'Kuota API Gemini sedang penuh. Coba beberapa saat lagi.' };
  }
  return { status: 500, message: raw || 'Terjadi kesalahan saat memproses analitik AI.' };
}

const app = express();
app.use(express.json({ limit: '6mb' }));

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// 1. AI Class & School Performance Analytics for Teachers / Admin
app.post('/api/ai/class-analytics', async (req, res) => {
  try {
    const { scopeLabel, metrics } = req.body as {
      scopeLabel?: string;
      metrics?: Record<string, unknown>;
    };
    if (!metrics || typeof metrics !== 'object') {
      res.status(400).json({ error: 'Data metrik ujian wajib dikirim.' });
      return;
    }

    const ai = getGeminiClient();
    const prompt = `Anda adalah konsultan evaluasi pendidikan dan psikometri senior untuk sekolah di Indonesia.
Analisis ringkasan data hasil ujian berikut untuk cakupan "${String(scopeLabel || 'Seluruh Kelas').slice(0, 80)}":
${JSON.stringify(metrics).slice(0, 8000)}

Susun laporan analitik performa siswa dalam Bahasa Indonesia yang formal, tajam, padat, dan langsung dapat ditindaklanjuti guru dan wali kelas.
Jangan mengarang nama siswa atau angka di luar data yang diberikan. Panjang tiap bagian maksimal 3-4 kalimat efektif.`;

    const response = await ai.models.generateContent({
      model: MODEL_TEXT,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: 'Ringkasan eksekutif performa akademik & integritas ujian.',
            },
            strengths: {
              type: Type.STRING,
              description: 'Keunggulan utama mata pelajaran, kelas, atau kepatuhan anti-kecurangan.',
            },
            risks: {
              type: Type.STRING,
              description: 'Area risiko nilai di bawah KKM atau anomali pelanggaran layar.',
            },
            recommendations: {
              type: Type.STRING,
              description: 'Langkah tindak lanjut konkret untuk guru, remedial, dan pengawasan.',
            },
          },
          required: ['summary', 'strengths', 'risks', 'recommendations'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json({
      summary: String(parsed.summary || '').slice(0, 1900),
      strengths: String(parsed.strengths || '').slice(0, 1100),
      risks: String(parsed.risks || '').slice(0, 1100),
      recommendations: String(parsed.recommendations || '').slice(0, 1400),
    });
  } catch (err) {
    const mapped = extractErrorMessage(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 2. Automatic Progress Report Summary for Parents (Orang Tua)
app.post('/api/ai/parent-report', async (req, res) => {
  try {
    const { studentName, className, averageScore, examsCompleted, integrityScore, subjects } = req.body as {
      studentName?: string;
      className?: string;
      averageScore?: number;
      examsCompleted?: number;
      integrityScore?: number;
      subjects?: Array<{ subject: string; score: number; violations: number }>;
    };

    if (!studentName) {
      res.status(400).json({ error: 'Nama siswa wajib diisi.' });
      return;
    }

    const ai = getGeminiClient();
    const prompt = `Tuliskan laporan perkembangan belajar untuk orang tua/wali murid dalam Bahasa Indonesia yang santun, hangat, objektif, dan memotivasi.
Data siswa:
- Nama: ${String(studentName).slice(0, 100)}
- Kelas: ${String(className || '-').slice(0, 32)}
- Rata-rata nilai: ${Number(averageScore ?? 0).toFixed(1)}
- Ujian selesai: ${Number(examsCompleted ?? 0)}
- Skor integritas ujian: ${Number(integrityScore ?? 100).toFixed(0)}%
- Rincian mata pelajaran: ${JSON.stringify((subjects || []).slice(0, 12))}

Berikan 2 bagian singkat (masing-masing 2-3 kalimat): ringkasan perkembangan (aiSummary) dan saran pendampingan belajar di rumah (recommendation).`;

    const response = await ai.models.generateContent({
      model: MODEL_TEXT,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            aiSummary: { type: Type.STRING },
            recommendation: { type: Type.STRING },
          },
          required: ['aiSummary', 'recommendation'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json({
      aiSummary: String(parsed.aiSummary || '').slice(0, 1100),
      recommendation: String(parsed.recommendation || '').slice(0, 750),
    });
  } catch (err) {
    const mapped = extractErrorMessage(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 3. Multimodal Face Verification during Exam Proctor Check
app.post('/api/ai/verify-face', async (req, res) => {
  try {
    const { imageBase64, mimeType, studentName } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      studentName?: string;
    };

    if (!imageBase64 || typeof imageBase64 !== 'string' || imageBase64.length < 100) {
      res.status(400).json({ error: 'Gambar tangkapan kamera tidak valid.' });
      return;
    }

    const allowedMime = mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z]+;base64,/, '');

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: MODEL_TEXT,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: allowedMime,
              data: cleanBase64,
            },
          },
          {
            text: `Anda adalah sistem pengawas verifikasi kehadiran wajah ujian sekolah untuk peserta "${String(studentName || 'Siswa').slice(0, 80)}".
Periksa tangkapan kamera ini secara objektif:
1. Apakah tepat SATU wajah manusia terlihat jelas menghadap layar?
2. Apakah pencahayaan cukup memadai?
3. Apakah terlihat indikasi lebih dari satu orang atau perangkat ponsel diangkat ke depan kamera?

Kembalikan JSON dengan:
- verified: true hanya jika faceCount == 1 dan wajah cukup jelas tanpa orang kedua/ponsel mencurigakan.
- faceCount: perkiraan jumlah wajah (integer).
- confidence: skor keyakinan 0-100.
- note: catatan singkat Bahasa Indonesia (maks 180 karakter).`,
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verified: { type: Type.BOOLEAN },
            faceCount: { type: Type.INTEGER },
            confidence: { type: Type.NUMBER },
            note: { type: Type.STRING },
          },
          required: ['verified', 'faceCount', 'confidence', 'note'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json({
      verified: Boolean(parsed.verified),
      faceCount: Number(parsed.faceCount ?? 0),
      confidence: Math.max(0, Math.min(100, Math.round(Number(parsed.confidence ?? 0)))),
      note: String(parsed.note || 'Verifikasi selesai.').slice(0, 220),
    });
  } catch (err) {
    const mapped = extractErrorMessage(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// 4. AI Question Bank Generator for Teachers (encrypted client-side before Firestore write)
app.post('/api/ai/generate-questions', async (req, res) => {
  try {
    const { subject, topic, className, count } = req.body as {
      subject?: string;
      topic?: string;
      className?: string;
      count?: number;
    };
    const safeCount = Math.max(3, Math.min(10, Number(count || 5)));

    const ai = getGeminiClient();
    const prompt = `Buat ${safeCount} soal pilihan ganda berkualitas HOTS/standar kurikulum Indonesia untuk:
- Mata pelajaran: ${String(subject || 'Matematika').slice(0, 60)}
- Topik: ${String(topic || 'Evaluasi Semester').slice(0, 100)}
- Kelas: ${String(className || 'XII IPA').slice(0, 32)}

Setiap soal harus memiliki tepat 4 pilihan jawaban (options), 1 indeks jawaban benar (correctIndex: 0 sampai 3), bobot poin (points), dan pembahasan singkat (explanation). Gunakan Bahasa Indonesia yang baku dan jelas.`;

    const response = await ai.models.generateContent({
      model: MODEL_TEXT,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              prompt: { type: Type.STRING },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              correctIndex: { type: Type.INTEGER },
              explanation: { type: Type.STRING },
            },
            required: ['prompt', 'options', 'correctIndex', 'explanation'],
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '[]').trim());
    const questions = Array.isArray(parsed)
      ? parsed.slice(0, safeCount).map((q, idx) => {
          const opts = Array.isArray(q.options) ? q.options.slice(0, 4).map((o: unknown) => String(o)) : [];
          while (opts.length < 4) opts.push(`Pilihan ${opts.length + 1}`);
          const ci = Number(q.correctIndex);
          return {
            id: `q_${Date.now()}_${idx + 1}`,
            prompt: String(q.prompt || '').slice(0, 600),
            options: opts,
            correctIndex: Number.isInteger(ci) && ci >= 0 && ci <= 3 ? ci : 0,
            explanation: String(q.explanation || '').slice(0, 400),
            competency: String(topic || subject || 'Umum').slice(0, 60),
          };
        })
      : [];

    res.json({ questions });
  } catch (err) {
    const mapped = extractErrorMessage(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

const NOOP_VITE_CLIENT = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
const cspNonce = typeof document !== 'undefined'
  ? document.querySelector('meta[property=csp-nonce]')?.getAttribute('nonce') || undefined
  : undefined;
if (typeof document !== 'undefined') {
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    const id = el.getAttribute('data-vite-dev-id');
    if (id) linkSheetsMap.set(id, el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (typeof document === 'undefined' || linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (cspNonce) style.setAttribute('nonce', cspNonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (typeof document === 'undefined') return;
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
const BaseEl = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
export class ErrorOverlay extends BaseEl {
  close() {}
}
`;

async function startServer() {
  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist', 'index.html'));

  if (isProd) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(NOOP_VITE_CLIENT);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`UBihos server aktif di http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
