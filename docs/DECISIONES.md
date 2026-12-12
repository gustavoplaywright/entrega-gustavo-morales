# Decisiones, uso de IA y visión de calidad

## 1. Decisiones principales

### Patrones dediseño

- **Decisión:** Preferí utilizar un patron de diseño de page object model para la UI
- **Alternativas descartadas:** Descarté utilizar otros patrones ya que no había autenticación de seguridad por realizar.

### Probar el simulador real y mantener determinista la IA

- **Decisión:** tratar la ingesta, asociación, buffer, historial y consultas propias como caja negra y probar sus endpoints reales. Usar los nombres de archivo previstos por el simulador (`spill`, `error`, `silent`) para obtener respuestas de IA repetibles.
- **Alternativas descartadas:** mockear endpoints internos, almacenamiento o buffer. Eso ocultaría fallas de integración dentro del flujo que se quiere validar. Tampoco se depende de un modelo de IA externo, cuyos resultados harían inestables las aserciones.

### Aislar el estado y esperar condiciones observables

- **Decisión:** las suites de flujo limpian el simulador antes y después de cada caso; el smoke lo reinicia antes de cada prueba. Se configuran demoras y TTL cuando el escenario lo requiere y se usan identificadores/datos controlados. La ejecución local no usa `--parallel`. Los cambios de estado se esperan mediante polling, no con pausas fijas.
- **Alternativas descartadas:** compartir datos entre casos, habilitar ejecución paralela sobre el estado global del simulador o sincronizar con pausas fijas, que son frágiles ante variaciones de tiempo.

### Priorizar riesgo funcional y separar rendimiento

- **Decisión:** priorizar ingesta, asociación, prevención de duplicados, batching, elegibilidad de detección y transiciones de estado.
- **Alternativas descartadas:** distribuir el esfuerzo uniformemente entre todos los escenarios o incluir una prueba de “8.000 imágenes por día” en la suite funcional sin definir picos.

## 2. Qué haría con un día más
*Qué agregarías o mejorarías y por qué en ese orden.*
Dedicaría mas tiempo a encontrar o forzar bugs.
Dedicaría mas tiempo a la estructura de los datos, aplicaría mas patrones de diseño para mejorar la estetica y la lectura de los scripts.
Propondría casos de uso para la concurrencia.
Subiría imagenes reales para pruebas mas eficientes.
Me concentraría mas en las pruebas de detección de derrames para ver bien en detalle como es que evalúa y como puedo hacer en una prueba real que coincidan los pixeles para las coordenadas x e y.
En ese orden porque sirve para ampliar la busqueda de defectos y despues para mejorar la base de pruebas que sirva para sumar escenarios mas complejos y realistas.



## 3. Uso de IA (obligatorio)
- **Herramientas usadas:**
Utilicé Claude, Copilot y Gemini
- **Para qué las usé:**
Usé copilot para escribir los test automatizados y ejecutar las pruebas y capturas de evidencia también para generar el api contract y algunos test de validacion.
También usé Copilot para migrar codigo de playwright a Cypress. Lo comencé en playwright ya que tiene la capacidad de poder ejecutar tests individuales sin necesidad de ejecutar la suite o el archivo con varios tests, esto me ayudó a validar uno por uno y agregar o quitar aserciones. Luego la migración de codigo se realizó con tests estables.
Usé copilot para correr la ejecución de los test y ver que pasen bien como asi también generar el informe que fallaba.
Usé claude para analizar el requerimiento, desmenuzarlo y crear un prompt para pasarle a copilot y que tenga datos ya digeridos para la toma de decisiones.
Usé Gemini para despejar algunas dudas sobre ambigüedades y también para ejecutar pruebas y buscar defectos de las ejecuciones en gitActions.
para verificarlo se puede ingresar codigo falso 'cy.wrap('ESTADO_ACTUAL').should('eq', 'ESTADO_ESPERADO_ERRONEO');' para forzar el error o bien revisar la ejecución #6 del workflow en gitActions: 'forzar error para ver si gemini evalua'.
También utilicé la IA para aplicar las plantillas y formatear mis hallazgos, supuestos y plan para que sea acorde a lo solicitado.
Utilicé a copilot para que recorra el proyecto nuevamente buscando información duplicada u obsoleta que haya quedado luego de agregar datos.
- **Qué corregí, descarté o validé a mano:**
A mano corregí la estructura de los test, fui dividiendo entre riesgosos, duplicados y los demas de API. 
Separar la estructura de pruebas de API y WEB.
Validé que los tests cumplan realmente con el requerimiento y con las condiciones, por ejemplo distancia de hasta 1 m, geodata y ruta activa.
Cubrir metadatos de asociación ausentes y el comportamiento de duplicados con la prevención activada o desactivada.
Verificar el contrato de ingesta: formato de la key, UUID, extensiones aceptadas, archivos ignorados
Incorporar tests integrado partiendo de la ingesta de api hasta la validación de la imagen en el frontend.
Validé la estructura de la arquitectura creada.
Validé a mano envíos a traves de postman y validar que existan tests que apliquen a cada prueba del requerimiento.
Validación de endpoints
Validación de envío de datos a traves de la UI
Validación de los campos
Validación del ciclo de vida completo de las imagenes
Validación de la imagen que detecta derrames
Validación manual también de cambios de estados y su estados terminales



## 4. Pregunta abierta
*Si fueras responsable de la calidad de este flujo en producción, ¿qué 3 riesgos te preocupan y cómo los monitoreás?*
De lo que vi y analicé me preocupa lo siguiente:
Pérdida o mezcla de imágenes en el buffer por dron: Con 8.000 imágenes diarias en ráfagas, un batch incompleto o con drones mezclados corrompe el análisis, y la ventana deslizante podría no despachar nunca si el dron sube sin pausa y para monitorearlo controlo que no se pierda ninguna imagen en el camino. Comparo tres números: cuántas imágenes llegaron, cuántas se enviaron a la IA y cuántas recibieron resultado. Si no coinciden, salta una alerta

Una asociación incorrecta de waypoint: Una imagen mal asociada nunca llega al servicio de derrames y lo monitorearía con un porcentaje diario de
UNASSOCIATED y FAILED, con alerta ante saltos bruscos.

Acumulación o demoras de procesamiento: Que haya batches vencidos o que la latencia sea muy alta para monitorear reviso cada minuto cuánto hace que está esperando la imagen más vieja en QUEUED y si hay batches que ya vencieron sin despacharse.