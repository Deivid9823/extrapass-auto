# Extra Pass · Instagram automático

Este repositorio publica solo en @extrapass.hoop cada día (7 reels por semana) y fabrica el contenido nuevo sin que tengas que tocar nada.

Cada día sale un reel, alternando los dos formatos que mejor funcionan:

- **Cobertura:** cómo atacar una defensa del bloqueo directo (show, drop, cambio, ice o 2x1).
- **Lectura, «¿Y tú qué harías? A/B/C»:** la jugada se para, tres opciones, cuenta atrás y respuesta, por episodios. Los pares salen en 3D y los impares en la pizarra 2D, para comparar hasta el 15 de enero.

Las jugadas sueltas se dejaron de generar el 23/12/2026: tenían la mitad de vistas.

Los reels llevan voz automática (Piper, castellano, sin conexión ni claves) y subtítulos palabra a palabra. Todos los textos acaban pidiendo comentar «PIZARRA»: a quien comente, mándale el enlace de la jugada por mensaje directo.

Todo sale de las jugadas reales de `app/pizarra.html`, con los dibujos de la propia app y los textos y fuentes de cada ficha.

## Cómo funciona

- `.github/workflows/publicar.yml`: publica un post al día, el más antiguo pendiente de `contenido/calendario.json`, en la primera ejecución entre las 8:00 y las 23:59 (España). GitHub lanza solo unas pocas al día y a horas al azar: si un día falla, la cola se corre y no se pierde nada. Apunta lo publicado en `contenido/publicados.json` y, antes de publicar, comprueba en Instagram que no esté ya.
- `.github/workflows/generar.yml`: cada domingo comprueba si queda contenido para menos de 2 semanas y, si es así, genera 4 semanas más.
- `.github/workflows/informe.yml`: cada lunes deja en `informes/` los números de los últimos 28 días, qué tipo de post funciona mejor y cuántos quedan en cola.
- Las imágenes y vídeos se sirven desde GitHub Pages, que es de donde Instagram los descarga.

Si algo falla, GitHub te manda un email con el error.

## Puesta en marcha (una sola vez, unos 30 minutos)

### 1. Subir esta carpeta a GitHub
1. Crea una cuenta en github.com si no tienes.
2. **New repository** → nombre `extrapass-auto` → **Public** (GitHub Pages gratis solo funciona con repositorios públicos) → Create.
3. **uploading an existing file** → arrastra todo el contenido de esta carpeta (incluida la carpeta oculta `.github`) → Commit.
   Si el navegador no deja subir `.github`, usa GitHub Desktop: File → Add local repository → Publish.

### 2. Activar GitHub Pages
**Settings → Pages → Source: Deploy from a branch → main / (root) → Save.**
Al cabo de un minuto te da una dirección como `https://TU-USUARIO.github.io/extrapass-auto`.

**Settings → Secrets and variables → Actions → pestaña Variables → New repository variable:**
- Nombre `BASE_URL`, valor la dirección de arriba (sin barra al final).

### 3. Permiso de Instagram (token)
1. Tu Instagram tiene que ser profesional (ya lo es).
2. Entra en developers.facebook.com → **My Apps → Create app** → tipo **Business** (o «Otro → Empresa»).
3. Añade el producto **Instagram** → **API setup with Instagram business login**.
4. En «Generate access tokens», **Add account** con @extrapass.hoop y pulsa **Generate token**. Inicia sesión tú en Instagram y copia el token.
5. En GitHub: **Settings → Secrets and variables → Actions → Secrets → New repository secret:** nombre `IG_TOKEN`, valor el token.

El token actual es permanente: no hay que renovarlo. Para que el informe incluya vistas, alcance y guardados, el token tiene que tener el permiso `instagram_business_manage_insights`: actívalo en la app de Meta, genera el token otra vez y cambia el secreto `IG_TOKEN`.

Si algún día usas un token de 60 días, `token.yml` lo renueva a mano (**Actions → Renovar token de Instagram → Run workflow**).

### 4. Prueba
**Actions → Publicar en Instagram → Run workflow**, con «Solo comprobar» marcado y una fecha del calendario. Tiene que decir el nombre de la cuenta y cuántos archivos encuentra, sin publicar nada.
Si sale bien, ya está: desde ese momento publica solo.

## Cosas útiles

- **TikTok:** abre `https://deivid9823.github.io/extrapass-auto/tiktok.html` en el móvil: tienes el reel del día para descargar y el texto para copiar. Se sube a mano con un sonido en tendencia.

- **Ver qué sale y cuándo:** `contenido/calendario.json`. Cada post está en su carpeta, con `texto.txt` (el pie de foto).
- **Quitar o cambiar un post:** edita su `texto.txt`, cambia sus imágenes, o borra su entrada de `calendario.json`.
- **Generar ya más semanas:** Actions → Generar contenido → Run workflow.
- **Pausar todo:** Actions → Publicar en Instagram → ⋯ → Disable workflow.
- **Nueva versión de la app:** sustituye `app/pizarra.html` y el contenido nuevo usará las jugadas nuevas.
- **Música:** la API de Instagram no deja poner canciones de su biblioteca, así que los reels se publican sin música. Si un reel concreto lo quieres con música, borra su entrada del calendario y súbelo tú desde la app.
- Instagram permite hasta 100 publicaciones al día por API: con una sobra.
- **Pruebas:** `python -m unittest discover -s tests`.
