// src/components/MultiInstructorInput.jsx
// Selector de uno o varios instructores con autocompletado desde `docentes` (y texto libre
// si es externo) más botón pequeño para agregar instructores adicionales (cursos >30 personas).

import { useEffect, useRef, useState } from 'react';
import AutocompleteInput from './AutocompleteInput';
import { separarInstructores } from '../lib/instructores';

function normalizarListaParaEmitir(slots) {
  return slots
    .map((s) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase())
    .filter(Boolean)
    .join(', ');
}

export default function MultiInstructorInput({
  value = '',
  onChange,
  sugerencias = [],
  disabled = false,
  required = false,
  compact = false,
}) {
  const [slots, setSlots] = useState(() => {
    const iniciales = separarInstructores(value);
    return iniciales.length > 0 ? iniciales : [''];
  });

  const ultimoEmitidoRef = useRef(normalizarListaParaEmitir(separarInstructores(value)));

  // Re-sincroniza únicamente cuando el valor externo cambia por otra razón (ej. abrir otro curso)
  useEffect(() => {
    const normExterno = normalizarListaParaEmitir(separarInstructores(value));
    if (normExterno !== ultimoEmitidoRef.current) {
      const iniciales = separarInstructores(value);
      setSlots(iniciales.length > 0 ? iniciales : ['']);
      ultimoEmitidoRef.current = normExterno;
    }
  }, [value]);

  function actualizarSlots(nuevosSlots) {
    setSlots(nuevosSlots);
    const unido = normalizarListaParaEmitir(nuevosSlots);
    ultimoEmitidoRef.current = unido;
    onChange(unido);
  }

  function manejarCambioSlot(idx, nuevoValor) {
    const copia = [...slots];
    copia[idx] = String(nuevoValor || '').toUpperCase();
    actualizarSlots(copia);
  }

  function agregarInstructor() {
    if (disabled) return;
    setSlots((prev) => [...prev, '']);
  }

  function quitarInstructor(idx) {
    if (disabled || slots.length <= 1) return;
    const filtrados = slots.filter((_, i) => i !== idx);
    actualizarSlots(filtrados.length > 0 ? filtrados : ['']);
  }

  return (
    <div className="space-y-2">
      {slots.map((nombre, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            {slots.length > 1 && (
              <span className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                Instructor {idx + 1}
                {idx === 0 && required ? ' *' : ''}
              </span>
            )}
            <AutocompleteInput
              value={nombre}
              onChange={(v) => manejarCambioSlot(idx, v)}
              sugerencias={sugerencias}
              placeholder={
                idx === 0
                  ? 'Escribe las primeras letras (BD) o nombre completo si es externo'
                  : `Instructor ${idx + 1} (BD o externo)`
              }
              className={`w-full rounded-lg border border-itd-navy/20 ${
                compact ? 'px-3 py-2' : 'p-2'
              } text-sm uppercase disabled:bg-gray-100`}
              disabled={disabled}
              required={required && idx === 0}
              mostrarEstadoBD
            />
          </div>
          {!disabled && slots.length > 1 && (
            <button
              type="button"
              onClick={() => quitarInstructor(idx)}
              title={`Quitar Instructor ${idx + 1}`}
              className={`shrink-0 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold px-2.5 py-2 cursor-pointer ${
                slots.length > 1 ? 'mt-4' : ''
              }`}
            >
              ✕
            </button>
          )}
        </div>
      ))}

      {!disabled && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={agregarInstructor}
            className="inline-flex items-center gap-1 rounded-md border border-purple-300 bg-purple-50 hover:bg-purple-100 text-purple-900 px-2.5 py-1 text-[11px] font-bold transition cursor-pointer"
          >
            <span>➕</span>
            <span>Agregar otro instructor</span>
          </button>
          <span className="text-[11px] text-slate-500">
            Para cursos con más de 30 personas; cada instructor recibirá su Reconocimiento individual.
          </span>
        </div>
      )}
    </div>
  );
}
