import { useSyncExternalStore } from "react";

const CONSENT_KEY = "vagas_nordestinas_terms_accepted";
const CHANGED = "terms:accepted";

// Vale só nesta aba, para quando o navegador não deixa gravar nada.
let acceptedNow = false;

function subscribe(callback) {
  window.addEventListener(CHANGED, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGED, callback);
    window.removeEventListener("storage", callback);
  };
}

function isPending() {
  if (acceptedNow) return false;
  try {
    return localStorage.getItem(CONSENT_KEY) !== "true";
  } catch {
    return true;
  }
}

// No servidor não há localStorage: a resposta certa só existe no navegador.
export function useTermsPending() {
  return useSyncExternalStore(subscribe, isPending, () => false);
}

export function acceptTerms() {
  acceptedNow = true;
  try {
    localStorage.setItem(CONSENT_KEY, "true");
  } catch {
    // Sem armazenamento, o aceite vale até a página ser recarregada.
  }
  window.dispatchEvent(new Event(CHANGED));
}
