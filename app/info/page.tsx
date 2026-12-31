import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Qué es Albion Craft y cómo calcula",
  description:
    "Guía pública de Albion Craft: beneficio neto de crafteo en Albion Online con precios de mercado, impuestos, bonos de ciudad, foco y volumen de ventas.",
};

// Página pública: explica la herramienta a quien llega por primera vez y
// sirve de contenido abierto de cara a buscadores y, más adelante, a la
// revisión de una red de anuncios. La app no tiene cuentas ni login.
export default function InfoPage() {
  return (
    <main>
      <h1>Albion Craft</h1>
      <p className="muted">
        Herramienta de fans no oficial, sin afiliación con Sandbox Interactive
        ni con Albion Online. Los nombres del juego pertenecen a sus dueños.
      </p>

      <h2>Para qué sirve</h2>
      <p>
        Albion Craft ayuda a decidir <strong>qué craftear en Albion Online</strong>{" "}
        según el beneficio neto que deja cada objeto y la cantidad que se vende
        de él. No basta con que un objeto deje mucha plata por unidad: si solo
        se venden dos al día, el taller se queda parado. Por eso el ranking
        cruza beneficio y volumen de ventas.
      </p>

      <h2>Cómo calcula el beneficio</h2>
      <p>Para cada objeto, en esencia:</p>
      <div className="card">
        <p style={{ margin: 0 }}>
          <strong>Beneficio neto</strong> = precio de venta − impuesto de
          mercado − coste de materiales (descontando el retorno de materiales
          de donde craftees) − tarifa de la estación.
        </p>
      </div>
      <p>
        Y junto al beneficio por unidad muestra el <strong>potencial diario</strong>:
        ese beneficio multiplicado por cuántas unidades se venden al día en esa
        ciudad, limitado además por tu capital y tu foco. Así un objeto con
        mucho margen pero sin ventas no queda por encima de uno que se mueve.
      </p>

      <h2>Qué entra en la cuenta</h2>
      <div className="card">
        <ul>
          <li>
            <strong>Precios de los mercados</strong> de Albion Online Data
            Project, con la antigüedad de cada precio visible: el juego no
            ofrece una API oficial en tiempo real, así que un precio viejo se
            marca como viejo en vez de disfrazarse de actual.
          </li>
          <li>
            <strong>Coste de materiales y de crafteo</strong>, incluida la
            tarifa de la estación.
          </li>
          <li>
            <strong>Retorno de materiales</strong> según dónde craftees:
            ciudad con bono, ciudad normal o tu hideout (HO), con su mapa,
            bioma y calidad de zona.
          </li>
          <li>
            <strong>Impuesto de mercado</strong>: 4% con Premium y 8% sin él,
            descontado del precio de venta.
          </li>
          <li>
            <strong>Foco</strong>: cuánto consume cada objeto según tu maestría
            y especialización, y cuánta plata extra te da cada punto de foco.
            También puedes calcular sin foco.
          </li>
          <li>
            <strong>Bono diario de producción</strong> de tu servidor, aplicado
            solo a las categorías que toca ese día.
          </li>
          <li>
            <strong>Volumen diario de ventas</strong> por ciudad, para que el
            potencial diario no prometa más de lo que el mercado absorbe.
          </li>
        </ul>
      </div>

      <h2>De dónde salen los precios</h2>
      <p>
        Del <strong>Albion Online Data Project (AODP)</strong>, el proyecto
        comunitario que recoge precios de mercado que los propios jugadores
        comparten al visitar los mercados del juego. No es una fuente oficial
        de Sandbox Interactive y no es tiempo real: cada precio lleva su
        antigüedad, y la app la enseña para que decidas si te fías. Si un
        mercado lleva horas sin datos, el cálculo lo refleja en vez de
        inventar un precio.
      </p>

      <h2>También incluye</h2>
      <p>
        Una calculadora para <strong>estudiar una rama</strong> de la forma más
        rentable (qué objeto estudiar por plata por fama, comparando comprar,
        craftear y estudiar, o craftear y vender) y un planificador de{" "}
        <strong>rutas entre mapas</strong> —incluida la ida a tu HO y los
        portales de los Caminos de Avalon que registres— con modos rápida,
        segura y solo zonas azul/amarilla.
      </p>

      <h2>Sin cuenta; tu perfil, en tu dispositivo</h2>
      <p>
        No hay registro ni acceso con correo: entras directo. Tu servidor,
        Premium, niveles de maestría y especialización, foco y lugar de
        crafteo los rellenas en «Mi perfil» y se guardan solo en tu
        dispositivo, para cargarse solos la próxima vez que entres. Nunca se
        guardan en un servidor ni hay cuenta: puedes apagar el guardado o
        borrar el perfil guardado en «Mi perfil» cuando quieras. Tus
        favoritos (estrella en el top y el buscador) y sus avisos de precio
        también se guardan solo en tu dispositivo y se recalculan con tu
        perfil al abrir y en cada refresco; sin la web abierta no hay aviso
        en segundo plano. Los
        portales de los Caminos que registres sí valen solo para esa visita.
        Más detalle en la{" "}
        <Link href="/privacidad">política de privacidad</Link>.
      </p>

      <h2>Preguntas frecuentes</h2>
      <div className="card">
        <p>
          <strong>¿Los precios son en tiempo real?</strong>
          <br />
          No. Vienen de AODP y pueden tener minutos u horas; por eso cada
          precio muestra su antigüedad. Antes de craftear algo caro, comprueba
          el precio en el mercado del juego.
        </p>
        <p>
          <strong>¿Garantiza beneficio?</strong>
          <br />
          No. Es una estimación con los datos disponibles: el mercado se mueve,
          otros jugadores craftean lo mismo y un precio puede estar desfasado.
          Úsala para decidir mejor, no como promesa.
        </p>
        <p>
          <strong>¿Necesito una cuenta?</strong>
          <br />
          No. No hay registro ni correo: entras directo, rellenas tus datos
          (servidor, Premium, niveles, foco, dónde crafteas) en «Mi perfil» y
          los cálculos se hacen con tus números. Tu perfil se guarda solo en
          tu dispositivo para la próxima visita; puedes apagarlo o borrarlo
          en «Mi perfil».
        </p>
        <p>
          <strong>¿Es oficial?</strong>
          <br />
          No. Es una herramienta de fans, sin afiliación con Sandbox
          Interactive. No pide tu contraseña del juego ni accede a tu cuenta
          de Albion Online: nunca compartas esos datos con ninguna web.
        </p>
        <p style={{ marginBottom: 0 }}>
          <strong>¿Qué datos guardáis de mí?</strong>
          <br />
          En nuestros servidores, ninguno: no hay cuenta ni correo. En tu
          dispositivo se guardan tu perfil (si no apagas el guardado en «Mi
          perfil») y tu elección del aviso de cookies, y puedes borrarlos
          cuando quieras.
        </p>
      </div>

      <p>
        <Link href="/">Entrar en Albion Craft</Link>
        {" · "}
        <Link href="/privacidad">Privacidad</Link>
        {" · "}
        <Link href="/terminos">Términos</Link>
      </p>
    </main>
  );
}
