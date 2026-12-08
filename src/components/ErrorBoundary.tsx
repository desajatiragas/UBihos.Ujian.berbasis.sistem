import React from 'react';
import { formatFriendlyFirestoreError } from '../lib/firebase';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'Terjadi kendala tak terduga pada aplikasi.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed.error) {
        message = `${formatFriendlyFirestoreError(parsed.error)} (${parsed.operationType || 'op'}: ${parsed.path || '-'})`;
      }
    } catch {
      message = formatFriendlyFirestoreError(error);
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error): void {
    console.error('UBihos ErrorBoundary:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#050a07] text-white flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-emerald-900/60 bg-[#0b140f] p-8 rounded-2xl">
            <p className="text-xs font-mono text-emerald-400 tracking-wide mb-2">Pemulihan Sesi</p>
            <h1 className="text-2xl font-display font-semibold mb-3">Terjadi Kendala Akses Data</h1>
            <p className="text-sm text-neutral-300 leading-relaxed mb-6 break-words">{this.state.message}</p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  window.location.reload();
                }}
                className="px-4 py-2.5 text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors whitespace-nowrap"
              >
                Muat Ulang Aplikasi
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2.5 text-sm font-medium border border-neutral-700 hover:border-neutral-500 text-neutral-200 rounded-lg transition-colors whitespace-nowrap"
              >
                Kembali
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
