import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

// Native modal dialogs sit above the document regardless of its z-index.
// Keep the single app toaster inside the open dialog while a form is active.
export default function ToastLayer({ children }) {
  const [target, setTarget] = useState(document.body);

  useEffect(() => {
    const updateTarget = () => {
      const dialogs = document.querySelectorAll('dialog[open]');
      setTarget(dialogs[dialogs.length - 1] || document.body);
    };
    const observer = new MutationObserver(updateTarget);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open'],
    });
    updateTarget();
    return () => observer.disconnect();
  }, []);

  return createPortal(children, target);
}
