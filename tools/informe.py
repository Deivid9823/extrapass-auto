"""Informe semanal de Instagram: cómo van los últimos posts (visualizaciones, alcance, me gusta,
comentarios, guardados y compartidos). No guarda nombres de quien comenta, solo números.

Lo ejecuta GitHub Actions cada lunes (.github/workflows/informe.yml) y deja el resultado en
informes/AAAA-MM-DD.md y en el resumen de la ejecución. Usa el mismo IG_TOKEN que publicar.py.
Si el token no tiene permiso de estadísticas (instagram_business_manage_insights), lo dice y
sigue con los números públicos (me gusta y comentarios)."""
import json, os, statistics, sys, datetime, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import publicar as P

METRICAS = ["views", "reach", "likes", "comments", "saved", "shares"]
NOMBRES = {"views": "Vistas", "reach": "Alcance", "likes": "Me gusta", "comments": "Coment.", "saved": "Guard.", "shares": "Compart."}



def por_tipo(filas, calendario, publicados):
    """Mediana por tipo y estilo (3D/2D), de más a menos: es lo que decide qué se genera. filas: [(id, números)]."""
    de_carpeta = {x["carpeta"]: f"{x['tipo'].capitalize()} {x.get('estilo', '2D') if x['tipo'] == 'lectura' else ''}".strip() for x in calendario}
    tipo = {v["media_id"]: de_carpeta.get(c) for c, v in publicados.items() if isinstance(v, dict) and v.get("media_id")}
    grupos = {}
    for mid, v in filas:
        if tipo.get(mid):
            grupos.setdefault(tipo[mid], []).append(v)
    def mediana(vs, k):
        n = [v[k] for v in vs if v.get(k) is not None]
        return statistics.median(n) if n else None
    res = [(t, len(vs), mediana(vs, "views"), mediana(vs, "likes"), mediana(vs, "saved")) for t, vs in grupos.items()]
    return sorted(res, key=lambda r: (r[2] or 0, r[3] or 0), reverse=True)


def main():
    if not P.TOKEN:
        sys.exit("Falta IG_TOKEN")
    me = P.api("GET", "me", _quiet=True, fields="user_id,username")
    if me and me.get("user_id"):
        uid = me["user_id"]
    else:
        P.API = P.API_FB
        if not P.IG_USER_ID:
            sys.exit("Falta IG_USER_ID para este tipo de token.")
        uid = P.IG_USER_ID
        me = P.api("GET", uid, fields="username")
    media = P.api("GET", f"{uid}/media", fields="id,caption,timestamp,media_product_type,like_count,comments_count,permalink", limit="30").get("data", [])
    hace = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=28)
    filas, sin_permiso = [], False
    for m in media:
        t = datetime.datetime.fromisoformat(m["timestamp"].replace("+0000", "+00:00"))
        if t < hace:
            continue
        v = {"likes": m.get("like_count"), "comments": m.get("comments_count")}
        r = P.api("GET", f"{m['id']}/insights", _quiet=True, metric=",".join(METRICAS))
        if r is None:  # algunos formatos no admiten todas las métricas: prueba con las básicas
            r = P.api("GET", f"{m['id']}/insights", _quiet=True, metric="reach,likes,comments,saved")
        if r is None:
            sin_permiso = True
        else:
            for d in r.get("data", []):
                v[d["name"]] = (d.get("values") or [{}])[0].get("value", d.get("total_value", {}).get("value"))
        titulo = (m.get("caption") or "").split("\n")[0][:60].replace("|", "/")
        filas.append((t, titulo, m.get("permalink", ""), v, m["id"]))
    filas.sort(key=lambda x: x[0], reverse=True)
    hoy = datetime.date.today().isoformat()
    out = [f"# Informe Instagram @{me.get('username')} · {hoy}", "", f"Posts de los últimos 28 días: {len(filas)}", ""]
    if sin_permiso:
        out += ["> El token no deja leer estadísticas (falta el permiso instagram_business_manage_insights): solo salen me gusta y comentarios.", ""]
    out += ["| Fecha | Post | " + " | ".join(NOMBRES[k] for k in METRICAS) + " |", "|---|---|" + "---:|" * len(METRICAS)]
    tot = {k: 0 for k in METRICAS}
    for t, titulo, link, v, _ in filas:
        out.append(f"| {t:%d/%m} | [{titulo}]({link}) | " + " | ".join("–" if v.get(k) is None else str(v[k]) for k in METRICAS) + " |")
        for k in METRICAS:
            tot[k] += v.get(k) or 0
    out.append("| **Total** | | " + " | ".join(f"**{tot[k]}**" for k in METRICAS) + " |")
    leer = lambda n: json.loads((P.CONT / n).read_text(encoding="utf-8"))
    cal, pub = leer("calendario.json"), leer("publicados.json")
    num = lambda x: "–" if x is None else f"{x:g}"
    out += ["", "## Qué funciona mejor (mediana por post)", "", "| Tipo | Posts | Vistas | Me gusta | Guard. |", "|---|---:|---:|---:|---:|"]
    out += [f"| {t} | {n} | {num(a)} | {num(b)} | {num(c)} |" for t, n, a, b, c in por_tipo([(f[4], f[3]) for f in filas], cal, pub)]
    faltan = [x["fecha"] for x in cal if x["fecha"] >= P.COLA_DESDE and x["carpeta"] not in pub]
    out += ["", f"En cola: {len(faltan)} posts, hasta el {max(faltan)}." if faltan else "En cola: nada. Hay que generar contenido."]
    con = [f for f in filas if f[3].get("views")]
    if con:
        mejor = max(con, key=lambda f: f[3]["views"])
        out += ["", f"Mejor post: «{mejor[1]}» con {mejor[3]['views']} vistas."]
        g = [f for f in con if f[3].get("saved") is not None]
        if g:
            gm = max(g, key=lambda f: (f[3]["saved"] or 0) + (f[3].get("shares") or 0))
            out.append(f"Más guardado y compartido: «{gm[1]}» ({gm[3]['saved']} guardados, {gm[3].get('shares') or 0} compartidos).")
    txt = "\n".join(out) + "\n"
    d = P.ROOT / "informes"; d.mkdir(exist_ok=True)
    (d / f"{hoy}.md").write_text(txt, encoding="utf-8")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(txt)
    print(txt)


if __name__ == "__main__":
    main()
