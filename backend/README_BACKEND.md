# Activar backend seguro de La Casa del Hincha

La aplicación ya incluye la validación de fin de semana en hora de Ecuador, la llamada al servidor, la integración inicial del SDK de OneSignal y un service worker separado para OneSignal.

## 1. Crear el backend en Google Apps Script

1. Abre https://script.google.com/ con la cuenta de Google que administrará el kiosko.
2. Crea un proyecto nuevo.
3. Abre el archivo `Code.gs` de este repositorio y copia todo su contenido al editor de Apps Script.
4. Guarda el proyecto.
5. En el selector de funciones, elige `setup` y pulsa **Ejecutar**. Autoriza el acceso a Google Sheets.
6. En **Configuración del proyecto → Propiedades de secuencia de comandos**, crea estas propiedades:

| Propiedad | Valor |
|---|---|
| `KIOSK_PIN` | El PIN nuevo que proporcionó el propietario |
| `ONESIGNAL_APP_ID` | El App ID de la aplicación OneSignal |
| `ONESIGNAL_REST_API_KEY` | La REST API Key privada de OneSignal |
| `SPREADSHEET_ID` | Se crea automáticamente al ejecutar `setup()` |

**No publiques estos valores ni los pegues en GitHub.** La REST API Key y el PIN deben permanecer en las propiedades privadas del proyecto de Apps Script.

## 2. Publicar el servicio

1. En Apps Script pulsa **Implementar → Nueva implementación**.
2. Tipo: **Aplicación web**.
3. Ejecutar como: **Yo**.
4. Quién tiene acceso: **Cualquier persona**.
5. Pulsa **Implementar**, autoriza si lo solicita y copia la URL que termina en `/exec`.

La aplicación web debe estar disponible para recibir solicitudes anónimas porque GitHub Pages no inicia sesión en Google. El PIN se valida en el servidor y las operaciones quedan registradas en la hoja privada.

## 3. Conectar la URL con la aplicación

En `index.html`, busca:

```js
const API_URL='CONFIGURAR_URL_APPS_SCRIPT';
```

Sustituye el texto `CONFIGURAR_URL_APPS_SCRIPT` por la URL `/exec` que te entregó Google Apps Script. Conserva las comillas. Guarda el archivo en GitHub.

## 4. Comprobar OneSignal

- En OneSignal, confirma que Web continúa como plataforma activa.
- La aplicación ya carga el SDK Web v16 y usa el worker `/fidelidad/push/onesignal/OneSignalSDKWorker.js`.
- La REST API Key se configura solo en las propiedades privadas de Apps Script.
- En el celular del cliente, abre la tarjeta y pulsa **Activar notificaciones**. Acepta el permiso del navegador.

## Reglas aplicadas

- El servidor acepta sellos solo sábado o domingo según `America/Guayaquil`.
- El servidor aplica el límite de un sello cada 7 días y el máximo de 6.
- El PIN se valida en el servidor; no está incluido en el HTML público.
- El reinicio de tarjeta también exige validación del servidor y conserva la fecha del último sello.
- La consulta de la tarjeta sigue disponible sin conexión. Para añadir o reiniciar sellos se exige conexión a Internet.

## Importante antes de usar

La aplicación no podrá registrar sellos hasta que se despliegue Apps Script y se sustituya la URL de configuración. Después de desplegar, prueba primero con una tarjeta de prueba y confirma que la hoja central registra el sello y que el servidor rechaza un intento entre semana.
