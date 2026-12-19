import { createContext, type ReactNode, useContext } from "react";

const PageVisible = createContext(true);

/** Une page masquée garde son état, mais ne reçoit plus les raccourcis ni les accusés de lecture. */
export function usePageVisible() {
  return useContext(PageVisible);
}

export function PageLayer({ hidden, className, children }: { hidden: boolean; className: string; children: ReactNode }) {
  return (
    <div hidden={hidden} className={className}>
      <PageVisible.Provider value={!hidden}>{children}</PageVisible.Provider>
    </div>
  );
}
