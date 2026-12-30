import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import { Modal } from './Modal.tsx';

export const ConfirmModal: React.FC = () => {
  const { confirmState, closeConfirm } = useStore();

  const handleConfirm = () => {
    if (!confirmState) return;
    confirmState.onConfirm();
    closeConfirm();
  };

  const isDanger = (confirmState?.variant ?? 'danger') === 'danger';

  return (
    <Modal
      open={Boolean(confirmState)}
      onClose={closeConfirm}
      title={confirmState?.title ?? 'Confirmation'}
      maxWidthClass="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={closeConfirm}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {confirmState?.cancelLabel ?? 'Annuler'}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors ${
              isDanger
                ? 'bg-[#EF4444] hover:bg-red-600'
                : 'bg-[#2563EB] hover:bg-blue-700'
            }`}
          >
            {confirmState?.confirmLabel ?? 'Confirmer'}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-4">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            isDanger
              ? 'bg-red-50 text-[#EF4444] dark:bg-red-500/10'
              : 'bg-blue-50 text-[#2563EB] dark:bg-blue-500/10'
          }`}
        >
          <AlertTriangle className="h-5 w-5" />
        </div>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {confirmState?.description}
        </p>
      </div>
    </Modal>
  );
};
