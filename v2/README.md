# Mediodía

Versión 2 de [MiTechoRentable](../README.md), la plataforma que el equipo RootWave hizo en la TINKU Hackathon 2026. Simula la operación de 212 plantas solares en Colombia: se ve qué genera cada una, qué se daña, cuánta plata se pierde y qué contratos no van a cumplir.

![La flota a las 11:30 de la mañana](docs/flota.jpg)

## Por qué existe

El reto original era real: una empresa con más de 200 plantas de marcas distintas no puede revisarlas a mano, y se entera tarde de las fallas. La primera versión mostró cómo se verían los tableros, con datos fijos por pantalla.

Esta versión pone física detrás de los números. Hay un sol, nubes que se mueven, paneles con su curva eléctrica e inversores. Las fallas cambian las medidas y un detector tiene que descubrirlas sin saber qué pasó. No necesita servidor, base de datos ni usuarios: abre y funciona.

## Recorrido

**Planta en 3D.** El sol está donde estaría a esa hora. Toca una fila de paneles para medirla o provoca una falla y mira cómo la encuentran.

![Planta industrial con un string desconectado y otro con sombra](docs/planta.jpg)

**Medidas.** La curva I-V del string elegido contra la que tendría sano. Aquí se ve el escalón que deja una sombra cuando actúan los diodos de bypass.

![Curva I-V con sombra](docs/medidas.jpg)

**Alertas.** Ordenadas por la plata que se pierde cada hora, con la evidencia y qué hacer.

![Alertas activas](docs/alertas.jpg)

**Contratos.** Proyección de fin de mes, compensación estimada e informe por planta.

![Contratos en riesgo](docs/contratos.jpg)

**En el celular.**

<img src="docs/celular.jpg" width="300" alt="La planta en un celular">

## Cómo está hecho

React, TypeScript, Vite y three.js. La simulación no depende de la interfaz y vive en `src/sim/`:

| Archivo | Qué hace |
|---|---|
| `sky.ts` | Posición del sol, nubes e irradiancia en el plano de los paneles |
| `electrical.ts` | Curva I-V de un panel de 550 W, strings en serie y diodos de bypass |
| `fleet.ts` | Las 212 plantas, sus marcas y cómo llama cada marca a sus datos |
| `plant.ts` | Lecturas de cada inversor en un minuto dado, con ruido de medición |
| `detector.ts` | Reglas de diagnóstico. Solo recibe lecturas, nunca las fallas simuladas |
| `simulation.ts` | El día minuto a minuto, alertas, cuadrillas y cambio de día |
| `contracts.ts` | Cumplimiento, proyección y compensación |

El azar es repetible: el mismo día da siempre el mismo clima y las mismas fallas.

### Cómo detecta

Cada minuto compara lo medido con lo que la planta debería dar con esa luz y esa temperatura. Como una nube baja las dos cosas, no dispara alertas. Una regla debe cumplirse 3 o 4 lecturas seguidas antes de avisar. Las pruebas comprueban que las seis fallas se reconocen en menos de 5 minutos y que un día completo no produce alertas falsas.

## Instalar y probar

Necesitas Node.js 22 o más nuevo.

```bash
git clone https://github.com/anidroid1184/Hackaton.git
cd Hackaton/v2
npm install
npm run dev      # abre la dirección que muestra
npm test         # pruebas de la simulación
npm run build    # deja el sitio listo en dist/
```

## Haz tu propia versión

- **Otras plantas:** cambia `CITIES` y `NAMES` en `src/sim/fleet.ts`.
- **Otro panel:** cambia los datos de placa de `MODULE` en `src/sim/electrical.ts`.
- **Otras reglas:** edita `inspect` y `CONFIRM` en `src/sim/detector.ts`, y corre las pruebas.
- **Otras fallas del día:** `faultsOfDay` en `src/sim/faults.ts`.

## Qué es supuesto

Las plantas, los clientes, el clima, las tarifas y los contratos son inventados. El modelo eléctrico es una aproximación para entender y probar, no para dimensionar una instalación. El factor de CO₂ (0,16 kg/kWh) y la disponibilidad mínima (97 %) son supuestos que están en `src/sim/contracts.ts`. No se conecta todavía a inversores reales.

## Planes

- Leer datos reales con el backend de la primera versión, que ya traduce formatos de fabricantes.
- Guardar cuentas, historial y alertas en un servicio web.
- Agregar baterías y consumo de cada cliente.
- Seguir mejorando el diseño.

## Créditos

Idea y primera versión: equipo RootWave (Juan Sebastian Valencia Londoño, Isabel Allssia Palacio Parra y Santiago Vera Loaiza), TINKU Hackathon 2026. Contorno de Colombia: Natural Earth, dominio público. Licencia MIT, ver [`LICENSE`](../LICENSE).
