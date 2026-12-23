/* =========================================================
   /api/alta · Recibe el formulario de alta y se lo pasa a Google
   ---------------------------------------------------------
   Esto NO corre en el navegador: es una función que ejecuta Vercel.
   ¿Para qué sirve? El navegador no puede leer la respuesta de Google
   (por CORS), así que no sabía si el alta se había guardado. Un servidor
   sí puede: acá miramos el código de la respuesta y se lo contamos a alta.js.

   No guarda ni registra los datos de la persona: solo los reenvía.
   ========================================================= */

// La misma dirección que FORM_PUBLICO en js/config.js, pero terminada en /formResponse.
// Está escrita acá (y no llega desde el navegador) para que nadie use esta
// función para mandar datos a otro lado.
const FORM_ACTION = "https://docs.google.com/forms/d/e/1FAIpQLScAekNS8ABDVobP8eklaVd2Vm4YQK9P3HWnzALeqefobJh5tw/formResponse";

const LARGO_MAXIMO = 1000;    // letras por respuesta
const RESPUESTAS_MAXIMAS = 40;

module.exports = async function (req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ ok: false });

  // Solo aceptamos envíos hechos desde nuestra propia página
  const origen = req.headers.origin;
  if (!origen || !URL.canParse(origen) || new URL(origen).host !== req.headers.host) {
    return res.status(403).json({ ok: false });
  }

  // Vercel ya convirtió el cuerpo en un objeto: { "entry.123": "texto" }.
  // Si una pregunta se repite (localidades), su valor es una lista.
  const datos = new URLSearchParams();
  Object.entries(req.body || {}).forEach(function ([codigo, valor]) {
    if (!/^entry\.\d+$/.test(codigo)) return;
    [].concat(valor).forEach(function (v) { datos.append(codigo, String(v).slice(0, LARGO_MAXIMO)); });
  });
  const cantidad = Array.from(datos).length;
  if (!cantidad || cantidad > RESPUESTAS_MAXIMAS) return res.status(400).json({ ok: false });

  try {
    const respuesta = await fetch(FORM_ACTION, {
      method: "POST", body: datos, signal: AbortSignal.timeout(8000),
    });
    // Google contesta 200 si guardó la respuesta y 400 si alguna opción no coincide
    if (!respuesta.ok) console.error("Google rechazó el alta. Código:", respuesta.status);
    return res.status(respuesta.ok ? 200 : 502).json({ ok: respuesta.ok });
  } catch (error) {
    console.error("No se pudo llegar a Google:", error.name);
    return res.status(502).json({ ok: false });
  }
};
