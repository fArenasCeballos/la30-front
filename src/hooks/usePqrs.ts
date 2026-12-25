import { useContext } from "react";
import { PqrsContext } from "@/context/pqrsContextDef";

export function usePqrs() {
  const ctx = useContext(PqrsContext);
  if (!ctx) {
    throw new Error("usePqrs debe utilizarse dentro de PqrsProvider");
  }
  return ctx;
}
