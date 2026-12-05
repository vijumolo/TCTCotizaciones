/* =========================================================
   Cotizaciones TCT · logica de la app
   ========================================================= */
(function () {
  "use strict";

  /* ------------------------- Motor de datos ------------------------- *
   * La app usa window.TCT_API (definido por assets/tct-tienda.js), que
   * habla directo con Cloud Firestore desde el navegador. No hay servidor.
   * ------------------------------------------------------------------ */
  function tienda() {
    var t = window.TCT_API;
    if (!t) {
      throw new Error("La base de datos no está disponible todavía. " +
        "Revisa tu conexión a internet e intenta de nuevo.");
    }
    return t;
  }

  var estado = {
    propuestas: [],
    plantillas: { estados: [], deportes: [], chips: [], alojamientos: [] },
    filtros: {},
    dir: "asc",
    editandoId: null,
    detectados: null,
    documentoHtml: "",
  };

  var $ = function (sel, raiz) { return (raiz || document).querySelector(sel); };
  var $$ = function (sel, raiz) { return Array.prototype.slice.call((raiz || document).querySelectorAll(sel)); };

  /* --------------------------- Utilidades --------------------------- */

  function money(n) {
    var v = Number(n) || 0;
    return "$ " + v.toLocaleString("es-CO", { maximumFractionDigits: 0 });
  }

  function fecha(iso) {
    if (!iso) return "—";
    var p = iso.split("-");
    if (p.length !== 3) return iso;
    var m = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    return Number(p[2]) + " " + m[Number(p[1]) - 1] + " " + p[0];
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function claseEstado(e) {
    return "estado estado-" + String(e || "")
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z]+/g, "-");
  }

  function toast(msg, esError) {
    var t = $("#toast");
    t.textContent = msg;
    t.classList.toggle("is-error", !!esError);
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove("show"); }, 3400);
  }

  /* El acceso a datos pasa por window.TCT_API (Firestore desde el navegador).
     Cada pantalla llama directo a la funcion que necesita; ver mas abajo. */

  /* --------------------------- Plantillas --------------------------- */

  function llenarSelect(sel, valores, placeholder) {
    var html = '<option value="">' + esc(placeholder) + "</option>";
    (valores || []).forEach(function (v) {
      html += '<option value="' + esc(v) + '">' + esc(v) + "</option>";
    });
    sel.innerHTML = html;
  }

  /** Deja el select en un valor; si ese valor no existe entre las opciones
   *  (por ejemplo un deporte guardado con un nombre viejo), lo agrega para no
   *  perder el dato al editar. */
  function fijarSelect(sel, valor) {
    var v = valor == null ? "" : String(valor);
    sel.value = v;
    if (v && sel.value !== v) {
      var opt = document.createElement("option");
      opt.value = v; opt.textContent = v;
      sel.appendChild(opt);
      sel.value = v;
    }
  }

  function cargarPlantillas() {
    return tienda().plantillas().then(function (p) {
      estado.plantillas = p;
      llenarSelect($("#f-estado"), p.estados, "Todos");
      llenarSelect($("#f-deporte"), p.deportes, "Todos");
      llenarSelect($("#f-chip"), p.chips, "Todos");
      llenarSelect($("#f-alojamiento"), p.alojamientos, "Todos");
      llenarSelect($("#p-estado"), p.estados, "A considerar");
      llenarSelect($("#p-deporte"), p.deportes, "—");
      llenarSelect($("#p-chip"), p.chips, "—");
      llenarSelect($("#p-alojamiento"), p.alojamientos, "Por definir");
      $("#p-estado").value = "A considerar";
      $("#p-alojamiento").value = "Por definir";
    });
  }

  /* ---------------------------- Filtros ----------------------------- */

  function leerFiltros() {
    estado.filtros = {
      q: $("#f-q").value.trim(),
      estado: $("#f-estado").value,
      deporte: $("#f-deporte").value,
      chip: $("#f-chip").value,
      alojamiento: $("#f-alojamiento").value,
      desde: $("#f-desde").value,
      hasta: $("#f-hasta").value,
    };
  }

  /* ----------------------------- Orden ------------------------------ */

  /** Orden cronologico por fecha de evento, de la mas antigua a la mas reciente. */
  function leerOrden() {
    var sel = $("#f-orden");
    var campo = sel && sel.value ? sel.value : "fecha_inicio";
    var dir = estado.dir === "desc" ? "desc" : "asc";
    var p = new URLSearchParams();
    p.set("orden", campo);
    p.set("dir", dir);
    return { campo: campo, dir: dir, params: p };
  }

  function pintarOrden() {
    var dir = estado.dir === "desc" ? "desc" : "asc";
    var btn = $("#btn-dir");
    btn.classList.toggle("is-desc", dir === "desc");
    $("#dir-texto").textContent = dir === "desc" ? "Descendente" : "Ascendente";
    btn.setAttribute("aria-label", dir === "desc" ? "Orden descendente" : "Orden ascendente");

    // Marcar la columna activa en la cabecera de la tabla.
    var campo = $("#f-orden") ? $("#f-orden").value : "fecha_inicio";
    $$(".table-head button[data-orden]").forEach(function (b) {
      var on = b.getAttribute("data-orden") === campo;
      b.classList.toggle("is-on", on);
      b.classList.toggle("is-desc", on && dir === "desc");
    });
  }

  function queryFiltros() {
    var p = new URLSearchParams();
    Object.keys(estado.filtros).forEach(function (k) {
      if (estado.filtros[k]) p.set(k, estado.filtros[k]);
    });
    var orden = leerOrden();
    p.set("orden", orden.campo);
    p.set("dir", orden.dir);
    return p.toString();
  }

  function pintarChipsActivos() {
    var cont = $("#chips-activos");
    cont.innerHTML = "";
    var etiquetas = {
      q: "Búsqueda", estado: "Estado", deporte: "Deporte",
      chip: "Chip", alojamiento: "Alojamiento", desde: "Desde", hasta: "Hasta",
    };
    Object.keys(estado.filtros).forEach(function (k) {
      if (!estado.filtros[k]) return;
      var li = document.createElement("span");
      li.className = "chip";
      li.innerHTML = esc(etiquetas[k] + ": " + estado.filtros[k]) +
        ' <button type="button" aria-label="Quitar filtro"><svg class="ic"><use href="#i-close"/></svg></button>';
      $("button", li).addEventListener("click", function () {
        var mapa = { q: "#f-q", estado: "#f-estado", deporte: "#f-deporte", chip: "#f-chip", alojamiento: "#f-alojamiento", desde: "#f-desde", hasta: "#f-hasta" };
        $(mapa[k]).value = "";
        $("#f-q-clear").hidden = true;
        leerFiltros();
        cargar();
      });
      cont.appendChild(li);
    });
  }

  /* --------------------------- Listado ------------------------------ */

  function pintarLista() {
    var cont = $("#lista-propuestas");
    cont.innerHTML = "";

    if (!estado.propuestas.length) {
      $("#vacio").hidden = false;
      $("#resumen-count").textContent = "0";
      $("#total-vista").textContent = "0";
      $("#total-valor").textContent = money(0);
      $("#total-anticipo").textContent = money(0);
      return;
    }
    $("#vacio").hidden = true;

    var totalCosto = 0, totalAnticipo = 0;
    estado.propuestas.forEach(function (p) {
      totalCosto += Number(p.costo) || 0;
      totalAnticipo += Number(p.anticipo) || 0;

      var fila = document.createElement("article");
      fila.className = "result";
      fila.tabIndex = 0;
      fila.setAttribute("role", "button");
      fila.setAttribute("aria-label", "Ver propuesta " + p.ref);
      // Vista simple: Ref, Contacto, Evento y Estado. El resto (fechas, valor,
      // telefono y el documento completo) se ve al abrir la propuesta.
      // El estado lleva su color; "A considerar" (el inicial) parpadea para
      // llamar la atencion de que hay que revisarlo.
      var est = p.estado || "A considerar";
      var clase = claseEstado(est) + (est === "A considerar" ? " estado-parpadea" : "");
      fila.innerHTML =
        '<div class="r-ref">' + esc(p.ref) + "</div>" +
        '<div class="r-contacto">' +
          '<span class="r-nombre">' + esc(p.contacto) + "</span>" +
          (p.telefono ? '<span class="r-meta"><svg class="ic" style="width:11px;height:11px"><use href="#i-phone"/></svg>' + esc(p.telefono) + "</span>" : "") +
        "</div>" +
        '<div class="r-evento">' +
          '<span class="r-nombre">' + esc(p.evento) + "</span>" +
          (p.ciudad ? '<span class="r-meta">' + esc(p.ciudad) + "</span>" : "") +
        "</div>" +
        '<div class="r-estado"><span class="' + clase + '">' + esc(est) + "</span></div>" +
        '<div class="r-acciones">' +
          '<button class="mini-btn" data-accion="editar" title="Editar"><svg class="ic"><use href="#i-edit"/></svg></button>' +
          '<button class="mini-btn is-danger" data-accion="eliminar" title="Eliminar"><svg class="ic"><use href="#i-trash"/></svg></button>' +
        "</div>";

      fila.addEventListener("click", function (ev) {
        if (ev.target.closest("[data-accion]")) return;
        abrirDetalle(p.id);
      });
      fila.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); abrirDetalle(p.id); }
      });
      $("[data-accion=editar]", fila).addEventListener("click", function () { abrirEditor(p.id); });
      $("[data-accion=eliminar]", fila).addEventListener("click", function () { eliminar(p.id); });
      cont.appendChild(fila);
    });

    $("#resumen-count").textContent = estado.propuestas.length;
    $("#total-vista").textContent = estado.propuestas.length;
    $("#total-valor").textContent = money(totalCosto);
    $("#total-anticipo").textContent = money(totalAnticipo);
  }

  /* --------------------------- Resumen ------------------------------ */

  function pintarResumen() {
    return tienda().resumen().then(function (r) {
      $("#stat-total").textContent = r.total;
      var abiertas = 0;
      (r.por_estado || []).forEach(function (e) {
        // "Enviado" ya salio del equipo; lo demas sigue en tramite.
        if (e.estado !== "Enviado") abiertas += e.n;
      });
      $("#stat-abiertas").textContent = abiertas;
      $("#stat-valor").textContent = money(r.costo_total);
      $("#stat-anticipo").textContent = money(r.anticipo_total);
      $("#stat-proximos30").textContent = r.eventos_proximos_30d;
      $("#stat-sintelefono").textContent = r.sin_telefono;

      // Que base de datos se esta usando, para que quede a la vista.
      tienda().baseDatos().then(function (b) {
        var texto;
        if (b.backend === "firestore") {
          texto = "Base de datos: " + b.motor + " · plan gratuito · proyecto " + b.proyecto +
            " · " + b.propuestas + " propuestas.";
        } else {
          texto = "Base de datos: " + b.motor + " · " +
            (b.propuestas || 0) + " propuestas. Revisa tu conexión a internet.";
        }
        $("#pie-base-datos").textContent = texto;
      }).catch(function () { /* el pie no es crítico */ });

      var ul = $("#lista-proximos");
      ul.innerHTML = "";
      var evs = r.proximos_eventos || [];
      if (!evs.length) {
        ul.innerHTML = '<li class="side-empty">Sin fechas registradas.</li>';
        return;
      }
      evs.forEach(function (e) {
        var li = document.createElement("li");
        li.innerHTML =
          '<span class="ev-nombre">' + esc(e.evento) + "</span>" +
          '<span class="ev-meta">' + esc(fecha(e.fecha_inicio)) +
            (e.ciudad ? '<span class="dot-sep"></span>' + esc(e.ciudad) : "") + "</span>" +
          '<span class="ev-valor">' + money(e.costo) + "</span>";
        ul.appendChild(li);
      });
    });
  }

  /* ---------------------------- Carga ------------------------------- */

  function cargar() {
    var params = new URLSearchParams(queryFiltros());
    return tienda().propuestas(params).then(function (filas) {
      estado.propuestas = filas || [];
      pintarLista();
      pintarChipsActivos();
      return pintarResumen();
    }).catch(function (e) {
      toast(e.message, true);
    });
  }

  /* --------------------------- Editor ------------------------------- */

  function abrirEditor(id) {
    var form = $("#form-propuesta");
    form.reset();
    estado.editandoId = id || null;
    $("#detect-box").hidden = true;
    estado.detectados = null;
    estado.documentoHtml = "";
    mostrarEditor();

    if (id) {
      var p = estado.propuestas.filter(function (x) { return x.id === id; })[0];
      if (p) {
        // Al editar una propuesta que ya tenia su documento guardado, se
        // conserva para no perder la vista completa al guardar cambios.
        estado.documentoHtml = p.documento_html || "";
        $("#editor-kicker").textContent = p.ref;
        $("#editor-titulo").textContent = "Editar propuesta";
        $("#p-ref").value = p.ref;
        $("#p-contacto").value = p.contacto || "";
        $("#p-telefono").value = p.telefono || "";
        $("#p-evento").value = p.evento || "";
        $("#p-ciudad").value = p.ciudad || "";
        fijarSelect($("#p-deporte"), p.deporte);
        fijarSelect($("#p-chip"), p.chip);
        $("#p-inicio").value = p.fecha_inicio || "";
        $("#p-fin").value = p.fecha_fin || "";
        $("#p-costo").value = p.costo || "";
        $("#p-anticipo").value = p.anticipo || "";
        $("#p-alojamiento").value = p.alojamiento || "Por definir";
        $("#p-estado").value = p.estado || "A considerar";
        $("#p-notas").value = p.notas || "";
      }
    } else {
      $("#editor-kicker").textContent = "Nueva propuesta";
      $("#editor-titulo").textContent = "Datos de la cotización";
      $("#p-estado").value = "A considerar";
      $("#p-alojamiento").value = "Por definir";
    }

    mostrarEditor();
  }

  /** Abre el formulario de edicion ya montado. */
  function mostrarEditor() {
    $("#editor").hidden = false;
    document.body.classList.add("locked");
    setTimeout(function () { $("#p-contacto").focus(); }, 60);
  }

  function cerrarOverlay(id) {
    $(id).hidden = true;
    if ($$(".overlay:not([hidden])").length === 0) document.body.classList.remove("locked");
  }

  function guardar(e) {
    e.preventDefault();
    var cuerpo = {
      ref: $("#p-ref").value.trim(),
      contacto: $("#p-contacto").value.trim(),
      telefono: $("#p-telefono").value.trim(),
      evento: $("#p-evento").value.trim(),
      ciudad: $("#p-ciudad").value.trim(),
      deporte: $("#p-deporte").value,
      chip: $("#p-chip").value,
      fecha_inicio: $("#p-inicio").value,
      fecha_fin: $("#p-fin").value,
      costo: Number($("#p-costo").value) || 0,
      anticipo: Number($("#p-anticipo").value) || 0,
      alojamiento: $("#p-alojamiento").value,
      estado: $("#p-estado").value,
      notas: $("#p-notas").value.trim(),
    };
    if (!cuerpo.contacto || !cuerpo.evento) {
      toast("El contacto y el evento son obligatorios.");
      return;
    }
    // Si la propuesta se cargo desde un archivo, se guarda tambien el
    // documento completo (texto, tablas e imagenes) para poder verlo luego.
    if (estado.documentoHtml) cuerpo.documento_html = estado.documentoHtml;

    var t = tienda();
    var accion = estado.editandoId
      ? t.actualizar(estado.editandoId, cuerpo)
      : t.crear(cuerpo);
    Promise.resolve(accion).then(function () {
      cerrarOverlay("#editor");
      toast(estado.editandoId ? "Propuesta actualizada." : "Propuesta guardada.");
      return cargar();
    }).catch(function (err) { toast(err.message, true); });
  }

  function eliminar(id) {
    var p = estado.propuestas.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    if (!confirm('Eliminar la propuesta "' + p.ref + '"? Esta accion no se puede deshacer.')) return;
    tienda().eliminar(id).then(function () {
      toast("Propuesta eliminada.");
      return cargar();
    }).catch(function (e) { toast(e.message, true); });
  }

  /* --------------------------- Detalle ------------------------------ */

  function abrirDetalle(id) {
    tienda().obtener(id).then(function (p) {
      if (!p) { toast("No se encontró la propuesta.", true); return; }
      $("#detalle-ref").textContent = p.ref;
      $("#detalle-titulo").textContent = p.evento;
      var estDet = p.estado || "A considerar";
      $("#detalle-tags").innerHTML =
        '<span class="' + claseEstado(estDet) + '">' + esc(estDet) + "</span>" +
        (p.deporte ? '<span class="estado estado-neutro">' + esc(p.deporte) + "</span>" : "") +
        (p.chip ? '<span class="estado estado-neutro">' + esc(p.chip) + "</span>" : "") +
        '<span class="estado estado-neutro">' + esc(p.alojamiento === "Si" ? "Alojamiento incluido" : "Alojamiento: " + p.alojamiento) + "</span>";

      var celdas = [
        ["Contacto", p.contacto, false],
        ["Número de contacto", p.telefono || "—", false],
        ["Ciudad del evento", p.ciudad || "—", false],
        ["Tipo de deporte", p.deporte || "—", false],
        ["Tipo de chip", p.chip || "—", false],
        ["Fechas del evento", fecha(p.fecha_inicio) + " — " + fecha(p.fecha_fin), false],
        ["Costo total", money(p.costo), true],
        ["Valor del anticipo", money(p.anticipo), true],
      ];
      $("#detalle-grid").innerHTML = celdas.map(function (c) {
        return '<div class="detalle-cell' + (c[2] ? " is-money" : "") + '"><span>' + esc(c[0]) + "</span><b>" + esc(c[1]) + "</b></div>";
      }).join("");

      if (p.notas) {
        $("#detalle-notas-wrap").hidden = false;
        $("#detalle-notas").textContent = p.notas;
      } else {
        $("#detalle-notas-wrap").hidden = true;
      }

      var docs = p.archivo_nombre
        ? [{ nombre: p.archivo_nombre }]
        : [];
      if (docs.length) {
        $("#detalle-docs-wrap").hidden = false;
        $("#detalle-docs").innerHTML = docs.map(function (d) {
          return '<li><svg class="ic"><use href="#i-file"/></svg>' + esc(d.nombre) + "</li>";
        }).join("");
      } else {
        $("#detalle-docs-wrap").hidden = true;
      }

      // Propuesta completa: el documento tal como se leyo (texto e imagenes).
      // Las tablas se muestran aparte, arriba, para que se vean enseguida.
      var docWrap = $("#detalle-doc-wrap");
      var tabWrap = $("#detalle-tabla-wrap");
      var cont = $("#detalle-doc");
      var contTab = $("#detalle-tabla");
      if (docWrap && cont) {
        if (p.documento_html) {
          var doc = new DOMParser().parseFromString(String(p.documento_html), "text/html");
          doc.querySelectorAll("script,style,iframe,object").forEach(function (n) { n.remove(); });
          var tablas = Array.prototype.slice.call(doc.body.querySelectorAll("table"));
          if (tablas.length && tabWrap && contTab) {
            contTab.innerHTML = "";
            tablas.forEach(function (tb) { contTab.appendChild(tb); });
            tabWrap.hidden = false;
          } else if (tabWrap) {
            tabWrap.hidden = true;
            contTab.innerHTML = "";
          }
          cont.innerHTML = doc.body.innerHTML;
          docWrap.hidden = false;
          cont.querySelectorAll("img").forEach(function (im) {
            im.setAttribute("loading", "lazy");
            im.style.maxWidth = "100%";
            im.style.height = "auto";
          });
          cont.querySelectorAll("a").forEach(function (a) {
            a.setAttribute("target", "_blank");
            a.setAttribute("rel", "noopener noreferrer");
          });
        } else {
          docWrap.hidden = true;
          cont.innerHTML = "";
          if (tabWrap) { tabWrap.hidden = true; contTab.innerHTML = ""; }
        }
      }

      $("#detalle").hidden = false;
      document.body.classList.add("locked");
      $("#btn-editar").onclick = function () { cerrarOverlay("#detalle"); abrirEditor(p.id); };
      $("#btn-eliminar").onclick = function () { cerrarOverlay("#detalle"); eliminar(p.id); };
    }).catch(function (e) { toast(e.message, true); });
  }

  /* --------------------------- Importar ----------------------------- */

  var ARCHIVO_CARGANDO = false;

  function importarArchivo(archivo) {
    if (!archivo || ARCHIVO_CARGANDO) return;
    ARCHIVO_CARGANDO = true;
    var nota = $("#import-note");
    nota.hidden = false;
    $("#import-note-texto").textContent = "Leyendo " + archivo.name + "...";
    nota.classList.remove("is-error");

    tienda().importar(archivo, { guardar: false })
      .then(function (res) {
        var d = res.detectado || {};
        estado.documentoHtml = res.documento_html || "";
        var nombres = {
          contacto: "Contacto", evento: "Evento", ciudad: "Ciudad",
          telefono: "Teléfono", deporte: "Deporte", chip: "Chip",
          fecha_inicio: "Fecha inicio", fecha_fin: "Fecha fin",
          costo: "Costo", alojamiento: "Alojamiento", anticipo: "Anticipo",
        };
        var lista = [];
        Object.keys(nombres).forEach(function (k) {
          if (d[k] !== undefined && d[k] !== null && d[k] !== "") {
            var val = (k === "costo" || k === "anticipo") ? money(d[k]) : d[k];
            lista.push("<li><b>" + nombres[k] + "</b><span>" + esc(val) + "</span></li>");
          }
        });
        if (d.tabla_precios && d.tabla_precios.length) {
          lista.push("<li><b>Tabla de precios</b><span>" +
            d.tabla_precios.map(function (t) {
              var etq = t.columna ? t.participantes + " · " + t.columna : t.participantes;
              return esc(etq) + ": " + money(t.costo);
            }).join(" · ") +
            "</span></li>");
        }

        if (!lista.length) {
          $("#import-note-texto").textContent =
            "Se leyó el archivo pero no se detectaron datos. Revisa la propuesta y captura los campos a mano.";
          return;
        }

        $("#detect-lista").innerHTML = lista.join("");

        // Se abre el editor con lo detectado, para que el usuario lo revise.
        // El formulario se arma aqui (no con abrirEditor) porque ese camino
        // limpia los datos ya detectados.
        var form = $("#form-propuesta");
        form.reset();
        estado.editandoId = null;
        estado.detectados = d;
        $("#editor-kicker").textContent = "Nueva propuesta";
        $("#editor-titulo").textContent = "Datos de la cotización";
        $("#p-estado").value = "A considerar";
        $("#p-alojamiento").value = "Por definir";
        $("#detect-box").hidden = false;
        mostrarEditor();
        aplicarDetectados();

        $("#import-note-texto").textContent =
          "Datos detectados de " + archivo.name + ". Revisa y guarda la propuesta.";
        window.scrollTo({ top: $("#propuestas").offsetTop - 80, behavior: "smooth" });
      })
      .catch(function (e) {
        nota.classList.add("is-error");
        $("#import-note-texto").textContent = e.message;
      })
      .finally(function () { ARCHIVO_CARGANDO = false; });
  }

  function aplicarDetectados() {
    var d = estado.detectados;
    if (!d) return;
    var mapa = {
      contacto: "#p-contacto", telefono: "#p-telefono", evento: "#p-evento",
      ciudad: "#p-ciudad", deporte: "#p-deporte", chip: "#p-chip",
      fecha_inicio: "#p-inicio", fecha_fin: "#p-fin",
      alojamiento: "#p-alojamiento",
    };
    Object.keys(mapa).forEach(function (k) {
      if (d[k] !== undefined && d[k] !== null && d[k] !== "") {
        var el = $(mapa[k]);
        if (el.tagName === "SELECT") {
          // Se usa fijarSelect: si el valor detectado no esta en la lista, se
          // agrega una opcion para no dejar el campo en blanco (al guardar, la
          // tienda normaliza el nombre al de la lista actual).
          fijarSelect(el, d[k]);
        } else {
          el.value = d[k];
        }
      }
    });
    if (d.costo !== undefined && d.costo !== null) $("#p-costo").value = d.costo;
    if (d.anticipo !== undefined && d.anticipo !== null) $("#p-anticipo").value = d.anticipo;
  }

  /* ---------------------------- Eventos ----------------------------- */

  function conectar() {
    // Importar
    ["#btn-importar", "#btn-importar-top", "#btn-importar-vacio"].forEach(function (sel) {
      var b = $(sel);
      if (b) b.addEventListener("click", function () {
        window.scrollTo({ top: $("#importar").offsetTop - 80, behavior: "smooth" });
        setTimeout(function () { $("#input-archivo").click(); }, 240);
      });
    });
    $("#btn-elegir").addEventListener("click", function () { $("#input-archivo").click(); });
    $("#input-archivo").addEventListener("change", function (e) {
      if (e.target.files && e.target.files[0]) importarArchivo(e.target.files[0]);
      e.target.value = "";
    });

    // Drag & drop
    var dz = $("#dropzone");
    ["dragenter", "dragover"].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("is-over"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove("is-over"); });
    });
    dz.addEventListener("drop", function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) importarArchivo(f);
    });

    // Nueva a mano
    $("#btn-nueva").addEventListener("click", function () { abrirEditor(null); });

    // Filtros
    var t = null;
    $("#f-q").addEventListener("input", function () {
      $("#f-q-clear").hidden = !this.value;
      clearTimeout(t);
      t = setTimeout(function () { leerFiltros(); cargar(); }, 220);
    });
    $("#f-q-clear").addEventListener("click", function () {
      $("#f-q").value = "";
      this.hidden = true;
      leerFiltros();
      cargar();
    });
    ["#f-estado", "#f-deporte", "#f-chip", "#f-alojamiento", "#f-desde", "#f-hasta"].forEach(function (sel) {
      $(sel).addEventListener("change", function () { leerFiltros(); cargar(); });
    });
    $("#btn-reset").addEventListener("click", function () {
      ["#f-q", "#f-estado", "#f-deporte", "#f-chip", "#f-alojamiento", "#f-desde", "#f-hasta"].forEach(function (sel) {
        $(sel).value = "";
      });
      $("#f-q-clear").hidden = true;
      // Al limpiar filtros se vuelve al orden cronologico por fecha de evento.
      $("#f-orden").value = "fecha_inicio";
      estado.dir = "asc";
      pintarOrden();
      leerFiltros();
      cargar();
    });

    // Orden
    $("#f-orden").addEventListener("change", function () { pintarOrden(); cargar(); });
    $("#btn-dir").addEventListener("click", function () {
      estado.dir = estado.dir === "asc" ? "desc" : "asc";
      pintarOrden();
      cargar();
    });
    $$(".table-head button[data-orden]").forEach(function (b) {
      b.addEventListener("click", function () {
        var campo = b.getAttribute("data-orden");
        // Si se pulsa la columna ya activa, se invierte el sentido.
        if ($("#f-orden").value === campo) {
          estado.dir = estado.dir === "asc" ? "desc" : "asc";
        } else {
          $("#f-orden").value = campo;
          estado.dir = "asc";
        }
        pintarOrden();
        cargar();
      });
    });

    $("#btn-refrescar").addEventListener("click", function () { cargar(); });
    $("#btn-exportar").addEventListener("click", function () {
      var params = new URLSearchParams(queryFiltros());
      tienda().exportarCsv(params).then(function (csv) {
        var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "cotizaciones-tct.csv";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast("CSV exportado.");
      }).catch(function (e) { toast(e.message, true); });
    });

    // Formulario
    $("#form-propuesta").addEventListener("submit", guardar);
    $("#btn-aplicar-detectados").addEventListener("click", aplicarDetectados);

    // Cerrar overlays
    $$("[data-cerrar]").forEach(function (el) {
      el.addEventListener("click", function () {
        var ov = el.closest(".overlay");
        if (ov) cerrarOverlay("#" + ov.id);
      });
    });
    $("#editor-cerrar").addEventListener("click", function () { cerrarOverlay("#editor"); });
    $("#detalle-cerrar").addEventListener("click", function () { cerrarOverlay("#detalle"); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        var abierto = $$(".overlay:not([hidden])").pop();
        if (abierto) cerrarOverlay("#" + abierto.id);
      }
    });
  }

  /* ---------------------------- Arranque ---------------------------- */

  document.addEventListener("DOMContentLoaded", function () {
    conectar();
    // Orden inicial: cronologico por fecha del evento, de la mas antigua a la
    // mas reciente.
    $("#f-orden").value = "fecha_inicio";
    estado.dir = "asc";
    pintarOrden();
    cargarPlantillas()
      .then(function () { leerFiltros(); return cargar(); })
      .catch(function (e) { toast(e.message, true); });
  });
})();
