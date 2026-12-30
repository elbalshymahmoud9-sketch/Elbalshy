import { createContext, ReactNode, useContext, useState } from 'react';

const Session = createContext({ unlocked: false, setUnlocked: (_: boolean) => {} });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [unlocked, setUnlocked] = useState(false);
  return <Session.Provider value={{ unlocked, setUnlocked }}>{children}</Session.Provider>;
}

export const useSession = () => useContext(Session);
