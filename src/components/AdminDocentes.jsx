import { useState, useEffect } from 'react';
import { supabase, DOMINIO_PERMITIDO } from '../lib/supabaseClient';
import { CURP_REGEX, esCorreoInstitucionalITD, validarEmailFormato } from '../lib/registroExterno';

const DEPARTAMENTOS = [
  'DEPARTAMENTO DE CIENCIAS BÁSICAS',
  'DEPARTAMENTO DE CIENCIAS ECONÓMICO ADMINISTRATIVAS',
  'DEPARTAMENTO DE INGENIERÍAS ELÉCTRICA - ELECTRÓNICA',
  'DEPARTAMENTO DE INGENIERÍA INDUSTRIAL',
  'DEPARTAMENTO DE METAL-MECÁNICA',
  'DEPARTAMENTO DE INGENIERÍAS QUÍMICA-BIOQUÍMICA',
  'DEPARTAMENTO DE SISTEMAS Y COMPUTACION',
  'DEPARTAMENTO DE CIENCIAS DE LA TIERRA',
  'DIVISION DE ESTUDIOS DE POSGRADO E INVESTIGACION',
  'DEPARTAMENTO DE DESARROLLO ACADÉMICO',
  'OTRO'
];

function nuevoDocenteVacio() {
  return {
    nombre_completo: '',
    curp: '',
    email: '',
    departamento: '',
    genero: '',
    telefono: '',
    nivel: '',
  };
}

function formatearNivelTabla(nivel) {
  if (!nivel) return 'N/A';
  if (nivel === 'P') return 'Posgrado (P)';
  if (nivel === 'L') return 'Licenciatura (L)';
  return nivel;
}

export default function AdminDocentes() {
  const [docentes, setDocentes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [avisoExito, setAvisoExito] = useState('');

  // Estado para alta de nuevo docente
  const [modalNuevoAbierto, setModalNuevoAbierto] = useState(false);
  const [nuevoDocente, setNuevoDocente] = useState(nuevoDocenteVacio());
  const [guardandoNuevo, setGuardandoNuevo] = useState(false);
  const [errorNuevo, setErrorNuevo] = useState('');

  // Estado para edición
  const [docenteEditando, setDocenteEditando] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [errorEdicion, setErrorEdicion] = useState('');

  useEffect(() => {
    cargarDocentes();
  }, []);

  async function cargarDocentes() {
    setCargando(true);
    const { data, error } = await supabase
      .from('docentes')
      .select('*')
      .order('nombre_completo', { ascending: true });

    if (!error && data) {
      setDocentes(data);
    }
    setCargando(false);
  }

  // Filtrar la lista según lo que se escriba en el buscador
  const docentesFiltrados = docentes.filter(d =>
    (d.nombre_completo || '').toLowerCase().includes(busqueda.toLowerCase()) ||
    (d.curp || '').toLowerCase().includes(busqueda.toLowerCase()) ||
    (d.email || '').toLowerCase().includes(busqueda.toLowerCase())
  );

  function abrirModalNuevo() {
    setNuevoDocente(nuevoDocenteVacio());
    setErrorNuevo('');
    setAvisoExito('');
    setModalNuevoAbierto(true);
  }

  async function crearDocente(e) {
    e.preventDefault();
    setErrorNuevo('');

    const nombreLimpio = (nuevoDocente.nombre_completo || '').trim().toUpperCase();
    const emailLimpio = (nuevoDocente.email || '').trim().toLowerCase();
    const curpLimpio = (nuevoDocente.curp || '').trim().toUpperCase();
    const telLimpio = (nuevoDocente.telefono || '').replace(/\D/g, '').slice(0, 10);

    if (nombreLimpio.length < 3) {
      setErrorNuevo('Ingresa el nombre completo del docente.');
      return;
    }
    if (!validarEmailFormato(emailLimpio) || !esCorreoInstitucionalITD(emailLimpio)) {
      setErrorNuevo(`Solo se permiten correos institucionales @${DOMINIO_PERMITIDO}.`);
      return;
    }
    if (curpLimpio && !CURP_REGEX.test(curpLimpio)) {
      setErrorNuevo('El CURP no tiene un formato válido (18 caracteres). Verifica o déjalo vacío.');
      return;
    }
    if (!nuevoDocente.departamento) {
      setErrorNuevo('Selecciona el departamento de adscripción.');
      return;
    }

    const emailExiste = docentes.some(
      (d) => (d.email || '').trim().toLowerCase() === emailLimpio
    );
    if (emailExiste) {
      setErrorNuevo(`Ya existe un docente registrado con el correo ${emailLimpio}.`);
      return;
    }
    if (curpLimpio) {
      const curpExiste = docentes.some(
        (d) => (d.curp || '').trim().toUpperCase() === curpLimpio
      );
      if (curpExiste) {
        setErrorNuevo(`Ya existe un docente registrado con el CURP ${curpLimpio}.`);
        return;
      }
    }

    setGuardandoNuevo(true);
    const { error } = await supabase
      .from('docentes')
      .insert({
        nombre_completo: nombreLimpio,
        curp: curpLimpio || null,
        email: emailLimpio,
        departamento: nuevoDocente.departamento,
        genero: nuevoDocente.genero || null,
        telefono: telLimpio || null,
        nivel: nuevoDocente.nivel || null,
        activo: true,
      });

    setGuardandoNuevo(false);

    if (error) {
      if (error.code === '23505') {
        setErrorNuevo('Ya existe un docente con ese correo electrónico o CURP en la base de datos.');
      } else if (error.code === '23514') {
        setErrorNuevo('El CURP no cumple con el formato oficial requerido por la base de datos.');
      } else if (error.code === '42501' || String(error.message || '').toLowerCase().includes('row-level security')) {
        setErrorNuevo('La base de datos bloqueó el alta por permisos (RLS) en la tabla docentes.');
      } else {
        setErrorNuevo('No se pudo dar de alta al docente: ' + error.message);
      }
      return;
    }

    setModalNuevoAbierto(false);
    setNuevoDocente(nuevoDocenteVacio());
    setAvisoExito(`✅ Docente ${nombreLimpio} (${emailLimpio}) dado de alta correctamente.`);
    cargarDocentes();
  }

  async function guardarCambios(e) {
    e.preventDefault();
    setErrorEdicion('');

    const nombreLimpio = (docenteEditando.nombre_completo || '').trim().toUpperCase();
    const emailLimpio = (docenteEditando.email || '').trim().toLowerCase();
    const curpLimpio = (docenteEditando.curp || '').trim().toUpperCase();

    if (!validarEmailFormato(emailLimpio) || !esCorreoInstitucionalITD(emailLimpio)) {
      setErrorEdicion(`El correo debe pertenecer al dominio @${DOMINIO_PERMITIDO}.`);
      return;
    }
    if (curpLimpio && !CURP_REGEX.test(curpLimpio)) {
      setErrorEdicion('El CURP no tiene un formato válido (18 caracteres). Verifica o déjalo vacío.');
      return;
    }

    setGuardando(true);

    const { error } = await supabase
      .from('docentes')
      .update({
        nombre_completo: nombreLimpio,
        curp: curpLimpio || null,
        email: emailLimpio,
        departamento: docenteEditando.departamento,
        genero: docenteEditando.genero || null,
        telefono: docenteEditando.telefono ? docenteEditando.telefono.trim() : null,
        nivel: docenteEditando.nivel || null
      })
      .eq('id', docenteEditando.id);

    if (error) {
      setErrorEdicion('Error al guardar: ' + error.message);
    } else {
      setAvisoExito(`✅ Datos de ${nombreLimpio} actualizados correctamente.`);
      setDocenteEditando(null);
      cargarDocentes(); // Recargar la lista
    }
    setGuardando(false);
  }

  async function eliminarDocente(id, nombre) {
    if (!confirm(`🚨 ATENCIÓN: ¿Estás completamente seguro de ELIMINAR a ${nombre}? Esta acción borrará su perfil, pero si el docente vuelve a iniciar sesión, se creará uno nuevo vacío.`)) return;

    const palabra = prompt(`Escribe BORRAR para confirmar la eliminación de ${nombre}:`);
    if (palabra !== 'BORRAR') {
      alert('Operación cancelada.');
      return;
    }

    const { error } = await supabase.from('docentes').delete().eq('id', id);

    if (error) {
      alert('Error al eliminar: ' + error.message);
    } else {
      setAvisoExito(`Docente ${nombre} eliminado correctamente.`);
      cargarDocentes();
    }
  }

  const emailNuevoEsITD = !nuevoDocente.email.trim() || esCorreoInstitucionalITD(nuevoDocente.email);

  return (
    <div className="bg-white rounded-2xl border border-itd-navy/10 shadow-sm p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-itd-navy mb-1">Gestión de Docentes (Base de Datos)</h2>
          <p className="text-sm text-itd-navyDark/60">
            Da de alta nuevos docentes (@{DOMINIO_PERMITIDO}), busca, corrige nombres, CURP o departamentos, y da de baja a personal de la plataforma.
          </p>
        </div>
        <button
          type="button"
          onClick={abrirModalNuevo}
          className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-itd-navy hover:bg-itd-navyDark text-white px-4 py-2.5 text-sm font-semibold shadow-xs transition-colors cursor-pointer"
        >
          <span>➕</span>
          <span>Nuevo docente</span>
        </button>
      </div>

      {avisoExito && (
        <div className="mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-medium flex items-center justify-between gap-3">
          <span>{avisoExito}</span>
          <button
            type="button"
            onClick={() => setAvisoExito('')}
            className="text-emerald-700 hover:text-emerald-950 font-bold text-xs px-2 py-0.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Buscador */}
      <div className="mb-6">
        <input
          type="text"
          placeholder="🔍 Buscar por nombre, CURP o correo electrónico..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          className="w-full px-4 py-3 rounded-lg border border-itd-navy/20 focus:border-itd-navy outline-none shadow-sm"
        />
        {!cargando && (
          <p className="text-xs text-itd-navyDark/50 mt-2">
            Mostrando {docentesFiltrados.length} de {docentes.length} docentes registrados
          </p>
        )}
      </div>

      {/* Modal: Alta de Nuevo Docente */}
      {modalNuevoAbierto && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-itd-navy text-white rounded-t-xl">
              <div>
                <h3 className="font-semibold text-base sm:text-lg">➕ Dar de alta nuevo docente</h3>
                <p className="text-xs text-white/75 mt-0.5">Exclusivo para cuentas institucionales @{DOMINIO_PERMITIDO}</p>
              </div>
              <button
                type="button"
                onClick={() => setModalNuevoAbierto(false)}
                className="text-white/70 hover:text-white font-bold text-xl cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={crearDocente} className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900 leading-relaxed">
                ℹ️ Captura el correo institucional <strong>@{DOMINIO_PERMITIDO}</strong> y el nombre completo tal como aparecerá en sus constancias. Si aún no cuentas con el CURP, puedes dejarlo vacío.
              </div>

              {errorNuevo && (
                <div className="sm:col-span-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  ⚠️ {errorNuevo}
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 mb-1">Nombre Completo *</label>
                <input
                  required
                  placeholder="Ej. MARÍA FERNANDA LÓPEZ PÉREZ"
                  value={nuevoDocente.nombre_completo}
                  onChange={e => setNuevoDocente({ ...nuevoDocente, nombre_completo: e.target.value.toUpperCase() })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm uppercase"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Correo Institucional (@{DOMINIO_PERMITIDO}) *
                </label>
                <input
                  required
                  type="email"
                  placeholder={`nombre.apellido@${DOMINIO_PERMITIDO}`}
                  value={nuevoDocente.email}
                  onChange={e => setNuevoDocente({ ...nuevoDocente, email: e.target.value.toLowerCase().replace(/\s+/g, '') })}
                  className={`w-full border rounded-lg px-3 py-2 text-sm lowercase ${
                    !emailNuevoEsITD ? 'border-rose-400 bg-rose-50 text-rose-900' : 'border-gray-300'
                  }`}
                />
                {!emailNuevoEsITD && (
                  <p className="text-xs text-rose-700 font-semibold mt-1">
                    ⛔ El correo debe terminar en @{DOMINIO_PERMITIDO}.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">CURP (Opcional · 18 caracteres)</label>
                <input
                  placeholder="XXXX000000XXXXXX00"
                  value={nuevoDocente.curp}
                  onChange={e => setNuevoDocente({ ...nuevoDocente, curp: e.target.value.toUpperCase().replace(/\s+/g, '') })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono uppercase"
                  maxLength={18}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Teléfono (Opcional · 10 dígitos)</label>
                <input
                  type="tel"
                  placeholder="6180000000"
                  value={nuevoDocente.telefono}
                  onChange={e => setNuevoDocente({ ...nuevoDocente, telefono: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 mb-1">Departamento / Adscripción *</label>
                <select
                  required
                  value={nuevoDocente.departamento}
                  onChange={e => setNuevoDocente({ ...nuevoDocente, departamento: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                >
                  <option value="">Seleccione un departamento...</option>
                  {DEPARTAMENTOS.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Género (Opcional)</label>
                <select
                  value={nuevoDocente.genero}
                  onChange={e => setNuevoDocente({ ...nuevoDocente, genero: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                >
                  <option value="">Sin especificar</option>
                  <option value="Hombre">Hombre</option>
                  <option value="Mujer">Mujer</option>
                  <option value="Prefiero no decirlo">Prefiero no decirlo</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Nivel Académico (Opcional)</label>
                <select
                  value={nuevoDocente.nivel}
                  onChange={e => setNuevoDocente({ ...nuevoDocente, nivel: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                >
                  <option value="">Sin especificar</option>
                  <option value="L">L - Licenciatura</option>
                  <option value="P">P - Posgrado (Maestría/Doctorado)</option>
                  <option value="Licenciatura">Licenciatura</option>
                  <option value="Maestría">Maestría</option>
                  <option value="Doctorado">Doctorado</option>
                  <option value="Especialidad">Especialidad</option>
                </select>
              </div>

              <div className="sm:col-span-2 mt-4 flex gap-3 justify-end border-t pt-4">
                <button
                  type="button"
                  onClick={() => setModalNuevoAbierto(false)}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoNuevo || !emailNuevoEsITD}
                  className="px-6 py-2 bg-itd-navy text-white rounded-lg font-medium hover:bg-itd-navyDark transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {guardandoNuevo ? 'Registrando...' : 'Guardar docente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal / Formulario de Edición */}
      {docenteEditando && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-itd-navy text-white rounded-t-xl">
              <h3 className="font-semibold">Editar Datos del Docente</h3>
              <button type="button" onClick={() => { setDocenteEditando(null); setErrorEdicion(''); }} className="text-white/70 hover:text-white font-bold text-xl cursor-pointer">✕</button>
            </div>

            <form onSubmit={guardarCambios} className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {errorEdicion && (
                <div className="sm:col-span-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  ⚠️ {errorEdicion}
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-500 mb-1">Nombre Completo</label>
                <input required value={docenteEditando.nombre_completo || ''} onChange={e => setDocenteEditando({ ...docenteEditando, nombre_completo: e.target.value })} className="w-full border rounded-lg px-3 py-2 uppercase" />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">CURP (opcional si aún no tiene)</label>
                <input value={docenteEditando.curp || ''} onChange={e => setDocenteEditando({ ...docenteEditando, curp: e.target.value })} className="w-full border rounded-lg px-3 py-2 uppercase" maxLength={18} />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">Correo Electrónico (@{DOMINIO_PERMITIDO})</label>
                <input required type="email" value={docenteEditando.email || ''} onChange={e => setDocenteEditando({ ...docenteEditando, email: e.target.value })} className="w-full border rounded-lg px-3 py-2 lowercase" />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-500 mb-1">Departamento / Procedencia</label>
                <select required value={docenteEditando.departamento || ''} onChange={e => setDocenteEditando({ ...docenteEditando, departamento: e.target.value })} className="w-full border rounded-lg px-3 py-2">
                  <option value="">Seleccione un departamento...</option>
                  {docenteEditando.departamento && !DEPARTAMENTOS.includes(docenteEditando.departamento) && (
                    <option value={docenteEditando.departamento}>{docenteEditando.departamento}</option>
                  )}
                  {DEPARTAMENTOS.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">Género</label>
                <select value={docenteEditando.genero || ''} onChange={e => setDocenteEditando({ ...docenteEditando, genero: e.target.value })} className="w-full border rounded-lg px-3 py-2">
                  <option value="">Sin especificar</option>
                  <option value="Hombre">Hombre</option>
                  <option value="Mujer">Mujer</option>
                  <option value="Prefiero no decirlo">Prefiero no decirlo</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1">Teléfono</label>
                <input value={docenteEditando.telefono || ''} onChange={e => setDocenteEditando({ ...docenteEditando, telefono: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-500 mb-1">Nivel Académico</label>
                <select value={docenteEditando.nivel || ''} onChange={e => setDocenteEditando({ ...docenteEditando, nivel: e.target.value })} className="w-full border rounded-lg px-3 py-2">
                  <option value="">Sin especificar</option>
                  <option value="L">L - Licenciatura</option>
                  <option value="P">P - Posgrado (Maestría/Doctorado)</option>
                  <option value="Licenciatura">Licenciatura</option>
                  <option value="Maestría">Maestría</option>
                  <option value="Doctorado">Doctorado</option>
                  <option value="Especialidad">Especialidad</option>
                  {docenteEditando.nivel &&
                    !['L', 'P', 'Licenciatura', 'Maestría', 'Doctorado', 'Especialidad'].includes(docenteEditando.nivel) && (
                      <option value={docenteEditando.nivel}>{docenteEditando.nivel}</option>
                    )}
                </select>
              </div>

              <div className="sm:col-span-2 mt-4 flex gap-3 justify-end border-t pt-4">
                <button type="button" onClick={() => { setDocenteEditando(null); setErrorEdicion(''); }} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" disabled={guardando} className="px-6 py-2 bg-itd-navy text-white rounded-lg font-medium hover:bg-itd-navyDark transition-colors disabled:opacity-50 cursor-pointer">
                  {guardando ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lista de Docentes */}
      {cargando ? (
        <p className="text-center py-10 text-gray-400">Cargando base de datos...</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-itd-navy/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-itd-sand/30 text-itd-navyDark font-semibold">
              <tr>
                <th className="px-4 py-3">Nombre / Correo</th>
                <th className="px-4 py-3">CURP</th>
                <th className="px-4 py-3">Departamento</th>
                <th className="px-4 py-3">Nivel</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {docentesFiltrados.length === 0 ? (
                <tr>
                  <td colSpan="5" className="px-4 py-8 text-center text-gray-500">
                    No se encontraron docentes con esa búsqueda.
                  </td>
                </tr>
              ) : (
                docentesFiltrados.map((d) => (
                  <tr key={d.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-itd-navyDark">{d.nombre_completo || 'Sin nombre'}</p>
                      <p className="text-xs text-gray-500">{d.email}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-600 font-mono text-xs">{d.curp || 'N/A'}</td>
                    <td className="px-4 py-3 text-gray-600 text-xs">{d.departamento || 'N/A'}</td>

                    <td className="px-4 py-3 text-gray-600 text-xs font-medium">
                      {formatearNivelTabla(d.nivel)}
                    </td>

                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => { setErrorEdicion(''); setDocenteEditando(d); }}
                        className="text-xs bg-blue-50 text-blue-600 border border-blue-200 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition-colors font-medium cursor-pointer"
                      >
                        ✏️ Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => eliminarDocente(d.id, d.nombre_completo)}
                        className="text-xs bg-red-50 text-red-600 border border-red-200 px-3 py-1.5 rounded-lg hover:bg-red-100 transition-colors font-medium cursor-pointer"
                      >
                        🗑️ Borrar
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
