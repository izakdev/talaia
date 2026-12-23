import { useCallback, useEffect, useState } from "react";

const KEY = "talaia.folded";

function parse(raw: string | null): string[] {
  try {
    const saved: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function read(): string[] {
  try {
    return parse(localStorage.getItem(KEY));
  } catch {
    // Sin almacenamiento, todo sale desplegado.
    return [];
  }
}

/** Grupos plegados de la columna. Se recuerdan en este navegador, como el idioma. */
export function useFolds() {
  const [folded, setFolded] = useState(read);
  // Si se pliega un grupo en otra pestaña, esta también cambia.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY) setFolded(parse(event.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const toggle = useCallback(
    (id: string) => {
      const next = folded.includes(id) ? folded.filter((other) => other !== id) : [...folded, id];
      setFolded(next);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Sin almacenamiento, vale hasta recargar.
      }
    },
    [folded],
  );
  return { isFolded: (id: string) => folded.includes(id), toggle };
}
