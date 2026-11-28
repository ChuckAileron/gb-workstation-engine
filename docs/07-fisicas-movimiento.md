# Físicas y movimiento

La herramienta `Físicas de movimiento` ajusta el comportamiento del personaje en la ROM generada. Puede crear físicas base para el personaje o físicas distintas por animación.

## Campos

| Campo | Valor por defecto en UI | Uso en ROM |
| --- | --- | --- |
| `Nombre de las físicas` | `Físicas principales` | Identificador del elemento; no se usa directamente en C. |
| `Personaje` | Sin selección | Asocia las físicas con un personaje guardado. |
| `Animación asociada` | `Físicas base del personaje` | Permite aplicar valores a una animación concreta. |
| `Input que activa la animación` | `Automático` | Puede enlazar la animación a D-pad o botones. |
| `Tipo de movimiento` | `Plataformas` | `Plataformas` o `Vista superior`. |
| `Velocidad (px / frame)` | 2 | Velocidad máxima horizontal y desplazamiento vertical directo. |
| `Aceleración` | 0.5 | Incremento de velocidad horizontal por frame. |
| `Gravedad` | 0.35 | Aceleración vertical en modo plataformas. |
| `Peso` | 1 | Multiplica la gravedad. |
| `Fuerza de salto` | 4 | Velocidad inicial de salto. |

El selector de personaje muestra `Selecciona el personaje…`. Si no hay personajes, la interfaz indica que primero debe añadirse y guardarse uno.

## Modos

### Plataformas

- `animation_mode = 0`.
- La gravedad se aplica al final de cada frame.
- El personaje aterriza en `floorY = 160 - height`.
- Arriba salta si el personaje está en el suelo y no hay un binding vertical explícito.
- Si hay binding explícito a `D-pad ↑` o `D-pad ↓`, esas teclas desplazan en Y.

### Vista superior

- `animation_mode = 1`.
- La gravedad se fuerza a 0.
- `D-pad ↑` y `D-pad ↓` desplazan al personaje en el eje Y.
- No hay salto por gravedad.

## Conversión a valores C

El generador convierte los campos a enteros:

- Velocidad: entero entre 1 y 8.
- Aceleración: `acceleration × 100`, limitado entre 1 y 255.
- Gravedad: `gravity × weight × 100`, limitado entre 0 y 1000.
- Salto: entero entre 1 y 12.
- Retardo a idle: `idleDelayMs × 60 / 1000`, limitado entre 0 y 600 frames.

Cada animación usa la física cuyo `animationName` coincide. Si no hay una coincidencia, usa la primera física sin `animationName`, considerada física base.

## Movimiento horizontal

La velocidad horizontal se acumula en coma fija con divisor 100:

- `J_LEFT` resta aceleración.
- `J_RIGHT` suma aceleración.
- El resultado se limita a `±speed × 100`.
- El remanente se integra en píxeles cuando alcanza ±100.
- Límites: `8 <= sprite_x <= 168 - width`.

Al soltar las teclas o no pulsar ninguna, la velocidad horizontal se reduce con `velocity × 3 / 4`.

## Movimiento vertical

Cuando la animación actual permite movimiento vertical directo:

- `J_UP` reduce `sprite_y` en `speed` píxeles, con mínimo 16.
- `J_DOWN` aumenta `sprite_y` en `speed` píxeles, con máximo `floorY`.

En plataformas, esta ruta se activa cuando existe al menos un binding explícito a `D-pad ↑` o `D-pad ↓`. El C generado define `#define DIRECTIONAL_VERTICAL 1` en ese caso.

## Salto y gravedad

En modo plataformas:

- Un binding de botón o dirección a una animación cuyo nombre contiene `jump` o `salto` aplica `velocity_y = -(jump × 100)`.
- Mientras `velocity_y < 400`, se suma la gravedad de la animación.
- La velocidad se integra con un remanente divisor 100.
- Al llegar a `floorY`, se fija la posición y se reinician velocidad y remanente.

## Posición inicial

El C generado coloca al personaje en:

```text
startX = floor((160 - width) / 2) + 8
startY = floor((144 - height) / 2) + 16
```

La ROM usa sprites hardware de 8 × 8 y compone los frames más grandes con varios sprites.

## Lectura relacionada

- [Personajes, animaciones y controles](06-personajes-animaciones-controles.md)
- [Build y emulador](08-build-y-emulador.md)
