import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacidad — Albion Craft",
  description:
    "Qué datos guarda Albion Craft, para qué, y qué derechos tienes sobre ellos.",
};

// BORRADOR: antes de publicar la app a usuarios reales hay que completar el
// responsable del tratamiento y un correo de contacto (marcados abajo con
// «pendiente»), y revisar el texto si se activa publicidad o analítica
// (ver docs/publicidad.md).
export default function PrivacidadPage() {
  return (
    <main>
      <h1>Privacidad</h1>
      <p className="muted">
        Albion Craft es una herramienta de fans no oficial, sin afiliación con
        Sandbox Interactive.
      </p>
      <p className="aviso">
        <strong>Borrador pendiente de completar:</strong> faltan el nombre del
        responsable y el correo de contacto (marcados como «pendiente» abajo).
        Hasta completarlos, esta página describe cómo funciona la app, pero no
        debe darse por política definitiva.
      </p>

      <h2>Quién es el responsable</h2>
      <p>
        Responsable del tratamiento: <em>[pendiente: nombre del responsable]</em>.
        <br />
        Correo de contacto para privacidad:{" "}
        <em>[pendiente: correo de contacto]</em>.
      </p>

      <h2>Qué datos guardamos</h2>
      <div className="card">
        <ul>
          <li>
            <strong>Tu correo electrónico</strong>, a través de Clerk (el
            proveedor de cuentas), solo para enviarte el código de acceso de un
            solo uso y mantener tu sesión. No usamos contraseña y no pedimos
            ningún dato de tu cuenta del juego.
          </li>
          <li>
            <strong>Tu perfil de jugador</strong>: servidor, si tienes Premium,
            capital, foco disponible, niveles de maestría y especialización,
            lugar de crafteo o mapa de tu HO y tus ajustes. Se guarda en los
            metadatos privados de tu cuenta Clerk: solo tú puedes verlo, nadie
            más tiene acceso a tu perfil.
          </li>
          <li>
            <strong>Portales de los Caminos de Avalon</strong> que registres:
            se guardan solo en tu dispositivo (almacenamiento local del
            navegador), no en nuestros servidores. Si cambias de dispositivo o
            borras los datos del navegador, se pierden.
          </li>
          <li>
            <strong>Tu elección de cookies</strong> (aceptar/rechazar), también
            solo en tu dispositivo.
          </li>
          <li>
            <strong>Datos técnicos mínimos</strong> que generan los proveedores
            de alojamiento y de cuentas al servir la página (por ejemplo,
            registros de acceso con IP y navegador), según sus propias
            políticas.
          </li>
        </ul>
      </div>

      <h2>Para qué y con qué base legal</h2>
      <p>
        Únicamente para que puedas entrar y para calcular con tus datos qué te
        conviene craftear, estudiar o qué ruta seguir. La base legal es la{" "}
        <strong>ejecución del servicio que pides</strong> al crear tu cuenta
        (art. 6.1.b del RGPD) y, para las cookies no necesarias si algún día
        las hay, tu <strong>consentimiento</strong> (art. 6.1.a), que podrás
        retirar en cualquier momento desde el enlace «Cookies» del pie de
        página. No vendemos tus datos ni los cedemos a terceros con fines
        comerciales.
      </p>

      <h2>Quién más trata los datos</h2>
      <p>
        Actúan como encargados del tratamiento <strong>Clerk</strong> (cuentas
        y envío de códigos de acceso) y <strong>Vercel</strong> (alojamiento).
        Ambos pueden tratar datos fuera de la UE (por ejemplo, en EE. UU.) con
        las garantías que recogen sus propias políticas y cláusulas
        contractuales. Los precios de mercado vienen del Albion Online Data
        Project, pero a ese proyecto no se le envía ningún dato tuyo.
      </p>

      <h2>Cookies y publicidad</h2>
      <p>
        Hoy la app <strong>no muestra publicidad</strong> ni usa cookies de
        seguimiento o analítica: solo las necesarias para mantener tu sesión
        (Clerk). El aviso de cookies guarda tu elección en tu dispositivo de
        cara al futuro. Si algún día se activa publicidad, esta página se
        actualizará antes, se pedirá tu consentimiento con una plataforma de
        consentimiento válida en la UE y sin tu permiso no se cargará ningún
        anuncio ni cookie publicitaria.
      </p>

      <h2>Cuánto tiempo se guardan</h2>
      <p>
        Tu correo y tu perfil, mientras tengas cuenta. Al borrar la cuenta se
        eliminan. Los datos que viven en tu dispositivo (portales y elección
        de cookies) quedan hasta que los borres tú o borres los datos del
        navegador; el borrado de cuenta también limpia los portales de ese
        dispositivo.
      </p>

      <h2>Tus derechos (UE)</h2>
      <p>
        Tienes derecho a <strong>acceder</strong> a tus datos,{" "}
        <strong>rectificarlos</strong>, pedir su <strong>supresión</strong>,{" "}
        <strong>limitar</strong> u <strong>oponerte</strong> a su tratamiento,
        pedir su <strong>portabilidad</strong> y{" "}
        <strong>retirar tu consentimiento</strong> cuando el tratamiento se
        base en él.
      </p>
      <div className="card">
        <ul>
          <li>
            <strong>Borrar tu cuenta y tus datos:</strong> directamente en la
            app, en «Mi perfil» → «Borrar mi cuenta». Se elimina tu usuario de
            Clerk con tu correo y tu perfil. Es inmediato y no se puede
            deshacer.
          </li>
          <li>
            <strong>Ver y corregir tu perfil:</strong> en «Mi perfil» puedes
            consultar y cambiar los datos guardados en cualquier momento.
          </li>
          <li>
            <strong>Cookies:</strong> cambia tu elección cuando quieras desde
            el enlace «Cookies» del pie de página.
          </li>
          <li>
            <strong>El resto de derechos:</strong> escribe a{" "}
            <em>[pendiente: correo de contacto]</em> desde el correo de tu
            cuenta, indicando qué derecho quieres ejercer. Responderemos en el
            plazo legal (un mes, prorrogable en casos complejos).
          </li>
          <li>
            Si crees que no hemos atendido bien tu petición, puedes reclamar
            ante la autoridad de control de tu país; en España, la Agencia
            Española de Protección de Datos (AEPD).
          </li>
        </ul>
      </div>

      <h2>Menores</h2>
      <p>
        La app no está dirigida a menores de 14 años. Si eres menor de esa
        edad, no crees una cuenta sin el consentimiento de quien ostente tu
        patria potestad o tutela.
      </p>

      <h2>Cambios en esta política</h2>
      <p>
        Si cambia qué datos se guardan o para qué (por ejemplo, al activar
        publicidad), esta página se actualizará antes de que el cambio entre
        en vigor y, si el cambio es importante, se avisará dentro de la app.
      </p>

      <p>
        <Link href="/info">Qué es Albion Craft</Link>
        {" · "}
        <Link href="/terminos">Términos</Link>
        {" · "}
        <Link href="/sign-in">Entrar</Link>
      </p>
    </main>
  );
}
