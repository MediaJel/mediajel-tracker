import { ReactNode, createContext, useContext, useMemo } from "react";

import { ConnectionState, ServiceMark, markOf } from "~/lib/connection";

/**
 * The stamp the letterhead carries while this browser talks to anything but production. Every
 * surface opens with the letterhead, so the root of each one provides it once, from the state
 * the background reported, and the letterhead reads it wherever it is drawn.
 */

const ServiceMarkContext = createContext<ServiceMark | null>(null);

export const ServiceMarkProvider = ({
  state,
  children,
}: {
  state: ConnectionState | null;
  children: ReactNode;
}): ReactNode => {
  const mark = useMemo(() => markOf(state), [state]);
  return <ServiceMarkContext.Provider value={mark}>{children}</ServiceMarkContext.Provider>;
};

export const useServiceMark = (): ServiceMark | null => useContext(ServiceMarkContext);
