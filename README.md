# Telemetría de riego

Prototipo de web app (PWA) para ver la humedad del suelo por cuartel y programar riegos.
**Todos los datos son simulados.** Los parámetros de suelo y cultivo son valores de ejemplo: un agrónomo debe validarlos.

## Uso

    npm start     # http://127.0.0.1:5510
    npm test

No tiene dependencias ni paso de compilación. Para instalarla en un teléfono debe publicarse con HTTPS.

## Estructura

| Archivo | Qué hace |
|---|---|
| `js/riego.js` | Cálculo de riego: agua útil, estado, horas, m³ y calendario |
| `js/datos.js` | Única puerta de datos. Aquí se conecta el servidor real |
| `js/referencias.js` | Valores iniciales de suelos, cultivos y sistemas de riego |
| `js/simulador.js` | Campo simulado. Se elimina con sensores reales |
| `js/app.js` | Pantallas |
| `js/grafico.js` | Gráficos |
| `css/estilos.css` | Colores, tipografía y diseño, en claro y oscuro |
| `fuentes/` | Figtree (licencia SIL OFL 1.1) |
| `sw.js` | Funcionamiento sin conexión |

## Cálculo

- Agua útil (mm) = (capacidad de campo − marchitez) / 100 × profundidad de raíces × fracción de suelo mojado
- Mínimo = 100 % − agotamiento permitido
- Consumo diario = ETo × Kc
- Días hasta regar = agua sobre el mínimo / consumo diario
- Horas de riego = déficit / eficiencia / precipitación del equipo
- Volumen (m³) = lámina bruta (mm) × 10 × hectáreas

- Lluvia aprovechada = lluvia × 80 % × fracción de suelo mojado
- Turnos: cada día se atiende primero al cuartel con menos días de margen, dentro de las horas y los cuarteles simultáneos permitidos. Se adelantan riegos hasta 4 días solo si así menos cuarteles bajan del mínimo

No considera salinidad, pedregosidad ni el caudal máximo del sistema: "cuarteles a la vez" supone que cualquier combinación se puede regar junta.

## Mensaje propuesto para los nodos

    { "nodo": "NODO-01", "t": "2026-12-25T14:00:00Z", "humedad": [24.1, 25.3, 26.0], "bateria": 92, "senal": -88 }

`humedad` va en % volumétrico, en el orden de profundidades del nodo (30, 60 y 90 cm).
