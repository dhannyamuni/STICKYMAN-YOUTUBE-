import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';

const ERROR_TOAST_EVENT = 'stickman:error-toast';
const NOTICE_TOAST_EVENT = 'stickman:notice-toast';

export function showErrorToast(message: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<string>(ERROR_TOAST_EVENT, { detail: message }));
}

export function showNoticeToast(message: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<string>(NOTICE_TOAST_EVENT, { detail: message }));
}

export function ErrorToast() {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  useEffect(() => {
    let errorTimer: number | undefined;
    let noticeTimer: number | undefined;

    const handleErrorToast = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (!detail) return;
      setErrorMessage(detail);
      if (errorTimer !== undefined) window.clearTimeout(errorTimer);
      errorTimer = window.setTimeout(() => setErrorMessage(null), 9000);
    };

    const handleNoticeToast = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (!detail) return;
      setNoticeMessage(detail);
      if (noticeTimer !== undefined) window.clearTimeout(noticeTimer);
      noticeTimer = window.setTimeout(() => setNoticeMessage(null), 3000);
    };

    window.addEventListener(ERROR_TOAST_EVENT, handleErrorToast);
    window.addEventListener(NOTICE_TOAST_EVENT, handleNoticeToast);
    return () => {
      window.removeEventListener(ERROR_TOAST_EVENT, handleErrorToast);
      window.removeEventListener(NOTICE_TOAST_EVENT, handleNoticeToast);
      if (errorTimer !== undefined) window.clearTimeout(errorTimer);
      if (noticeTimer !== undefined) window.clearTimeout(noticeTimer);
    };
  }, []);

  if (!errorMessage && !noticeMessage) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-md">
      {noticeMessage && (
        <div
          role="status"
          aria-live="polite"
          className="bg-[#121C17] border border-[#22C55E]/50 text-[#DCFCE7] rounded-md shadow-2xl px-4 py-2.5 flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed flex-1">{noticeMessage}</p>
          <button
            type="button"
            onClick={() => setNoticeMessage(null)}
            aria-label="Dismiss notification"
            className="p-0.5 rounded text-[#86EFAC] hover:text-white hover:bg-[#22C55E]/20 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {errorMessage && (
        <div
          role="alert"
          aria-live="assertive"
          className="bg-[#1C1617] border border-[#EF4444]/60 text-[#FEE2E2] rounded-md shadow-2xl px-4 py-3 flex items-start gap-3"
        >
          <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed flex-1">{errorMessage}</p>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Dismiss error notification"
            className="p-0.5 rounded text-[#FCA5A5] hover:text-white hover:bg-[#EF4444]/20 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
