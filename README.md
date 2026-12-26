# Telemetría de riego

Prototipo de web app (PWA) para ver la humedad del suelo por cuartel y programar riegos.
**Los cuarteles de ejemplo usan sensores simulados.** Los que agrega el usuario se estiman sin sensores, con clima real. Los parámetros de suelo y cultivo son valores de ejemplo, y ni ellos ni la estimación están validados en terreno: debe revisarlos un agrónomo.

## Uso

    npm start     # http://127.0.0.1:5510
    npm test

No tiene dependencias ni paso de compilación. Para instalarla en un teléfono debe publicarse con HTTPS.

## Estructura

| Archivo | Qué hace |
|---|---|
| `js/riego.js` | Cálculo de riego: agua útil, estado, horas, m³ y calendario |
| `js/estimacion.js` | Agua del suelo sin sensores: clima, riegos y calicatas |
| `js/calicata.js` | Dibujo del suelo cortado: capas, poros con agua y raíces |
| `js/clima.js` | Clima por hora y búsqueda de lugares (Open-Meteo) |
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

## Estimación sin sensores

- Parte con el suelo lleno en el último riego completo que indica el usuario y avanza hora a hora
- Resta ETo × Kc, y menos bajo el mínimo, porque la planta consume menos cuando le falta agua
- Suma los riegos anotados y la lluvia aprovechada. Lo que pasa de la capacidad de campo se da por perdido
- La calicata reemplaza lo estimado en su profundidad. Al tacto se usan cinco niveles: 12, 38, 62, 88 y 100 % de agua útil
- El pronóstico de lluvia solo atrasa riegos hasta 7 días. La lluvia anotada por el usuario reemplaza la del clima ese día
- A los 10 días sin comparar con el terreno, la app sugiere una calicata. Es un plazo de partida, sin validar

El clima viene de [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Su plan gratuito es **solo para uso no comercial**: para vender el producto hay que contratar un plan o cambiar de servicio.

## Calicata digital y resumen

- Cada poro azul es agua útil: con 50 % de agua, la mitad de los poros de esa capa está azul. El dibujo es una ayuda visual, no una imagen del suelo real
- "¿Y si no riego?" avanza hasta 10 días solo con el consumo del cultivo y la lluvia esperada, con las mismas reglas de la estimación
- "¿Qué tan bien le acertamos?" compara cada calicata con lo que decía la app justo antes, en puntos de agua útil. Al tacto, la calicata también tiene su propio margen de error
- Agua usada (m³) = horas anotadas × precipitación del equipo × 10 × hectáreas. No viene de un medidor
- "Mandar por WhatsApp" solo abre WhatsApp con el texto escrito; la persona elige el destinatario y lo envía

## Mensaje propuesto para los nodos

    { "nodo": "NODO-01", "t": "2026-12-25T14:00:00Z", "humedad": [24.1, 25.3, 26.0], "bateria": 92, "senal": -88 }

`humedad` va en % volumétrico, en el orden de profundidades del nodo (30, 60 y 90 cm).
