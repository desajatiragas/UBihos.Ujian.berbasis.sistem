import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Lock,
  Maximize2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { addDoc, collection, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { computeIntegrityHash, decryptExamQuestions } from '../lib/crypto';
import {
  clearExamDraftLocally,
  enqueueOfflineDraft,
  enqueueOfflineProctorLog,
  loadExamDraftLocally,
  saveExamDraftLocally,
} from '../lib/offlineQueue';
import type { ExamQuestion, ExamRecord, ProctorEventType, UserProfile } from '../types/exam';

interface SecureExamRunnerProps {
  exam: ExamRecord;
  profile: UserProfile;
  simulatedOffline: boolean;
  onToggleSimulatedOffline: () => void;
  onClose: () => void;
  onSyncPending: () => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'warning' | 'error') => void;
}

type RunnerStage = 'token' | 'face' | 'active' | 'result';

interface ViolationToast {
  eventType: ProctorEventType;
  detail: string;
  count: number;
}

export function SecureExamRunner({
  exam,
  profile,
  simulatedOffline,
  onToggleSimulatedOffline,
  onClose,
  onSyncPending,
  onToast,
}: SecureExamRunnerProps) {
  const [stage, setStage] = useState<RunnerStage>('token');
  const [tokenInput, setTokenInput] = useState(exam.tokenCode);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [decrypting, setDecrypting] = useState(false);

  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [attemptId, setAttemptId] = useState<string>('');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answersMap, setAnswersMap] = useState<Record<string, number>>({});
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const [remainingSeconds, setRemainingSeconds] = useState(exam.durationMinutes * 60);
  const [violationCount, setViolationCount] = useState(0);
  const [lastViolationType, setLastViolationType] = useState<string>('');
  const [violationBanner, setViolationBanner] = useState<ViolationToast | null>(null);
  const [usedOffline, setUsedOffline] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Face verification state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const miniVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [verifyingFace, setVerifyingFace] = useState(false);
  const [faceVerified, setFaceVerified] = useState(!exam.requireFaceVerify);
  const [faceConfidence, setFaceConfidence] = useState<number>(exam.requireFaceVerify ? 0 : 100);
  const [faceCheckNote, setFaceCheckNote] = useState<string>(
    exam.requireFaceVerify ? 'Menunggu verifikasi wajah kamera.' : 'Ujian ini tidak mewajibkan verifikasi wajah.'
  );
  const [lastSnapshot, setLastSnapshot] = useState<string | null>(null);

  // Final result
  const [resultData, setResultData] = useState<{
    score: number;
    correctCount: number;
    totalQuestions: number;
    integrityHash: string;
    savedOffline: boolean;
  } | null>(null);

  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  const isOffline = simulatedOffline || !browserOnline;
  const lastViolationTsRef = useRef<number>(0);
  const stageRef = useRef<RunnerStage>(stage);
  const violationCountRef = useRef<number>(violationCount);
  const attemptIdRef = useRef<string>(attemptId);
  const answersRef = useRef<Record<string, number>>(answersMap);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  useEffect(() => {
    violationCountRef.current = violationCount;
  }, [violationCount]);
  useEffect(() => {
    attemptIdRef.current = attemptId;
  }, [attemptId]);
  useEffect(() => {
    answersRef.current = answersMap;
  }, [answersMap]);

  useEffect(() => {
    const onOnline = () => {
      setBrowserOnline(true);
      onToast('Koneksi kembali daring. Menyinkronkan jawaban ujian...', 'success');
      void onSyncPending();
    };
    const onOffline = () => {
      setBrowserOnline(false);
      setUsedOffline(true);
      onToast('Mode offline aktif. Jawaban diamankan di perangkat lokal.', 'warning');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [onSyncPending, onToast]);

  useEffect(() => {
    if (simulatedOffline && stage === 'active') {
      setUsedOffline(true);
    }
  }, [simulatedOffline, stage]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [stopCamera]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Browser tidak mendukung akses kamera WebRTC.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      if (miniVideoRef.current) {
        miniVideoRef.current.srcObject = stream;
        await miniVideoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraError(
        'Izin kamera tidak tersedia atau diblokir oleh perangkat. Anda dapat mengizinkan kamera atau menggunakan mode unggah foto verifikasi.'
      );
      setCameraActive(false);
    }
  }, []);

  // Re-attach camera stream when switching to mini monitor during active exam
  useEffect(() => {
    if (stage === 'active' && streamRef.current && miniVideoRef.current) {
      miniVideoRef.current.srcObject = streamRef.current;
      void miniVideoRef.current.play().catch(() => {});
    }
    if (stage === 'face' && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [stage, cameraActive]);

  const captureAndVerifyFace = useCallback(
    async (customDataUrl?: string) => {
      setVerifyingFace(true);
      try {
        let dataUrl = customDataUrl;
        if (!dataUrl) {
          const targetVideo = stageRef.current === 'active' ? miniVideoRef.current : videoRef.current;
          if (!targetVideo || targetVideo.readyState < 2) {
            throw new Error('Kamera belum siap. Aktifkan kamera terlebih dahulu.');
          }
          const canvas = document.createElement('canvas');
          canvas.width = 480;
          canvas.height = 360;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Kanvas kamera gagal diinisialisasi.');
          ctx.drawImage(targetVideo, 0, 0, canvas.width, canvas.height);
          dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        }
        setLastSnapshot(dataUrl);

        if (isOffline) {
          setFaceVerified(true);
          setFaceConfidence(85);
          setFaceCheckNote('Tangkapan wajah lokal tersimpan (mode offline, menunggu verifikasi ulang).');
          onToast('Wajah direkam secara lokal (mode offline).', 'warning');
          return;
        }

        const resp = await fetch('/api/ai/verify-face', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: dataUrl,
            mimeType: dataUrl.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
            studentName: profile.displayName,
          }),
        });
        const payload = await resp.json();
        if (!resp.ok) {
          throw new Error(payload.error || 'Gagal menghubungi layanan verifikasi wajah.');
        }

        setFaceVerified(Boolean(payload.verified));
        setFaceConfidence(Number(payload.confidence ?? 0));
        setFaceCheckNote(String(payload.note || 'Verifikasi selesai.'));

        if (payload.verified) {
          onToast(`Verifikasi wajah berhasil (${payload.confidence}%).`, 'success');
        } else {
          onToast(`Verifikasi wajah ditandai: ${payload.note}`, 'warning');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Verifikasi wajah gagal.';
        setFaceCheckNote(msg);
        onToast(msg, 'error');
      } finally {
        setVerifyingFace(false);
      }
    },
    [isOffline, onToast, profile.displayName]
  );

  const handleUploadVerificationPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void captureAndVerifyFace(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  // Persist local draft on changes
  const persistLocalDraft = useCallback(
    (nextAnswers: Record<string, number>, nextViolations: number, nextLastViol?: string, secs?: number) => {
      if (!attemptIdRef.current) return;
      saveExamDraftLocally({
        attemptId: attemptIdRef.current,
        examId: exam.id,
        answersMap: nextAnswers,
        violationCount: nextViolations,
        lastViolationType: nextLastViol,
        faceVerified,
        faceConfidence,
        faceCheckNote,
        remainingSeconds: secs ?? remainingSeconds,
        savedAt: new Date().toISOString(),
      });
    },
    [exam.id, faceCheckNote, faceConfidence, faceVerified, remainingSeconds]
  );

  // Sync progress to Firestore (debounced on answer select or violation)
  const syncProgressToFirestore = useCallback(
    async (nextAnswers: Record<string, number>, nextViolations: number, nextLastViol?: string, lockNow = false) => {
      const id = attemptIdRef.current;
      if (!id) return;
      const status = lockNow ? 'locked' : nextViolations > 0 ? 'flagged' : 'in_progress';
      const draftPayload = {
        attemptId: id,
        examId: exam.id,
        answersMap: nextAnswers,
        violationCount: nextViolations,
        lastViolationType: nextLastViol,
        faceVerified,
        faceConfidence,
        faceCheckNote,
        remainingSeconds,
        savedAt: new Date().toISOString(),
      };
      saveExamDraftLocally(draftPayload);

      if (isOffline) {
        enqueueOfflineDraft(draftPayload);
        return;
      }

      try {
        await updateDoc(doc(db, 'attempts', id), {
          status,
          answeredCount: Object.keys(nextAnswers).length,
          violationCount: nextViolations,
          ...(nextLastViol ? { lastViolationType: nextLastViol } : {}),
          faceVerified,
          faceConfidence,
          faceCheckNote: faceCheckNote.slice(0, 230),
          syncedFromOffline: usedOffline,
          answersMap: nextAnswers,
          updatedAt: serverTimestamp(),
        });
      } catch {
        enqueueOfflineDraft(draftPayload);
      }
    },
    [exam.id, faceCheckNote, faceConfidence, faceVerified, isOffline, remainingSeconds, usedOffline]
  );

  // Record anti-cheat violation
  const recordViolation = useCallback(
    async (eventType: ProctorEventType, detail: string, severity: 'warning' | 'critical' = 'warning') => {
      if (stageRef.current !== 'active' || !exam.strictAntiCheat) return;
      const now = Date.now();
      if (now - lastViolationTsRef.current < 1600) return;
      lastViolationTsRef.current = now;

      const nextCount = violationCountRef.current + 1;
      setViolationCount(nextCount);
      setLastViolationType(eventType);
      setViolationBanner({ eventType, detail, count: nextCount });

      const id = attemptIdRef.current;
      const shouldAutoSubmit = nextCount >= exam.maxViolations;

      if (id) {
        if (isOffline) {
          enqueueOfflineProctorLog({
            id: `log_${Date.now()}`,
            attemptId: id,
            examId: exam.id,
            examTitle: exam.title,
            studentUid: profile.uid,
            studentName: profile.displayName,
            className: profile.className || exam.className,
            eventType,
            severity,
            detail,
            queuedAt: new Date().toISOString(),
          });
        } else {
          try {
            await addDoc(collection(db, 'proctorLogs'), {
              ownerId: profile.uid,
              attemptId: id,
              examId: exam.id,
              examTitle: exam.title.slice(0, 140),
              studentUid: profile.uid,
              studentName: profile.displayName.slice(0, 100),
              className: (profile.className || exam.className).slice(0, 32),
              eventType,
              severity: shouldAutoSubmit ? 'critical' : severity,
              detail: detail.slice(0, 235),
              resolved: false,
              createdAt: serverTimestamp(),
            });

            await addDoc(collection(db, 'notifications'), {
              ownerId: profile.uid,
              targetRole: 'guru',
              targetUid: 'all',
              title: `Peringatan Anti-Kecurangan: ${profile.displayName}`.slice(0, 120),
              message: `${detail} (Pelanggaran ke-${nextCount}/${exam.maxViolations} pada ${exam.subject}).`.slice(0, 390),
              category: 'keamanan',
              isRead: false,
              createdAt: serverTimestamp(),
            });
          } catch {
            // Queue locally if intermittent network error
            enqueueOfflineProctorLog({
              id: `log_${Date.now()}`,
              attemptId: id,
              examId: exam.id,
              examTitle: exam.title,
              studentUid: profile.uid,
              studentName: profile.displayName,
              className: profile.className || exam.className,
              eventType,
              severity,
              detail,
              queuedAt: new Date().toISOString(),
            });
          }
        }
        void syncProgressToFirestore(answersRef.current, nextCount, eventType, shouldAutoSubmit);
      }
    },
    [exam, isOffline, profile, syncProgressToFirestore]
  );

  // Submit & auto-grade exam
  const handleFinalizeSubmit = useCallback(
    async (autoReason?: string) => {
      if (submitting || stageRef.current === 'result') return;
      setSubmitting(true);
      setConfirmSubmit(false);

      const finalAnswers = answersRef.current;
      let correctCount = 0;
      for (const q of questions) {
        if (finalAnswers[q.id] === q.correctIndex) correctCount += 1;
      }
      const total = Math.max(1, questions.length);
      const score = Math.round((correctCount / total) * 100);
      const submittedAt = new Date().toISOString();
      const hash = await computeIntegrityHash(
        `${attemptIdRef.current}|${exam.id}|${profile.uid}|${score}|${violationCountRef.current}|${submittedAt}`
      );

      let savedOffline = false;
      const id = attemptIdRef.current;

      if (id) {
        if (isOffline) {
          savedOffline = true;
          enqueueOfflineDraft({
            attemptId: id,
            examId: exam.id,
            answersMap: finalAnswers,
            violationCount: violationCountRef.current,
            lastViolationType: lastViolationType || undefined,
            faceVerified,
            faceConfidence,
            faceCheckNote,
            remainingSeconds,
            savedAt: submittedAt,
            pendingSubmission: {
              score,
              correctCount,
              totalQuestions: total,
              submittedAt,
            },
          });
        } else {
          try {
            await updateDoc(doc(db, 'attempts', id), {
              status: 'submitted',
              score,
              correctCount,
              answeredCount: Object.keys(finalAnswers).length,
              violationCount: violationCountRef.current,
              ...(lastViolationType ? { lastViolationType } : {}),
              faceVerified,
              faceConfidence,
              faceCheckNote: faceCheckNote.slice(0, 230),
              syncedFromOffline: usedOffline,
              answersMap: finalAnswers,
              submittedAt,
              updatedAt: serverTimestamp(),
            });
            clearExamDraftLocally(exam.id);
          } catch {
            savedOffline = true;
            enqueueOfflineDraft({
              attemptId: id,
              examId: exam.id,
              answersMap: finalAnswers,
              violationCount: violationCountRef.current,
              lastViolationType: lastViolationType || undefined,
              faceVerified,
              faceConfidence,
              faceCheckNote,
              remainingSeconds,
              savedAt: submittedAt,
              pendingSubmission: {
                score,
                correctCount,
                totalQuestions: total,
                submittedAt,
              },
            });
          }
        }
      }

      stopCamera();
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }

      setResultData({
        score,
        correctCount,
        totalQuestions: total,
        integrityHash: hash,
        savedOffline,
      });
      setStage('result');
      setSubmitting(false);

      if (autoReason) {
        onToast(autoReason, 'warning');
      } else if (savedOffline) {
        onToast('Ujian selesai. Nilai tersimpan offline dan akan dikirim otomatis saat daring.', 'warning');
      } else {
        onToast(`Ujian selesai! Nilai otomatis: ${score}/100.`, 'success');
      }
    },
    [
      exam.id,
      faceCheckNote,
      faceConfidence,
      faceVerified,
      isOffline,
      lastViolationType,
      onToast,
      profile.uid,
      questions,
      remainingSeconds,
      stopCamera,
      submitting,
      usedOffline,
    ]
  );

  // Trigger auto-submit if violation ceiling reached
  useEffect(() => {
    if (stage === 'active' && exam.strictAntiCheat && violationCount >= exam.maxViolations) {
      void handleFinalizeSubmit(
        `Batas pelanggaran (${exam.maxViolations}x) tercapai. Ujian dikumpulkan otomatis dan dilaporkan ke pengawas.`
      );
    }
  }, [exam.maxViolations, exam.strictAntiCheat, handleFinalizeSubmit, stage, violationCount]);

  // Anti-cheat listeners during active exam
  useEffect(() => {
    if (stage !== 'active') return;

    const handleVisibility = () => {
      if (document.hidden) {
        void recordViolation('tab_switch', 'Terdeteksi berpindah tab atau meminimalkan browser.', 'critical');
      }
    };
    const handleBlur = () => {
      void recordViolation('window_blur', 'Fokus jendela ujian berpindah ke aplikasi lain.', 'warning');
    };
    const handleFsChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (!fs && exam.strictAntiCheat) {
        void recordViolation('fullscreen_exit', 'Peserta keluar dari mode layar penuh ujian.', 'warning');
      }
    };
    const handleClipboard = (e: ClipboardEvent) => {
      e.preventDefault();
      void recordViolation('copy_attempt', `Percobaan ${e.type} konten soal diblokir sistem.`, 'warning');
    };
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      const blocked =
        e.key === 'F12' ||
        e.key === 'PrintScreen' ||
        ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'u', 'p', 's'].includes(e.key.toLowerCase())) ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(e.key.toLowerCase()));
      if (blocked) {
        e.preventDefault();
        void recordViolation('devtools_key', `Pintasan keyboard terlarang (${e.key}) diblokir.`, 'critical');
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('copy', handleClipboard);
    document.addEventListener('paste', handleClipboard);
    document.addEventListener('cut', handleClipboard);
    document.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('copy', handleClipboard);
      document.removeEventListener('paste', handleClipboard);
      document.removeEventListener('cut', handleClipboard);
      document.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [exam.strictAntiCheat, recordViolation, stage]);

  // Countdown timer
  useEffect(() => {
    if (stage !== 'active') return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void handleFinalizeSubmit('Waktu ujian habis. Jawaban dikumpulkan otomatis.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [handleFinalizeSubmit, stage]);

  // Step 1: Decrypt exam with Web Crypto AES-GCM-256
  const handleUnlockToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setTokenError(null);
    setDecrypting(true);
    try {
      const decoded = await decryptExamQuestions(
        {
          encryptionAlgo: exam.encryptionAlgo,
          encryptionIv: exam.encryptionIv,
          encryptionSalt: exam.encryptionSalt,
          encryptedQuestions: exam.encryptedQuestions,
        },
        tokenInput
      );
      if (decoded.length === 0) {
        throw new Error('Paket soal kosong setelah dekripsi.');
      }
      setQuestions(decoded);

      // Restore offline draft if exists
      const saved = loadExamDraftLocally(exam.id);
      if (saved && !saved.pendingSubmission) {
        setAttemptId(saved.attemptId);
        setAnswersMap(saved.answersMap);
        setViolationCount(saved.violationCount);
        setRemainingSeconds(Math.max(30, saved.remainingSeconds));
        onToast('Draf jawaban sebelumnya dipulihkan dari cache lokal.', 'success');
      }

      if (exam.requireFaceVerify) {
        setStage('face');
        void startCamera();
      } else {
        await launchActiveSession(decoded, true, 100, 'Verifikasi wajah tidak diwajibkan untuk ujian ini.');
      }
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Token tidak valid.');
    } finally {
      setDecrypting(false);
    }
  };

  const launchActiveSession = async (
    loadedQuestions: ExamQuestion[],
    isFaceOk: boolean,
    conf: number,
    note: string
  ) => {
    const newId = attemptId || `att_${profile.uid.slice(0, 10)}_${exam.id.slice(0, 12)}_${Date.now()}`;
    setAttemptId(newId);
    attemptIdRef.current = newId;

    if (!isOffline) {
      try {
        await setDoc(doc(db, 'attempts', newId), {
          ownerId: profile.uid,
          examId: exam.id,
          examTitle: exam.title.slice(0, 140),
          subject: exam.subject.slice(0, 64),
          studentUid: profile.uid,
          studentName: profile.displayName.slice(0, 100),
          nisn: (profile.nisn || '0084500001').slice(0, 24),
          className: (profile.className || exam.className).slice(0, 32),
          status: 'in_progress',
          score: 0,
          correctCount: 0,
          totalQuestions: loadedQuestions.length,
          answeredCount: Object.keys(answersMap).length,
          violationCount: 0,
          faceVerified: isFaceOk,
          faceConfidence: conf,
          faceCheckNote: note.slice(0, 230),
          syncedFromOffline: false,
          answersMap: answersMap,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        setUsedOffline(true);
      }
    } else {
      setUsedOffline(true);
    }

    persistLocalDraft(answersMap, violationCount, undefined, remainingSeconds);
    setStage('active');

    // Attempt fullscreen politely
    if (document.documentElement.requestFullscreen) {
      void document.documentElement
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => setIsFullscreen(false));
    }
  };

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    const next = { ...answersMap, [questionId]: optionIdx };
    setAnswersMap(next);
    answersRef.current = next;
    persistLocalDraft(next, violationCount, lastViolationType || undefined);
    void syncProgressToFirestore(next, violationCount, lastViolationType || undefined);
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const currentQ = questions[currentIdx];
  const answeredCount = Object.keys(answersMap).length;

  return (
    <div className="fixed inset-0 z-40 bg-[#050a07] text-white flex flex-col overflow-y-auto">
      {/* Stage 1: Token & AES-GCM Decryption Gate */}
      {stage === 'token' && (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-lg bg-[#0b140f] border border-emerald-500/25 rounded-2xl p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-emerald-400">Dekripsi End-to-End · {exam.encryptionAlgo}</p>
                <h2 className="mt-1.5 text-2xl font-display font-semibold text-white">{exam.title}</h2>
                <p className="mt-1 text-xs text-neutral-400">
                  {exam.subject} · {exam.className} · {exam.durationMinutes} menit · {exam.questionCount} soal
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                className="p-2 text-neutral-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-6 pt-5 border-t border-white/10 space-y-2 text-xs text-neutral-300">
              <p className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Soal tersimpan terenkripsi dan didekripsi lokal dengan token ruang ujian.</span>
              </p>
              <p className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Anti-kecurangan aktif: batas maksimal{' '}
                  <strong className="text-white font-mono">{exam.maxViolations}x</strong> perpindahan layar/tab.
                </span>
              </p>
              {exam.requireFaceVerify && (
                <p className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Wajib verifikasi wajah kamera sebelum soal terbuka.</span>
                </p>
              )}
            </div>

            <form onSubmit={handleUnlockToken} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5" htmlFor="exam-token-input">
                  Token Ruang Ujian
                </label>
                <input
                  id="exam-token-input"
                  type="text"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                  placeholder="Contoh: MTK2026"
                  maxLength={16}
                  required
                  className="w-full px-4 py-3 font-mono text-base tracking-[0.2em] uppercase bg-[#050a07] border border-white/15 focus:border-emerald-400 focus:outline-none rounded-lg text-white"
                />
                {exam.keyHint && <p className="mt-1.5 text-xs text-neutral-400">{exam.keyHint}</p>}
              </div>

              {tokenError && (
                <p className="text-xs text-red-300 bg-red-950/50 border border-red-500/40 px-3.5 py-2.5 rounded-lg">
                  {tokenError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-sm text-neutral-300 hover:text-white border border-white/15 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={decrypting}
                  className="px-5 py-2.5 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg transition-colors cursor-pointer"
                >
                  {decrypting ? 'Mendekripsi Soal...' : 'Buka & Lanjutkan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stage 2: Face Verification Camera Gate */}
      {stage === 'face' && (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-2xl bg-[#0b140f] border border-emerald-500/25 rounded-2xl p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-emerald-400">Langkah 2 dari 2 · Verifikasi Identitas Wajah</p>
                <h2 className="mt-1 text-2xl font-display font-semibold">Konfirmasi Kehadiran Peserta</h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Posisikan wajah menghadap lurus ke kamera dengan pencahayaan cukup. Tidak ada orang kedua di dalam
                  bingkai.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  onClose();
                }}
                aria-label="Tutup"
                className="p-2 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-6 grid sm:grid-cols-12 gap-6 items-center">
              <div className="sm:col-span-7 relative aspect-[4/3] rounded-xl overflow-hidden bg-black border border-white/15">
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                {!cameraActive && lastSnapshot && (
                  <img
                    src={lastSnapshot}
                    alt="Foto verifikasi wajah peserta"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}
                {!cameraActive && !lastSnapshot && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-xs text-neutral-400">
                    <Camera className="w-8 h-8 text-emerald-500 mb-2" />
                    <p>{cameraError || 'Menghubungkan ke kamera perangkat...'}</p>
                  </div>
                )}
                {/* Minimal face guide corner frame */}
                <div className="pointer-events-none absolute inset-6 border border-emerald-400/50 rounded-full" />
              </div>

              <div className="sm:col-span-5 space-y-4">
                <div className="p-4 rounded-xl bg-[#050a07] border border-white/10 space-y-1.5">
                  <p className="text-xs text-neutral-400">Status Verifikasi</p>
                  <p
                    className={`text-sm font-semibold ${
                      faceVerified ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {faceVerified ? `Terverifikasi (${faceConfidence}%)` : 'Belum Terverifikasi'}
                  </p>
                  <p className="text-xs text-neutral-300 leading-relaxed">{faceCheckNote}</p>
                </div>

                <div className="flex flex-col gap-2.5">
                  {cameraActive ? (
                    <button
                      type="button"
                      disabled={verifyingFace}
                      onClick={() => void captureAndVerifyFace()}
                      className="w-full py-2.5 px-4 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg transition-colors cursor-pointer"
                    >
                      {verifyingFace ? 'Memindai Wajah...' : 'Pindai & Verifikasi Wajah'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="w-full py-2.5 px-4 text-sm font-medium border border-emerald-500/60 text-emerald-300 hover:bg-emerald-950 rounded-lg cursor-pointer"
                    >
                      Aktifkan Kamera
                    </button>
                  )}

                  <label className="w-full py-2 px-4 text-xs text-center font-medium text-neutral-300 hover:text-white border border-white/15 rounded-lg cursor-pointer">
                    Unggah Foto Wajah (Alternatif)
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      onChange={handleUploadVerificationPhoto}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  void launchActiveSession(
                    questions,
                    faceVerified,
                    faceVerified ? faceConfidence : 0,
                    faceVerified
                      ? faceCheckNote
                      : 'Masuk dengan catatan pengawas (kamera perangkat tidak tersedia).'
                  )
                }
                className="text-xs text-neutral-400 hover:text-neutral-200 underline underline-offset-4 cursor-pointer"
              >
                {faceVerified ? '' : 'Lanjut tanpa kamera (tercatat ke pengawas)'}
              </button>

              <button
                type="button"
                disabled={!faceVerified}
                onClick={() => void launchActiveSession(questions, true, faceConfidence || 92, faceCheckNote)}
                className="px-6 py-2.5 text-sm font-semibold bg-white text-[#050a07] hover:bg-emerald-100 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
              >
                Mulai Kerjakan Ujian
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stage 3: Active Anti-Cheat Exam Workspace */}
      {stage === 'active' && currentQ && (
        <div className="flex-1 flex flex-col bg-[#f6f8f7] text-[#07110b] select-none">
          {/* Dark Obsidian Top Exam Bar */}
          <header className="sticky top-0 z-20 bg-[#050a07] text-white border-b border-white/10 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-display font-semibold truncate">{exam.title}</p>
              <p className="text-xs text-neutral-400 truncate">
                {profile.displayName} · {exam.subject} · Pelanggaran{' '}
                <span className={violationCount > 0 ? 'text-red-400 font-mono' : 'text-emerald-400 font-mono'}>
                  {violationCount}/{exam.maxViolations}
                </span>
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onToggleSimulatedOffline}
                title="Uji coba mode offline"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  isOffline
                    ? 'border-amber-400/70 text-amber-300 bg-amber-950/40'
                    : 'border-white/15 text-neutral-200 hover:border-emerald-400/50'
                }`}
              >
                {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5 text-emerald-400" />}
                <span className="hidden sm:inline">{isOffline ? 'Mode Offline' : 'Daring'}</span>
              </button>

              {!isFullscreen && (
                <button
                  type="button"
                  onClick={() => void document.documentElement.requestFullscreen?.().catch(() => {})}
                  className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-white/15 hover:border-emerald-400 text-neutral-200 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Layar Penuh</span>
                </button>
              )}

              <div
                className={`px-3.5 py-1.5 rounded-lg font-mono text-sm font-semibold tabular-nums border ${
                  remainingSeconds < 300
                    ? 'bg-red-950/70 border-red-500/60 text-red-200'
                    : 'bg-[#0d1912] border-emerald-500/40 text-emerald-300'
                }`}
              >
                {formatTimer(remainingSeconds)}
              </div>

              <button
                type="button"
                onClick={() => setConfirmSubmit(true)}
                className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap cursor-pointer"
              >
                Kumpulkan
              </button>
            </div>
          </header>

          {/* Manipulation Alert Banner */}
          {violationBanner && (
            <div className="bg-red-700 text-white px-6 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <span>
                  <strong>Peringatan Integritas ({violationBanner.count}/{exam.maxViolations}):</strong>{' '}
                  {violationBanner.detail} Aktivitas ini telah dicatat untuk pengawas.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setViolationBanner(null)}
                className="text-xs underline whitespace-nowrap cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {isOffline && (
            <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-6 py-2.5 text-xs flex items-center justify-between gap-3">
              <span>
                Koneksi terputus — Anda tetap dapat mengerjakan seluruh soal dengan stabil. Jawaban tersimpan lokal dan
                tersinkronisasi otomatis saat kembali daring.
              </span>
              <span className="font-mono font-medium whitespace-nowrap">Cache Lokal Aktif</span>
            </div>
          )}

          {/* Exam Main 2-Column Area */}
          <div className="flex-1 max-w-[1220px] w-full mx-auto px-4 sm:px-6 py-8 grid lg:grid-cols-12 gap-8 items-start">
            {/* Question Panel */}
            <div className="lg:col-span-8 bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8">
              <div className="flex items-center justify-between gap-4 pb-5 border-b border-neutral-100">
                <div className="text-xs text-neutral-500 font-mono tabular-nums">
                  Soal {currentIdx + 1} dari {questions.length}
                  {currentQ.competency ? ` · ${currentQ.competency}` : ''}
                </div>
                <button
                  type="button"
                  onClick={() => setFlaggedIds((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                    flaggedIds[currentQ.id]
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'border-neutral-200 text-neutral-600 hover:border-neutral-400'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>{flaggedIds[currentQ.id] ? 'Ditandai Ragu' : 'Tandai Ragu'}</span>
                </button>
              </div>

              <p className="mt-6 text-base sm:text-lg font-medium text-[#07110b] leading-relaxed">
                {currentQ.prompt}
              </p>

              <div className="mt-7 space-y-3">
                {currentQ.options.map((opt, idx) => {
                  const letter = String.fromCharCode(65 + idx);
                  const selected = answersMap[currentQ.id] === idx;
                  return (
                    <button
                      key={`${currentQ.id}_${idx}`}
                      type="button"
                      onClick={() => handleSelectOption(currentQ.id, idx)}
                      className={`w-full text-left px-4 py-3.5 rounded-xl border transition-colors flex items-start gap-3.5 cursor-pointer ${
                        selected
                          ? 'bg-emerald-50 border-emerald-600 text-[#052e16]'
                          : 'bg-white border-neutral-200 hover:border-emerald-400 text-neutral-800'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-md flex items-center justify-center font-mono text-xs font-semibold shrink-0 ${
                          selected ? 'bg-emerald-600 text-white' : 'bg-neutral-100 text-neutral-700'
                        }`}
                      >
                        {letter}
                      </span>
                      <span className="text-sm sm:text-base leading-relaxed pt-0.5">{opt}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-8 pt-5 border-t border-neutral-100 flex items-center justify-between gap-4">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border border-neutral-200 hover:border-neutral-400 disabled:opacity-40 rounded-lg cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Sebelumnya</span>
                </button>

                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold bg-[#050a07] hover:bg-emerald-800 text-white rounded-lg cursor-pointer"
                  >
                    <span>Berikutnya</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmSubmit(true)}
                    className="px-5 py-2.5 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
                  >
                    Selesai &amp; Kumpulkan
                  </button>
                )}
              </div>
            </div>

            {/* Right Sidebar: Navigation Grid + Live Camera Mini Monitor + Integrity Control */}
            <aside className="lg:col-span-4 space-y-6">
              <div className="bg-white border border-neutral-200 rounded-2xl p-5">
                <div className="flex items-center justify-between text-xs text-neutral-600 mb-3">
                  <span className="font-semibold text-[#07110b]">Navigasi Soal</span>
                  <span className="font-mono tabular-nums">
                    {answeredCount}/{questions.length} terjawab
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {questions.map((q, idx) => {
                    const isCurrent = idx === currentIdx;
                    const isAnswered = answersMap[q.id] !== undefined;
                    const isFlagged = Boolean(flaggedIds[q.id]);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setCurrentIdx(idx)}
                        className={`h-10 rounded-lg font-mono text-xs font-semibold border transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[#050a07] text-white border-[#050a07]'
                            : isFlagged
                            ? 'bg-amber-100 text-amber-900 border-amber-400'
                            : isAnswered
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-emerald-400'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-4 pt-3 border-t border-neutral-100 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-neutral-500">
                  <span>Hijau: Terjawab</span>
                  <span>Kuning: Ragu</span>
                  <span>Hitam: Aktif</span>
                </div>
              </div>

              {exam.requireFaceVerify && (
                <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#07110b]">Monitor Kamera</span>
                    <span className={faceVerified ? 'text-emerald-700 font-mono' : 'text-amber-700 font-mono'}>
                      {faceVerified ? `Valid ${faceConfidence}%` : 'Perlu cek'}
                    </span>
                  </div>
                  <div className="aspect-video rounded-lg overflow-hidden bg-neutral-950 border border-neutral-200 relative">
                    <video ref={miniVideoRef} playsInline muted className="w-full h-full object-cover" />
                    {!cameraActive && (
                      <div className="absolute inset-0 flex items-center justify-center text-xs text-neutral-400">
                        Kamera nonaktif
                      </div>
                    )}
                  </div>
                  {cameraActive && (
                    <button
                      type="button"
                      disabled={verifyingFace}
                      onClick={() => void captureAndVerifyFace()}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium border border-neutral-200 hover:border-emerald-500 rounded-lg text-neutral-700 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${verifyingFace ? 'animate-spin' : ''}`} />
                      <span>{verifyingFace ? 'Memeriksa...' : 'Cek Ulang Wajah'}</span>
                    </button>
                  )}
                </div>
              )}

              <div className="bg-white border border-neutral-200 rounded-2xl p-5 space-y-2 text-xs text-neutral-600">
                <p className="font-semibold text-[#07110b]">Perlindungan Anti-Kecurangan</p>
                <p>Enkripsi: <span className="font-mono text-[#07110b]">{exam.encryptionAlgo}</span></p>
                <p>Salin/tempel &amp; klik kanan dinonaktifkan otomatis.</p>
                <button
                  type="button"
                  onClick={() =>
                    void recordViolation(
                      'tab_switch',
                      'Simulasi uji peringatan perpindahan layar oleh peserta/admin.',
                      'warning'
                    )
                  }
                  className="mt-2 w-full py-2 px-3 text-xs font-medium border border-neutral-200 hover:border-amber-500 text-neutral-700 rounded-lg cursor-pointer"
                >
                  Simulasi Deteksi Pindah Tab
                </button>
              </div>
            </aside>
          </div>

          {/* Submit Confirmation Dialog */}
          {confirmSubmit && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white text-[#07110b] border border-neutral-200 rounded-2xl max-w-md w-full p-6">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-lg font-display font-semibold">Kumpulkan Jawaban Sekarang?</h3>
                    <p className="mt-1.5 text-sm text-neutral-600">
                      Anda telah menjawab{' '}
                      <strong className="font-mono">
                        {answeredCount} dari {questions.length}
                      </strong>{' '}
                      soal. Setelah dikumpulkan, nilai dihitung otomatis dan sesi terkunci permanen.
                    </p>
                  </div>
                </div>
                <div className="mt-6 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmSubmit(false)}
                    className="px-4 py-2 text-sm border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
                  >
                    Periksa Lagi
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleFinalizeSubmit()}
                    className="px-5 py-2 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
                  >
                    {submitting ? 'Menilai...' : 'Ya, Kumpulkan'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Stage 4: Automatic Grading Result & Review */}
      {stage === 'result' && resultData && (
        <div className="flex-1 bg-[#f6f8f7] text-[#07110b] py-12 px-4 sm:px-6 overflow-y-auto">
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="bg-[#050a07] text-white rounded-2xl p-8 border border-emerald-500/30">
              <div className="flex flex-wrap items-start justify-between gap-6">
                <div>
                  <p className="text-xs font-mono text-emerald-400">Penilaian Otomatis Selesai</p>
                  <h2 className="mt-1.5 text-2xl sm:text-3xl font-display font-semibold">{exam.title}</h2>
                  <p className="mt-2 text-xs text-neutral-300">
                    {profile.displayName} · {exam.subject} · Hash Integritas{' '}
                    <span className="font-mono text-emerald-300">{resultData.integrityHash}</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-neutral-400">Nilai Akhir</p>
                  <p className="text-5xl font-mono font-semibold text-emerald-400 tabular-nums">
                    {resultData.score}
                  </p>
                  <p className="text-xs mt-1 text-neutral-300">
                    {resultData.score >= exam.passingScore ? 'Tuntas KKM' : 'Perlu Remedial'} (KKM {exam.passingScore})
                  </p>
                </div>
              </div>

              <div className="mt-6 pt-5 border-t border-white/10 grid grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="text-neutral-400">Jawaban Benar</p>
                  <p className="mt-0.5 text-base font-mono font-semibold tabular-nums">
                    {resultData.correctCount}/{resultData.totalQuestions}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-400">Skor Integritas</p>
                  <p className="mt-0.5 text-base font-mono font-semibold tabular-nums">
                    {Math.max(0, 100 - violationCount * 15)}%
                  </p>
                </div>
                <div>
                  <p className="text-neutral-400">Status Sinkron</p>
                  <p className="mt-0.5 text-base font-mono font-semibold">
                    {resultData.savedOffline ? 'Antrean Offline' : 'Tersimpan Cloud'}
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-white border border-neutral-200 rounded-2xl p-6 space-y-5">
              <h3 className="text-base font-display font-semibold">Pembahasan Soal</h3>
              {questions.map((q, idx) => {
                const chosen = answersMap[q.id];
                const isCorrect = chosen === q.correctIndex;
                return (
                  <div key={q.id} className="pt-4 border-t border-neutral-100 first:border-t-0 first:pt-0 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium text-[#07110b]">
                        <span className="font-mono text-neutral-500 mr-2">{idx + 1}.</span>
                        {q.prompt}
                      </p>
                      <span
                        className={`text-xs font-mono font-semibold whitespace-nowrap ${
                          isCorrect ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {isCorrect ? 'Benar' : 'Salah'}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-600">
                      Jawaban Anda:{' '}
                      <strong className="text-[#07110b]">
                        {chosen !== undefined ? q.options[chosen] : 'Tidak dijawab'}
                      </strong>{' '}
                      · Kunci: <strong className="text-emerald-700">{q.options[q.correctIndex]}</strong>
                    </p>
                    {q.explanation && <p className="text-xs text-neutral-500 leading-relaxed">{q.explanation}</p>}
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#050a07] hover:bg-emerald-800 text-white rounded-lg cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Kembali ke Dashboard</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
