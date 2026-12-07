import React, { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, AlertCircle, Info, X, Loader2 } from 'lucide-react';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  hideCancel?: boolean;
  variant?: 'danger' | 'warning' | 'info';
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

const variantConfig = {
  danger: {
    icon: AlertTriangle,
    iconBoxClass: 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400',
    confirmBtnClass: 'bg-rose-600 hover:bg-rose-700 shadow-rose-500/20',
  },
  warning: {
    icon: AlertCircle,
    iconBoxClass: 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400',
    confirmBtnClass: 'bg-amber-600 hover:bg-amber-700 shadow-amber-500/20',
  },
  info: {
    icon: Info,
    iconBoxClass: 'bg-brand-100 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400',
    confirmBtnClass: 'bg-brand-600 hover:bg-brand-700 shadow-brand-500/20',
  },
};

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  hideCancel = false,
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) => {
  const titleId = useId();

  useEffect(() => {
    if (!isOpen || loading) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, loading, onCancel]);

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const config = variantConfig[variant];
  const Icon = config.icon;

  const dialogContent = (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 dark:border-slate-800 p-5 sm:p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`p-2 rounded-2xl shrink-0 ${config.iconBoxClass}`}>
              <Icon className="w-5 h-5" />
            </div>
            <h2
              id={titleId}
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug"
            >
              {title}
            </h2>
          </div>
          {!loading && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cerrar diálogo"
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line break-words">
          {message}
        </p>

        {hideCancel ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => { void onConfirm(); }}
            className={`w-full py-2.5 px-4 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 ${config.confirmBtnClass}`}
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{confirmLabel}</span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={onCancel}
              className="py-2.5 px-4 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => { void onConfirm(); }}
              className={`py-2.5 px-4 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 ${config.confirmBtnClass}`}
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{confirmLabel}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(dialogContent, document.body);
};
