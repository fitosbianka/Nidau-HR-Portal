// Angaben der Praxis für das Personalblatt (Logo, Firma, Webseite), alles
// aus der Praxis Konfiguration und dem Logo dieser Installation.

import { PRAXIS } from '@/config/praxis'
import { LOGO_PNG_BASE64 } from './pdf/logo-base64.mjs'

export const PERSONALBLATT_PRAXIS = {
  firma: PRAXIS.firma,
  kurz: PRAXIS.name,
  domain: PRAXIS.domain,
  logoPngBase64: LOGO_PNG_BASE64 as string,
}
