import { createContext, useContext } from "react";

/** Set by the directorate's school workspace so the school pages inside it work on that school only. */
export const SchoolScopeContext = createContext<number | null>(null);
export const useScopedSchool = () => useContext(SchoolScopeContext);
