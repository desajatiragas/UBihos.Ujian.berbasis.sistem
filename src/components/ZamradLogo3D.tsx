import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

export function isSafeSchoolLogoUrl(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 85000) return false;
  return (
    (trimmed.startsWith('https://') && trimmed.length >= 10 && trimmed.length <= 2048) ||
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/webp;base64,')
  );
}

interface EmblemProps {
  size?: number;
  className?: string;
  logoUrl?: string;
  schoolName?: string;
}

/** Crisp geometric emerald shield-prism UBihos monogram — or custom school crest when configured */
export function ZamradMark({ size = 28, className = '', logoUrl, schoolName }: EmblemProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  if (isSafeSchoolLogoUrl(logoUrl) && !imgFailed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-lg overflow-hidden bg-white border border-emerald-400/50 shadow-xs shrink-0 ${className}`}
        style={{ width: size, height: size, padding: Math.max(1.5, Math.round(size * 0.08)) }}
      >
        <img
          src={logoUrl}
          alt={schoolName ? `Logo ${schoolName}` : 'Logo Sekolah'}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </span>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ubhFacetA" x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="50%" stopColor="#059669" />
          <stop offset="100%" stopColor="#022C22" />
        </linearGradient>
        <linearGradient id="ubhFacetB" x1="20" y1="2" x2="20" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A7F3D0" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#047857" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <polygon points="20,2 36,11 36,29 20,38 4,29 4,11" fill="url(#ubhFacetA)" stroke="#6EE7B7" strokeWidth="1.2" />
      <polygon points="20,2 36,11 20,20 4,11" fill="url(#ubhFacetB)" />
      <polygon points="20,20 36,11 36,29 20,38" fill="#064E3B" fillOpacity="0.55" />
      <path
        d="M14 13V21.5C14 24.8137 16.6863 27.5 20 27.5C23.3137 27.5 26 24.8137 26 21.5V13"
        stroke="#FFFFFF"
        strokeWidth="2.8"
        strokeLinecap="square"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface CubeProps {
  sizePx?: number;
  mode?: 'intro' | 'orbit';
  logoUrl?: string;
  schoolName?: string;
}

/** True CSS 3D spinning emerald-obsidian architectural monolith emblem (displays school logo on front/back when uploaded) */
export function ZamradCube3D({ sizePx = 104, mode = 'orbit', logoUrl, schoolName }: CubeProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const hasCustomLogo = isSafeSchoolLogoUrl(logoUrl) && !imgFailed;
  const half = sizePx / 2;
  const faceBase =
    'zamrad-face flex items-center justify-center border border-emerald-300/60 bg-gradient-to-br from-emerald-500/35 via-emerald-900/80 to-[#030906]/95 shadow-[inset_0_0_24px_rgba(16,185,129,0.35)] overflow-hidden';

  return (
    <div
      className="zamrad-scene relative flex items-center justify-center"
      style={{ width: sizePx * 2.1, height: sizePx * 2.1 }}
      aria-hidden="true"
    >
      {/* Ambient emerald glow */}
      <div
        className="absolute rounded-full blur-3xl opacity-45 pointer-events-none"
        style={{
          width: sizePx * 1.9,
          height: sizePx * 1.9,
          background: 'radial-gradient(circle, rgba(16,185,129,0.55) 0%, rgba(4,120,87,0.18) 50%, transparent 72%)',
        }}
      />

      {/* Concentric orbiting architectural rings */}
      <div
        className="zamrad-ring-outer absolute rounded-full border border-emerald-400/35 pointer-events-none"
        style={{ width: sizePx * 1.95, height: sizePx * 1.95 }}
      />
      <div
        className="zamrad-ring-inner absolute rounded-full border border-white/25 pointer-events-none"
        style={{ width: sizePx * 1.55, height: sizePx * 1.55 }}
      />

      {/* 3D Prism / Cube */}
      <div
        className={mode === 'intro' ? 'zamrad-cube-rig-intro relative' : 'zamrad-cube-rig relative'}
        style={{ width: sizePx, height: sizePx }}
      >
        {/* Front */}
        <div className={faceBase} style={{ transform: `translateZ(${half}px)` }}>
          <div className="zamrad-shimmer absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent" />
          {hasCustomLogo ? (
            <div
              className="rounded-xl bg-white/95 shadow-md flex items-center justify-center overflow-hidden p-1.5"
              style={{ width: sizePx * 0.72, height: sizePx * 0.72 }}
            >
              <img
                src={logoUrl}
                alt={schoolName ? `Logo ${schoolName}` : 'Logo Sekolah'}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <svg width={sizePx * 0.56} height={sizePx * 0.56} viewBox="0 0 40 40" fill="none">
              <path
                d="M11 10V22C11 26.9706 15.0294 31 20 31C24.9706 31 29 26.9706 29 22V10"
                stroke="#FFFFFF"
                strokeWidth="3.6"
                strokeLinecap="square"
              />
            </svg>
          )}
        </div>
        {/* Back */}
        <div className={faceBase} style={{ transform: `rotateY(180deg) translateZ(${half}px)` }}>
          {hasCustomLogo ? (
            <div
              className="rounded-xl bg-white/95 shadow-md flex items-center justify-center overflow-hidden p-1.5"
              style={{ width: sizePx * 0.72, height: sizePx * 0.72 }}
            >
              <img
                src={logoUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <svg width={sizePx * 0.52} height={sizePx * 0.52} viewBox="0 0 40 40" fill="none">
              <polygon points="20,5 34,20 20,35 6,20" stroke="#A7F3D0" strokeWidth="2.4" fill="rgba(16,185,129,0.22)" />
            </svg>
          )}
        </div>
        {/* Right */}
        <div className={faceBase} style={{ transform: `rotateY(90deg) translateZ(${half}px)` }}>
          <svg width={sizePx * 0.5} height={sizePx * 0.5} viewBox="0 0 40 40" fill="none">
            <path d="M20 6L32 13V27L20 34L8 27V13L20 6Z" stroke="#6EE7B7" strokeWidth="2.2" />
            <circle cx="20" cy="20" r="4" fill="#FFFFFF" />
          </svg>
        </div>
        {/* Left */}
        <div className={faceBase} style={{ transform: `rotateY(-90deg) translateZ(${half}px)` }}>
          <svg width={sizePx * 0.5} height={sizePx * 0.5} viewBox="0 0 40 40" fill="none">
            <path
              d="M12 10V22C12 26.4183 15.5817 30 20 30C24.4183 30 28 26.4183 28 22V10"
              stroke="#A7F3D0"
              strokeWidth="3.1"
              strokeLinecap="square"
            />
          </svg>
        </div>
        {/* Top */}
        <div
          className="zamrad-face border border-white/50 bg-gradient-to-tr from-emerald-400/55 via-emerald-200/35 to-white/30"
          style={{ transform: `rotateX(90deg) translateZ(${half}px)` }}
        />
        {/* Bottom */}
        <div
          className="zamrad-face border border-emerald-500/40 bg-emerald-950/90"
          style={{ transform: `rotateX(-90deg) translateZ(${half}px)` }}
        />
      </div>
    </div>
  );
}

interface SplashProps {
  visible: boolean;
  onFinish: () => void;
  logoUrl?: string;
  schoolName?: string;
}

/** Elegant full-screen 3D spinning emerald logo entry splash with silky exit transition */
export function SplashIntro({ visible, onFinish, logoUrl, schoolName }: SplashProps) {
  useEffect(() => {
    if (!visible) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(onFinish, reduced ? 450 : 2350);
    return () => window.clearTimeout(timer);
  }, [visible, onFinish]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="ubihos-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03, filter: 'blur(6px)' }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#040906] text-white overflow-hidden select-none"
        >
          {/* Subtle architectural emerald hairline grid */}
          <div
            className="absolute inset-0 opacity-[0.07] pointer-events-none"
            style={{
              backgroundImage:
                'linear-gradient(to right, #34d399 1px, transparent 1px), linear-gradient(to bottom, #34d399 1px, transparent 1px)',
              backgroundSize: '72px 72px',
            }}
          />

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex flex-col items-center px-6 text-center"
          >
            <ZamradCube3D sizePx={108} mode="intro" logoUrl={logoUrl} schoolName={schoolName} />

            <motion.div
              initial={{ opacity: 0, y: 14, letterSpacing: '0.32em' }}
              animate={{ opacity: 1, y: 0, letterSpacing: '0.18em' }}
              transition={{ delay: 0.45, duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 text-3xl sm:text-4xl font-display font-semibold text-white pl-[0.18em]"
            >
              UBihos
            </motion.div>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.9, duration: 0.6 }}
              className="mt-2 text-xs sm:text-sm text-emerald-200/85 tracking-wide"
            >
              {schoolName || 'Platform Ujian Sekolah Digital & Integritas Akademik'}
            </motion.p>

            {/* Minimal razor-thin progress line */}
            <div className="mt-8 w-44 h-[1.5px] bg-white/10 overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 2.1, ease: [0.22, 1, 0.36, 1] }}
                className="h-full bg-gradient-to-r from-emerald-500 via-emerald-300 to-white origin-left"
              />
            </div>
          </motion.div>

          <button
            type="button"
            onClick={onFinish}
            className="absolute bottom-8 right-8 text-xs text-neutral-400 hover:text-white transition-colors px-3 py-1.5 whitespace-nowrap cursor-pointer"
          >
            Lewati
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
