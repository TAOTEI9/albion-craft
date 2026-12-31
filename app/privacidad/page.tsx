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
      <p>
        Albion Craft <strong>no tiene cuentas ni acceso con correo</strong>:
        entras directo, sin registrarte. En concreto:
      </p>
      <div className="card">
        <ul>
          <li>
            <strong>Tu perfil de jugador, solo en tu dispositivo.</strong>{" "}
            Servidor, si tienes Premium, capital, foco disponible, niveles de
            maestría y especialización, lugar de crafteo o mapa de tu HO y tus
            ajustes se guardan en el almacenamiento local de tu navegador
            para cargarse solos en tu próxima visita. No hay cuenta y ese
            perfil no se guarda en ningún servidor nuestro: viaja a nuestro
            servidor únicamente dentro de cada cálculo que pides (para poder
            calcularlo) y no se almacena. Puedes apagar el guardado o borrar
            el perfil guardado en «Mi perfil» en cualquier momento.
          </li>
          <li>
            <strong>Tus favoritos y avisos de precio</strong>, también solo en
            tu dispositivo: los objetos que marques con la estrella y el
            umbral de beneficio de cada aviso. El aviso se comprueba al abrir
            la web y en cada refresco con la web abierta; no hay avisos en
            segundo plano ni notificaciones si no das permiso en tu navegador.
            Puedes quitar cada favorito con su estrella.
          </li>
          <li>
            <strong>Portales de los Caminos de Avalon</strong> que registres:
            tampoco se guardan; valen solo para esa visita y al recargar se
            pierden.
          </li>
          <li>
            <strong>Tu elección de cookies</strong> (aceptar/rechazar), también
            solo en tu dispositivo.
          </li>
          <li>
            <strong>Datos técnicos mínimos</strong> que genera el proveedor
            de alojamiento al servir la página (por ejemplo, registros de
            acceso con IP y navegador), según sus propias políticas.
          </li>
        </ul>
      </div>

      <h2>Para qué y con qué base legal</h2>
      <p>
        Únicamente para calcular con los datos que introduces qué te conviene
        craftear, estudiar o qué ruta seguir; esos datos no se almacenan. La
        base legal es la <strong>ejecución del servicio que pides</strong>{" "}
        al usar la calculadora (art. 6.1.b del RGPD) y, para las cookies no
        necesarias si algún día
        las hay, tu <strong>consentimiento</strong> (art. 6.1.a), que podrás
        retirar en cualquier momento desde el enlace «Cookies» del pie de
        página. No vendemos tus datos ni los cedemos a terceros con fines
        comerciales.
      </p>

      <h2>Quién más trata los datos</h2>
      <p>
        Actúa como encargado del tratamiento <strong>Vercel</strong>{" "}
        (alojamiento), que puede tratar datos técnicos fuera de la UE (por
        ejemplo, en EE. UU.) con las garantías que recogen sus propias
        políticas y cláusulas contractuales. Los precios de mercado vienen
        del Albion Online Data Project, pero a ese proyecto no se le envía
        ningún dato tuyo.
      </p>

      <h2>Cookies y publicidad</h2>
      <p>
        Hoy la app <strong>no muestra publicidad</strong> ni usa cookies de
        seguimiento o analítica, y no necesita cookies para funcionar (no
        hay sesión que mantener). El aviso de cookies guarda tu elección en
        tu dispositivo de cara al futuro. Si algún día se activa publicidad, esta página se
        actualizará antes, se pedirá tu consentimiento con una plataforma de
        consentimiento válida en la UE y sin tu permiso no se cargará ningún
        anuncio ni cookie publicitaria.
      </p>

      <h2>Cuánto tiempo se guardan</h2>
      <p>
        Tu perfil queda en tu dispositivo hasta que lo borres en «Mi
        perfil», apagues el guardado o borres los datos del navegador. Tus
        portales existen solo mientras tienes la página abierta. Tu elección
        de cookies queda en tu dispositivo hasta que la cambies o borres los
        datos del navegador. Los registros técnicos del alojamiento se
        conservan según la política de Vercel.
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
            <strong>Borrar tus datos:</strong> no hay cuenta que borrar. Tu
            perfil guardado en el dispositivo se elimina con el botón «Borrar
            perfil guardado» de «Mi perfil» (o apagando el guardado), y los
            portales desaparecen al cerrar o recargar la página.
          </li>
          <li>
            <strong>Ver y corregir tus datos:</strong> en «Mi perfil» ves y
            cambias en cualquier momento tus valores; si el guardado está
            encendido, el cambio se guarda en tu dispositivo al momento.
          </li>
          <li>
            <strong>Cookies:</strong> cambia tu elección cuando quieras desde
            el enlace «Cookies» del pie de página.
          </li>
          <li>
            <strong>El resto de derechos:</strong> escribe a{" "}
            <em>[pendiente: correo de contacto]</em> indicando qué derecho
            quieres ejercer. Responderemos en el plazo legal (un mes,
            prorrogable en casos complejos).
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
        La app no está dirigida a menores de 14 años y no recoge datos
        personales de forma continuada (no hay cuentas).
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
        <Link href="/">Entrar</Link>
      </p>
    </main>
  );
}
