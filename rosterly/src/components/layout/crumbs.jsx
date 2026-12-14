import { createContext, useContext, useEffect, useState } from 'react';

const CrumbCtx = createContext({ crumb: null, setCrumb: () => {} });

export function CrumbProvider({ children }) {
  const [crumb, setCrumb] = useState(null);
  return <CrumbCtx.Provider value={{ crumb, setCrumb }}>{children}</CrumbCtx.Provider>;
}

export const useCrumb = () => useContext(CrumbCtx).crumb;

/** Detail pages call this to add their own name to the breadcrumb. */
export function usePageCrumb(label) {
  const { setCrumb } = useContext(CrumbCtx);
  useEffect(() => {
    setCrumb(label || null);
    return () => setCrumb(null);
  }, [label, setCrumb]);
}
