import type { ExamQuestion } from '../types/exam';

const APP_PEPPER = 'ZAMRAD-E2EE-SCHOOL-EXAM-VAULT-2026';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(tokenCode: string, saltBytes: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(`${tokenCode.trim().toUpperCase()}::${APP_PEPPER}`),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations: 60000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export interface EncryptedExamBundle {
  encryptionAlgo: string;
  encryptionIv: string;
  encryptionSalt: string;
  encryptedQuestions: string;
}

export async function encryptExamQuestions(
  questions: ExamQuestion[],
  tokenCode: string
): Promise<EncryptedExamBundle> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveAesKey(tokenCode, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(questions));

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext as BufferSource
  );

  return {
    encryptionAlgo: 'AES-GCM-256',
    encryptionIv: bytesToBase64(iv),
    encryptionSalt: bytesToBase64(salt),
    encryptedQuestions: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptExamQuestions(
  bundle: EncryptedExamBundle,
  tokenCode: string
): Promise<ExamQuestion[]> {
  try {
    const iv = base64ToBytes(bundle.encryptionIv);
    const salt = base64ToBytes(bundle.encryptionSalt);
    const ciphertext = base64ToBytes(bundle.encryptedQuestions);
    const key = await deriveAesKey(tokenCode, salt);

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );

    const json = new TextDecoder().decode(decrypted);
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as ExamQuestion[]) : [];
  } catch {
    throw new Error('Token ujian tidak cocok atau kunci dekripsi AES-GCM-256 tidak valid.');
  }
}

export async function computeIntegrityHash(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(hashBuf);
  return Array.from(bytes.slice(0, 8))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}
