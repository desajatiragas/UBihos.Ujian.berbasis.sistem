import { useState } from 'react';
import { Bell, CalendarPlus, CheckSquare, Download, Square, Trash2 } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { exportCalendarToIcs, formatDateId, triggerBrowserNotification } from '../lib/exportUtils';
import type { CalendarEventRecord, UserProfile } from '../types/exam';

interface CalendarNotificationsViewProps {
  events: CalendarEventRecord[];
  schoolName: string;
  profile: UserProfile;
  canManage: boolean;
  onToast: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

const CATEGORY_LABELS: Record<CalendarEventRecord['category'], string> = {
  ujian: 'Ujian',
  tugas: 'Tugas Harian',
  materi: 'Update Materi',
  rapor: 'Rapor / Evaluasi',
};

export function CalendarNotificationsView({
  events,
  schoolName,
  profile,
  canManage,
  onToast,
}: CalendarNotificationsViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | CalendarEventRecord['category']>('all');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Matematika');
  const [className, setClassName] = useState(profile.className || 'XII IPA 1');
  const [category, setCategory] = useState<CalendarEventRecord['category']>(canManage ? 'ujian' : 'tugas');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eventTime, setEventTime] = useState('08:00');
  const [description, setDescription] = useState('');
  const [sendPush, setSendPush] = useState(canManage);
  const [saving, setSaving] = useState(false);

  const [pushState, setPushState] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const sortedEvents = [...events]
    .filter((e) => categoryFilter === 'all' || e.category === categoryFilter)
    .sort((a, b) => `${a.eventDate} ${a.eventTime}`.localeCompare(`${b.eventDate} ${b.eventTime}`));

  const handleEnablePush = async () => {
    const ok = await triggerBrowserNotification(
      'Pengingat UBihos Aktif',
      'Anda akan menerima pengingat jadwal ujian dan pembaruan materi secara real-time.'
    );
    setPushState(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported');
    if (ok) {
      onToast('Notifikasi push browser aktif.', 'success');
    } else {
      onToast('Izin notifikasi browser belum diaktifkan; notifikasi tetap muncul di dalam aplikasi.', 'warning');
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await addDoc(collection(db, 'calendarEvents'), {
        ownerId: profile.uid,
        title: title.trim().slice(0, 120),
        description: description.trim().slice(0, 390),
        category,
        className: className.trim().slice(0, 32),
        eventDate: eventDate.slice(0, 20),
        eventTime: eventTime.slice(0, 16),
        subject: subject.trim().slice(0, 64),
        visibility: canManage ? 'school' : 'private',
        completed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (canManage && sendPush) {
        await addDoc(collection(db, 'notifications'), {
          ownerId: profile.uid,
          targetRole: 'siswa',
          targetUid: 'all',
          title: `Pengingat ${CATEGORY_LABELS[category]}: ${title.trim()}`.slice(0, 120),
          message: `${subject} (${className}) pada ${formatDateId(eventDate)} pukul ${eventTime} WIB. ${description}`.slice(
            0,
            390
          ),
          category: category === 'materi' ? 'materi' : 'jadwal',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }

      setTitle('');
      setDescription('');
      onToast('Agenda kalender tersimpan dan disinkronkan.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'calendarEvents');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDone = async (ev: CalendarEventRecord) => {
    try {
      await updateDoc(doc(db, 'calendarEvents', ev.id), {
        completed: !ev.completed,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `calendarEvents/${ev.id}`);
    }
  };

  const handleDelete = async (ev: CalendarEventRecord) => {
    try {
      await deleteDoc(doc(db, 'calendarEvents', ev.id));
      onToast('Agenda dihapus.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `calendarEvents/${ev.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-semibold text-[#07110b] dark:text-white">
            Kalender Akademik &amp; Pengingat Push
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Sinkronisasi jadwal ujian, tugas harian siswa, dan update materi lengkap dengan ekspor file iCalendar (.ics).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleEnablePush()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-neutral-300 dark:border-white/20 rounded-lg hover:border-emerald-500 whitespace-nowrap cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5 text-emerald-600" />
            <span>{pushState === 'granted' ? 'Push Browser Aktif' : 'Aktifkan Push Browser'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportCalendarToIcs(events, schoolName);
              onToast('File kalender (.ics) diunduh. Siap diimpor ke Google/Apple Calendar.', 'success');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor Kalender (.ics)</span>
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Agenda List */}
        <div className="lg:col-span-8 space-y-4">
          <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#0d1912] rounded-lg overflow-x-auto">
            {[
              { id: 'all', label: 'Semua' },
              { id: 'ujian', label: 'Ujian' },
              { id: 'tugas', label: 'Tugas Harian' },
              { id: 'materi', label: 'Materi' },
              { id: 'rapor', label: 'Rapor' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id as typeof categoryFilter)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  categoryFilter === tab.id
                    ? 'bg-white dark:bg-[#17281e] text-[#07110b] dark:text-white'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl divide-y divide-neutral-100 dark:divide-white/10">
            {sortedEvents.length === 0 ? (
              <p className="p-10 text-center text-sm text-neutral-500">Belum ada agenda pada kategori ini.</p>
            ) : (
              sortedEvents.map((ev) => {
                const canEdit = canManage || ev.ownerId === profile.uid;
                return (
                  <div key={ev.id} className="p-5 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => void handleToggleDone(ev)}
                        aria-label={`Tandai ${ev.title}`}
                        className="mt-0.5 text-emerald-600 disabled:opacity-40 cursor-pointer"
                      >
                        {ev.completed ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5 text-neutral-400" />}
                      </button>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-neutral-500">
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {CATEGORY_LABELS[ev.category]}
                          </span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {formatDateId(ev.eventDate)} {ev.eventTime} WIB
                          </span>
                          <span>·</span>
                          <span>{ev.subject}</span>
                          <span>·</span>
                          <span>{ev.className}</span>
                        </div>
                        <h3
                          className={`text-sm sm:text-base font-medium ${
                            ev.completed ? 'line-through text-neutral-400' : 'text-[#07110b] dark:text-white'
                          }`}
                        >
                          {ev.title}
                        </h3>
                        {ev.description && (
                          <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            {ev.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(ev)}
                        aria-label="Hapus agenda"
                        className="p-1.5 text-neutral-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Add Event Form */}
        <form
          onSubmit={handleCreateEvent}
          className="lg:col-span-4 bg-white dark:bg-[#0b140f] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-display font-semibold">
            <CalendarPlus className="w-4 h-4 text-emerald-600" />
            <span>{canManage ? 'Tambah Jadwal / Update Materi' : 'Tambah Tugas Pribadi'}</span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block mb-1 font-medium">Judul Agenda</label>
              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Kuis Harian Fisika Inti"
                className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block mb-1 font-medium">Kategori</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CalendarEventRecord['category'])}
                  className="w-full px-2.5 py-2 text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                >
                  <option value="ujian">Ujian</option>
                  <option value="tugas">Tugas Harian</option>
                  <option value="materi">Update Materi</option>
                  <option value="rapor">Rapor</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Mapel</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block mb-1 font-medium">Tanggal</label>
                <input
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Jam (WIB)</label>
                <input
                  type="time"
                  required
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block mb-1 font-medium">Kelas</label>
              <input
                type="text"
                required
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
              />
            </div>

            <div>
              <label className="block mb-1 font-medium">Catatan / Instruksi</label>
              <textarea
                rows={2}
                maxLength={390}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ringkasan materi atau instruksi tugas..."
                className="w-full px-3 py-2 text-xs bg-neutral-50 dark:bg-[#050a07] border border-neutral-200 dark:border-white/15 rounded-lg"
              />
            </div>

            {canManage && (
              <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={sendPush}
                  onChange={(e) => setSendPush(e.target.checked)}
                  className="accent-emerald-600"
                />
                <span>Kirim notifikasi pengingat real-time ke siswa</span>
              </label>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 text-xs font-semibold bg-[#050a07] dark:bg-emerald-600 hover:bg-emerald-800 text-white rounded-lg cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Simpan ke Kalender'}
          </button>
        </form>
      </div>
    </div>
  );
}
