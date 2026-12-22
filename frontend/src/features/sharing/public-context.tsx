import { createContext, useContext } from "react";

/** Set when rendering a page through a public link, so links and databases use public endpoints. */
export const PublicShare = createContext<{ token: string } | null>(null);
export const usePublicShare = () => useContext(PublicShare);
