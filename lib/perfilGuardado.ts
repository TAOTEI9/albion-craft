// Perfil guardado SOLO en el dispositivo (localStorage), sin cuenta ni
// servidor: al entrar se carga solo y no hay que rellenar las specs cada
// visita. Es opcional: el interruptor de «Mi perfil» lo apaga (y borra lo
// guardado) y el botón «Borrar perfil guardado» lo elimina al momento.

import { normalizarPerfil, type Perfil } from "./profile";

export const CLAVE_PERFIL = "albion-craft:perfil";

export type PerfilGuardado = {
  /** Guardar en este dispositivo; por defecto sí. */
  guardar: boolean;
  /** Perfil guardado, o null si aún no hay ninguno. */
  perfil: Perfil | null;
};

export function leerPerfilGuardado(): PerfilGuardado {
  try {
    const bruto = window.localStorage.getItem(CLAVE_PERFIL);
    if (!bruto) return { guardar: true, perfil: null };
    const datos = JSON.parse(bruto) as { guardar?: unknown; perfil?: unknown };
    if (datos.guardar === false) return { guardar: false, perfil: null };
    return {
      guardar: true,
      perfil: datos.perfil ? normalizarPerfil(datos.perfil) : null,
    };
  } catch {
    // localStorage bloqueado o dato corrupto: se entra con los valores
    // por defecto, como antes.
    return { guardar: true, perfil: null };
  }
}

export function guardarPerfilEnDispositivo(perfil: Perfil) {
  try {
    window.localStorage.setItem(
      CLAVE_PERFIL,
      JSON.stringify({ guardar: true, perfil, version: 1 }),
    );
  } catch {
    // Si el navegador bloquea localStorage, el perfil vale solo para
    // esta visita.
  }
}

/** Apaga el guardado: queda solo la preferencia, sin datos del perfil. */
export function noGuardarPerfil() {
  try {
    window.localStorage.setItem(
      CLAVE_PERFIL,
      JSON.stringify({ guardar: false, version: 1 }),
    );
  } catch {
    // Sin localStorage no hay nada que apagar.
  }
}

export function borrarPerfilGuardado() {
  try {
    window.localStorage.removeItem(CLAVE_PERFIL);
  } catch {
    // Sin localStorage no hay nada que borrar.
  }
}
