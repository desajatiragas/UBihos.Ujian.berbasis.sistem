import { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  Building2,
  Check,
  Copy,
  CreditCard,
  Download,
  Lock,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  db,
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { formatDateId, formatRupiah } from '../lib/exportUtils';
import { CLOUD_FUNCTIONS_SNIPPET } from '../lib/seedData';
import {
  FREE_STUDENT_QUOTA,
  RATE_PER_EXTRA_STUDENT_IDR,
  type BillingConfigRecord,
  type BillingInvoiceRecord,
  type SchoolSettingRecord,
  type UserProfile,
} from '../types/exam';

interface BillingAndCloudProps {
  mode: 'billing' | 'cloud';
  activeStudentCount: number;
  invoices: BillingInvoiceRecord[];
  billingConfig: BillingConfigRecord | null;
  schoolSettings: SchoolSettingRecord;
  profile: UserProfile;
  isAdmin: boolean;
  isOwnerAdmin: boolean;
  offlineQueueCount: number;
  onSyncOfflineQueue: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

interface PaymentChannelItem {
  id: string;
  name: string;
  account: string;
  holder: string;
  qrisPayload?: string;
}

export function BillingAndCloudView({
  mode,
  activeStudentCount,
  invoices,
  billingConfig,
  schoolSettings,
  profile,
  isAdmin,
  isOwnerAdmin,
  offlineQueueCount,
  onSyncOfflineQueue,
  onToast,
}: BillingAndCloudProps) {
  const extraSim = Number(schoolSettings.simulatedExtraStudents || 0);
  const [simExtraInput, setSimExtraInput] = useState<number>(extraSim);
  const [payModalInvoice, setPayModalInvoice] = useState<BillingInvoiceRecord | null>(null);
  const [payMethod, setPayMethod] = useState<'transfer_bank' | 'e_wallet'>('transfer_bank');
  const [payChannel, setPayChannel] = useState<string>('');
  const [refCode, setRefCode] = useState<string>('');
  const [payerNote, setPayerNote] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Owner payment destination configuration modal
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [cfgHolder, setCfgHolder] = useState('');
  const [cfgWa, setCfgWa] = useState('');
  const [cfgBca, setCfgBca] = useState('');
  const [cfgMandiri, setCfgMandiri] = useState('');
  const [cfgBni, setCfgBni] = useState('');
  const [cfgBri, setCfgBri] = useState('');
  const [cfgCustomName, setCfgCustomName] = useState('');
  const [cfgCustomAcc, setCfgCustomAcc] = useState('');
  const [cfgGopay, setCfgGopay] = useState('');
  const [cfgOvo, setCfgOvo] = useState('');
  const [cfgDana, setCfgDana] = useState('');
  const [cfgQrisLabel, setCfgQrisLabel] = useState('');
  const [cfgQrisPayload, setCfgQrisPayload] = useState('');

  const openConfigModal = () => {
    setCfgHolder(billingConfig?.accountHolder || profile.displayName || '');
    setCfgWa(billingConfig?.contactWhatsapp || '');
    setCfgBca(billingConfig?.bankBca || '');
    setCfgMandiri(billingConfig?.bankMandiri || '');
    setCfgBni(billingConfig?.bankBni || '');
    setCfgBri(billingConfig?.bankBri || '');
    setCfgCustomName(billingConfig?.customBankName || '');
    setCfgCustomAcc(billingConfig?.customBankAccount || '');
    setCfgGopay(billingConfig?.ewalletGopay || '');
    setCfgOvo(billingConfig?.ewalletOvo || '');
    setCfgDana(billingConfig?.ewalletDana || '');
    setCfgQrisLabel(billingConfig?.qrisLabel || '');
    setCfgQrisPayload(billingConfig?.qrisPayload || '');
    setShowConfigModal(true);
  };

  const bankChannels = useMemo<PaymentChannelItem[]>(() => {
    if (!billingConfig) return [];
    const holder = billingConfig.accountHolder || '-';
    const list: PaymentChannelItem[] = [];
    if (billingConfig.bankBca?.trim()) {
      list.push({ id: 'BCA', name: 'Bank BCA', account: billingConfig.bankBca.trim(), holder });
    }
    if (billingConfig.bankMandiri?.trim()) {
      list.push({ id: 'Mandiri', name: 'Bank Mandiri', account: billingConfig.bankMandiri.trim(), holder });
    }
    if (billingConfig.bankBni?.trim()) {
      list.push({ id: 'BNI', name: 'Bank BNI', account: billingConfig.bankBni.trim(), holder });
    }
    if (billingConfig.bankBri?.trim()) {
      list.push({ id: 'BRI', name: 'Bank BRI', account: billingConfig.bankBri.trim(), holder });
    }
    if (billingConfig.customBankName?.trim() && billingConfig.customBankAccount?.trim()) {
      const label = billingConfig.customBankName.trim();
      list.push({ id: label.slice(0, 24), name: label, account: billingConfig.customBankAccount.trim(), holder });
    }
    return list;
  }, [billingConfig]);

  const ewalletChannels = useMemo<PaymentChannelItem[]>(() => {
    if (!billingConfig) return [];
    const holder = billingConfig.accountHolder || '-';
    const list: PaymentChannelItem[] = [];
    if (billingConfig.qrisPayload?.trim() || billingConfig.qrisLabel?.trim()) {
      list.push({
        id: 'QRIS',
        name: 'QRIS (Semua E-Wallet & Bank)',
        account: billingConfig.qrisLabel?.trim() || 'Pindai kode QR di samping',
        holder,
        qrisPayload: billingConfig.qrisPayload?.trim(),
      });
    }
    if (billingConfig.ewalletGopay?.trim()) {
      list.push({ id: 'GoPay', name: 'GoPay', account: billingConfig.ewalletGopay.trim(), holder });
    }
    if (billingConfig.ewalletOvo?.trim()) {
      list.push({ id: 'OVO', name: 'OVO', account: billingConfig.ewalletOvo.trim(), holder });
    }
    if (billingConfig.ewalletDana?.trim()) {
      list.push({ id: 'DANA', name: 'DANA', account: billingConfig.ewalletDana.trim(), holder });
    }
    return list;
  }, [billingConfig]);

  const hasAnyChannel = bankChannels.length > 0 || ewalletChannels.length > 0;

  const effectiveTotalStudents = activeStudentCount + simExtraInput;
  const freeUsed = Math.min(FREE_STUDENT_QUOTA, effectiveTotalStudents);
  const billableStudents = Math.max(0, effectiveTotalStudents - FREE_STUDENT_QUOTA);
  const monthlyBillIdr = billableStudents * RATE_PER_EXTRA_STUDENT_IDR;
  const freePercent = Math.min(100, Math.round((effectiveTotalStudents / FREE_STUDENT_QUOTA) * 100));

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(null), 1500);
      onToast('Nomor tujuan disalin ke papan klip.', 'success');
    } catch {
      onToast('Gagal menyalin otomatis. Silakan salin manual.', 'warning');
    }
  };

  const handleSaveBillingConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwnerAdmin) return;
    if (cfgHolder.trim().length < 2) {
      onToast('Nama pemilik rekening (a.n.) wajib diisi.', 'warning');
      return;
    }
    setSavingConfig(true);
    try {
      await setDoc(doc(db, 'billingConfig', 'owner'), {
        ownerId: billingConfig?.ownerId || profile.uid,
        accountHolder: cfgHolder.trim().slice(0, 100),
        contactWhatsapp: cfgWa.trim().slice(0, 32),
        bankBca: cfgBca.trim().slice(0, 40),
        bankMandiri: cfgMandiri.trim().slice(0, 40),
        bankBni: cfgBni.trim().slice(0, 40),
        bankBri: cfgBri.trim().slice(0, 40),
        customBankName: cfgCustomName.trim().slice(0, 48),
        customBankAccount: cfgCustomAcc.trim().slice(0, 40),
        ewalletGopay: cfgGopay.trim().slice(0, 32),
        ewalletOvo: cfgOvo.trim().slice(0, 32),
        ewalletDana: cfgDana.trim().slice(0, 32),
        qrisLabel: cfgQrisLabel.trim().slice(0, 64),
        qrisPayload: cfgQrisPayload.trim().slice(0, 600),
        updatedAt: serverTimestamp(),
      });
      setShowConfigModal(false);
      onToast('Rekening bank & e-wallet tujuan pembayaran berhasil disimpan.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'billingConfig/owner');
    } finally {
      setSavingConfig(false);
    }
  };

  const openPayModal = (inv: BillingInvoiceRecord) => {
    if (!hasAnyChannel) {
      if (isOwnerAdmin) {
        onToast('Atur minimal 1 rekening bank atau e-wallet Anda terlebih dahulu.', 'warning');
        openConfigModal();
      } else {
        onToast('Pemilik aplikasi belum mengatur rekening tujuan pembayaran.', 'warning');
      }
      return;
    }
    setPayModalInvoice(inv);
    if (bankChannels.length > 0) {
      setPayMethod('transfer_bank');
      setPayChannel(bankChannels[0].id);
    } else {
      setPayMethod('e_wallet');
      setPayChannel(ewalletChannels[0].id);
    }
  };

  const handleGenerateInvoice = async () => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      const now = new Date();
      const periodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const periodLabel = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
      const total = Math.max(0, Math.round(effectiveTotalStudents));
      const billable = Math.max(0, total - FREE_STUDENT_QUOTA);
      const amountIdr = billable * RATE_PER_EXTRA_STUDENT_IDR;

      await setDoc(
        doc(db, 'schoolSettings', 'default'),
        {
          ownerId: schoolSettings.ownerId || profile.uid,
          schoolName: schoolSettings.schoolName || profile.schoolName || 'SMA Negeri Unggulan Nusantara',
          academicYear: schoolSettings.academicYear || '2026/2027',
          semester: schoolSettings.semester || 'Ganjil',
          ...(schoolSettings.npsn ? { npsn: schoolSettings.npsn } : {}),
          ...(schoolSettings.schoolLevel ? { schoolLevel: schoolSettings.schoolLevel } : {}),
          ...(schoolSettings.accreditation ? { accreditation: schoolSettings.accreditation } : {}),
          ...(schoolSettings.tagline ? { tagline: schoolSettings.tagline } : {}),
          ...(schoolSettings.logoUrl ? { logoUrl: schoolSettings.logoUrl } : {}),
          ...(schoolSettings.address ? { address: schoolSettings.address } : {}),
          ...(schoolSettings.city ? { city: schoolSettings.city } : {}),
          ...(schoolSettings.phone ? { phone: schoolSettings.phone } : {}),
          ...(schoolSettings.email ? { email: schoolSettings.email } : {}),
          ...(schoolSettings.website ? { website: schoolSettings.website } : {}),
          ...(schoolSettings.headmasterName ? { headmasterName: schoolSettings.headmasterName } : {}),
          ...(schoolSettings.headmasterNip ? { headmasterNip: schoolSettings.headmasterNip } : {}),
          ...(schoolSettings.homeroomName ? { homeroomName: schoolSettings.homeroomName } : {}),
          introPhaseActive: Boolean(schoolSettings.introPhaseActive ?? true),
          ...(schoolSettings.introPhaseEndDate ? { introPhaseEndDate: schoolSettings.introPhaseEndDate } : {}),
          simulatedExtraStudents: Math.max(0, Math.round(simExtraInput)),
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );

      await setDoc(doc(db, 'billingInvoices', `inv_${periodKey}`), {
        ownerId: profile.uid,
        periodKey,
        periodLabel,
        schoolName: (schoolSettings.schoolName || 'Sekolah Mitra UBihos').slice(0, 120),
        totalStudents: total,
        freeQuota: FREE_STUDENT_QUOTA,
        billableStudents: billable,
        ratePerStudent: RATE_PER_EXTRA_STUDENT_IDR,
        amountIdr,
        status: amountIdr === 0 ? 'free_tier' : 'unpaid',
        payerNote:
          amountIdr === 0
            ? 'Gratis dalam kuota 50 siswa pertama.'
            : `${billable} siswa × Rp 200 (di luar 50 siswa gratis).`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      onToast(
        amountIdr === 0
          ? `Faktur ${periodLabel} diperbarui: Gratis (Rp 0 — kuota 50 siswa).`
          : `Faktur ${periodLabel} diterbitkan: ${formatRupiah(amountIdr)}.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'billingInvoices');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalInvoice) return;
    setBusy(true);
    try {
      const code = refCode.trim() || `TRX-${payChannel}-${Date.now().toString().slice(-6)}`;
      await updateDoc(doc(db, 'billingInvoices', payModalInvoice.id), {
        status: 'pending_verification',
        paymentMethod: payMethod === 'transfer_bank' ? 'Transfer Bank' : 'E-Wallet',
        paymentChannel: payChannel.slice(0, 40),
        referenceCode: code.slice(0, 64),
        payerNote: (payerNote.trim() || `Konfirmasi pembayaran via ${payChannel}`).slice(0, 235),
        paidAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
      onToast(`Konfirmasi pembayaran ${payChannel} (${code}) dicatat menunggu verifikasi pemilik.`, 'success');
      setPayModalInvoice(null);
      setRefCode('');
      setPayerNote('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `billingInvoices/${payModalInvoice.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleMarkPaidOwner = async (inv: BillingInvoiceRecord) => {
    try {
      await updateDoc(doc(db, 'billingInvoices', inv.id), {
        status: 'paid',
        paidAt: inv.paidAt || new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
      onToast(`Faktur ${inv.periodLabel} diverifikasi Lunas.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `billingInvoices/${inv.id}`);
    }
  };

  const handleDownloadFunctions = () => {
    const blob = new Blob([CLOUD_FUNCTIONS_SNIPPET], { type: 'text/typescript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'functions-index.ts';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast('Kode Firebase Cloud Functions v2 berhasil diunduh.', 'success');
  };

  if (mode === 'cloud') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-display font-semibold text-[#07110b] dark:text-white">
            Infrastruktur Firebase, Enkripsi &amp; Cloud Functions
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Status basis data terkelola, sinkronisasi cache offline, enkripsi AES-GCM-256, dan kode backend Cloud
            Functions.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5 space-y-1">
            <p className="text-xs text-neutral-500">Project Firebase</p>
            <p className="font-mono text-sm font-semibold break-all text-[#07110b] dark:text-white">
              {FIREBASE_PROJECT_ID}
            </p>
            <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1 pt-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Firestore Rules aktif</span>
            </p>
          </div>
          <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5 space-y-1">
            <p className="text-xs text-neutral-500">Database Instance</p>
            <p className="font-mono text-xs font-semibold break-all text-[#07110b] dark:text-white">
              {FIRESTORE_DATABASE_ID}
            </p>
            <p className="text-xs text-neutral-500 pt-1">Multi-tab offline persistence aktif</p>
          </div>
          <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-xl p-5 space-y-2">
            <p className="text-xs text-neutral-500">Antrean Sinkronisasi Offline</p>
            <div className="flex items-center justify-between">
              <span className="font-mono text-2xl font-semibold tabular-nums">{offlineQueueCount}</span>
              <button
                type="button"
                onClick={() => void onSyncOfflineQueue()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-200 dark:border-white/15 hover:border-emerald-500 rounded-lg cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sinkronkan</span>
              </button>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-display font-semibold">
            <Lock className="w-4 h-4 text-emerald-600" />
            <span>Arsitektur Keamanan &amp; Enkripsi End-to-End</span>
          </div>
          <div className="grid sm:grid-cols-3 gap-6 pt-2 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
            <div>
              <p className="font-semibold text-[#07110b] dark:text-white mb-1">1. Enkripsi Soal AES-GCM-256</p>
              <p>
                Bank soal dan kunci jawaban dienkripsi di perangkat guru menggunakan PBKDF2-SHA256 (60.000 iterasi) + IV
                acak 96-bit sebelum dikirim ke Firestore.
              </p>
            </div>
            <div>
              <p className="font-semibold text-[#07110b] dark:text-white mb-1">2. Aturan Firestore Berlapis</p>
              <p>
                Validasi skema ketat (<span className="font-mono">hasOnly</span>), penguncian status final saat ujian
                dikumpulkan, larangan manipulasi pelanggaran, serta isolasi PII kontak orang tua dan rekening pemilik.
              </p>
            </div>
            <div>
              <p className="font-semibold text-[#07110b] dark:text-white mb-1">3. Pengingat &amp; Laporan Skala Cloud</p>
              <p>
                Kode referensi <span className="font-mono">functions/index.ts</span> siap di-deploy via Firebase CLI
                untuk push FCM real-time dan cron tagihan bulanan tanggal 1.
              </p>
            </div>
          </div>
        </div>

        <div className="bg-[#050a07] text-neutral-200 border border-emerald-500/25 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-mono text-emerald-300">functions/index.ts · Firebase Cloud Functions v2</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(CLOUD_FUNCTIONS_SNIPPET, 'fn')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-white/15 hover:border-emerald-400 rounded-md cursor-pointer"
              >
                {copiedId === 'fn' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Salin</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadFunctions}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-md cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh .ts</span>
              </button>
            </div>
          </div>
          <pre className="p-5 text-[11px] font-mono overflow-x-auto leading-relaxed text-emerald-100/90 max-h-[420px]">
            {CLOUD_FUNCTIONS_SNIPPET}
          </pre>
        </div>
      </div>
    );
  }

  // BILLING MODE
  const activeChannels = payMethod === 'transfer_bank' ? bankChannels : ewalletChannels;
  const selectedChannelObj = activeChannels.find((c) => c.id === payChannel) || activeChannels[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-semibold text-[#07110b] dark:text-white">
            Tagihan &amp; Pembayaran Sekolah
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Gratis <strong>50 siswa pertama</strong> sebagai fase perkenalan. Siswa aktif ke-51 dan seterusnya hanya{' '}
            <strong className="font-mono">Rp 200 / siswa / bulan</strong>.
            {schoolSettings.introPhaseEndDate && (
              <span className="text-emerald-700 dark:text-emerald-400 font-mono text-xs ml-2">
                · Perkenalan s.d. {formatDateId(schoolSettings.introPhaseEndDate)}
              </span>
            )}
          </p>
        </div>

        {isOwnerAdmin && (
          <button
            type="button"
            onClick={openConfigModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border border-neutral-300 dark:border-white/20 hover:border-emerald-600 bg-white dark:bg-[#0b140f] text-[#07110b] dark:text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="w-4 h-4 text-emerald-600" />
            <span>Atur Rekening &amp; E-Wallet</span>
          </button>
        )}
      </div>

      {!isAdmin && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 text-xs text-amber-900 dark:text-amber-200">
          Faktur tagihan hanya dapat diterbitkan dan dibayar oleh akun Administrator Sekolah.
        </div>
      )}

      {/* Quota & Calculator Panel */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-[#050a07] text-white border border-emerald-500/30 rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div>
            <p className="text-xs font-mono text-emerald-400">Ringkasan Kuota Bulanan</p>
            <div className="mt-4 flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <p className="text-4xl font-mono font-semibold text-white tabular-nums">
                  {formatRupiah(monthlyBillIdr)}
                </p>
                <p className="mt-1 text-xs text-neutral-300">
                  {billableStudents === 0
                    ? `Masih dalam kuota gratis (${freeUsed}/${FREE_STUDENT_QUOTA} siswa)`
                    : `${FREE_STUDENT_QUOTA} siswa gratis + ${billableStudents} siswa × Rp 200`}
                </p>
              </div>
              <div className="text-right font-mono text-xs text-neutral-300 tabular-nums">
                <p>Terdaftar DB: {activeStudentCount} siswa</p>
                {simExtraInput > 0 && <p className="text-emerald-400">Tambahan simulasi: +{simExtraInput} siswa</p>}
                <p className="text-white font-semibold mt-0.5">Total Aktif: {effectiveTotalStudents} siswa</p>
              </div>
            </div>

            {/* Free 50 Quota Progress Bar */}
            <div className="mt-6 space-y-2">
              <div className="flex justify-between text-xs text-neutral-400 font-mono tabular-nums">
                <span>Kuota Gratis (50 Siswa Pertama)</span>
                <span>
                  {freeUsed} / {FREE_STUDENT_QUOTA} ({freePercent}%)
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    effectiveTotalStudents > FREE_STUDENT_QUOTA ? 'bg-amber-400' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${freePercent}%` }}
                />
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-white/10 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="sim-extra-students" className="text-neutral-300">
                Simulasi / Tambahan Rombel Siswa Sekolah (uji kalkulasi &gt;50 siswa):
              </label>
              <span className="font-mono text-emerald-300 font-semibold tabular-nums">+{simExtraInput} siswa</span>
            </div>
            <input
              id="sim-extra-students"
              type="range"
              min={0}
              max={500}
              step={10}
              value={simExtraInput}
              onChange={(e) => setSimExtraInput(Number(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-neutral-400 tabular-nums">
              <span>0 (Gratis)</span>
              <span>+100 (Rp {(Math.max(0, activeStudentCount + 100 - 50) * 200).toLocaleString('id-ID')})</span>
              <span>+250 (Rp {(Math.max(0, activeStudentCount + 250 - 50) * 200).toLocaleString('id-ID')})</span>
              <span>+500 (Rp {(Math.max(0, activeStudentCount + 500 - 50) * 200).toLocaleString('id-ID')})</span>
            </div>
          </div>

          {isAdmin && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGenerateInvoice()}
              className="w-full py-3 px-4 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg cursor-pointer"
            >
              {busy ? 'Memproses Faktur...' : 'Hitung & Terbitkan Faktur Bulan Ini'}
            </button>
          )}
        </div>

        {/* Owner Receiving Accounts Card (Live from Firestore /billingConfig/owner) */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-display font-semibold">Rekening Tujuan Pemilik</h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {billingConfig?.accountHolder
                    ? `a.n. ${billingConfig.accountHolder}`
                    : 'Tersimpan di Firestore · khusus diubah pemilik aplikasi'}
                </p>
              </div>
              {isOwnerAdmin && (
                <button
                  type="button"
                  onClick={openConfigModal}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
                >
                  {hasAnyChannel ? 'Ubah' : 'Isi Rekening'}
                </button>
              )}
            </div>

            {!hasAnyChannel ? (
              <div className="p-5 rounded-xl bg-neutral-50 dark:bg-[#050a07] border border-dashed border-neutral-300 dark:border-white/20 space-y-3">
                <div className="flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p>
                    Rekening bank &amp; e-wallet tujuan belum diatur. Untuk keamanan, aplikasi tidak lagi menampilkan
                    nomor rekening contoh. Silakan masukkan rekening resmi Anda sendiri.
                  </p>
                </div>
                {isOwnerAdmin && (
                  <button
                    type="button"
                    onClick={openConfigModal}
                    className="w-full py-2.5 px-4 text-xs font-semibold bg-[#050a07] dark:bg-emerald-600 hover:bg-emerald-800 text-white rounded-lg cursor-pointer"
                  >
                    Atur Rekening &amp; E-Wallet Sekarang
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                {bankChannels.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-semibold text-[#07110b] dark:text-white flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-emerald-600" />
                      <span>Transfer Bank</span>
                    </p>
                    <div className="divide-y divide-neutral-100 dark:divide-white/10 border-t border-b border-neutral-200 dark:border-white/10">
                      {bankChannels.map((b) => (
                        <div key={b.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-medium text-[#07110b] dark:text-white">{b.name}</p>
                            <p className="font-mono text-neutral-500 tabular-nums">{b.account}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCopy(b.account, b.id)}
                            className="text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                          >
                            {copiedId === b.id ? 'Tersalin' : 'Salin'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {ewalletChannels.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-semibold text-[#07110b] dark:text-white flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4 text-emerald-600" />
                      <span>E-Wallet &amp; QRIS</span>
                    </p>
                    <div className="divide-y divide-neutral-100 dark:divide-white/10 border-t border-b border-neutral-200 dark:border-white/10">
                      {ewalletChannels.map((ew) => (
                        <div key={ew.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-medium text-[#07110b] dark:text-white">{ew.name}</p>
                            <p className="font-mono text-neutral-500 tabular-nums">{ew.account}</p>
                          </div>
                          {ew.id !== 'QRIS' && (
                            <button
                              type="button"
                              onClick={() => void handleCopy(ew.account, ew.id)}
                              className="text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              {copiedId === ew.id ? 'Tersalin' : 'Salin'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {billingConfig?.contactWhatsapp && (
            <p className="text-[11px] text-neutral-500 pt-2 border-t border-neutral-100 dark:border-white/10 font-mono">
              WhatsApp Konfirmasi: {billingConfig.contactWhatsapp}
            </p>
          )}
        </div>
      </div>

      {/* Invoices Ledger */}
      <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
          <h3 className="text-base font-display font-semibold">Riwayat Tagihan Bulanan</h3>
          <span className="text-xs font-mono text-neutral-500 tabular-nums">{invoices.length} faktur</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-white/10 text-xs text-neutral-500 bg-neutral-50 dark:bg-white/[0.02]">
                <th className="py-3 px-6 font-medium">Periode</th>
                <th className="py-3 px-4 font-medium text-right">Total Siswa</th>
                <th className="py-3 px-4 font-medium text-right">Gratis</th>
                <th className="py-3 px-4 font-medium text-right">Tertagih</th>
                <th className="py-3 px-4 font-medium text-right">Total (Rp 200/siswa)</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-6 font-medium text-right">Pembayaran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-white/10">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-neutral-500">
                    Belum ada faktur tersimpan. Klik &ldquo;Hitung &amp; Terbitkan Faktur Bulan Ini&rdquo; di atas.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => {
                  const statusLabel =
                    inv.status === 'free_tier'
                      ? 'Gratis (≤50)'
                      : inv.status === 'paid'
                      ? 'Lunas'
                      : inv.status === 'pending_verification'
                      ? 'Menunggu Verifikasi'
                      : 'Belum Dibayar';
                  const statusTone =
                    inv.status === 'paid' || inv.status === 'free_tier'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : inv.status === 'pending_verification'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400';

                  return (
                    <tr key={inv.id} className="hover:bg-neutral-50/60 dark:hover:bg-white/[0.02]">
                      <td className="py-3.5 px-6">
                        <p className="font-medium text-[#07110b] dark:text-white">{inv.periodLabel}</p>
                        {inv.referenceCode && (
                          <p className="text-[11px] font-mono text-neutral-500">
                            {inv.paymentChannel} · {inv.referenceCode}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">{inv.totalStudents}</td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-neutral-500">
                        {inv.freeQuota}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">{inv.billableStudents}</td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                        {formatRupiah(inv.amountIdr)}
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-semibold ${statusTone}`}>{statusLabel}</td>
                      <td className="py-3.5 px-6 text-right">
                        {isAdmin && inv.status === 'unpaid' && (
                          <button
                            type="button"
                            onClick={() => openPayModal(inv)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>Bayar Sekarang</span>
                          </button>
                        )}
                        {isOwnerAdmin && inv.status === 'pending_verification' && (
                          <button
                            type="button"
                            onClick={() => void handleMarkPaidOwner(inv)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-emerald-600 text-emerald-700 dark:text-emerald-400 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Verifikasi Lunas</span>
                          </button>
                        )}
                        {!isOwnerAdmin && inv.status === 'pending_verification' && (
                          <span className="text-xs text-amber-600">Dicek pemilik</span>
                        )}
                        {(inv.status === 'paid' || inv.status === 'free_tier') && (
                          <span className="text-xs text-neutral-400">Selesai</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Owner Receiving Account Configuration Modal */}
      {showConfigModal && isOwnerAdmin && (
        <div className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveBillingConfig}
            className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/15 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-7 space-y-5 my-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-neutral-100 dark:border-white/10 pb-3.5">
              <div>
                <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                  Khusus Pemilik Aplikasi · Firestore /billingConfig/owner
                </p>
                <h3 className="text-xl font-display font-semibold mt-0.5">
                  Pengaturan Rekening Bank, E-Wallet &amp; QRIS
                </h3>
                <p className="text-xs text-neutral-500 mt-1">
                  Hanya kanal yang Anda isi yang akan tampil kepada sekolah saat membayar tagihan bulanan. Kosongkan
                  kanal yang tidak digunakan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block mb-1 font-medium">Nama Pemilik Rekening (a.n.) *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={cfgHolder}
                  onChange={(e) => setCfgHolder(e.target.value)}
                  placeholder="Nama lengkap atau PT/CV Anda"
                  className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">WhatsApp Konfirmasi (Opsional)</label>
                <input
                  type="text"
                  maxLength={32}
                  value={cfgWa}
                  onChange={(e) => setCfgWa(e.target.value)}
                  placeholder="08xx-xxxx-xxxx"
                  className="w-full px-3 py-2 font-mono text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-neutral-100 dark:border-white/10 space-y-3">
              <p className="text-xs font-semibold text-[#07110b] dark:text-white flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-emerald-600" />
                <span>Rekening Transfer Bank</span>
              </p>
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block mb-1 text-neutral-500">Bank BCA</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={cfgBca}
                    onChange={(e) => setCfgBca(e.target.value)}
                    placeholder="Nomor rekening BCA"
                    className="w-full px-3 py-2 font-mono text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block mb-1 text-neutral-500">Bank Mandiri</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={cfgMandiri}
                    onChange={(e) => setCfgMandiri(e.target.value)}
                    placeholder="Nomor rekening Mandiri"
                    className="w-full px-3 py-2 font-mono text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block mb-1 text-neutral-500">Bank BNI</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={cfgBni}
                    onChange={(e) => setCfgBni(e.target.value)}
                    placeholder="Nomor rekening BNI"
                    className="w-full px-3 py-2 font-mono text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block mb-1 text-neutral-500">Bank BRI</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={cfgBri}
                    onChange={(e) => setCfgBri(e.target.value)}
                    placeholder="Nomor rekening BRI"
                    className="w-full px-3 py-2 font-mono text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block mb-1 text-neutral-500">Bank Lainnya (BSI / Jago / SeaBank)</label>
                  <input
                    type="text"
                    maxLength={48}
                    value={cfgCustomName}
                    onChange={(e) => setCfgCustomName(e.target.value)}
                    placeholder="Contoh: Bank BSI"
                    className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block mb-1 text-neutral-500">Nomor Rekening Bank Lainnya</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={cfgCustomAcc}
                    onChange={(e) => setCfgCustomAcc(e.target.value)}
                    placeholder="Nomor rekening"
                    className="w-full px-3 py-2 font-mono text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-neutral-100 dark:border-white/10 space-y-3">
              <p className="text-xs font-semibold text-[#07110b] dark:text-white flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-600" />
                <span>E-Wallet &amp; QRIS</span>
              </p>
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block mb-1 text-neutral-500">GoPay</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={cfgGopay}
                    onChange={(e) => setCfgGopay(e.target.value)}
                    placeholder="08xx..."
                    className="w-full px-3 py-2 font-mono text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block mb-1 text-neutral-500">OVO</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={cfgOvo}
                    onChange={(e) => setCfgOvo(e.target.value)}
                    placeholder="08xx..."
                    className="w-full px-3 py-2 font-mono text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block mb-1 text-neutral-500">DANA</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={cfgDana}
                    onChange={(e) => setCfgDana(e.target.value)}
                    placeholder="08xx..."
                    className="w-full px-3 py-2 font-mono text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block mb-1 text-neutral-500">NMID / Label Merchant QRIS</label>
                  <input
                    type="text"
                    maxLength={64}
                    value={cfgQrisLabel}
                    onChange={(e) => setCfgQrisLabel(e.target.value)}
                    placeholder="Contoh: NMID ID1026..."
                    className="w-full px-3 py-2 font-mono text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block mb-1 text-neutral-500">String Payload QRIS (EMVCO)</label>
                  <input
                    type="text"
                    maxLength={600}
                    value={cfgQrisPayload}
                    onChange={(e) => setCfgQrisPayload(e.target.value)}
                    placeholder="00020101021126..."
                    className="w-full px-3 py-2 font-mono text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-neutral-100 dark:border-white/10 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="px-4 py-2 text-xs border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
              >
                {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan Rekening'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* In-Dashboard Bank Transfer & E-Wallet Payment Modal */}
      {payModalInvoice && selectedChannelObj && (
        <div className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitPayment}
            className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/15 rounded-2xl max-w-lg w-full p-6 space-y-5 my-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-neutral-100 dark:border-white/10 pb-3">
              <div>
                <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                  Pembayaran Tagihan · {payModalInvoice.periodLabel}
                </p>
                <h3 className="text-xl font-display font-semibold mt-0.5 tabular-nums">
                  {formatRupiah(payModalInvoice.amountIdr)}
                </h3>
              </div>
              <button type="button" onClick={() => setPayModalInvoice(null)} className="text-neutral-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Method Segmented Switch */}
            {bankChannels.length > 0 && ewalletChannels.length > 0 && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-neutral-100 dark:bg-[#050a07] rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setPayMethod('transfer_bank');
                    setPayChannel(bankChannels[0].id);
                  }}
                  className={`py-2 text-xs font-medium rounded-md cursor-pointer ${
                    payMethod === 'transfer_bank'
                      ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white'
                      : 'text-neutral-500'
                  }`}
                >
                  Transfer Bank
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPayMethod('e_wallet');
                    setPayChannel(ewalletChannels[0].id);
                  }}
                  className={`py-2 text-xs font-medium rounded-md cursor-pointer ${
                    payMethod === 'e_wallet'
                      ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white'
                      : 'text-neutral-500'
                  }`}
                >
                  E-Wallet / QRIS
                </button>
              </div>
            )}

            {/* Channel Picker */}
            <div className="grid grid-cols-2 gap-2">
              {activeChannels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setPayChannel(ch.id)}
                  className={`px-3 py-2.5 text-left text-xs rounded-lg border transition-colors cursor-pointer ${
                    selectedChannelObj.id === ch.id
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold'
                      : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  {ch.name}
                </button>
              ))}
            </div>

            {/* Destination Instructions */}
            <div className="p-4 rounded-xl bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/10 flex items-center justify-between gap-4">
              <div className="text-xs space-y-1 min-w-0">
                <p className="text-neutral-500">Tujuan Pembayaran ({selectedChannelObj.name})</p>
                <p className="font-mono text-sm font-semibold text-[#07110b] dark:text-white tabular-nums break-all">
                  {selectedChannelObj.account}
                </p>
                <p className="text-neutral-500">a.n. {selectedChannelObj.holder}</p>
                {selectedChannelObj.id !== 'QRIS' && (
                  <button
                    type="button"
                    onClick={() => void handleCopy(selectedChannelObj.account, 'modal')}
                    className="text-emerald-700 dark:text-emerald-400 font-medium underline cursor-pointer pt-1"
                  >
                    {copiedId === 'modal' ? 'Nomor tersalin' : 'Salin nomor tujuan'}
                  </button>
                )}
              </div>
              {selectedChannelObj.id === 'QRIS' && selectedChannelObj.qrisPayload && (
                <div className="p-2 bg-white rounded-lg border border-neutral-200 shrink-0">
                  <QRCodeSVG value={selectedChannelObj.qrisPayload} size={92} />
                </div>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block mb-1 font-medium">Nomor Referensi / Bukti Transfer</label>
                <input
                  type="text"
                  required
                  maxLength={64}
                  value={refCode}
                  onChange={(e) => setRefCode(e.target.value)}
                  placeholder="Contoh: TRF-20261207-88412"
                  className="w-full px-3 py-2 font-mono text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Catatan Bendahara Sekolah (Opsional)</label>
                <input
                  type="text"
                  maxLength={235}
                  value={payerNote}
                  onChange={(e) => setPayerNote(e.target.value)}
                  placeholder="Misal: Transfer dari rekening operasional sekolah"
                  className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayModalInvoice(null)}
                className="px-4 py-2 text-xs border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
              >
                {busy ? 'Mengirim...' : 'Konfirmasi Pembayaran'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
