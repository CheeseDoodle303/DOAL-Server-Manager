import {useLayoutEffect, useRef} from 'react';

// Use native modal focus containment and restore the opening control on close.
export function useDialog() {
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=ref.current;
    if (!dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('input:enabled,button:enabled,select:enabled,textarea:enabled')?.focus();
    return ()=>dialog.close();
  },[]);
  return ref;
}
