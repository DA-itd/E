import { supabase } from './supabaseClient'
import { seleccionarConvocatoriaPrincipal } from './preregistroCursoMatch'

// Devuelve el id de la convocatoria "vigente" en este momento: prioriza la
// convocatoria regular activa más reciente (evita que una convocatoria
// extemporánea desplace a la convocatoria principal del periodo).
export async function obtenerConvocatoriaActivaId() {
  const { data: activas } = await supabase
    .from('convocatorias')
    .select('id, nombre, activo, fecha_inicio, periodo1_inicio, periodo2_inicio')
    .eq('activo', true)
    .order('fecha_inicio', { ascending: false })

  const principal = seleccionarConvocatoriaPrincipal(activas || [])
  if (principal?.id) return principal.id

  // Si no hay ninguna marcada como activa, fallback a la más reciente registrada
  const { data: ultimas } = await supabase
    .from('convocatorias')
    .select('id, nombre, activo, fecha_inicio, periodo1_inicio, periodo2_inicio')
    .order('fecha_inicio', { ascending: false })
    .limit(10)

  const fallback = seleccionarConvocatoriaPrincipal(ultimas || [])
  return fallback?.id ?? null
}
