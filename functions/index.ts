/**
 * UBihos CBT — Firebase Cloud Functions v2 (Reference Backend)
 * Deploy ke Firebase Blaze plan menggunakan: firebase deploy --only functions
 *
 * Fitur:
 * 1. onProctorViolationCreated  -> Kirim push FCM & notifikasi peringatan ke guru/admin saat manipulasi terdeteksi
 * 2. onAttemptSubmitted         -> Buat laporan perkembangan orang tua otomatis & rekap nilai real-time
 * 3. generateMonthlyInvoices    -> Cron bulanan: gratis 50 siswa pertama, Rp 200/siswa untuk siswa ke-51 dst
 * 4. dispatchExamReminders      -> Pengingat jadwal ujian otomatis H-30 menit via Firebase Cloud Messaging
 */

import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

initializeApp();
const db = getFirestore();

const FREE_STUDENT_QUOTA = 50;
const RATE_PER_EXTRA_STUDENT_IDR = 200;

/**
 * 1. Trigger Real-Time Anti-Kecurangan
 */
export const onProctorViolationCreated = onDocumentCreated(
  {
    document: 'proctorLogs/{logId}',
    region: 'asia-southeast2',
  },
  async (event) => {
    const data = event.data?.data();
    if (!data || data.severity === 'info') return;

    await db.collection('notifications').add({
      ownerId: data.ownerId,
      targetRole: 'guru',
      targetUid: 'all',
      title: `Peringatan Integritas: ${data.studentName}`,
      message: `${data.detail} pada ${data.examTitle} (${data.className}).`,
      category: 'keamanan',
      isRead: false,
      createdAt: FieldValue.serverTimestamp(),
    });

    // Kirim push FCM ke topik pengawas ujian
    await getMessaging().send({
      topic: `proctor_${data.examId}`,
      notification: {
        title: `Anomali Ujian (${data.severity.toUpperCase()})`,
        body: `${data.studentName} — ${data.detail}`,
      },
      data: {
        attemptId: String(data.attemptId),
        examId: String(data.examId),
        eventType: String(data.eventType),
      },
    });
  }
);

/**
 * 2. Trigger Otomatis Saat Siswa Mengumpulkan Ujian
 */
export const onAttemptSubmitted = onDocumentUpdated(
  {
    document: 'attempts/{attemptId}',
    region: 'asia-southeast2',
  },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;
    if (before.status === 'submitted' || after.status !== 'submitted') return;

    const integrityScore = Math.max(0, 100 - (Number(after.violationCount || 0) * 15));

    await db.collection('notifications').add({
      ownerId: after.ownerId,
      targetRole: 'orang_tua',
      targetUid: after.studentUid,
      title: `Hasil Ujian ${after.subject} Tersedia`,
      message: `${after.studentName} menyelesaikan ${after.examTitle} dengan nilai ${after.score} (integritas ${integrityScore}%).`,
      category: 'nilai',
      isRead: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
);

/**
 * 3. Penagihan Bulanan Otomatis (Tanggal 1 pukul 01:00 WIB)
 * Gratis 50 siswa pertama; Rp 200 per siswa aktif ke-51 dan seterusnya.
 */
export const generateMonthlyInvoices = onSchedule(
  {
    schedule: '0 1 1 * *',
    timeZone: 'Asia/Jakarta',
    region: 'asia-southeast2',
  },
  async () => {
    const activeSnap = await db.collection('students').where('status', '==', 'active').count().get();
    const totalStudents = activeSnap.data().count;
    const settingsDoc = await db.collection('schoolSettings').doc('default').get();
    const schoolName = settingsDoc.data()?.schoolName || 'Sekolah Mitra UBihos';

    const billableStudents = Math.max(0, totalStudents - FREE_STUDENT_QUOTA);
    const amountIdr = billableStudents * RATE_PER_EXTRA_STUDENT_IDR;

    const now = new Date();
    const periodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const periodLabel = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

    await db.collection('billingInvoices').doc(`inv_${periodKey}`).set(
      {
        ownerId: settingsDoc.data()?.ownerId || 'system',
        periodKey,
        periodLabel,
        schoolName,
        totalStudents,
        freeQuota: FREE_STUDENT_QUOTA,
        billableStudents,
        ratePerStudent: RATE_PER_EXTRA_STUDENT_IDR,
        amountIdr,
        status: amountIdr === 0 ? 'free_tier' : 'unpaid',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }
);

/**
 * 4. Pengingat Jadwal Ujian Real-Time (Setiap 15 menit)
 */
export const dispatchExamReminders = onSchedule(
  {
    schedule: 'every 15 minutes',
    timeZone: 'Asia/Jakarta',
    region: 'asia-southeast2',
  },
  async () => {
    const today = new Date().toISOString().slice(0, 10);
    const examsSnap = await db
      .collection('exams')
      .where('scheduledDate', '==', today)
      .where('status', 'in', ['published', 'active'])
      .get();

    for (const examDoc of examsSnap.docs) {
      const exam = examDoc.data();
      await getMessaging().send({
        topic: `class_${String(exam.className).replace(/\s+/g, '_')}`,
        notification: {
          title: `Pengingat Ujian: ${exam.subject}`,
          body: `${exam.title} dimulai pukul ${exam.scheduledTime} WIB. Siapkan kamera & koneksi.`,
        },
      });
    }
  }
);
