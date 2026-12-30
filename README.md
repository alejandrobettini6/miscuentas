# MisCuentas

Aplicación web minimalista para registrar gastos personales (Blanco / Barrani), optimizada para iPhone.

Stack: React + TypeScript + Vite + Tailwind. Persistencia local por defecto. Supabase listo para conectar después.

---

## Requisitos

- **Node.js 20 o superior** (recomendado LTS)
- npm (viene con Node)

Comprobá la versión:

```bash
node -v
npm -v
```

Si no tenés Node: instalalo desde https://nodejs.org

---

## Cómo correrlo en local (paso a paso)

### 1. Abrí la carpeta del proyecto

```bash
cd /Users/ale/MISCUENTAS
```

### 2. Instalá dependencias (solo la primera vez, o si cambia `package.json`)

```bash
npm install
```

### 3. Variables de entorno

Debe existir el archivo `.env` en la raíz del proyecto con:

```env
VITE_SUPABASE_URL=https://yssobjxxfweyfodvexjw.supabase.co
VITE_SUPABASE_ANON_KEY=tu_anon_key
VITE_DATA_MODE=local
```

- `VITE_DATA_MODE=local` → la app funciona **sin** configurar Supabase (datos en el navegador).
- Cuando configures Supabase, cambiá a `VITE_DATA_MODE=supabase`.

Si no tenés `.env`, copiá el ejemplo:

```bash
cp .env.example .env
```

### 4. Arrancá el servidor de desarrollo

```bash
npm run dev
```

### 5. Abrí la app en el navegador

Vite imprime una URL, normalmente:

```text
http://localhost:5173
```

Abrila en Chrome o Safari.

### 6. Login en modo local

En modo local **cualquier email y contraseña no vacíos** funcionan. Ejemplo:

- Email: `ale@test.com`
- Password: `123456`

La sesión queda guardada hasta que uses **Cerrar sesión** en el menú.

### 7. Probar desde el iPhone (misma Wi‑Fi)

1. En la Mac, con `npm run dev` corriendo, anotá la IP local:

```bash
ipconfig getifaddr en0
```

2. En la terminal de Vite debería aparecer también algo como `http://192.168.x.x:5173`.
3. En el iPhone, abrí Safari y entrá a esa URL.
4. Si no carga: en `vite.config.ts` no hace falta cambiar nada; corré:

```bash
npm run dev -- --host
```

y usá la URL de red que muestre Vite.

---

## Scripts útiles

| Comando | Qué hace |
|--------|----------|
| `npm run dev` | Servidor local |
| `npm run build` | Build de producción |
| `npm run preview` | Previsualiza el build |
| `npm test` | Tests de lógica de negocio |

---

## Qué podés validar ya

- Login (modo local)
- Resumen: disponible, barra, total gastado, colores
- Tabs Blanco / Barrani (independientes)
- Registrar gasto en categoría fija (teclado numérico, sin botón Guardar)
- Toggle **USD / ARS** al cargar importe
- Otros (≤ 150 USD) y Otros Grandes (> 150 USD con nombre)
- Editar / eliminar solo el último movimiento de cada fila
- Deshacer 15 segundos (sigue contando en background)
- Menú: cotizaciones, límite, export CSV / Logs / JSON
- Reset Mes (doble confirmación; no borra configuración)

El período de gastos **no se corta por calendario**: acumula hasta que hagas **Reset Mes**.

---

## Supabase Auth (reset password + Google)

### URL Configuration (Supabase Dashboard)

**Authentication → URL Configuration**

- **Site URL:** `https://alejandrobettini6.github.io/miscuentas/`
- **Redirect URLs:**
  - `http://localhost:5173/**`
  - `http://192.168.*.*:5173/**`
  - `https://alejandrobettini6.github.io/miscuentas/**`

### Restablecer contraseña

1. Login → **¿Olvidaste tu contraseña?**
2. Ingresá email → Supabase envía link
3. Abrí el link → pantalla **Nueva contraseña**

### Login con Google

**Google Cloud Console → OAuth consent screen**

- **App name:** `MisCuentas`
- **Privacy policy:** `https://alejandrobettini6.github.io/miscuentas/privacy.html`

**Google Cloud Console → Credentials → OAuth 2.0 Client ID (Web)**

- **JavaScript origins:** `http://localhost:5173`, `https://alejandrobettini6.github.io`
- **Redirect URI:** `https://TU_PROYECTO.supabase.co/auth/v1/callback`

**Supabase → Authentication → Providers → Google**

- Enable + Client ID + Client Secret de Google

Nota: el subdominio `*.supabase.co` que aparece en la pantalla de Google **no es un secreto**; es el identificador público del proyecto. Para ocultarlo por completo se necesita Custom Domain de Supabase (de pago).

---

## Integración con Mercado Pago

La integración consulta pagos aprobados con tarjeta o QR al iniciar la app. Las transferencias P2P quedan excluidas. Los pagos detectados se pueden aceptar, editar o rechazar; si cerrás el modal quedan en **Pendientes de Mercado Pago**.

Si el QR se paga con tarjeta de crédito, el pendiente conserva el canal QR y marca el medio como tarjeta de crédito (`payment_type_id`). Si el pago es en varias cuotas, no se registra el total de una vez: se guarda el valor de cada cuota, una en cada mes a partir del mes del pago. Los cobros con tarjeta por checkout o POS se importan como gasto cuando Mercado Pago ya los aprobó. La app no cobra ni pide datos de tarjeta: solo registra gastos que ya ocurrieron.

Si ya aplicaste `supabase/migration_mercadopago.sql`, ejecutá también `supabase/migration_mercadopago_installments.sql` y volvé a desplegar `mercadopago-sync`.

Para revisar qué manda Mercado Pago en pagos de prueba, ejecutá `supabase/migration_mp_test_payloads.sql` y volvé a desplegar `mp-sync` y `mercadopago-sync`. Esa tabla solo guarda el JSON sanitizado cuando el pago o la cuenta es de prueba. No aplica a cobros reales de producción.

### Preparar Supabase

1. Configurá `VITE_DATA_MODE=supabase` en el entorno de la app y asegurate de que Supabase Auth esté habilitado.
2. Ejecutá `supabase/migration_mercadopago.sql` en el SQL Editor si todavía no lo hiciste. El modo de prueba de abajo no necesita la migración OAuth.
3. Instalá Supabase CLI y vinculá el proyecto con `supabase link --project-ref TU_PROJECT_REF`.
4. Generá una llave de cifrado de 32 bytes con `openssl rand -base64 32`. Guardala como secreto de Edge Functions junto con los orígenes permitidos:

```bash
supabase secrets set MP_TOKEN_ENCRYPTION_KEY='PEGAR_LLAVE_GENERADA' ALLOWED_ORIGINS='https://alejandrobettini6.github.io,http://localhost:5173'
```

Para probar con tu compradora sin OAuth, guardá el **User ID numérico** de la cuenta compradora de prueba como secreto de Edge Functions. El modo de prueba usa el Access Token del vendedor que recibe tu QR y filtra los pagos de esa compradora:

```bash
supabase secrets set MP_TEST_BUYER_ID='ID_NUMERICO_DE_LA_COMPRADORA'
```

Supabase provee `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` a las Edge Functions. No agregues access tokens al repo, al `.env` del frontend o a variables `VITE_*`.

5. Desplegá las funciones:

```bash
supabase functions deploy mercadopago-connect
supabase functions deploy mercadopago-sync
supabase functions deploy mercadopago-review
supabase functions deploy mercadopago-disconnect
```

### Vincular la cuenta

En **Configuración → Mercado Pago**, pegá el Access Token de prueba de la cuenta vendedora que recibe el QR. La app lo valida en el servidor y lo guarda cifrado. Después pagá ese QR con la cuenta compradora de prueba y tocá **Sincronizar ahora**. La app importará el pago como pendiente si el `payer.id` coincide con `MP_TEST_BUYER_ID`.

Este modo permite probar pagos a los QR de la cuenta vendedora conectada. No representa el historial completo de compras de la cuenta compradora ni detecta pagos que esa compradora hizo en otros comercios. La integración OAuth de comprador queda aparte y requiere credenciales OAuth sandbox que Mercado Pago exponga para la aplicación.

---

## Reportes trimestrales

Al cumplirse la fecha configurada (por defecto el día 10 de abril, julio, octubre y enero) la app arma un reporte del trimestre calendario cerrado. Si hay una API key de Gemini u OpenAI, el análisis lo hace ese proveedor; si no, usa reglas locales.

En modo Supabase, ejecutá `supabase/migration_quarterly_reports.sql` y desplegá:

```bash
supabase functions deploy ai-credentials
supabase functions deploy quarterly-report-ai
```

La API key se guarda cifrada. Podés reutilizar `MP_TOKEN_ENCRYPTION_KEY` o definir `AI_TOKEN_ENCRYPTION_KEY`.

---
