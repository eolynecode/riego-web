// Valores iniciales para crear cuarteles. Son referenciales: deben ajustarse con
// análisis de suelo, datos del equipo y criterio agronómico.
export const SUELOS = {
  Arenoso: { cc: 12, pmp: 5 }, 'Franco arenoso': { cc: 20, pmp: 9 }, Franco: { cc: 27, pmp: 13 },
  'Franco limoso': { cc: 30, pmp: 15 }, 'Franco arcilloso': { cc: 33, pmp: 19 }, Arcilloso: { cc: 37, pmp: 22 },
};
export const CULTIVOS = {
  Cerezos: { kc: 1, raiz: 90, agotamiento: 40 }, Nogales: { kc: 1.1, raiz: 110, agotamiento: 45 },
  'Uva de mesa': { kc: .85, raiz: 80, agotamiento: 35 }, Paltos: { kc: .85, raiz: 60, agotamiento: 40 },
  Manzanos: { kc: .95, raiz: 90, agotamiento: 45 }, Cítricos: { kc: .65, raiz: 90, agotamiento: 50 },
  Tomates: { kc: 1.15, raiz: 70, agotamiento: 40 }, Maíz: { kc: 1.2, raiz: 100, agotamiento: 50 },
};
export const RIEGOS = {
  Goteo: { mojado: 45, eficiencia: 90, precipitacion: 2 }, Microaspersión: { mojado: 70, eficiencia: 85, precipitacion: 3 },
  Aspersión: { mojado: 100, eficiencia: 75, precipitacion: 6 }, Surcos: { mojado: 80, eficiencia: 55, precipitacion: 10 },
};
