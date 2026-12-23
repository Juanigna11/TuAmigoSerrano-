/* =========================================================
   ALTA.JS · Formulario "Sumate gratis"
   ---------------------------------------------------------
   1. Arma el desplegable de oficios y los chips de localidades con las listas de config.js
   2. Muestra "Matrícula" solo si el oficio principal la pide
   3. Valida todo en el navegador y marca cada error al lado del campo
   4. Envía las respuestas con fetch() a /api/alta, que se las pasa al Google Form
   5. Muestra "¡Listo!" o, si falla, otras formas de mandar los datos

   CÓMO FUNCIONA EL ENVÍO (la parte de "consumir una API")
   -------------------------------------------------------
   Un Google Form, por dentro, es una dirección que recibe datos:
   .../formResponse. Cuando alguien lo completa en Google, el navegador
   le manda un POST con pares "código = respuesta", por ejemplo
   entry.454062258 = "Juan Pérez". Nosotros hacemos lo mismo desde la
   landing, con nuestro propio diseño, en dos pasos:

     esta página  →  /api/alta (nuestra función en Vercel)  →  Google

   ¿Por qué no directo a Google? Porque Google no autoriza a otras
   páginas a LEER sus respuestas (no manda el permiso llamado CORS), y
   nunca sabríamos si guardó los datos. Esa regla es solo de los
   navegadores: un servidor sí puede leerla. Ver api/alta.js.

   - URLSearchParams: una lista de pares nombre/valor, como los campos de
     un formulario. Con append() se puede repetir el mismo nombre: así se
     mandan las casillas múltiples (una vez por cada localidad).
     "Otros" es texto libre: va como una sola respuesta.

   - fetch(url, { method: "POST", body: datos }): manda los datos.

   - respuesta.ok: es true si el código está entre 200 y 299. Ojo: fetch
     solo "tira error" (catch) si no pudo salir el pedido, por ejemplo sin
     conexión. Si el servidor contesta "400, está mal", no tira nada: por
     eso hay que mirar respuesta.ok.

   - Si algo falla ofrecemos WhatsApp y el Google Form común, sin borrar
     lo que la persona escribió.
   ========================================================= */

const formAlta = document.getElementById("form-alta");

if (formAlta) {
  const campos = formAlta.elements;                 // acceso a cada campo por su "name"
  const selectOficio = document.getElementById("campo-oficio");
  const contLocalidades = formAlta.querySelector('[data-chips="localidades"]');
  const bloqueMatricula = document.getElementById("bloque-matricula");
  const botonEnviar = formAlta.querySelector(".formulario__enviar");
  const avisoFallo = document.getElementById("alta-fallo");
  const cartelListo = document.getElementById("alta-listo");

  // El link al Google Form común sale de config.js
  formAlta.querySelectorAll("[data-form-publico]").forEach(function (enlace) {
    enlace.href = FORM_PUBLICO;
  });


  /* ---------- 1. Armar opciones desde config.js ---------- */

  /**
   * Crea un chip: una casilla (checkbox) real, escondida a la vista
   * pero no para el teclado ni el lector de pantalla, y un <span>
   * con el aspecto de etiqueta. Al tocar el <label> se marca la casilla.
   */
  function crearChip(nombre, valor) {
    const label = document.createElement("label");
    label.className = "chip-opcion";
    const casilla = document.createElement("input");
    casilla.type = "checkbox";
    casilla.name = nombre;
    casilla.value = valor;                          // textContent/value: nunca interpreta HTML
    const texto = document.createElement("span");
    texto.textContent = valor;
    label.append(casilla, texto);
    return label;
  }

  FORM_RUBROS.forEach(function (grupo) {
    // Desplegable: un <optgroup> por categoría
    const optgroup = document.createElement("optgroup");
    optgroup.label = grupo.categoria;
    grupo.oficios.forEach(function (oficio) {
      optgroup.append(new Option(oficio, oficio));
    });
    selectOficio.append(optgroup);
  });

  FORM_TRAMOS.forEach(function (grupo) {
    const bloque = document.createElement("div");
    bloque.className = "chips-grupo " + grupo.clase;   // la clase trae el color del tramo
    const cabeza = document.createElement("div");
    cabeza.className = "chips-grupo__cabeza";
    const titulo = document.createElement("p");
    titulo.className = "chips-grupo__titulo tramo__nombre";
    titulo.textContent = "Tramo " + grupo.tramo;

    // Botón "Todo el tramo": marca todas las localidades del grupo
    // (si ya estaban todas marcadas, las desmarca)
    const botonTodo = document.createElement("button");
    botonTodo.type = "button";
    botonTodo.className = "chips-grupo__todo";
    botonTodo.textContent = "Todo el tramo";
    botonTodo.setAttribute("aria-pressed", "false");
    botonTodo.setAttribute("aria-label", "Todo el tramo " + grupo.tramo);
    cabeza.append(titulo, botonTodo);

    const lista = document.createElement("div");
    lista.className = "chips";
    grupo.localidades.forEach(function (localidad) {
      lista.append(crearChip("localidades", localidad));
    });

    function actualizarBotonTodo() {
      const casillas = lista.querySelectorAll("input");
      const todas = Array.from(casillas).every(function (c) { return c.checked; });
      botonTodo.setAttribute("aria-pressed", todas ? "true" : "false");
    }
    botonTodo.addEventListener("click", function () {
      const marcar = botonTodo.getAttribute("aria-pressed") !== "true";
      lista.querySelectorAll("input").forEach(function (c) { c.checked = marcar; });
      actualizarBotonTodo();
      // Avisamos que cambiaron, para que se borre el error si había
      lista.dispatchEvent(new Event("change", { bubbles: true }));
    });
    lista.addEventListener("change", actualizarBotonTodo);

    bloque.append(cabeza, lista);
    contLocalidades.append(bloque);
  });


  /* ---------- 2. Matrícula y oficio principal ---------- */

  // Devuelve los valores marcados de un grupo de casillas
  function elegidos(nombre) {
    return Array.from(formAlta.querySelectorAll('input[name="' + nombre + '"]:checked'))
      .map(function (casilla) { return casilla.value; });
  }

  // Solo miramos el oficio principal: "Otros" es texto libre y no se
  // puede saber con seguridad qué escribió la persona.
  function pideMatricula() {
    return FORM_OFICIOS_CON_MATRICULA.includes(selectOficio.value);
  }

  selectOficio.addEventListener("change", function () {
    bloqueMatricula.hidden = !pideMatricula();
  });


  /* ---------- 3. Validación ---------- */

  /**
   * Deja solo los números, saca +54, 9, 0 y 15, y devuelve el número
   * si quedan 10 dígitos; si no, devuelve null.
   * "0 3543 12-3456"      → "3543123456"
   * "+54 9 3543 12-3456"  → "3543123456"
   * "0351 15 123-4567"    → "3511234567"
   */
  function limpiarTelefono(texto) {
    let numeros = texto.replace(/\D/g, "");          // \D = todo lo que NO es un dígito
    numeros = numeros.replace(/^0+/, "");
    if (numeros.length > 10) numeros = numeros.replace(/^54/, "");              // código de Argentina
    if (numeros.length > 10) numeros = numeros.replace(/^9/, "").replace(/^0/, ""); // el 9 de celular
    // El 15 va después de la característica, que tiene 2, 3 o 4 números. $1 = la característica
    if (numeros.length === 12) numeros = numeros.replace(/^(11|\d{3}|\d{4})15/, "$1");
    return numeros.length === 10 ? numeros : null;
  }

  // Muestra (o borra, si mensaje es "") el error de un campo
  function marcarError(idError, campo, mensaje) {
    const parrafo = document.getElementById(idError);
    parrafo.textContent = mensaje;
    parrafo.hidden = !mensaje;
    // aria-invalid: el lector de pantalla anuncia "inválido" en ese campo
    if (campo) campo.setAttribute("aria-invalid", mensaje ? "true" : "false");
  }

  const TEL_ERROR = "Poné un teléfono con característica: 10 números.";

  /*
    Cada regla revisa un campo y devuelve el mensaje de error, o "" si está bien.
    Están en el orden en que aparecen en la pantalla: así el primer error
    que encontramos es el primero que ve la persona.
  */
  const reglas = [
    { error: "error-nombre", campo: campos.nombre, revisar: function () {
      return campos.nombre.value.trim().length >= 3 ? "" : "Poné tu nombre y apellido.";
    } },
    { error: "error-whatsapp", campo: campos.whatsapp, revisar: function () {
      return limpiarTelefono(campos.whatsapp.value) ? "" : "Poné tu WhatsApp con característica: 10 números.";
    } },
    { error: "error-oficio", campo: selectOficio, revisar: function () {
      return selectOficio.value ? "" : "Elegí tu oficio principal.";
    } },
    { error: "error-experiencia", campo: campos.experiencia, revisar: function () {
      const texto = campos.experiencia.value.trim();
      const anios = Number(texto);
      const valido = texto !== "" && Number.isInteger(anios) && anios >= 0 && anios <= 60;
      return valido ? "" : "Poné cuántos años de experiencia tenés, de 0 a 60.";
    } },
    { error: "error-localidades", campo: null, foco: function () {
      return contLocalidades.querySelector("input");
    }, revisar: function () {
      return elegidos("localidades").length ? "" : "Elegí al menos una localidad.";
    } },
    { error: "error-disponibilidad", campo: campos.disponibilidad, revisar: function () {
      return campos.disponibilidad.value.trim() ? "" : "Contanos qué días y horarios podés trabajar.";
    } },
    { error: "error-matricula", campo: campos.matricula, revisar: function () {
      if (!pideMatricula()) return "";
      return campos.matricula.value.trim() ? "" : "Tu oficio pide matrícula: poné el número.";
    } },
    { error: "error-ref1-nombre", campo: campos.ref1Nombre, revisar: function () {
      return campos.ref1Nombre.value.trim() ? "" : "Poné el nombre de un cliente que te recomiende.";
    } },
    { error: "error-ref1-telefono", campo: campos.ref1Telefono, revisar: function () {
      return limpiarTelefono(campos.ref1Telefono.value) ? "" : TEL_ERROR;
    } },
    // La referencia 2 es opcional, pero si empezás a completarla, va entera
    { error: "error-ref2-nombre", campo: campos.ref2Nombre, revisar: function () {
      const conTelefono = campos.ref2Telefono.value.trim() !== "";
      return conTelefono && !campos.ref2Nombre.value.trim() ? "Poné el nombre de esta referencia." : "";
    } },
    { error: "error-ref2-telefono", campo: campos.ref2Telefono, revisar: function () {
      const texto = campos.ref2Telefono.value.trim();
      const conNombre = campos.ref2Nombre.value.trim() !== "";
      if (!texto && !conNombre) return "";
      return limpiarTelefono(texto) ? "" : TEL_ERROR;
    } },
    { error: "error-reglas", campo: campos.reglas, revisar: function () {
      return campos.reglas.checked ? "" : "Para sumarte tenés que aceptar las reglas.";
    } },
  ];

  /**
   * Revisa todas las reglas, muestra los errores y devuelve
   * el elemento donde poner el foco (el primero con error) o null.
   */
  function validar() {
    let primero = null;
    reglas.forEach(function (regla) {
      const mensaje = regla.revisar();
      marcarError(regla.error, regla.campo, mensaje);
      if (mensaje && !primero) primero = regla.foco ? regla.foco() : regla.campo;
    });
    return primero;
  }

  // Después del primer intento, cada cambio vuelve a revisar: así el error
  // se borra apenas la persona lo corrige (y no antes de que intente enviar).
  let yaIntento = false;
  formAlta.addEventListener("input", function () { if (yaIntento) validar(); });
  formAlta.addEventListener("change", function () { if (yaIntento) validar(); });


  /* ---------- 4. Envío ---------- */

  // "Nombre – 3543123456" (o "" si la referencia está vacía)
  function unirReferencia(nombre, telefono) {
    if (!nombre.value.trim()) return "";
    return nombre.value.trim() + " – " + limpiarTelefono(telefono.value);
  }

  function armarDatos() {
    const datos = new URLSearchParams();
    datos.append(FORM_CAMPOS.nombre, campos.nombre.value.trim());
    datos.append(FORM_CAMPOS.whatsapp, limpiarTelefono(campos.whatsapp.value));
    datos.append(FORM_CAMPOS.oficio, selectOficio.value);
    // "Otros" es opcional: si está vacío no lo mandamos
    const otros = campos.otros.value.trim();
    if (otros) datos.append(FORM_CAMPOS.otrosOficios, otros);
    // Casillas múltiples: el MISMO código una vez por cada opción elegida
    elegidos("localidades").forEach(function (localidad) {
      datos.append(FORM_CAMPOS.localidades, localidad);
    });
    datos.append(FORM_CAMPOS.experiencia, String(Number(campos.experiencia.value)));
    datos.append(FORM_CAMPOS.disponibilidad, campos.disponibilidad.value.trim());
    if (pideMatricula()) {
      datos.append(FORM_CAMPOS.matricula, campos.matricula.value.trim());
    }
    datos.append(FORM_CAMPOS.referencia1, unirReferencia(campos.ref1Nombre, campos.ref1Telefono));
    const referencia2 = unirReferencia(campos.ref2Nombre, campos.ref2Telefono);
    if (referencia2) datos.append(FORM_CAMPOS.referencia2, referencia2);
    datos.append(FORM_CAMPOS.reglas, FORM_ACEPTO_REGLAS);
    return datos;
  }

  // Reemplaza el formulario por el mensaje de "¡Listo!"
  function mostrarListo() {
    const primerNombre = campos.nombre.value.trim().split(/\s+/)[0];
    cartelListo.querySelector("p").textContent =
      "¡Listo, " + primerNombre + "! Te vamos a escribir por WhatsApp para coordinar una charla corta.";
    formAlta.hidden = true;
    cartelListo.hidden = false;
    cartelListo.focus();
  }

  formAlta.addEventListener("submit", async function (evento) {
    // Sin esto, el navegador recargaría la página al enviar
    evento.preventDefault();
    yaIntento = true;
    avisoFallo.hidden = true;

    const primerError = validar();
    if (primerError) {
      primerError.focus();
      return;
    }

    // Campo trampa lleno = robot. No mandamos nada, pero mostramos
    // "¡Listo!" igual para que el robot no se dé cuenta.
    if (campos.sitio.value) {
      mostrarListo();
      return;
    }

    botonEnviar.disabled = true;
    botonEnviar.textContent = "Enviando…";

    try {
      // await: espera la respuesta antes de seguir con la línea de abajo
      const respuesta = await fetch(FORM_ENVIO, { method: "POST", body: armarDatos() });
      if (!respuesta.ok) throw new Error("El servidor contestó " + respuesta.status);
      mostrarListo();
    } catch (error) {
      // Sin conexión, o Google rechazó los datos. Lo escrito queda como estaba.
      console.error("No se pudo enviar el formulario de alta:", error);
      avisoFallo.hidden = false;
      botonEnviar.disabled = false;
      botonEnviar.textContent = "Quiero sumarme";
    }
  });
}
