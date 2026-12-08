import { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Plus, QrCode, RotateCcw, Trash2, UserPlus, X } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { BOOTSTRAPPED_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp } from '../lib/exportUtils';
import {
  emailToInviteId,
  type ExamRecord,
  type RoleInviteRecord,
  type UserProfile,
  type UserRole,
} from '../types/exam';

interface TeacherAccountsViewProps {
  profile: UserProfile;
  isOwnerAdmin: boolean;
  users: UserProfile[];
  invites: RoleInviteRecord[];
  exams: ExamRecord[];
  onToast: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin / Operator',
  guru: 'Guru Mapel + Pengawas',
  wali_kelas: 'Wali Kelas + Pengawas',
  pengawas: 'Pengawas Ruang (Khusus)',
  siswa: 'Siswa',
  orang_tua: 'Orang Tua',
};

export function TeacherAccountsView({
  profile,
  isOwnerAdmin,
  users,
  invites,
  exams,
  onToast,
}: TeacherAccountsViewProps) {
  const [activeTab, setActiveTab] = useState<'invites' | 'users'>('invites');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrMode, setQrMode] = useState<'portal' | 'proctor'>('proctor');
  const [copiedLink, setCopiedLink] = useState(false);
  const [search, setSearch] = useState('');

  // Invite form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'guru' | 'wali_kelas' | 'pengawas' | 'orang_tua'>('guru');
  const [subject, setSubject] = useState('');
  const [className, setClassName] = useState('');
  const [room, setRoom] = useState('');
  const [nip, setNip] = useState('');
  const [saving, setSaving] = useState(false);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);

  const portalUrl = typeof window !== 'undefined' ? `${window.location.origin}/` : '';
  const proctorMobileUrl = typeof window !== 'undefined' ? `${window.location.origin}/?mode=proctor` : '';

  const examCountByOwner = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ex of exams) {
      map[ex.ownerId] = (map[ex.ownerId] || 0) + 1;
    }
    return map;
  }, [exams]);

  const teacherUsersCount = users.filter(
    (u) => u.role === 'guru' || u.role === 'wali_kelas' || u.role === 'pengawas'
  ).length;
  const pendingInvitesCount = invites.filter((i) => i.status === 'pending').length;

  const filteredInvites = invites.filter((inv) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      inv.fullName.toLowerCase().includes(q) ||
      inv.email.toLowerCase().includes(q) ||
      (inv.subject || '').toLowerCase().includes(q) ||
      (inv.className || '').toLowerCase().includes(q)
    );
  });

  const filteredUsers = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      ROLE_LABELS[u.role].toLowerCase().includes(q) ||
      (u.subject || '').toLowerCase().includes(q)
    );
  });

  const handleCopyPortalLink = async (url = portalUrl, label = 'Tautan login guru berhasil disalin.') => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      onToast(label, 'success');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onToast('Salin tautan secara manual dari bilah alamat.', 'warning');
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@') || cleanEmail.length > 110) {
      onToast('Masukkan alamat email Google yang valid (maks. 110 karakter).', 'warning');
      return;
    }
    if (cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      onToast('Email pemilik utama sudah memiliki akses Admin penuh.', 'warning');
      return;
    }

    setSaving(true);
    try {
      const existingUser = users.find((u) => u.email.toLowerCase() === cleanEmail);
      const existingInvite = invites.find((i) => i.id === emailToInviteId(cleanEmail));
      const inviteId = emailToInviteId(cleanEmail);
      const inviteRef = doc(db, 'roleInvites', inviteId);
      const cleanName = fullName.trim().slice(0, 100);
      const optionalMeta = {
        ...(subject.trim() ? { subject: subject.trim().slice(0, 64) } : {}),
        ...(className.trim() ? { className: className.trim().slice(0, 32) } : {}),
        ...(room.trim() ? { room: room.trim().slice(0, 24) } : {}),
        ...(nip.trim() ? { nip: nip.trim().slice(0, 32) } : {}),
      };

      if (existingInvite) {
        await updateDoc(inviteRef, {
          fullName: cleanName,
          role,
          ...optionalMeta,
          status: existingUser ? 'accepted' : 'pending',
          ...(existingUser ? { acceptedUid: existingUser.uid } : {}),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(inviteRef, {
          ownerId: profile.uid,
          email: cleanEmail,
          fullName: cleanName,
          role,
          ...optionalMeta,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (existingUser) {
          await updateDoc(inviteRef, {
            status: 'accepted',
            acceptedUid: existingUser.uid,
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (existingUser && existingUser.role !== 'admin') {
        await updateDoc(doc(db, 'users', existingUser.uid), {
          role,
          displayName: cleanName,
          ...optionalMeta,
          updatedAt: serverTimestamp(),
        });
        onToast(
          `Akun ${cleanName} sudah terdaftar dan langsung diaktifkan sebagai ${ROLE_LABELS[role]}.`,
          'success'
        );
      } else {
        onToast(
          role === 'pengawas'
            ? `Undangan Pengawas Ruang untuk ${cleanEmail} tersimpan. Saat masuk di HP, token & peserta langsung tampil real-time.`
            : `Undangan ${ROLE_LABELS[role]} untuk ${cleanEmail} tersimpan. Saat masuk dengan Google, akses buat soal & pengawas HP aktif otomatis.`,
          'success'
        );
      }

      setFullName('');
      setEmail('');
      setSubject('');
      setClassName('');
      setRoom('');
      setNip('');
      setRole('guru');
      setShowAddModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'roleInvites');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleInviteStatus = async (inv: RoleInviteRecord, nextStatus: 'pending' | 'revoked') => {
    try {
      await updateDoc(doc(db, 'roleInvites', inv.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onToast(
        nextStatus === 'revoked' ? 'Undangan akun dicabut.' : 'Undangan diaktifkan kembali.',
        nextStatus === 'revoked' ? 'warning' : 'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `roleInvites/${inv.id}`);
    }
  };

  const handleDeleteInvite = async (inv: RoleInviteRecord) => {
    try {
      await deleteDoc(doc(db, 'roleInvites', inv.id));
      onToast('Undangan dihapus dari daftar.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `roleInvites/${inv.id}`);
    }
  };

  const handleChangeUserRole = async (target: UserProfile, nextRole: UserRole) => {
    const isTargetOwner = target.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    if (isTargetOwner) {
      onToast('Peran pemilik aplikasi utama tidak dapat diubah.', 'warning');
      return;
    }
    if (nextRole === 'admin' && !isOwnerAdmin) {
      onToast('Hanya pemilik aplikasi utama yang dapat menetapkan peran Admin.', 'warning');
      return;
    }

    setUpdatingUid(target.uid);
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });

      if (nextRole === 'admin') {
        await setDoc(doc(db, 'admins', target.uid), {
          uid: target.uid,
          email: target.email.slice(0, 160),
          grantedBy: profile.uid,
          createdAt: serverTimestamp(),
        });
      } else if (target.role === 'admin' && isOwnerAdmin) {
        await deleteDoc(doc(db, 'admins', target.uid));
      }

      onToast(`Peran ${target.displayName} diubah menjadi ${ROLE_LABELS[nextRole]}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    } finally {
      setUpdatingUid(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-semibold text-[#07110b] dark:text-white">
            Akun Guru &amp; Pengawas Ujian
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Tambahkan email Google guru, wali kelas, atau pengawas ruang. Semua akun guru otomatis dapat mengawasi
            token &amp; peserta dari HP saat ujian berlangsung.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setQrMode('proctor');
              setShowQrModal(true);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium border border-neutral-200 dark:border-white/15 bg-white dark:bg-[#0b140f] text-neutral-700 dark:text-neutral-200 hover:border-emerald-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <QrCode className="w-4 h-4" />
            <span>QR Guru / Pengawas HP</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyPortalLink()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium border border-neutral-200 dark:border-white/15 bg-white dark:bg-[#0b140f] text-neutral-700 dark:text-neutral-200 hover:border-emerald-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            <span>{copiedLink ? 'Tersalin' : 'Salin Tautan'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Akun Guru</span>
          </button>
        </div>
      </div>

      {/* KPI Strip — Flat 3-Column Metrics */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Guru, Wali Kelas &amp; Pengawas Aktif</p>
          <p className="mt-2 text-3xl font-mono font-semibold text-[#07110b] dark:text-white tabular-nums">
            {teacherUsersCount}
          </p>
          <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
            Pantau token &amp; peserta live di HP
          </p>
        </div>

        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Undangan Menunggu Login</p>
          <p className="mt-2 text-3xl font-mono font-semibold text-[#07110b] dark:text-white tabular-nums">
            {pendingInvitesCount}
          </p>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            Aktif otomatis saat login Google pertama
          </p>
        </div>

        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Total Paket Ujian Tersimpan</p>
          <p className="mt-2 text-3xl font-mono font-semibold text-[#07110b] dark:text-white tabular-nums">
            {exams.length}
          </p>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            Dari {users.length} total akun terdaftar
          </p>
        </div>
      </div>

      {/* How Teacher Onboarding Works — Single-line crisp note */}
      <div className="bg-[#050a07] text-white border border-emerald-500/25 rounded-2xl px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-mono text-emerald-400">Alur Aktivasi Guru Tanpa Password Manual</p>
          <p className="text-sm text-neutral-200">
            1. Admin daftarkan email Google guru · 2. Kirim tautan atau QR portal · 3. Guru klik{' '}
            <strong className="text-white">Masuk Google</strong> · 4. Menu{' '}
            <strong className="text-emerald-300">Ujian &amp; Soal</strong> langsung terbuka untuk membuat soal manual
            maupun AI.
          </p>
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#0d1912] rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('invites')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'invites'
                ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-[#07110b] dark:hover:text-white'
            }`}
          >
            Undangan Guru ({invites.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'users'
                ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-[#07110b] dark:hover:text-white'
            }`}
          >
            Semua Akun Aktif ({users.length})
          </button>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama, email, mapel, atau peran..."
          className="px-3.5 py-2 text-sm bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-lg focus:outline-none focus:border-emerald-500 w-full md:w-72 text-[#07110b] dark:text-white"
        />
      </div>

      {/* Tab 1: Role Invites List */}
      {activeTab === 'invites' && (
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl overflow-hidden">
          {filteredInvites.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <UserPlus className="w-8 h-8 mx-auto text-neutral-400" />
              <p className="text-base font-display font-medium text-[#07110b] dark:text-white">
                Belum ada undangan guru terdaftar.
              </p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
                Klik <strong>Tambah Akun Guru</strong> untuk mendaftarkan alamat Gmail/Google Workspace pengajar agar
                mereka otomatis memiliki izin membuat soal dan mengawasi ujian.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-neutral-200 dark:divide-white/10">
              {filteredInvites.map((inv) => {
                const statusColor =
                  inv.status === 'accepted'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : inv.status === 'revoked'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-amber-700 dark:text-amber-400';
                const statusLabel =
                  inv.status === 'accepted'
                    ? 'Aktif / Diterima'
                    : inv.status === 'revoked'
                    ? 'Dicabut'
                    : 'Menunggu Login Google';

                return (
                  <div
                    key={inv.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-neutral-50/70 dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                        <span className={`font-semibold ${statusColor}`}>{statusLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#07110b] dark:text-emerald-300">
                          {ROLE_LABELS[inv.role]}
                        </span>
                        {inv.subject && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{inv.subject}</span>
                          </>
                        )}
                        {inv.className && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Kelas {inv.className}</span>
                          </>
                        )}
                        {inv.room && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">Ruang {inv.room}</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-display font-semibold text-[#07110b] dark:text-white truncate">
                        {inv.fullName}
                      </h3>
                      <p className="text-xs font-mono text-neutral-500 dark:text-neutral-400 truncate">
                        {inv.email}
                        {inv.nip ? ` · NIP ${inv.nip}` : ''}
                        {inv.createdAt ? ` · Dibuat ${formatTimestamp(inv.createdAt)}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {inv.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleToggleInviteStatus(inv, 'revoked')}
                          className="px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700/60 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-950/40 whitespace-nowrap cursor-pointer"
                        >
                          Cabut Undangan
                        </button>
                      )}
                      {inv.status === 'revoked' && (
                        <button
                          type="button"
                          onClick={() => void handleToggleInviteStatus(inv, 'pending')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/60 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Aktifkan Lagi</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteInvite(inv)}
                        aria-label={`Hapus undangan ${inv.fullName}`}
                        className="p-2 text-neutral-400 hover:text-red-600 border border-neutral-200 dark:border-white/10 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Registered Active Users */}
      {activeTab === 'users' && (
        <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-sm min-w-[680px]">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-white/10 text-xs text-neutral-500 dark:text-neutral-400">
                <th className="py-3.5 px-5 font-medium">Nama &amp; Email</th>
                <th className="py-3.5 px-4 font-medium">Mapel / Kelas</th>
                <th className="py-3.5 px-4 font-medium text-right">Soal Dibuat</th>
                <th className="py-3.5 px-5 font-medium text-right">Peran Akses</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
              {filteredUsers.map((u) => {
                const isTargetOwner = u.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
                const count = examCountByOwner[u.uid] || 0;
                return (
                  <tr
                    key={u.uid}
                    className="hover:bg-neutral-50/70 dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-4 px-5">
                      <p className="font-semibold text-[#07110b] dark:text-white">
                        {u.displayName}
                        {isTargetOwner && (
                          <span className="ml-2 text-xs font-mono font-normal text-emerald-700 dark:text-emerald-400">
                            · Pemilik
                          </span>
                        )}
                      </p>
                      <p className="text-xs font-mono text-neutral-500 dark:text-neutral-400">{u.email}</p>
                    </td>
                    <td className="py-4 px-4 text-xs text-neutral-600 dark:text-neutral-300">
                      {[u.subject, u.className, u.room ? `Ruang ${u.room}` : ''].filter(Boolean).join(' · ') || '—'}
                      {u.nip && <span className="block font-mono text-neutral-400 mt-0.5">NIP {u.nip}</span>}
                    </td>
                    <td className="py-4 px-4 text-right font-mono text-xs tabular-nums text-neutral-700 dark:text-neutral-300">
                      {count} ujian
                    </td>
                    <td className="py-4 px-5 text-right">
                      {isTargetOwner ? (
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          Admin Utama
                        </span>
                      ) : (
                        <select
                          aria-label={`Ubah peran ${u.displayName}`}
                          value={u.role}
                          disabled={updatingUid === u.uid}
                          onChange={(e) => void handleChangeUserRole(u, e.target.value as UserRole)}
                          className="px-2.5 py-1.5 text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg text-[#07110b] dark:text-white cursor-pointer"
                        >
                          <option value="guru">Guru Mapel (Buat Soal + Pengawas HP)</option>
                          <option value="wali_kelas">Wali Kelas (Buat Soal + Rapor + Pengawas)</option>
                          <option value="pengawas">Pengawas Ruang (Token &amp; Peserta Live)</option>
                          <option value="siswa">Siswa (Peserta Ujian)</option>
                          <option value="orang_tua">Orang Tua</option>
                          {isOwnerAdmin && <option value="admin">Admin / Operator</option>}
                        </select>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: Add Teacher Invite */}
      {showAddModal && (
        <div className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateInvite}
            className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/15 rounded-2xl max-w-lg w-full p-6 sm:p-7 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-neutral-100 dark:border-white/10 pb-4">
              <div>
                <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">Verifikasi Email Google</p>
                <h3 className="mt-1 text-xl font-display font-semibold text-[#07110b] dark:text-white">
                  Tambah Akun Guru / Staf
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Nama Lengkap &amp; Gelar
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Budi Santoso, S.Pd."
                  className="w-full px-3.5 py-2.5 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Email Akun Google Guru
                </label>
                <input
                  type="email"
                  required
                  maxLength={110}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama.guru@gmail.com atau @sekolah.sch.id"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
                <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  Harus sama persis dengan alamat email Google yang digunakan guru saat login.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Peran Akses
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as typeof role)}
                  className="w-full px-3.5 py-2.5 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
                >
                  <option value="guru">Guru Mapel — Buat soal + Pengawas HP (lihat token &amp; peserta)</option>
                  <option value="wali_kelas">Wali Kelas — Buat soal + Kartu &amp; rapor + Pengawas HP</option>
                  <option value="pengawas">Pengawas Ruang — Khusus pantau token &amp; peserta di HP</option>
                  <option value="orang_tua">Orang Tua — Lihat laporan perkembangan anak</option>
                </select>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                    Mata Pelajaran (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Contoh: Matematika"
                    className="w-full px-3.5 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                    Ruang Pengawas (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                    placeholder="Contoh: R-01 / Lab A"
                    className="w-full px-3.5 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                    Kelas Binaan (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="Contoh: XII IPA 1"
                    className="w-full px-3.5 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                    NIP / NUPTK (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={nip}
                    onChange={(e) => setNip(e.target.value)}
                    placeholder="19850712 201001 1 009"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-neutral-200 dark:border-white/10 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 text-sm border border-neutral-200 dark:border-white/15 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan & Aktifkan Undangan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Teacher / Mobile Proctor Login QR */}
      {showQrModal && (
        <div className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/15 rounded-2xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-semibold text-[#07110b] dark:text-white">
                {qrMode === 'proctor' ? 'QR Mode Pengawas HP' : 'QR Portal Buat Soal'}
              </h3>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#050a07] rounded-lg w-full">
              <button
                type="button"
                onClick={() => setQrMode('proctor')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  qrMode === 'proctor'
                    ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white shadow-xs'
                    : 'text-neutral-500'
                }`}
              >
                Pengawas HP
              </button>
              <button
                type="button"
                onClick={() => setQrMode('portal')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  qrMode === 'portal'
                    ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white shadow-xs'
                    : 'text-neutral-500'
                }`}
              >
                Dashboard Guru
              </button>
            </div>
            <div className="inline-block p-4 bg-white rounded-xl border border-neutral-200">
              <QRCodeSVG
                value={(qrMode === 'proctor' ? proctorMobileUrl : portalUrl) || 'https://ubihos.app'}
                size={200}
                level="M"
              />
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
              {qrMode === 'proctor'
                ? 'Pindai di HP guru/pengawas untuk langsung membuka Mode Pengawas HP (token aktif, kehadiran peserta, & kunci sesi).'
                : 'Pindai untuk masuk dashboard lengkap guru (buat soal manual/AI terenkripsi & analitik kelas).'}
            </p>
            <p className="text-[11px] font-mono text-neutral-400 break-all">
              {qrMode === 'proctor' ? proctorMobileUrl : portalUrl}
            </p>
            <button
              type="button"
              onClick={() =>
                void handleCopyPortalLink(
                  qrMode === 'proctor' ? proctorMobileUrl : portalUrl,
                  qrMode === 'proctor' ? 'Tautan Mode Pengawas HP disalin.' : 'Tautan dashboard guru disalin.'
                )
              }
              className="w-full py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
            >
              {copiedLink ? 'Tautan Tersalin' : 'Salin Tautan'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
