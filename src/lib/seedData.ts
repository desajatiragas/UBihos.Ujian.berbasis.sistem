import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { encryptExamQuestions } from './crypto';
import type { ExamQuestion } from '../types/exam';

const MATH_QUESTIONS: ExamQuestion[] = [
  {
    id: 'm1',
    prompt: 'Jika f(x) = 3x² - 6x + 5, maka nilai minimum fungsi f(x) pada himpunan bilangan real adalah...',
    options: ['1', '2', '3', '5'],
    correctIndex: 1,
    explanation: 'Turunan f\'(x) = 6x - 6 = 0 menghasilkan x = 1. Maka f(1) = 3(1) - 6(1) + 5 = 2.',
    competency: 'Turunan & Optimasi',
  },
  {
    id: 'm2',
    prompt: 'Hasil dari integral tentu ∫₀² (3x² + 2x) dx adalah...',
    options: ['8', '10', '12', '14'],
    correctIndex: 2,
    explanation: 'Antiturunannya adalah x³ + x². Evaluasi pada [0, 2]: (8 + 4) - 0 = 12.',
    competency: 'Integral Tentu',
  },
  {
    id: 'm3',
    prompt: 'Sebuah kotak berisi 5 bola hijau emerald dan 3 bola putih. Jika diambil 2 bola sekaligus secara acak, peluang terambil keduanya bola hijau adalah...',
    options: ['5/14', '5/28', '10/28', '15/56'],
    correctIndex: 0,
    explanation: 'C(5,2) / C(8,2) = 10 / 28 = 5/14.',
    competency: 'Peluang Kombinatorik',
  },
  {
    id: 'm4',
    prompt: 'Nilai limit lim (x→3) (x² - 9) / (x - 3) sama dengan...',
    options: ['0', '3', '6', '9'],
    correctIndex: 2,
    explanation: 'Faktorkan pembilang menjadi (x - 3)(x + 3), lalu substitusi x = 3 menghasilkan 6.',
    competency: 'Limit Aljabar',
  },
  {
    id: 'm5',
    prompt: 'Diketahui barisan aritmetika dengan suku ke-3 adalah 11 dan suku ke-7 adalah 23. Suku ke-10 barisan tersebut adalah...',
    options: ['29', '32', '35', '38'],
    correctIndex: 1,
    explanation: 'Beda b = (23 - 11) / 4 = 3. Suku pertama a = 11 - 2(3) = 5. Maka U10 = 5 + 9(3) = 32.',
    competency: 'Barisan & Deret',
  },
];

const PHYSICS_QUESTIONS: ExamQuestion[] = [
  {
    id: 'f1',
    prompt: 'Sebuah benda bermassa 4 kg mula-mula diam, lalu diberi gaya tetap 12 N selama 5 detik pada bidang licin. Kecepatan akhir benda adalah...',
    options: ['10 m/s', '12 m/s', '15 m/s', '20 m/s'],
    correctIndex: 2,
    explanation: 'Percepatan a = F/m = 12/4 = 3 m/s². Kecepatan v = a·t = 3 × 5 = 15 m/s.',
    competency: 'Hukum Newton',
  },
  {
    id: 'f2',
    prompt: 'Energi foton berbanding lurus dengan frekuensi cahaya sesuai persamaan Planck E = h·f. Jika panjang gelombang diperkecil menjadi setengahnya, energi foton menjadi...',
    options: ['Tetap', 'Setengah kali semula', 'Dua kali semula', 'Empat kali semula'],
    correctIndex: 2,
    explanation: 'Karena E = h·c/λ, memperkecil λ menjadi ½λ membuat E menjadi 2E.',
    competency: 'Fisika Kuantum',
  },
  {
    id: 'f3',
    prompt: 'Dua resistor 6 Ω dan 3 Ω disusun paralel kemudian dihubungkan ke sumber tegangan 12 V. Arus total rangkaian tersebut adalah...',
    options: ['2 A', '4 A', '6 A', '8 A'],
    correctIndex: 2,
    explanation: 'Rp = (6×3)/(6+3) = 2 Ω. Arus I = V/Rp = 12/2 = 6 A.',
    competency: 'Listrik Dinamis',
  },
  {
    id: 'f4',
    prompt: 'Gelombang transversal merambat dengan frekuensi 20 Hz dan panjang gelombang 0,4 m. Cepat rambat gelombang tersebut adalah...',
    options: ['4 m/s', '8 m/s', '12 m/s', '50 m/s'],
    correctIndex: 1,
    explanation: 'v = λ·f = 0,4 × 20 = 8 m/s.',
    competency: 'Gelombang Mekanik',
  },
  {
    id: 'f5',
    prompt: 'Pada efek fotolistrik, elektron dapat terlepas dari permukaan logam apabila...',
    options: [
      'Intensitas cahaya tinggi meski frekuensi kecil',
      'Frekuensi cahaya datang lebih besar dari frekuensi ambang logam',
      'Panjang gelombang lebih besar dari panjang gelombang ambang',
      'Suhu logam diturunkan mendekati nol mutlak',
    ],
    correctIndex: 1,
    explanation: 'Syarat terjadinya efek fotolistrik adalah f > f₀ (energi foton melebihi fungsi kerja logam).',
    competency: 'Efek Fotolistrik',
  },
];

const ENGLISH_QUESTIONS: ExamQuestion[] = [
  {
    id: 'e1',
    prompt: 'Choose the most accurate sentence to complete: "By the time the proctor announced the final five minutes, Aisyah ___ all essay items."',
    options: ['completes', 'has completed', 'had completed', 'was completing'],
    correctIndex: 2,
    explanation: 'Past perfect tense ("had completed") expresses an action completed before another past action.',
    competency: 'Academic Grammar',
  },
  {
    id: 'e2',
    prompt: 'The word "mitigate" in "End-to-end encryption helps mitigate unauthorized interception" is closest in meaning to...',
    options: ['accelerate', 'reduce', 'expose', 'complicate'],
    correctIndex: 1,
    explanation: '"Mitigate" means to make less severe, harmful, or painful (reduce).',
    competency: 'Vocabulary in Context',
  },
  {
    id: 'e3',
    prompt: 'Which transition best signals contrast in a formal research essay?',
    options: ['Furthermore', 'Consequently', 'Nevertheless', 'Specifically'],
    correctIndex: 2,
    explanation: '"Nevertheless" introduces a contrasting clause or concession formally.',
    competency: 'Discourse Coherence',
  },
  {
    id: 'e4',
    prompt: 'Identify the grammatically correct passive transformation of "The committee will publish the verified grades tomorrow."',
    options: [
      'The verified grades will published tomorrow.',
      'The verified grades will be published tomorrow by the committee.',
      'The verified grades are being published tomorrow.',
      'The committee will be published the verified grades tomorrow.',
    ],
    correctIndex: 1,
    explanation: 'Future simple passive follows the pattern: will + be + past participle.',
    competency: 'Passive Voice',
  },
  {
    id: 'e5',
    prompt: 'In an analytical exposition text, the section that restates the writer\'s main stance is called...',
    options: ['Orientation', 'Complication', 'Reiteration', 'Resolution'],
    correctIndex: 2,
    explanation: 'Analytical exposition consists of Thesis, Arguments, and Reiteration.',
    competency: 'Reading Comprehension',
  },
];

export async function seedInitialSchoolData(ownerUid: string, ownerName: string): Promise<void> {
  const today = new Date();
  const isoDate = (offsetDays: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  };
  const periodKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const periodLabel = today.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

  // Encrypt all 3 exam question banks with real Web Crypto AES-GCM-256
  const mathEnc = await encryptExamQuestions(MATH_QUESTIONS, 'MTK2026');
  const phyEnc = await encryptExamQuestions(PHYSICS_QUESTIONS, 'FIS2026');
  const engEnc = await encryptExamQuestions(ENGLISH_QUESTIONS, 'ING2026');

  try {
    // 1. School settings (preserve existing custom logo/profile if admin already saved one)
    const existingSettings = await getDoc(doc(db, 'schoolSettings', 'default'));
    if (!existingSettings.exists()) {
      await setDoc(doc(db, 'schoolSettings', 'default'), {
        ownerId: ownerUid,
        schoolName: 'SMA Negeri Unggulan Nusantara',
        npsn: '20219842',
        schoolLevel: 'SMA / MA',
        accreditation: 'A (Unggul)',
        academicYear: '2026/2027',
        semester: 'Ganjil',
        headmasterName: 'Dr. H. Rahmat Hidayat, M.Pd.',
        headmasterNip: '19720418 199802 1 003',
        homeroomName: ownerName || 'Siti Aminah, S.Pd.',
        city: 'Bandung',
        introPhaseActive: true,
        introPhaseEndDate: isoDate(45),
        simulatedExtraStudents: 0,
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Batch Students (6 realistic Indonesian students)
    const batch1 = writeBatch(db);
    const sampleStudents = [
      {
        id: 'stu_001',
        nisn: '0084512901',
        examNumber: 'UBH-2026-0101',
        fullName: 'Raka Pratama Wijaya',
        className: 'XII IPA 1',
        room: 'Ruang 01',
        seatNumber: 'A-01',
        gender: 'L',
        parentName: 'Bapak Hendra Wijaya',
        parentPhone: '0812-2210-4401',
        tokenCode: 'RK8412',
        avatarKey: 'male',
      },
      {
        id: 'stu_002',
        nisn: '0084512902',
        examNumber: 'UBH-2026-0102',
        fullName: 'Nadia Azzahra Putri',
        className: 'XII IPA 1',
        room: 'Ruang 01',
        seatNumber: 'A-02',
        gender: 'P',
        parentName: 'Ibu Ratna Kusuma',
        parentPhone: '0813-8821-1092',
        tokenCode: 'ND5520',
        avatarKey: 'female',
      },
      {
        id: 'stu_003',
        nisn: '0084512903',
        examNumber: 'UBH-2026-0103',
        fullName: 'Dimas Bagus Santoso',
        className: 'XII IPA 1',
        room: 'Ruang 01',
        seatNumber: 'A-03',
        gender: 'L',
        parentName: 'Bapak Agus Santoso',
        parentPhone: '0811-2390-7712',
        tokenCode: 'DM9034',
        avatarKey: 'male',
      },
      {
        id: 'stu_004',
        nisn: '0084512904',
        examNumber: 'UBH-2026-0104',
        fullName: 'Aisyah Rahmawati',
        className: 'XII IPA 2',
        room: 'Ruang 02',
        seatNumber: 'B-01',
        gender: 'P',
        parentName: 'Ibu Dewi Rahmawati',
        parentPhone: '0815-6671-3348',
        tokenCode: 'AS7719',
        avatarKey: 'female',
      },
      {
        id: 'stu_005',
        nisn: '0084512905',
        examNumber: 'UBH-2026-0105',
        fullName: 'Fajar Mahendra Putra',
        className: 'XII IPA 2',
        room: 'Ruang 02',
        seatNumber: 'B-02',
        gender: 'L',
        parentName: 'Bapak Bambang Putra',
        parentPhone: '0812-9044-5180',
        tokenCode: 'FJ3108',
        avatarKey: 'initials',
      },
      {
        id: 'stu_006',
        nisn: '0084512906',
        examNumber: 'UBH-2026-0106',
        fullName: 'Salsabila Khairunnisa',
        className: 'XII IPA 2',
        room: 'Ruang 02',
        seatNumber: 'B-03',
        gender: 'P',
        parentName: 'Bapak Taufik Hidayat',
        parentPhone: '0817-4402-8821',
        tokenCode: 'SB6482',
        avatarKey: 'female',
      },
    ];

    for (const s of sampleStudents) {
      batch1.set(doc(db, 'students', s.id), {
        ownerId: ownerUid,
        nisn: s.nisn,
        examNumber: s.examNumber,
        fullName: s.fullName,
        className: s.className,
        room: s.room,
        seatNumber: s.seatNumber,
        gender: s.gender,
        parentName: s.parentName,
        parentPhone: s.parentPhone,
        status: 'active',
        tokenCode: s.tokenCode,
        avatarKey: s.avatarKey,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 3. Three Encrypted Exams
    batch1.set(doc(db, 'exams', 'exam_mtk_12'), {
      ownerId: ownerUid,
      title: 'Penilaian Akhir Semester — Matematika Peminatan',
      subject: 'Matematika',
      className: 'XII IPA 1',
      durationMinutes: 45,
      scheduledDate: isoDate(0),
      scheduledTime: '08:00 WIB',
      tokenCode: 'MTK2026',
      status: 'active',
      requireFaceVerify: true,
      strictAntiCheat: true,
      maxViolations: 3,
      passingScore: 75,
      questionCount: MATH_QUESTIONS.length,
      ...mathEnc,
      keyHint: 'Token ruang ujian: MTK2026',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch1.set(doc(db, 'exams', 'exam_fis_12'), {
      ownerId: ownerUid,
      title: 'Evaluasi Kompetensi — Fisika Modern & Listrik',
      subject: 'Fisika',
      className: 'XII IPA 1',
      durationMinutes: 40,
      scheduledDate: isoDate(1),
      scheduledTime: '10:00 WIB',
      tokenCode: 'FIS2026',
      status: 'active',
      requireFaceVerify: true,
      strictAntiCheat: true,
      maxViolations: 3,
      passingScore: 75,
      questionCount: PHYSICS_QUESTIONS.length,
      ...phyEnc,
      keyHint: 'Token ruang ujian: FIS2026',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch1.set(doc(db, 'exams', 'exam_ing_12'), {
      ownerId: ownerUid,
      title: 'Asesmen Literasi — Bahasa Inggris Akademik',
      subject: 'Bahasa Inggris',
      className: 'XII IPA 2',
      durationMinutes: 35,
      scheduledDate: isoDate(2),
      scheduledTime: '08:30 WIB',
      tokenCode: 'ING2026',
      status: 'published',
      requireFaceVerify: false,
      strictAntiCheat: true,
      maxViolations: 4,
      passingScore: 78,
      questionCount: ENGLISH_QUESTIONS.length,
      ...engEnc,
      keyHint: 'Token ruang ujian: ING2026',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch1.commit();

    // 4. Batch Attempts (after exams exist so exists() rule passes!)
    const batch2 = writeBatch(db);
    const sampleAttempts = [
      {
        id: 'att_001',
        examId: 'exam_mtk_12',
        examTitle: 'Penilaian Akhir Semester — Matematika Peminatan',
        subject: 'Matematika',
        studentId: 'stu_001',
        studentUid: ownerUid,
        studentName: 'Raka Pratama Wijaya',
        nisn: '0084512901',
        className: 'XII IPA 1',
        status: 'submitted',
        score: 100,
        correctCount: 5,
        totalQuestions: 5,
        answeredCount: 5,
        violationCount: 0,
        faceVerified: true,
        faceConfidence: 97,
        faceCheckNote: 'Wajah tunggal terverifikasi jelas dengan pencahayaan baik.',
        syncedFromOffline: false,
        answersMap: { m1: 1, m2: 2, m3: 0, m4: 2, m5: 1 },
        submittedAt: new Date(Date.now() - 3600_000 * 4).toISOString(),
      },
      {
        id: 'att_002',
        examId: 'exam_mtk_12',
        examTitle: 'Penilaian Akhir Semester — Matematika Peminatan',
        subject: 'Matematika',
        studentId: 'stu_002',
        studentUid: ownerUid,
        studentName: 'Nadia Azzahra Putri',
        nisn: '0084512902',
        className: 'XII IPA 1',
        status: 'submitted',
        score: 80,
        correctCount: 4,
        totalQuestions: 5,
        answeredCount: 5,
        violationCount: 0,
        faceVerified: true,
        faceConfidence: 95,
        faceCheckNote: 'Identitas wajah terkonfirmasi stabil sepanjang sesi.',
        syncedFromOffline: true,
        answersMap: { m1: 1, m2: 2, m3: 1, m4: 2, m5: 1 },
        submittedAt: new Date(Date.now() - 3600_000 * 3).toISOString(),
      },
      {
        id: 'att_003',
        examId: 'exam_mtk_12',
        examTitle: 'Penilaian Akhir Semester — Matematika Peminatan',
        subject: 'Matematika',
        studentId: 'stu_003',
        studentUid: ownerUid,
        studentName: 'Dimas Bagus Santoso',
        nisn: '0084512903',
        className: 'XII IPA 1',
        status: 'flagged',
        score: 60,
        correctCount: 3,
        totalQuestions: 5,
        answeredCount: 4,
        violationCount: 2,
        lastViolationType: 'tab_switch',
        faceVerified: true,
        faceConfidence: 88,
        faceCheckNote: 'Terdeteksi jeda berpindah tab sebanyak 2 kali.',
        syncedFromOffline: false,
        answersMap: { m1: 1, m2: 0, m3: 0, m4: 2 },
      },
      {
        id: 'att_004',
        examId: 'exam_fis_12',
        examTitle: 'Evaluasi Kompetensi — Fisika Modern & Listrik',
        subject: 'Fisika',
        studentId: 'stu_002',
        studentUid: ownerUid,
        studentName: 'Nadia Azzahra Putri',
        nisn: '0084512902',
        className: 'XII IPA 1',
        status: 'submitted',
        score: 100,
        correctCount: 5,
        totalQuestions: 5,
        answeredCount: 5,
        violationCount: 0,
        faceVerified: true,
        faceConfidence: 96,
        faceCheckNote: 'Verifikasi wajah berhasil tanpa anomali.',
        syncedFromOffline: false,
        answersMap: { f1: 2, f2: 2, f3: 2, f4: 1, f5: 1 },
        submittedAt: new Date(Date.now() - 3600_000 * 2).toISOString(),
      },
      {
        id: 'att_005',
        examId: 'exam_ing_12',
        examTitle: 'Asesmen Literasi — Bahasa Inggris Akademik',
        subject: 'Bahasa Inggris',
        studentId: 'stu_004',
        studentUid: ownerUid,
        studentName: 'Aisyah Rahmawati',
        nisn: '0084512904',
        className: 'XII IPA 2',
        status: 'submitted',
        score: 80,
        correctCount: 4,
        totalQuestions: 5,
        answeredCount: 5,
        violationCount: 1,
        lastViolationType: 'window_blur',
        faceVerified: true,
        faceConfidence: 93,
        faceCheckNote: 'Sempat kehilangan fokus jendela 1 kali (notifikasi OS).',
        syncedFromOffline: false,
        answersMap: { e1: 2, e2: 1, e3: 2, e4: 1, e5: 0 },
        submittedAt: new Date(Date.now() - 3600_000 * 1).toISOString(),
      },
      {
        id: 'att_006',
        examId: 'exam_fis_12',
        examTitle: 'Evaluasi Kompetensi — Fisika Modern & Listrik',
        subject: 'Fisika',
        studentId: 'stu_005',
        studentUid: ownerUid,
        studentName: 'Fajar Mahendra Putra',
        nisn: '0084512905',
        className: 'XII IPA 2',
        status: 'submitted',
        score: 60,
        correctCount: 3,
        totalQuestions: 5,
        answeredCount: 5,
        violationCount: 0,
        faceVerified: true,
        faceConfidence: 91,
        faceCheckNote: 'Pengerjaan tertib, perlu penguatan materi fisika kuantum.',
        syncedFromOffline: true,
        answersMap: { f1: 2, f2: 0, f3: 2, f4: 1, f5: 0 },
        submittedAt: new Date(Date.now() - 3600_000 * 5).toISOString(),
      },
    ];

    for (const a of sampleAttempts) {
      batch2.set(doc(db, 'attempts', a.id), {
        ownerId: ownerUid,
        ...a,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch2.commit();

    // 5. Batch Proctor Logs, Calendar, Notifications, Parent Reports, Billing Invoice
    const batch3 = writeBatch(db);

    batch3.set(doc(db, 'proctorLogs', 'log_001'), {
      ownerId: ownerUid,
      attemptId: 'att_003',
      examId: 'exam_mtk_12',
      examTitle: 'Penilaian Akhir Semester — Matematika Peminatan',
      studentUid: ownerUid,
      studentName: 'Dimas Bagus Santoso',
      className: 'XII IPA 1',
      eventType: 'tab_switch',
      severity: 'critical',
      detail: 'Siswa berpindah tab browser selama 9 detik saat mengerjakan soal nomor 4.',
      resolved: false,
      createdAt: serverTimestamp(),
    });

    batch3.set(doc(db, 'proctorLogs', 'log_002'), {
      ownerId: ownerUid,
      attemptId: 'att_005',
      examId: 'exam_ing_12',
      examTitle: 'Asesmen Literasi — Bahasa Inggris Akademik',
      studentUid: ownerUid,
      studentName: 'Aisyah Rahmawati',
      className: 'XII IPA 2',
      eventType: 'window_blur',
      severity: 'warning',
      detail: 'Jendela ujian sempat kehilangan fokus selama 3 detik.',
      resolved: true,
      createdAt: serverTimestamp(),
    });

    batch3.set(doc(db, 'proctorLogs', 'log_003'), {
      ownerId: ownerUid,
      attemptId: 'att_002',
      examId: 'exam_mtk_12',
      examTitle: 'Penilaian Akhir Semester — Matematika Peminatan',
      studentUid: ownerUid,
      studentName: 'Nadia Azzahra Putri',
      className: 'XII IPA 1',
      eventType: 'online_resync',
      severity: 'info',
      detail: 'Jawaban mode offline berhasil disinkronkan otomatis ke Firestore.',
      resolved: true,
      createdAt: serverTimestamp(),
    });

    const events = [
      {
        id: 'ev_001',
        title: 'PAS Matematika Peminatan (Ruang 01-02)',
        description: 'Gunakan browser penuh & aktifkan kamera untuk verifikasi wajah. Token: MTK2026.',
        category: 'ujian',
        className: 'XII IPA 1',
        eventDate: isoDate(0),
        eventTime: '08:00',
        subject: 'Matematika',
      },
      {
        id: 'ev_002',
        title: 'Evaluasi Fisika Modern & Listrik',
        description: 'Review rumus efek fotolistrik dan rangkaian paralel sebelum sesi dimulai.',
        category: 'ujian',
        className: 'XII IPA 1',
        eventDate: isoDate(1),
        eventTime: '10:00',
        subject: 'Fisika',
      },
      {
        id: 'ev_003',
        title: 'Unggah Rangkuman Integral Tentu',
        description: 'Latihan mandiri 5 soal HOTS terlampir pada modul kelas.',
        category: 'tugas',
        className: 'XII IPA 1',
        eventDate: isoDate(1),
        eventTime: '15:00',
        subject: 'Matematika',
      },
      {
        id: 'ev_004',
        title: 'Update Modul Analytical Exposition',
        description: 'Materi tambahan kosakata akademik untuk persiapan ujian literasi.',
        category: 'materi',
        className: 'XII IPA 2',
        eventDate: isoDate(2),
        eventTime: '07:30',
        subject: 'Bahasa Inggris',
      },
      {
        id: 'ev_005',
        title: 'Distribusi Laporan Orang Tua Otomatis',
        description: 'Rekap nilai wali kelas dan ringkasan perkembangan AI dikirim ke portal orang tua.',
        category: 'rapor',
        className: 'Semua Kelas',
        eventDate: isoDate(4),
        eventTime: '13:00',
        subject: 'Wali Kelas',
      },
    ];

    for (const ev of events) {
      batch3.set(doc(db, 'calendarEvents', ev.id), {
        ownerId: ownerUid,
        ...ev,
        visibility: 'school',
        completed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch3.set(doc(db, 'notifications', 'notif_001'), {
      ownerId: ownerUid,
      targetRole: 'all',
      targetUid: 'all',
      title: 'Jadwal PAS Matematika Aktif Hari Ini',
      message: 'Sesi dimulai pukul 08:00 WIB dengan enkripsi AES-GCM-256 dan verifikasi wajah. Token: MTK2026.',
      category: 'jadwal',
      isRead: false,
      createdAt: serverTimestamp(),
    });

    batch3.set(doc(db, 'notifications', 'notif_002'), {
      ownerId: ownerUid,
      targetRole: 'guru',
      targetUid: 'all',
      title: 'Peringatan Perpindahan Tab — Dimas Bagus Santoso',
      message: 'Sistem mendeteksi 2 kali perpindahan tab pada PAS Matematika Peminatan (XII IPA 1).',
      category: 'keamanan',
      isRead: false,
      createdAt: serverTimestamp(),
    });

    batch3.set(doc(db, 'notifications', 'notif_003'), {
      ownerId: ownerUid,
      targetRole: 'siswa',
      targetUid: 'all',
      title: 'Pembaruan Materi Bahasa Inggris Akademik',
      message: 'Modul ringkasan Passive Voice & Past Perfect tersedia untuk persiapan ujian besok.',
      category: 'materi',
      isRead: false,
      createdAt: serverTimestamp(),
    });

    batch3.set(doc(db, 'parentReports', 'rep_stu_001'), {
      ownerId: ownerUid,
      studentId: 'stu_001',
      studentUid: ownerUid,
      studentName: 'Raka Pratama Wijaya',
      nisn: '0084512901',
      className: 'XII IPA 1',
      periodLabel,
      averageScore: 100,
      examsCompleted: 1,
      integrityScore: 100,
      attendanceNote: 'Hadir tepat waktu · Verifikasi wajah 97%',
      aiSummary:
        'Ananda Raka menunjukkan penguasaan sangat baik pada materi Matematika Peminatan dengan capaian nilai sempurna 100 dan integritas ujian penuh tanpa pelanggaran layar.',
      recommendation:
        'Pertahankan rutinitas belajar terstruktur dan mulai perluas latihan soal pengayaan olimpiade atau seleksi perguruan tinggi.',
      publishedToParent: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch3.set(doc(db, 'parentReports', 'rep_stu_002'), {
      ownerId: ownerUid,
      studentId: 'stu_002',
      studentUid: ownerUid,
      studentName: 'Nadia Azzahra Putri',
      nisn: '0084512902',
      className: 'XII IPA 1',
      periodLabel,
      averageScore: 90,
      examsCompleted: 2,
      integrityScore: 100,
      attendanceNote: 'Hadir lengkap · Sinkronisasi offline berhasil',
      aiSummary:
        'Ananda Nadia mencapai rata-rata 90 dari 2 ujian (Matematika 80, Fisika 100). Kepatuhan terhadap aturan anti-kecurangan sangat baik (100%).',
      recommendation:
        'Fokuskan pendampingan singkat pada subtopik peluang kombinatorik agar capaian Matematika menyamai Fisika.',
      publishedToParent: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch3.set(doc(db, 'billingInvoices', `inv_${periodKey}`), {
      ownerId: ownerUid,
      periodKey,
      periodLabel,
      schoolName: 'SMA Negeri Unggulan Nusantara',
      totalStudents: 6,
      freeQuota: 50,
      billableStudents: 0,
      ratePerStudent: 200,
      amountIdr: 0,
      status: 'free_tier',
      payerNote: 'Fase perkenalan aktif — gratis 50 siswa pertama.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch3.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedInitialSchoolData');
  }
}

export const CLOUD_FUNCTIONS_SNIPPET = `import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

initializeApp();
const db = getFirestore();

const FREE_STUDENT_QUOTA = 50;
const RATE_PER_EXTRA_STUDENT_IDR = 200;

// 1. Notifikasi real-time jika terdeteksi manipulasi ujian
export const onProctorViolationCreated = onDocumentCreated(
  { document: 'proctorLogs/{logId}', region: 'asia-southeast2' },
  async (event) => {
    const data = event.data?.data();
    if (!data || data.severity === 'info') return;
    await db.collection('notifications').add({
      ownerId: data.ownerId,
      targetRole: 'guru',
      targetUid: 'all',
      title: \`Peringatan Integritas: \${data.studentName}\`,
      message: \`\${data.detail} pada \${data.examTitle}.\`,
      category: 'keamanan',
      isRead: false,
      createdAt: FieldValue.serverTimestamp(),
    });
    await getMessaging().send({
      topic: \`proctor_\${data.examId}\`,
      notification: {
        title: \`Anomali Ujian (\${data.severity.toUpperCase()})\`,
        body: \`\${data.studentName} — \${data.detail}\`,
      },
    });
  }
);

// 2. Laporan hasil otomatis untuk orang tua setelah submit
export const onAttemptSubmitted = onDocumentUpdated(
  { document: 'attempts/{attemptId}', region: 'asia-southeast2' },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after || before.status === 'submitted' || after.status !== 'submitted') return;
    const integrity = Math.max(0, 100 - Number(after.violationCount || 0) * 15);
    await db.collection('notifications').add({
      ownerId: after.ownerId,
      targetRole: 'orang_tua',
      targetUid: after.studentUid,
      title: \`Hasil Ujian \${after.subject} Tersedia\`,
      message: \`\${after.studentName} meraih nilai \${after.score} (integritas \${integrity}%).\`,
      category: 'nilai',
      isRead: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
);

// 3. Penagihan bulanan otomatis: gratis 50 siswa pertama, Rp 200/siswa berikutnya
export const generateMonthlyInvoices = onSchedule(
  { schedule: '0 1 1 * *', timeZone: 'Asia/Jakarta', region: 'asia-southeast2' },
  async () => {
    const activeSnap = await db.collection('students').where('status', '==', 'active').count().get();
    const totalStudents = activeSnap.data().count;
    const billableStudents = Math.max(0, totalStudents - FREE_STUDENT_QUOTA);
    const amountIdr = billableStudents * RATE_PER_EXTRA_STUDENT_IDR;
    const now = new Date();
    const periodKey = \`\${now.getFullYear()}-\${String(now.getMonth() + 1).padStart(2, '0')}\`;
    await db.collection('billingInvoices').doc(\`inv_\${periodKey}\`).set({
      periodKey,
      totalStudents,
      freeQuota: FREE_STUDENT_QUOTA,
      billableStudents,
      ratePerStudent: RATE_PER_EXTRA_STUDENT_IDR,
      amountIdr,
      status: amountIdr === 0 ? 'free_tier' : 'unpaid',
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
);`;
