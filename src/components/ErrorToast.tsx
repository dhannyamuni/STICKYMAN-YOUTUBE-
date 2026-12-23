import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

const ERROR_TOAST_EVENT = 'stickman:error-toast';

export function showErrorToast(message: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<string>(ERROR_TOAST_EVENT, { detail: message }));
}

export function ErrorToast() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    const handleToast = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (!detail) return;
      setMessage(detail);
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(null), 9000);
    };

    window.addEventListener(ERROR_TOAST_EVENT, handleToast);
    return () => {
      window.removeEventListener(ERROR_TOAST_EVENT, handleToast);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  if (!message) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed bottom-4 right-4 z-50 max-w-md bg-[#1C1617] border border-[#EF4444]/60 text-[#FEE2E2] rounded-md shadow-2xl px-4 py-3 flex items-start gap-3"
    >
      <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
      <p className="text-xs leading-relaxed flex-1">{message}</p>
      <button
        type="button"
        onClick={() => setMessage(null)}
        aria-label="Dismiss error notification"
        className="p-0.5 rounded text-[#FCA5A5] hover:text-white hover:bg-[#EF4444]/20 cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
