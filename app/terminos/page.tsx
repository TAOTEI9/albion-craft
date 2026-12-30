import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Términos de uso — Albion Craft",
  description:
    "Condiciones de uso de Albion Craft, herramienta de fans no oficial para Albion Online.",
};

// BORRADOR: completar responsable y correo de contacto (marcados como
// «pendiente») antes de publicar a usuarios reales, y revisar si se activa
// publicidad (ver docs/publicidad.md).
export default function TerminosPage() {
  return (
    <main>
      <h1>Términos de uso</h1>
      <p className="muted">
        Albion Craft es una herramienta de fans no oficial, sin afiliación con
        Sandbox Interactive ni con Albion Online. Albion Online y sus nombres,
        objetos y mapas pertenecen a sus respectivos dueños.
      </p>
      <p className="aviso">
        <strong>Borrador pendiente de completar:</strong> faltan el nombre del
        responsable y el correo de contacto (marcados como «pendiente» abajo).
      </p>

      <h2>Qué es el servicio</h2>
      <p>
        Albion Craft es una calculadora web gratuita que estima qué conviene
        craftear o estudiar en Albion Online y ayuda a planificar rutas, a
        partir de precios de mercado del Albion Online Data Project y de los
        datos de tu perfil. Al usarla aceptas estos términos y la{" "}
        <Link href="/privacidad">política de privacidad</Link>.
      </p>

      <h2>Tu cuenta</h2>
      <ul>
        <li>
          El acceso es con un código de un solo uso enviado a tu correo, sin
          contraseña. Eres responsable de mantener el control de ese correo.
        </li>
        <li>
          Nunca te pediremos tu contraseña del juego ni acceso a tu cuenta de
          Albion Online. Si alguna página lo hace en nuestro nombre, no somos
          nosotros.
        </li>
        <li>
          Puedes borrar tu cuenta cuando quieras desde «Mi perfil». El borrado
          elimina tu correo y tu perfil y no se puede deshacer.
        </li>
      </ul>

      <h2>Uso aceptable</h2>
      <p>No puedes usar Albion Craft para:</p>
      <ul>
        <li>
          Intentar acceder a cuentas o perfiles de otras personas, ni a partes
          del servicio que no sean públicas.
        </li>
        <li>
          Sobrecargar el servicio o extraer datos de forma automatizada y
          masiva sin permiso.
        </li>
        <li>
          Actividades ilegales o que incumplan las normas de Albion Online.
          Esta herramienta solo calcula con datos públicos de mercado: no
          automatiza el juego ni interactúa con él.
        </li>
      </ul>
      <p>
        Si se detecta un uso abusivo, la cuenta puede suspenderse o borrarse.
      </p>

      <h2>Los cálculos son estimaciones</h2>
      <p>
        Los precios vienen de un proyecto comunitario, pueden estar desfasados
        o incompletos, y el mercado del juego cambia constantemente. Los
        beneficios mostrados son <strong>estimaciones orientativas</strong>,
        no una garantía de ganar plata: lo que craftees y vendas dentro del
        juego es decisión tuya y bajo tu responsabilidad. Nada de lo que
        muestra la app es asesoramiento financiero; la plata del juego no es
        dinero real.
      </p>

      <h2>Disponibilidad</h2>
      <p>
        El servicio se ofrece «tal cual», sin garantía de disponibilidad
        continua: puede haber cortes, cambios o cierre del servicio. Si se
        cierra de forma definitiva, se intentará avisar dentro de la app con
        antelación razonable para que puedas exportar o borrar tus datos.
      </p>

      <h2>Publicidad</h2>
      <p>
        Hoy la app no muestra publicidad. Si en el futuro se añaden anuncios
        para cubrir costes, se avisará en la política de privacidad y, donde
        la ley lo exija, solo se cargarán con tu consentimiento.
      </p>

      <h2>Responsabilidad</h2>
      <p>
        En la medida que permita la ley, el responsable no responde de pérdidas
        dentro del juego (plata, objetos o tiempo) derivadas de decisiones
        tomadas con los cálculos de la app, ni de la exactitud de los datos de
        terceros (precios de AODP).
      </p>

      <h2>Cambios en los términos</h2>
      <p>
        Estos términos pueden actualizarse; la versión vigente será siempre la
        publicada en esta página. Si el cambio es importante, se avisará
        dentro de la app. Seguir usando el servicio tras el cambio supone
        aceptarlo.
      </p>

      <h2>Contacto y ley aplicable</h2>
      <p>
        Responsable: <em>[pendiente: nombre del responsable]</em>. Contacto:{" "}
        <em>[pendiente: correo de contacto]</em>. Estos términos se rigen por
        la legislación española y de la Unión Europea, sin perjuicio de los
        derechos que te reconozca la normativa de consumidores de tu país de
        residencia.
      </p>

      <p>
        <Link href="/info">Qué es Albion Craft</Link>
        {" · "}
        <Link href="/privacidad">Privacidad</Link>
        {" · "}
        <Link href="/sign-in">Entrar</Link>
      </p>
    </main>
  );
}
