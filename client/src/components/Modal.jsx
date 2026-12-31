import { useId, useLayoutEffect, useRef } from 'react';

// A native <dialog>: the browser keeps the focus inside, closes it with Esc, and gives the
// focus back afterwards. While `locked`, for example during a request, Esc does nothing.
export function Modal({ title, locked = false, onClose, children }) {
  const ref = useRef(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close(); // before it is removed, otherwise the focus is lost
  }, []);

  function handleCancel(event) {
    event.preventDefault();
    if (!locked) onClose();
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      // Browsers may close a dialog without asking when Esc is pressed twice.
      onClose={(event) => { if (!event.currentTarget.open) onClose(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-lg bg-white p-5 backdrop:bg-slate-900/50 sm:p-6"
    >
      <h2 id={titleId} className="text-lg font-semibold break-words text-slate-900">{title}</h2>
      {children}
    </dialog>
  );
}
