/**
 * Backend de La Casa del Hincha - Fidelidad
 * Copiar este archivo en un proyecto de Google Apps Script propio.
 * No colocar secretos en GitHub ni en el HTML.
 *
 * Script Properties necesarias:
 * KIOSK_PIN            PIN del kiosko
 * ONESIGNAL_APP_ID     ID de la app OneSignal
 * ONESIGNAL_REST_API_KEY  REST API Key privada de OneSignal
 * SPREADSHEET_ID       Se crea al ejecutar setup() si no existe
 */
const ZONA_HORARIA = 'America/Guayaquil';
const TOTAL_SELLLOS = 6;
const INTERVALO_MS = 7 * 24 * 60 * 60 * 1000;
const HOJA = 'Tarjetas';

function setup() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('SPREADSHEET_ID');
  if (!id) {
    const ss = SpreadsheetApp.create('La Casa del Hincha - Registro de Fidelidad');
    id = ss.getId();
    props.setProperty('SPREADSHEET_ID', id);
  }
  const ss = SpreadsheetApp.openById(id);
  let sheet = ss.getSheetByName(HOJA);
  if (!sheet) sheet = ss.insertSheet(HOJA);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['device_id','nombre','sellos','ultimo_sello_ts','actualizado']);
    sheet.setFrozenRows(1);
  }
  Logger.log('Hoja lista: ' + ss.getUrl());
}

function doGet() {
  return salida_({ok:true, servicio:'La Casa del Hincha', estado:'activo'});
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const props = PropertiesService.getScriptProperties();
    const pinGuardado = props.getProperty('KIOSK_PIN');
    if (!pinGuardado) return salida_({ok:false,error:'El PIN aún no está configurado en el servidor.'});
    const validacion = validarPinConBloqueo_(String(data.pin || ''), pinGuardado);
    if (!validacion.ok) return salida_({ok:false,error:validacion.error});
    if (!/^[a-zA-Z0-9_-]{12,100}$/.test(String(data.deviceId || ''))) {
      return salida_({ok:false,error:'Identificador de tarjeta no válido.'});
    }
    const action = String(data.action || '');
    if (!['stamp','reset'].includes(action)) return salida_({ok:false,error:'Acción no válida.'});

    lock.waitLock(15000);
    const ss = SpreadsheetApp.openById(props.getProperty('SPREADSHEET_ID'));
    const sheet = ss.getSheetByName(HOJA);
    if (!sheet) throw new Error('Ejecuta setup() antes de usar el servicio.');
    const rows = sheet.getDataRange().getValues();
    const deviceId = String(data.deviceId);
    let row = -1;
    for (let i=1;i<rows.length;i++) if (String(rows[i][0]) === deviceId) { row=i+1; break; }

    let points, lastStamp;
    if (row < 0) {
      points = Math.max(0, Math.min(TOTAL_SELLLOS, Number(data.localPoints) || 0));
      lastStamp = Math.max(0, Number(data.lastStampTs) || 0);
      row = sheet.getLastRow()+1;
      sheet.getRange(row,1,1,5).setValues([[deviceId,String(data.name || 'Hincha').slice(0,80),points,lastStamp,new Date()]]);
    } else {
      const existing = sheet.getRange(row,1,1,5).getValues()[0];
      points = Math.max(0, Math.min(TOTAL_SELLLOS, Number(existing[2]) || 0));
      lastStamp = Math.max(0, Number(existing[3]) || 0);
    }

    if (action === 'reset') {
      points = 0;
      sheet.getRange(row,2,1,4).setValues([[String(data.name || 'Hincha').slice(0,80),points,lastStamp,new Date()]]);
      return salida_({ok:true,points,lastStampTs:lastStamp});
    }

    const dia = Number(Utilities.formatDate(new Date(), ZONA_HORARIA, 'u'));
    if (dia !== 6 && dia !== 7) return salida_({ok:false,error:'Los sellos solo se pueden ingresar sábados y domingos, hora de Ecuador.'});
    if (points >= TOTAL_SELLLOS) return salida_({ok:false,error:'La tarjeta ya completó los 6 sellos.'});
    const restante = lastStamp + INTERVALO_MS - Date.now();
    if (restante > 0) return salida_({ok:false,error:'Aún no se cumplen los 7 días desde el último sello.'});

    points++;
    lastStamp = Date.now();
    sheet.getRange(row,2,1,4).setValues([[String(data.name || 'Hincha').slice(0,80),points,lastStamp,new Date()]]);
    let push = 'omitida';
    if ([4,5,6].includes(points)) push = enviarAviso_(props,deviceId,points);
    return salida_({ok:true,points,lastStampTs:lastStamp,push});
  } catch (err) {
    return salida_({ok:false,error:String(err && err.message || err)});
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function enviarAviso_(props, deviceId, points) {
  const appId = props.getProperty('ONESIGNAL_APP_ID');
  const apiKey = props.getProperty('ONESIGNAL_REST_API_KEY');
  if (!appId || !apiKey) return 'pendiente_configuracion';
  const body = {
    app_id: appId,
    target_channel: 'push',
    include_aliases: { external_id: [deviceId] },
    headings: { es: 'La Casa del Hincha ⚽' },
    contents: { es: points === 6 ? '¡Completaste tus 6 sellos! Ya puedes reclamar tu premio.' : '¡Vas muy bien! Ya tienes ' + points + ' de 6 sellos.' },
    url: 'https://lacasadelhincha.github.io/fidelidad/'
  };
  try {
    const response = UrlFetchApp.fetch('https://api.onesignal.com/notifications', {
      method:'post',
      contentType:'application/json',
      headers:{Authorization:'Key ' + apiKey},
      payload:JSON.stringify(body),
      muteHttpExceptions:true
    });
    return response.getResponseCode() >= 200 && response.getResponseCode() < 300 ? 'enviada' : 'error_api';
  } catch (_) { return 'error_envio'; }
}

function validarPinConBloqueo_(pin, guardado) {
  const cache = CacheService.getScriptCache();
  if (cache.get('lch_pin_bloqueado')) return {ok:false,error:'Acceso temporalmente bloqueado. Intenta más tarde.'};
  if (!comparar_(pin, guardado)) {
    const intentos = Number(cache.get('lch_pin_intentos') || 0) + 1;
    cache.put('lch_pin_intentos', String(intentos), 600);
    if (intentos >= 5) {
      cache.put('lch_pin_bloqueado', '1', 900);
      cache.remove('lch_pin_intentos');
      return {ok:false,error:'Se bloquearon temporalmente los intentos de PIN por seguridad.'};
    }
    return {ok:false,error:'PIN incorrecto. Intentos restantes: ' + (5 - intentos)};
  }
  cache.remove('lch_pin_intentos');
  return {ok:true};
}
function comparar_(a,b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i=0;i<a.length;i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function salida_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
