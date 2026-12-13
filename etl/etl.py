#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ETL Simplificado - Biblioteca Digital CodeLib UGR
Soporta:
  - Cursos con vídeo (YouTube) + código (GitHub)
  - Cursos solo vídeo ("tipo_fuente": "solo_video")
  - Repositorios solo código sin vídeo ("tipo_fuente": "solo_codigo")
"""

import argparse
import json
import os
import re
import sys
import urllib.request
from pathlib import Path
from urllib.parse import quote

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

try:
    import yt_dlp
except ImportError:
    print("[ERROR] Instala yt-dlp primero ejecutando: pip install yt-dlp")
    sys.exit(1)

# ==========================================================================
# 1. CURSOS A IMPORTAR
# ==========================================================================
MAX_VIDEOS_POR_CURSO = 20

CURSOS_A_IMPORTAR = [
    {
        "curso": "Python Programming",
        "autor": "AndrewFungKinHo",
        "tipo_fuente": "solo_video",
        "youtube_playlist_url": "https://youtube.com/playlist?list=PLR8GQrwPTwEp1JqCcvTFffGMhc6A3g8kw",
        "idioma": "en",
        "etiquetas_base": ["Programación", "Iniciación"],
        "id_prefijo": "curso1_python",
    },
    {
        "curso": "Desarrollo con IA 2026",
        "autor": "MoureDev",
        "tipo_fuente": "solo_video",
        "youtube_playlist_url": "https://youtube.com/playlist?list=PLK3axR_NkxDc",
        "idioma": "es",
        "etiquetas_base": ["Programación", "Iniciación"],
        "id_prefijo": "curso2_ia",
    },
    {
        "curso": "Introducción a la Terminal de Linux",
        "autor": "Human Technology",
        "tipo_fuente": "solo_video",
        "youtube_playlist_url": "https://youtube.com/playlist?list=PL9k8nMt_92ov49QzxA5RLtVo6TRZsAdA7",
        "idioma": "es",
        "etiquetas_base": ["Linux", "Terminal", "Bash", "Iniciación"],
        "id_prefijo": "curso3_linux",
    },
    {
        "curso": "One Day One Language - MoureDev",
        "autor": "MoureDev",
        "tipo_fuente": "solo_codigo",
        "github_repo": "mouredev/one-day-one-language",
        "idioma": "es",
        "etiquetas_base": ["MoureDev", "Multilenguaje", "Ejemplos"],
        "id_prefijo": "curso4_multilenguaje",
    },
    {
        "curso": "Curso de React desde Cero",
        "autor": "midudev",
        "youtube_playlist_url": "https://www.youtube.com/playlist?list=PLUofhDIg_38q4D0xNWp7FEHOTcZhjWJ29",
        "github_repo": "midudev/aprendiendo-react",
        "idioma": "es",
        "etiquetas_base": ["JavaScript", "React", "Frontend"],
        "id_prefijo": "curso5_react",
    }, 
    {
        "curso": "Intro to JS: Drawing & Animation",
        "autor": "Khan Academy",
        "tipo_fuente": "solo_video",
        "youtube_playlist_url": "https://youtube.com/playlist?list=PLSQl0a2vh4HBAX-Kn3meISe0mrS0aIvvL&si=mcWrwjSwGg8psd3c",
        "idioma": "en",
        "etiquetas_base": ["JavaScript", "Drawing", "Animation", "Frontend"],
        "id_prefijo": "curso6_jsAnimation",
    },
    {
        "curso": "Curso de Git y GitHub",
        "autor": "pildorasinformaticas",
        "tipo_fuente": "solo_video",
        "youtube_playlist_url": "https://youtube.com/playlist?list=PLU8oAlHdN5BlyaPFiNQcV0xDqy0eR35aU&si=-y-cDVmWn4is62uW",
        "idioma": "es",
        "etiquetas_base": ["Git", "GitHub", "Control de Versiones", "Desarrollo"],
        "id_prefijo": "curso7_gitGitHub",
    },
]

OUTPUT_FILE = Path(__file__).resolve().parent.parent / "src" / "data" / "catalogo.json"

EXTENSIONES_VALIDAS = (
    ".ipynb", ".py", ".js", ".jsx", ".ts", ".tsx", ".html", ".css",
    ".dart", ".java", ".c", ".cpp", ".cs", ".go", ".rs", ".php", ".rb", ".kt", ".swift", ".sql", ".sh"
)
CARPETAS_IGNORADAS = {"venv", ".venv", "node_modules", "__pycache__", ".github", ".ipynb_checkpoints"}
LENGUAJES = {
    ".py": "Python", ".ipynb": "Python", ".js": "JavaScript", ".jsx": "JavaScript",
    ".ts": "TypeScript", ".tsx": "TypeScript", ".html": "HTML", ".css": "CSS",
    ".dart": "Dart", ".java": "Java", ".c": "C", ".cpp": "C++", ".cs": "C#",
    ".go": "Go", ".rs": "Rust", ".php": "PHP", ".rb": "Ruby", ".kt": "Kotlin",
    ".swift": "Swift", ".sql": "SQL", ".sh": "Bash",
}
TEMAS_CLAVE = {
    "pandas": "Pandas", "numpy": "NumPy", "api": "APIs", "sql": "SQL",
    "scraping": "Web Scraping", "bot": "Bots", "streamlit": "Streamlit",
    "functions": "Funciones", "loops": "Bucles", "exceptions": "Excepciones",
    "linux": "Linux", "bash": "Bash", "terminal": "Terminal", "git": "Git",
}

# ==========================================================================
# 2. EXTRACCIÓN DE YOUTUBE
# ==========================================================================
def obtener_videos_youtube(url: str, max_videos: int) -> list[dict]:
    opciones = {"quiet": True, "no_warnings": True, "skip_download": True, "ignoreerrors": True}

    with yt_dlp.YoutubeDL({**opciones, "extract_flat": True, "playlistend": max_videos}) as ydl:
        info_lista = ydl.extract_info(url, download=False) or {}

    entradas = []
    def recoger(items):
        for item in items or []:
            if item and item.get("entries"):
                recoger(item["entries"])
            elif item and item.get("id"):
                entradas.append(item)

    if "entries" in info_lista:
        recoger(info_lista["entries"])
    elif info_lista.get("id"):
        entradas.append(info_lista)

    videos = []
    with yt_dlp.YoutubeDL({**opciones, "noplaylist": True}) as ydl:
        for i, item in enumerate(entradas[:max_videos], 1):
            vid = item["id"]
            print(f"   ({i}/{min(len(entradas), max_videos)}) Leyendo vídeo: {item.get('title', vid)[:60]}")
            detalle = item if item.get("description") else (ydl.extract_info(f"https://www.youtube.com/watch?v={vid}", download=False) or item)
            fecha_raw = str(detalle.get("upload_date") or "")
            fecha = f"{fecha_raw[:4]}-{fecha_raw[4:6]}-{fecha_raw[6:]}" if len(fecha_raw) == 8 else ""

            videos.append({
                "id": vid,
                "title": (detalle.get("title") or vid).strip(),
                "description": (detalle.get("description") or "").strip(),
                "date": fecha,
            })
    return videos

# ==========================================================================
# 3. EXTRACCIÓN Y EMPAREJAMIENTO CON GITHUB
# ==========================================================================
def peticion_http(url: str, es_api_github: bool = False) -> str:
    headers = {"User-Agent": "CodeLib-ETL/1.0"}
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if es_api_github and token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.read().decode("utf-8", errors="replace")


def obtener_archivos_github(repo: str) -> tuple[str, list[str]]:
    for rama in ("main", "master"):
        try:
            datos = json.loads(peticion_http(f"https://api.github.com/repos/{repo}/git/trees/{rama}?recursive=1", True))
            archivos = [
                item["path"] for item in datos.get("tree", [])
                if item.get("type") == "blob"
                and item["path"].lower().endswith(EXTENSIONES_VALIDAS)
                and not any(carpeta in CARPETAS_IGNORADAS for carpeta in item["path"].split("/")[:-1])
            ]
            return rama, sorted(archivos)
        except Exception:
            continue
    return "main", []


def elegir_archivo(titulo: str, archivos: list[str], manuales: dict) -> str | None:
    for clave, ruta in manuales.items():
        if clave.lower() in titulo.lower() and ruta in archivos:
            return ruta

    palabras_titulo = {p for p in re.findall(r"[a-z0-9]+", titulo.lower()) if len(p) >= 3 and p not in {"python", "tutorial", "part", "the", "and", "for"}}
    mejor_archivo, mejor_puntos = None, 0

    for ruta in archivos:
        palabras_ruta = set(re.findall(r"[a-z0-9]+", ruta.lower()))
        puntos = len(palabras_titulo & palabras_ruta)
        if puntos > mejor_puntos:
            mejor_puntos = puntos
            mejor_archivo = ruta

    return mejor_archivo


def descargar_codigo(repo: str, rama: str, ruta: str) -> str:
    texto = peticion_http(f"https://raw.githubusercontent.com/{repo}/{rama}/{quote(ruta)}")
    if ruta.lower().endswith(".ipynb"):
        try:
            nb = json.loads(texto)
            for celda in nb.get("cells", []):
                if celda.get("cell_type") == "code":
                    celda["outputs"] = []
            return json.dumps(nb, ensure_ascii=False, indent=1)
        except Exception:
            pass
    return texto[:250_000]

# ==========================================================================
# 4. TRANSFORMACIÓN (DUBLIN CORE) Y GUARDADO EN CATALOGO.JSON
# ==========================================================================
def construir_registro(curso: dict, video: dict | None, repo: str, rama: str, ruta_codigo: str | None) -> dict:
    tipo = curso.get("tipo_fuente", "codigo")
    etiquetas = list(curso.get("etiquetas_base", []))

    # Título y ID según si viene de YouTube o directo de un archivo de GitHub
    if video:
        rec_id = f"{curso.get('id_prefijo', 'curso')}-{video['id']}"
        titulo = video["title"]
        fecha = video["date"]
        descripcion = video["description"] or f"Vídeo tutorial: {titulo}"
        video_embed = f"https://www.youtube.com/embed/{video['id']}"
        youtube_url = f"https://www.youtube.com/watch?v={video['id']}"
    else:
        slug_archivo = re.sub(r"[^a-zA-Z0-9_-]+", "-", ruta_codigo or "archivo").strip("-").lower()
        rec_id = f"{curso.get('id_prefijo', 'repo')}-{slug_archivo}"
        carpeta = Path(ruta_codigo).parent.name if ruta_codigo and "/" in ruta_codigo else ""
        nombre = Path(ruta_codigo).name if ruta_codigo else "Código"
        titulo = f"{carpeta} — {nombre}" if carpeta else nombre
        fecha = ""
        descripcion = f"Ejemplo práctico del repositorio {repo} ({ruta_codigo})."
        video_embed = ""
        youtube_url = ""

    # Etiquetas automáticas
    ext = Path(ruta_codigo).suffix.lower() if ruta_codigo else ""
    if tipo != "solo_video" and ext in LENGUAJES:
        lang = LENGUAJES[ext]
        if lang not in etiquetas:
            etiquetas.insert(0, lang)

    texto_busqueda = f"{titulo} {descripcion[:400]}".lower()
    for clave, tema in TEMAS_CLAVE.items():
        if re.search(rf"\b{clave}\b", texto_busqueda) and tema not in etiquetas:
            etiquetas.append(tema)

    # Enlaces y contenido del código
    if tipo == "solo_video":
        github_url = colab_url = filename = code_content = ""
    elif ruta_codigo:
        filename = Path(ruta_codigo).name
        github_url = f"https://github.com/{repo}/blob/{rama}/{quote(ruta_codigo)}"
        colab_url = f"https://colab.research.google.com/github/{repo}/blob/{rama}/{quote(ruta_codigo)}" if ext == ".ipynb" else ""
        code_content = descargar_codigo(repo, rama, ruta_codigo)
    else:
        filename = "practica.py"
        github_url = f"https://github.com/{repo}" if repo else ""
        colab_url = ""
        code_content = f'# {curso["curso"]}\n# Vídeo: {titulo}\n\nprint("Hola, CodeLib UGR")\n'

    return {
        "id": rec_id,
        "dc_title": titulo,
        "dc_creator": curso["autor"],
        "dc_date_issued": fecha,
        "dc_description": descripcion,
        "dc_relation_isPartOf": curso["curso"],
        "dc_subject": etiquetas,
        "dc_language": curso["idioma"],
        "video_embed_url": video_embed,
        "youtube_url": youtube_url,
        "github_url": github_url,
        "colab_url": colab_url,
        "source_code_url": "",
        "code_filename": filename,
        "code_content": code_content,
    }


def guardar_catalogo(nuevos: list[dict]) -> None:
    existentes = json.loads(OUTPUT_FILE.read_text(encoding="utf-8")) if OUTPUT_FILE.exists() else []
    indice = {(r.get("dc_relation_isPartOf"), r.get("youtube_url") or r.get("github_url")): i for i, r in enumerate(existentes)}

    añadidos = actualizados = 0
    for reg in nuevos:
        clave = (reg["dc_relation_isPartOf"], reg["youtube_url"] or reg["github_url"])
        if clave in indice:
            reg["id"] = existentes[indice[clave]]["id"]
            existentes[indice[clave]] = reg
            actualizados += 1
        else:
            existentes.append(reg)
            añadidos += 1

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_FILE.write_text(json.dumps(existentes, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[OK] Catálogo guardado en {OUTPUT_FILE.name}: {añadidos} nuevos, {actualizados} actualizados (Total: {len(existentes)}).")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--curso", help="Filtra por nombre de curso")
    parser.add_argument("--max", type=int, default=MAX_VIDEOS_POR_CURSO, help="Máximo de elementos por curso")
    args = parser.parse_args()

    cursos = [c for c in CURSOS_A_IMPORTAR if not args.curso or args.curso.lower() in c["curso"].lower()]
    todos_los_registros = []

    for curso in cursos:
        print(f"\n=== Procesando: {curso['curso']} ===")
        tipo = curso.get("tipo_fuente", "codigo")
        repo = curso.get("github_repo", "").strip()

        if tipo == "solo_codigo":
            rama, archivos = obtener_archivos_github(repo)
            print(f"   Encontrados {len(archivos)} archivos de código en {repo}. Descargando hasta {args.max}...")
            for ruta in archivos[:args.max]:
                print(f"   -> {ruta}")
                todos_los_registros.append(construir_registro(curso, None, repo, rama, ruta))
        else:
            videos = obtener_videos_youtube(curso["youtube_playlist_url"], args.max)
            rama, archivos = obtener_archivos_github(repo) if (repo and tipo != "solo_video") else ("main", [])
            for video in videos:
                ruta = elegir_archivo(video["title"], archivos, curso.get("emparejamientos_manuales", {})) if archivos else None
                todos_los_registros.append(construir_registro(curso, video, repo, rama, ruta))

    if todos_los_registros:
        guardar_catalogo(todos_los_registros)
    else:
        print("\n[AVISO] No se extrajo ningún recurso nuevo.")


if __name__ == "__main__":
    main()