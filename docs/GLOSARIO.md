# Glosario de términos de negocio

Definiciones básicas para entender el escenario. Si un término técnico no está acá y lo necesitás, decidí con tu criterio y documentalo como supuesto.

## Operación

| Término | Definición |
|---|---|
| **Dron** | Aeronave no tripulada que realiza el vuelo y captura las imágenes. Se identifica por su **número de serie** (`droneSerial`). |
| **Cámara** | Dispositivo del dron que toma las fotos. También tiene número de serie (`cameraSerial`). Puede ser RGB (visible) o térmica. |
| **Inspección** | Vuelo cuyo objetivo es revisar el estado de instalaciones (por ejemplo, locaciones petroleras o líneas eléctricas). |
| **Misión** | Agrupación de trabajo bajo la que se suben las imágenes. Su identificador (`missionId`, un UUID) es el primer segmento de la clave del archivo: `{missionId}/raw/{archivo}`. |
| **Imagen** | Archivo capturado por el dron junto con sus metadatos (posición, fecha, cámara, zoom). Es la entidad central del ciclo de vida. |
| **Evento de subida** | Aviso que se emite cuando un archivo se sube al almacenamiento y que dispara el procesamiento (en producción lo recibe una *lambda*). |
| **`raw` / `processed`** | Carpetas del almacenamiento: `raw` contiene el archivo original; `processed` el resultado del procesamiento. |

## Planificación del vuelo

| Término | Definición |
|---|---|
| **Ruta (de vuelo)** | Recorrido planificado que sigue el dron. Está formada por una secuencia de waypoints y tiene un **tipo de inspección**. |
| **Ruta activa / inactiva** | Una ruta **activa** está habilitada y vigente: sus waypoints se usan para asociar imágenes. Una ruta **inactiva** (deshabilitada o no vigente) no se tiene en cuenta aunque haya waypoints cercanos. |
| **Waypoint** | Punto de la ruta donde el dron debe posicionarse para capturar una imagen. Tiene una posición geográfica y **tags** que describen qué se inspecciona y cómo. Una imagen se asocia al waypoint más cercano a su posición. |
| **Geodata** | Elemento geográfico del catálogo del cliente (un punto, una línea o un área: por ejemplo, una locación o *pad*, un pozo, una línea eléctrica). Un waypoint "con geodata" sabe qué elemento real inspecciona; uno sin geodata no sirve para asociar imágenes. |
| **Tipo de inspección** | Clasifica la ruta. En esta prueba: `oilpad` (locaciones petroleras) y `powerline` (líneas eléctricas). |
| **Tags de waypoint** | Etiquetas del waypoint, agrupadas en cuatro categorías: `route_type` (tipo de ruta), `location_type` (tipo de lugar, ej. `pad`), `asset_type_face` (tipo de activo y/o cara que se captura, ej. `bes`, `pcp`) e `intention_mode` (intención de la captura). |
| **Captura de detalle (`detail`)** | Intención de tomar la imagen de cerca y con foco en un activo concreto. En el simulador se contrapone a `overview`, una captura general del entorno. |

## Activos petroleros (definiciones generales del rubro)

| Término | Definición |
|---|---|
| **Pad (locación)** | Plataforma o explanada donde se concentran uno o varios pozos y sus equipos. |
| **BES** | Bombeo electrosumergible: sistema de extracción con una bomba eléctrica sumergida en el pozo. |
| **PCP** | Bomba de cavidad progresiva: sistema de extracción que usa un rotor helicoidal accionado desde superficie. |
| **AIB** | Aparato individual de bombeo (el equipo conocido como "balancín" o "cigüeñal"). |

## Procesamiento

| Término | Definición |
|---|---|
| **Batch (lote) y buffer** | El buffer agrupa las imágenes de un mismo dron durante una **ventana de tiempo**. Cuando la ventana vence sin nuevas imágenes, se envía **un solo lote** al servicio de IA. |
| **Ventana deslizante** | La ventana del buffer se reinicia cada vez que llega una imagen nueva del mismo dron. |
| **Servicio de IA** | Servicio que analiza las imágenes y devuelve un resultado por imagen. Decide qué servicio específico procesa cada una según la ruta y los tags del waypoint. |
| **Servicio de derrames** | Servicio especializado en detectar derrames de petróleo en el suelo. |
| **Derrame en suelo** | Mancha de hidrocarburo sobre el terreno. Se registra como detección de tipo `OIL_SPILL_TERRAIN`. |
| **RGB / térmica** | RGB es la imagen en luz visible (como una foto común); térmica es la imagen infrarroja que mide temperatura. |
| **Zoom** | Nivel de acercamiento de la cámara al momento de la captura. |
| **Duplicado** | Imagen que coincide con otra recibida antes (mismo dron, cámara, fecha de captura y posición). |

## Detecciones

| Término | Definición |
|---|---|
| **Detección** | Hallazgo que la IA marca sobre una imagen (por ejemplo, un derrame). |
| **Bounding box** | Rectángulo que delimita la zona de la imagen donde se detectó algo. Se define por dos esquinas en píxeles: superior izquierda (`x_top_left`, `y_top_left`) e inferior derecha (`x_bottom_right`, `y_bottom_right`). |
| **`VALIDATION_REQUIRED`** | Estado inicial de una detección creada por la IA: un operador debe revisarla en la plataforma y confirmarla o descartarla. |

## Estados de una imagen

| Estado | Significado |
|---|---|
| `RECEIVED` | La imagen se registró a partir del evento de subida. |
| `ASSOCIATING` | Se validan los metadatos y se verifica si es un duplicado. |
| `WAYPOINT_CHECK` | Se busca el waypoint correspondiente. |
| `WAYPOINT_MATCHED` | Se encontró waypoint; la imagen espera en el buffer. |
| `QUEUED` | La imagen fue enviada a la IA y espera su resultado. |
| `PROCESSED` | La IA devolvió `COMPLETED`. |
| `ERROR` | La IA devolvió `ERROR`. Es terminal. |
| `FAILED` | Falló la validación inicial (por ejemplo, metadatos faltantes). |
| `DUPLICATE` | Se detectó como duplicada y la prevención está activa. |
| `UNASSOCIATED` | No se encontró un waypoint válido para la imagen. |
