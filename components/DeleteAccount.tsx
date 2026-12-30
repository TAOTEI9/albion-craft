"use client";

import { useState } from "react";

// Borrado de cuenta con doble confirmación, listo para montar en
// «Mi perfil»: <DeleteAccount />. Sin sesión, la API responde 401.
type Paso = "inicio" | "aviso" | "confirmar" | "borrando";

export default function DeleteAccount() {
  const [paso, setPaso] = useState<Paso>("inicio");
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function borrar() {
    setPaso("borrando");
    setError(null);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmacion: "BORRAR" }),
      });
      if (!res.ok) {
        const datos = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          datos?.error ??
            (res.status === 401
              ? "Tu sesión ya no está activa. Vuelve a entrar e inténtalo otra vez."
              : "No se pudo borrar la cuenta. Inténtalo de nuevo."),
        );
      }
      // Los portales viven solo en este dispositivo: se limpian aquí.
      try {
        window.localStorage.removeItem("portales");
      } catch {
        // Sin acceso a localStorage no hay nada que limpiar.
      }
      // La cuenta ya no existe: fuera de la app, a la página pública.
      window.location.assign("/info");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo falló. Inténtalo de nuevo.");
      setPaso("confirmar");
    }
  }

  if (paso === "inicio") {
    return (
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Borrar mi cuenta</h2>
        <p className="muted">
          Elimina tu cuenta y tu perfil guardado. No se puede deshacer.
        </p>
        <button
          type="button"
          className="secundario"
          onClick={() => setPaso("aviso")}
        >
          Borrar mi cuenta
        </button>
      </div>
    );
  }

  return (
    <div className="card" role="alertdialog" aria-label="Confirmar borrado de cuenta">
      <h2 style={{ marginTop: 0 }}>¿Seguro que quieres borrar tu cuenta?</h2>
      <p>
        Se borrarán <strong>tu correo de acceso y tu perfil</strong> (servidor,
        Premium, niveles, foco y lugar de crafteo), y también los portales
        guardados en este dispositivo. Es definitivo: si vuelves, empezarás de
        cero con una cuenta nueva.
      </p>

      {paso === "aviso" && (
        <>
          <label htmlFor="confirmar-borrado">
            Para continuar, escribe <strong>BORRAR</strong>:
          </label>
          <input
            id="confirmar-borrado"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="BORRAR"
          />
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              disabled={texto.trim().toUpperCase() !== "BORRAR"}
              onClick={() => setPaso("confirmar")}
              style={{
                flex: "1 1 160px",
                opacity: texto.trim().toUpperCase() === "BORRAR" ? 1 : 0.45,
              }}
            >
              Continuar
            </button>
            <button
              type="button"
              className="secundario"
              onClick={() => {
                setTexto("");
                setPaso("inicio");
              }}
              style={{ flex: "1 1 160px" }}
            >
              Cancelar
            </button>
          </div>
        </>
      )}

      {(paso === "confirmar" || paso === "borrando") && (
        <>
          <p>
            <strong>Última confirmación:</strong> al pulsar el botón, tu cuenta
            se borra al momento.
          </p>
          {error && (
            <p className="neg" role="alert">
              {error}
            </p>
          )}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              disabled={paso === "borrando"}
              onClick={borrar}
              style={{ flex: "1 1 160px", background: "#e07a6a", color: "#1c1408" }}
            >
              {paso === "borrando" ? "Borrando…" : "Sí, borrar definitivamente"}
            </button>
            <button
              type="button"
              className="secundario"
              disabled={paso === "borrando"}
              onClick={() => {
                setTexto("");
                setError(null);
                setPaso("inicio");
              }}
              style={{ flex: "1 1 160px" }}
            >
              No, conservar mi cuenta
            </button>
          </div>
        </>
      )}
    </div>
  );
}
