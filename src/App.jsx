// src/App.jsx
import AdminRespaldo from './components/AdminRespaldo'
import { useEffect, useMemo, useState } from 'react'
import { supabase, DOMINIO_PERMITIDO } from './lib/supabaseClient'
import { obtenerConvocatoriaActivaId } from './lib/convocatorias'
import { PESTANAS_ADMIN } from './lib/permisosAdmin'
import Login from './components/Login'
import MenuPrincipal from './components/MenuPrincipal'
import BarraSeccion from './components/BarraSeccion'
import InscripcionWizard from './components/InscripcionWizard'
import MisInscripciones from './components/MisInscripciones'
import DescargaConstancias from './components/DescargaConstancias'
import AdminAsistencia from './components/AdminAsistencia'
import AdminAdministradores from './components/AdminAdministradores'
import AdminConvocatorias from './components/AdminConvocatorias'
import AdminPreregistro from './components/AdminPreregistro'
import AdminReportes from './components/AdminReportes'
import AdminDescargaBaseDatos from './components/AdminDescargaBaseDatos'
import AnalisisEncuestas from './components/AnalisisEncuestas'
import AdminReporteRH from './components/AdminReporteRH'
import AdminProgramaInstitucional from './components/AdminProgramaInstitucional'
import AdminBuscarDocente from './components/AdminBuscarDocente'
import AdminConstancias from './components/AdminConstancias'
import AdminProyectosDocencia from './components/proydoce/AdminProyectosDocencia'
import HistorialCursos from './components/HistorialCursos'
import PreregistroCurso from './components/PreregistroCurso'
import ValidarConstancia from './components/ValidarConstancia'
import ValidadorConstancias from './components/ValidadorConstancias'
import AdminAvisos from './components/AdminAvisos'
import AdminAsistenciaHistorial from './components/AdminAsistenciaHistorial'
import AdminDocentes from './components/AdminDocentes'
import AdminFormatos from './components/AdminFormatos'
import AdminRecordatorios from './components/AdminRecordatorios.jsx'
import AvisosBanner from './components/AvisosBanner'
import ChatIA from './components/ChatIA'

export default function App() {
  // Soporta tanto parámetros de búsqueda (?validar=FOLIO o ?folio=FOLIO)
  // como parámetros en hash (#validar?folio=FOLIO o #?validar=FOLIO) habituales en lectores móviles
  const parametros = new URLSearchParams(window.location.search)
  let folioAValidar = parametros.get('validar') || parametros.get('folio')
  let tipoAValidar = parametros.get('tipo')

  if (!folioAValidar && typeof window !== 'undefined' && window.location.hash) {
    const hashPartes = window.location.hash.split('?')
    if (hashPartes.length > 1) {
      const hashParams = new URLSearchParams(hashPartes[1])
      folioAValidar = hashParams.get('validar') || hashParams.get('folio')
      tipoAValidar = tipoAValidar || hashParams.get('tipo')
    }
  }

  const [sesion, setSesion] = useState(undefined) // undefined = cargando, null = sin sesión
  const [docente, setDocente] = useState(undefined) // undefined = cargando, null = no encontrado
  const [errorDominio, setErrorDominio] = useState(false)
  // null = no es admin; objeto { email, es_superadmin, permisos } = sí es admin
  const [adminInfo, setAdminInfo] = useState(null)
  // null = no tiene alta en Proyectos de Docencia; objeto = sí tiene acceso departamental
  const [proyectoDocenciaInfo, setProyectoDocenciaInfo] = useState(null)

  const esAdmin = !!adminInfo
  const esSuperAdmin = !!adminInfo?.es_superadmin
  const esUsuarioProyectosDocencia = Boolean(proyectoDocenciaInfo && proyectoDocenciaInfo.activo !== false)

  const subTabsAdmin = useMemo(() => {
    const tabDescarga = { id: 'descarga-bd', label: '📥 Descarga Base de Datos' }
    if (esSuperAdmin) {
      return [...PESTANAS_ADMIN, tabDescarga, { id: 'administradores', label: 'Administradores' }]
    }
    const permisos = adminInfo?.permisos || []
    const tabs = PESTANAS_ADMIN.filter((t) => permisos.includes(t.id))
    if (permisos.includes('reportes') || permisos.includes('descarga-bd')) {
      tabs.push(tabDescarga)
    }
    return tabs
  }, [esSuperAdmin, adminInfo])

  const mostrarTarjetaProyectos =
    esUsuarioProyectosDocencia &&
    (!esAdmin || (!esSuperAdmin && !subTabsAdmin.some((t) => t.id === 'proyectos-docencia')))

  const [seccion, setSeccion] = useState('menu') // 'menu' | 'inscripcion' | 'historial' | 'preregistro' | 'constancias' | 'proyectos-docencia' | 'administracion' | 'chat'
  const [chatQueryInicial, setChatQueryInicial] = useState('')
  const [subTabInscripcion, setSubTabInscripcion] = useState('wizard') // 'wizard' | 'mis-cursos'
  const [subTabAdmin, setSubTabAdmin] = useState('') // se fija según subTabsAdmin una vez que carga
  const [prefillCurso, setPrefillCurso] = useState(null) // datos que "pasan" de Preregistro a Convocatorias
  const [pasoInicialWizard, setPasoInicialWizard] = useState(1)
  const [hashActual, setHashActual] = useState(window.location.hash)
  const [mostrarValidador, setMostrarValidador] = useState(false)

  function loginDemo(tipo = 'docente') {
    const dummyUser =
      tipo === 'admin'
        ? {
            id: 'admin-demo-id',
            email: 'coord_actualizaciondocente@itdurango.edu.mx',
            user_metadata: { full_name: 'Alejandro Calderón Rentería' },
          }
        : {
            id: 'docente-demo-id',
            email: 'docente.sistemas@itdurango.edu.mx',
            user_metadata: { full_name: 'Dr. Sergio Valdez Hernández' },
          }

    const dummyDocente = {
      id: dummyUser.id,
      nombre_completo: dummyUser.user_metadata.full_name,
      email: dummyUser.email,
      departamento: 'DEPARTAMENTO DE SISTEMAS Y COMPUTACION',
      genero: 'Hombre',
      nivel: 'Licenciatura',
      rfc: 'VAHS800101ITD',
      curp: 'VAHS800101HDFRNR01',
      activo: true,
    }

    setSesion({ user: dummyUser })
    setDocente(dummyDocente)
    setProyectoDocenciaInfo(null)
    if (tipo === 'admin') {
      setAdminInfo({
        email: dummyUser.email,
        es_superadmin: true,
        permisos: [
          'reportes',
          'descarga-bd',
          'analisis-encuestas',
          'docentes',
          'convocatorias',
          'asistencia',
          'programa-institucional',
        ],
      })
    } else {
      setAdminInfo(null)
    }
  }

  useEffect(() => {
    function alCambiarHash() {
      setHashActual(window.location.hash)
    }
    window.addEventListener('hashchange', alCambiarHash)
    return () => {
      window.removeEventListener('hashchange', alCambiarHash)
    }
  }, [])

  useEffect(() => {
    let montado = true

    // Timeout de seguridad: si en 4 segundos no hay respuesta de sesión (por bloqueo de Edge o red),
    // desbloquea la interfaz mostrando el Login en lugar de dejar la pantalla congelada en "Cargando…"
    const timerSeguridad = setTimeout(() => {
      if (montado) {
        setSesion((prev) => (prev === undefined ? null : prev))
      }
    }, 4000)

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (montado) manejarSesion(data?.session || null)
      })
      .catch((err) => {
        console.warn('No se pudo obtener la sesión de Supabase:', err)
        if (montado) manejarSesion(null)
      })
      .finally(() => {
        clearTimeout(timerSeguridad)
      })

    let subscription
    try {
      const { data: listener } = supabase.auth.onAuthStateChange((_evento, session) => {
        if (montado) manejarSesion(session)
      })
      subscription = listener?.subscription
    } catch (err) {
      console.warn('No se pudo suscribir a eventos de autenticación:', err)
    }

    return () => {
      montado = false
      clearTimeout(timerSeguridad)
      subscription?.unsubscribe?.()
    }
  }, [])

  useEffect(() => {
    if (subTabsAdmin.length === 0) return
    if (!subTabsAdmin.some((t) => t.id === subTabAdmin)) {
      setSubTabAdmin(subTabsAdmin[0].id)
    }
  }, [subTabsAdmin])

  async function manejarSesion(session) {
    if (!session) {
      setSesion(null)
      setDocente(undefined)
      setAdminInfo(null)
      setProyectoDocenciaInfo(null)
      return
    }

    const email = session.user.email || ''
    if (!email.toLowerCase().endsWith('@' + DOMINIO_PERMITIDO)) {
      setErrorDominio(true)
      try {
        await supabase.auth.signOut()
      } catch {}
      setSesion(null)
      setAdminInfo(null)
      setProyectoDocenciaInfo(null)
      return
    }

    setErrorDominio(false)
    setSesion(session)

    // Limpiar el hash de la URL (#access_token=...) para dejar la URL siempre limpia y profesional
    if (window.location.hash && window.location.hash.includes('access_token')) {
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search)
      } catch {}
    }

    try {
      const { data: docenteData, error: errDoc } = await supabase
        .from('docentes')
        .select('*')
        .ilike('email', email)
        .maybeSingle()

      if (errDoc) {
        console.warn('Aviso al consultar docente en Supabase:', errDoc)
      }
      setDocente(docenteData || null)
    } catch (e) {
      console.error('Error al consultar docente:', e)
      setDocente(null)
    }

    try {
      const { data: adminRows, error: errAdmin } = await supabase
        .from('administradores')
        .select('email, es_superadmin, permisos')
        .ilike('email', email)

      if (errAdmin) {
        console.warn('Aviso al consultar administrador en Supabase:', errAdmin)
      }
      setAdminInfo(adminRows && adminRows[0] ? adminRows[0] : null)
    } catch (e) {
      console.error('Error al consultar administrador:', e)
      setAdminInfo(null)
    }

    try {
      const { data: proyData, error: errProy } = await supabase
        .from('proyectos_docencia_usuarios')
        .select('id, email, nombre_completo, departamento, activo')
        .ilike('email', email)
        .eq('activo', true)
        .maybeSingle()

      if (errProy) {
        console.warn('Aviso al consultar usuario de proyectos de docencia:', errProy)
      }
      setProyectoDocenciaInfo(proyData || null)
    } catch (e) {
      console.error('Error al consultar usuario de proyectos de docencia:', e)
      setProyectoDocenciaInfo(null)
    }
  }

  const [seccionAnterior, setSeccionAnterior] = useState('menu')
  const [subTabAdminAnterior, setSubTabAdminAnterior] = useState('')

  function irAMenu() {
    setSeccion('menu')
  }

  function volverDeChat() {
    if (seccionAnterior && seccionAnterior !== 'chat') {
      setSeccion(seccionAnterior)
      if (seccionAnterior === 'administracion' && subTabAdminAnterior) {
        setSubTabAdmin(subTabAdminAnterior)
      }
    } else {
      irAMenu()
    }
  }

  function irAValidador() {
    setMostrarValidador(true)
    window.location.hash = '#validar'
    setHashActual('#validar')
  }

  function irASeccion(id, subTab) {
    if (id === 'chat') {
      setSeccionAnterior(seccion)
      setSubTabAdminAnterior(subTabAdmin)
      if (typeof subTab === 'string') {
        setChatQueryInicial(subTab)
      } else if (subTab?.query) {
        setChatQueryInicial(subTab.query)
      } else {
        setChatQueryInicial('')
      }
    }
    setSeccion(id)
    if (subTab && id === 'administracion' && typeof subTab === 'string') {
      setSubTabAdmin(subTab)
    }
    if (id === 'inscripcion') {
      setSubTabInscripcion('wizard')
      setPasoInicialWizard(1)
    }
  }

  // Al agregar un curso adicional desde "Mis cursos", solo nos saltamos la
  // pantalla de Datos Personales si el docente ya la confirmó para la
  // convocatoria que sigue vigente ahora mismo. Si cambió de convocatoria
  // desde la última vez (o nunca la ha confirmado), lo mandamos primero a
  // Datos Personales igual que a un docente nuevo.
  async function irAInscribirmeOtroCurso() {
    const convocatoriaActivaId = await obtenerConvocatoriaActivaId()
    const yaConfirmoEstaConvocatoria =
      convocatoriaActivaId && docente?.ultima_convocatoria_confirmada_id === convocatoriaActivaId

    setPasoInicialWizard(yaConfirmoEstaConvocatoria ? 2 : 1)
    setSubTabInscripcion('wizard')
  }

  // 1. Si hay un folio específico para validar (por escaneo de QR o enlace directo),
  // muestra DIRECTAMENTE la pantalla de validación oficial sin pedir iniciar sesión:
  if (folioAValidar) {
    return <ValidarConstancia folio={folioAValidar} tipo={tipoAValidar} />
  }

  // 2. Si el usuario abrió el buscador manual de constancias desde el menú:
  if (mostrarValidador || (hashActual.startsWith('#validar') && !folioAValidar)) {
    return (
      <ValidadorConstancias
        onVolver={() => {
          setMostrarValidador(false)
          try {
            history.pushState('', document.title, window.location.pathname + window.location.search)
          } catch {
            window.location.hash = ''
          }
          setHashActual('')
        }}
      />
    )
  }

  if (sesion === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center text-itd-navyDark/50">
        Cargando…
      </div>
    )
  }

  if (!sesion) {
    return (
      <>
        <Login onIrAValidar={irAValidador} onLoginDemo={loginDemo} />
        {errorDominio && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-itd-guinda text-white text-sm px-4 py-2 rounded-lg shadow-lg">
            Solo se permite el acceso con correo @{DOMINIO_PERMITIDO}
          </div>
        )}
      </>
    )
  }

  if (docente === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center text-itd-navyDark/50">
        Cargando…
      </div>
    )
  }

  const docenteEfectivo = docente || ((esAdmin || esUsuarioProyectosDocencia) ? {
    email: sesion?.user?.email,
    nombre_completo:
      proyectoDocenciaInfo?.nombre_completo ||
      sesion?.user?.user_metadata?.full_name ||
      'Usuario ITD',
    departamento: proyectoDocenciaInfo?.departamento || 'Desarrollo Académico',
  } : null)

  if (!docente && !esAdmin && !esUsuarioProyectosDocencia) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="max-w-md text-center bg-white rounded-2xl shadow-lg border border-itd-navy/10 p-8">
          <h2 className="font-display text-xl font-semibold text-itd-navy mb-2">
            Correo no encontrado en el catálogo
          </h2>
          <p className="text-sm text-itd-navyDark/70 mb-6">
            Tu cuenta <strong>{sesion?.user?.email}</strong> inició sesión correctamente,
            pero no está registrada en el catálogo de docentes/personal de Desarrollo
            Académico. Contacta a la Coordinación para darte de alta.
          </p>
          <button
            onClick={() => supabase.auth.signOut()}
            className="text-sm text-itd-navy underline cursor-pointer"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    )
  }

  if (seccion === 'menu') {
    return (
      <div className="relative">
        <MenuPrincipal
          docente={docenteEfectivo}
          esAdmin={esAdmin}
          esUsuarioProyectosDocencia={esUsuarioProyectosDocencia}
          mostrarTarjetaProyectos={mostrarTarjetaProyectos}
          departamentoProyectosDocencia={proyectoDocenciaInfo?.departamento || ''}
          onIr={irASeccion}
        />
        {/* Único botón flotante al Chat IA: ubicado en la parte inferior izquierda */}
        <button
          type="button"
          onClick={() => irASeccion('chat')}
          className="fixed bottom-6 left-6 z-40 bg-[#1B396A] hover:bg-[#102447] text-white p-3 sm:px-4 sm:py-3 rounded-full shadow-xl hover:shadow-2xl border-2 border-amber-400 flex items-center gap-2.5 transition-all transform hover:scale-105 cursor-pointer group"
          title="Abrir Asistente AIBot"
        >
          <span className="text-xl">🤖</span>
          <span className="hidden sm:inline font-bold text-xs text-amber-300">
            AIBot
          </span>
        </button>
      </div>
    )
  }

  if (seccion === 'chat') {
    return (
      <ChatIA
        docente={docenteEfectivo}
        esAdmin={esAdmin}
        onVolver={volverDeChat}
        onIrAInscripcion={() => irASeccion('inscripcion')}
        onIrAHistorial={() => irASeccion('historial')}
        onIrAConstancias={() => irASeccion('constancias')}
        onIrAReportes={() => irASeccion('administracion', 'reportes')}
        preguntaInicial={chatQueryInicial}
      />
    )
  }

  return (
    <div className="min-h-screen">
      <div className="max-w-5xl mx-auto px-4 pt-3 empty:hidden">
        <AvisosBanner />
      </div>
      {seccion === 'inscripcion' && (
        <>
          <BarraSeccion
            titulo="Inscripción a Cursos"
            subTabs={[
              { id: 'wizard', label: 'Inscribirme' },
              { id: 'mis-cursos', label: 'Mis cursos' },
            ]}
            tabActiva={subTabInscripcion}
            onCambiarTab={(id) => {
              setSubTabInscripcion(id)
              if (id === 'wizard') setPasoInicialWizard(1)
            }}
            onMenu={irAMenu}
            onIrAChat={() => irASeccion('chat')}
          />
          <main className="max-w-5xl mx-auto px-4 py-8">
            {subTabInscripcion === 'wizard' ? (
              <InscripcionWizard
                docente={docente}
                pasoInicial={pasoInicialWizard}
                onDocenteActualizado={setDocente}
                onIrAMisCursos={() => setSubTabInscripcion('mis-cursos')}
              />
            ) : (
              <MisInscripciones docente={docente} onIrAInscribirme={irAInscribirmeOtroCurso} />
            )}
          </main>
        </>
      )}

      {seccion === 'historial' && (
        <>
          <BarraSeccion titulo="Historial de Cursos" onMenu={irAMenu} onIrAChat={() => irASeccion('chat')} />
          <main className="max-w-5xl mx-auto px-4 py-8">
            <HistorialCursos docente={docente} />
          </main>
        </>
      )}

      {seccion === 'preregistro' && (
        <>
          <BarraSeccion titulo="Preregistro de Curso" onMenu={irAMenu} onIrAChat={() => irASeccion('chat')} />
          <main className="max-w-5xl mx-auto px-4 py-8">
            <PreregistroCurso docente={docente} />
          </main>
        </>
      )}

      {seccion === 'constancias' && (
        <>
          <BarraSeccion titulo="Descarga de Constancias" onMenu={irAMenu} onIrAChat={() => irASeccion('chat')} />
          <main className="max-w-5xl mx-auto px-4 py-8">
            <DescargaConstancias docente={docente} esAdmin={esAdmin} />
          </main>
        </>
      )}

      {seccion === 'proyectos-docencia' && (esUsuarioProyectosDocencia || esAdmin) && (
        <>
          <BarraSeccion
            titulo="Proyectos de Docencia · Listas de Asistencia"
            onMenu={irAMenu}
            onIrAChat={() => irASeccion('chat')}
          />
          <main className="max-w-5xl mx-auto px-4 py-8">
            <AdminProyectosDocencia
              userEmail={docenteEfectivo?.email || sesion?.user?.email}
              esAdminGlobal={esSuperAdmin}
              departamentoFijo={
                esSuperAdmin
                  ? ''
                  : proyectoDocenciaInfo?.departamento || docenteEfectivo?.departamento || ''
              }
            />
          </main>
        </>
      )}

      {seccion === 'administracion' && esAdmin && (
        <>
          <BarraSeccion
            titulo="Administración"
            subTabs={subTabsAdmin}
            tabActiva={subTabAdmin}
            onCambiarTab={setSubTabAdmin}
            onMenu={irAMenu}
            onIrAChat={() => irASeccion('chat')}
          />
          <main className="max-w-5xl mx-auto px-4 py-8">
            {subTabAdmin === 'asistencia' && (
              <AdminAsistencia
                esSuperAdmin={esSuperAdmin}
                miDepartamento={docenteEfectivo?.departamento || ''}
              />
            )}
            {subTabAdmin === 'asistencia-historial' && <AdminAsistenciaHistorial />}
            {subTabAdmin === 'preregistro' && (
              <AdminPreregistro
                onAprobar={(datos) => {
                  setPrefillCurso(datos)
                  setSubTabAdmin('convocatorias')
                }}
              />
            )}
            {subTabAdmin === 'convocatorias' && (
              <AdminConvocatorias prefill={prefillCurso} onPrefillConsumido={() => setPrefillCurso(null)} />
            )}
            {subTabAdmin === 'buscar-docente' && <AdminBuscarDocente />}
            {subTabAdmin === 'constancias' && <AdminConstancias />}
            {subTabAdmin === 'respaldo' && <AdminRespaldo />}
            {subTabAdmin === 'reportes' && <AdminReportes />}
            {subTabAdmin === 'descarga-bd' && <AdminDescargaBaseDatos />}
            {subTabAdmin === 'analisis-encuestas' && <AnalisisEncuestas />}
            {subTabAdmin === 'reporte-rh' && <AdminReporteRH />}
            {subTabAdmin === 'programa-institucional' && <AdminProgramaInstitucional />}
            {subTabAdmin === 'docentes' && <AdminDocentes />}
            {subTabAdmin === 'proyectos-docencia' && (
              <AdminProyectosDocencia
                userEmail={docenteEfectivo?.email || sesion?.user?.email}
                esAdminGlobal={esSuperAdmin}
                departamentoFijo={
                  esSuperAdmin
                    ? ''
                    : proyectoDocenciaInfo?.departamento || docenteEfectivo?.departamento || ''
                }
              />
            )}
            {subTabAdmin === 'avisos' && <AdminAvisos />}
            {subTabAdmin === 'administradores' && esSuperAdmin && <AdminAdministradores />}
            {subTabAdmin === 'formatos' && <AdminFormatos />}
            {subTabAdmin === 'recordatorios' && (
              <AdminRecordatorios onIrAConvocatorias={() => setSubTabAdmin('convocatorias')} />
            )}
          </main>
        </>
      )}

      {/* Botón flotante accesible desde cualquier sección interna en la parte inferior izquierda */}
      {seccion !== 'chat' && (
        <button
          type="button"
          onClick={() => irASeccion('chat')}
          className="fixed bottom-6 left-6 z-40 bg-[#1B396A] hover:bg-[#102447] text-white p-3 sm:px-4 sm:py-3 rounded-full shadow-xl hover:shadow-2xl border-2 border-amber-400 flex items-center gap-2.5 transition-all transform hover:scale-105 cursor-pointer group"
          title="Abrir Asistente AIBot"
        >
          <span className="text-xl">🤖</span>
          <span className="hidden sm:inline font-bold text-xs text-amber-300">
            AIBot
          </span>
        </button>
      )}
    </div>
  )
}
