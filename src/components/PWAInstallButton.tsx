import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'sidebar' | 'primary';
  label?: string;
  alwaysShowGuide?: boolean;
}

export function PWAInstallButton({
  variant = 'primary',
  label = 'Pasang Aplikasi HP',
  alwaysShowGuide = false,
}: PWAInstallButtonProps) {
  const { isInstalled, isIOS, canPromptInstall, triggerInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;
  if (!canPromptInstall && !isIOS && !alwaysShowGuide) return null;

  const handleClick = async () => {
    if (canPromptInstall) {
      const outcome = await triggerInstall();
      if (outcome === 'unavailable') {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === 'sidebar'
      ? 'w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-300 border border-emerald-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      : variant === 'hero'
      ? 'inline-flex items-center gap-2 px-4 py-3.5 text-sm font-medium text-emerald-300 hover:text-white border border-emerald-500/40 hover:border-emerald-400 bg-emerald-950/30 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      : 'inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClass}>
        {variant === 'sidebar' ? <Smartphone className="w-3.5 h-3.5 shrink-0" /> : <Download className="w-4 h-4 shrink-0" />}
        <span>{label}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0b140f] text-[#07110b] dark:text-white border border-neutral-200 dark:border-white/15 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-neutral-100 dark:border-white/10 pb-4">
              <div>
                <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                  {isIOS ? 'Panduan iPhone / iPad (Safari)' : 'Panduan Android (Chrome)'}
                </p>
                <h3 className="mt-1 text-lg font-display font-semibold">Pasang UBihos ke Layar Utama</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan"
                className="p-1.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-sm text-neutral-600 dark:text-neutral-300">
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">01.</span>
                  <span>
                    Buka tautan UBihos di browser <strong>Safari</strong>, lalu ketuk ikon{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#07110b] dark:text-white">
                      <Share className="w-3.5 h-3.5" /> Bagikan
                    </span>{' '}
                    di bilah bawah.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">02.</span>
                  <span>
                    Gulir menu ke bawah dan pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">03.</span>
                  <span>
                    Ketuk <strong>Tambah</strong>. Ikon aplikasi UBihos langsung muncul dan berjalan layar penuh.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-neutral-600 dark:text-neutral-300">
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">01.</span>
                  <span>
                    Buka tautan <strong>Aplikasi Siswa</strong> langsung di browser <strong>Google Chrome</strong> HP
                    Android (bukan di dalam pratinjau jendela iframe).
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">02.</span>
                  <span>
                    Ketuk menu <strong>titik tiga (⋮)</strong> di pojok kanan atas Chrome.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">03.</span>
                  <span>
                    Pilih <strong>Tambahkan ke layar utama</strong> atau <strong>Instal aplikasi</strong>. Aplikasi
                    akan terpasang mandiri tanpa bilah URL dan siap mode offline.
                  </span>
                </li>
              </ol>
            )}

            <div className="pt-3 border-t border-neutral-100 dark:border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 text-xs font-semibold bg-[#050a07] dark:bg-emerald-600 text-white rounded-lg cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
