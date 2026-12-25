"""Raccolta dei link comparsi nelle chat (menu «Link»).

I link alle app del NAS cambiano spesso faccia: l'IP di casa non è fisso e la stessa app ha anche l'indirizzo HTTPS di
Tailscale. Qui diventano una voce sola, con gli indirizzi validi adesso, il titolo vero della pagina e se risponde ancora.
"""
import concurrent.futures, html, ipaddress, json, os, re, socket, subprocess, threading, time, urllib.error, urllib.request
from urllib.parse import urlsplit

URL_RE = re.compile(r"\[([^\]\n]+)\]\((https?://[^)\s]+)\)|(https?://[^\s<>)\]`\"'»…]+)")
APP_PORTS = range(8765, 8800)     # app e prove sul NAS: solo queste vengono controllate
TSDIR = os.path.expanduser("~/Dispensa/dispensa-server/tailscale")
PROBE_AGE = 90                    # secondi per cui vale il controllo di una pagina

_lock = threading.Lock()
_seen = {"last": 0, "items": []}  # link già letti: si guardano solo i messaggi nuovi
_serve = {"at": 0.0, "map": {}, "host": ""}
_pages = {}


def scan(q):
    """Aggiunge i link dei messaggi arrivati dall'ultima volta: (chat, data, indirizzo, etichetta)."""
    with _lock:
        for r in q("SELECT id, conv_id, blocks, created FROM msgs WHERE id > ? AND blocks LIKE '%http%' ORDER BY id", (_seen["last"],)):
            for b in json.loads(r["blocks"]):
                if b.get("type") != "text":
                    continue
                for m in URL_RE.finditer(b.get("text") or ""):
                    _seen["items"].append((r["conv_id"], r["created"], (m[2] or m[3]).rstrip(".,;:!?*_\\"), (m[1] or "").strip("*` ")))
            _seen["last"] = r["id"]
        return list(_seen["items"])


def serve_map():
    """Indirizzi HTTPS pubblicati con Tailscale → porta dell'app (sola lettura; senza Tailscale resta vuoto)."""
    if time.time() - _serve["at"] < 600:
        return _serve["map"], _serve["host"]
    out, host = {}, ""
    try:
        r = subprocess.run(["./tailscale", "--socket=./state/tailscaled.sock", "serve", "status", "--json"],
                           cwd=TSDIR, capture_output=True, text=True, timeout=5)
        for addr, web in (json.loads(r.stdout or "{}").get("Web") or {}).items():
            m = re.search(r":(\d+)/?$", ((web.get("Handlers") or {}).get("/") or {}).get("Proxy") or "")
            if m:
                host, port = addr.rsplit(":", 1)
                out[int(port)] = int(m[1])
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    _serve.update(at=time.time(), map=out, host=host)
    return out, host


def lan_ip():
    """IP attuale del NAS nella rete di casa (nessun pacchetto spedito: serve solo a scegliere la scheda di rete)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("192.168.1.1", 9))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def parse(url, tsmap):
    """→ (chiave, porta dell'app sul NAS o None, percorso) oppure None se non è un link da raccogliere."""
    try:
        u = urlsplit(url)
        host, port = (u.hostname or "").lower(), u.port
    except ValueError:
        return None
    path = re.sub(r"/index\.html$", "/", u.path or "/")
    tail = path + ("?" + u.query if u.query else "")
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        ip = None
    if ip:
        if ip.is_loopback:
            return None
        home = ip.is_private or ip in ipaddress.ip_network("100.64.0.0/10")
        if home and port in APP_PORTS:
            return ("nas", port, tail), port, tail
    elif host.endswith(".ts.net"):
        port = port or (443 if u.scheme == "https" else 80)
        local = tsmap.get(port) if u.scheme == "https" else port if port in APP_PORTS else None
        return ("nas", local or -port, tail), local or -port, tail
    elif not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,}", host):
        return None      # segnaposto come http://IP-DEL-NAS:8777
    return ("web", host, tail.rstrip("/")), None, tail


def fetch(port, path):
    """Pagina di un'app del NAS: (risponde, titolo, contenuto). Tenuta in memoria per un po'."""
    k = (port, path)
    hit = _pages.get(k)
    if hit and time.time() - hit[0] < PROBE_AGE:
        return hit[1]
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=2.5) as r:
            body = r.read(200_000)
        m = re.search(rb"<title[^>]*>(.*?)</title>", body, re.S | re.I)
        out = (True, re.sub(r"\s+", " ", html.unescape(m[1].decode("utf-8", "replace"))).strip()[:90] if m else "", hash(body))
    except (OSError, ValueError, urllib.error.URLError):   # anche 404: la pagina non c'è più
        out = (False, "", None)
    except Exception:   # noqa: BLE001 – risposta HTTP malformata
        out = (False, "", None)
    _pages[k] = (time.time(), out)
    return out


def check(port, tail):
    """(risponde, titolo dell'app, titolo della pagina, percorso che funziona)."""
    if port not in APP_PORTS:
        return False, "", "", tail
    path = tail.split("?")[0]
    ok, app, home = fetch(port, "/")
    if path == "/":
        return ok, app, "", tail
    for p in [path] + ([path + "index.html"] if path.endswith("/") else []):   # non tutte le app aprono la cartella da sola
        page_ok, title, body = fetch(port, p)
        if page_ok and body != home:     # la pagina iniziale al posto di quella chiesta vuol dire che non esiste
            return True, app, title, p + tail[len(path):]
    return False, app, "", tail


def collect(q, conv_ids=None):
    """Voci per il menu, dalla più recente. conv_ids limita alle chat indicate."""
    tsmap, tshost = serve_map()
    chats = {r["id"]: r for r in q("SELECT c.id, c.title, c.role, c.team_id, t.title AS team FROM convs c LEFT JOIN teams t ON t.id = c.team_id")}
    found = {}
    for cid, created, url, label in scan(q):
        c = chats.get(cid)
        if not c or (conv_ids is not None and cid not in conv_ids):
            continue
        p = parse(url, tsmap)
        if not p:
            continue
        key, port, tail = p
        it = found.setdefault(key, {"created": 0, "label": "", "port": port, "tail": tail})
        it["label"] = label or it["label"]
        if created >= it["created"]:
            it.update(created=created, url=url, where=c["team"] or c["title"], go="t-" + c["team_id"] if c["team"] else cid)
    nas = [it for it in found.values() if it["port"] is not None]
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        checks = list(ex.map(lambda it: check(it["port"], it["tail"]), nas))
    https, ip = {v: k for k, v in tsmap.items()}, lan_ip()
    for it, (ok, app, title, tail) in zip(nas, checks):
        port = it["port"]
        lan = f"http://{ip}:{port}{tail}" if port > 0 else ""
        ext = https.get(port)
        if ext:
            it.update(url=f"https://{tshost}{'' if ext == 443 else f':{ext}'}{tail}", lan=lan)
        elif lan:
            it.update(url=lan)
        name = it["label"] if it["label"] and not it["label"].startswith("http") else ""
        it.update(nas=True, alive=ok, title=title or (app if tail.split("?")[0] == "/" else "") or name or tail.strip("/") or f"App sulla porta {abs(port)}",
                  app=app if tail.split("?")[0] != "/" else "")
    out = []
    for it in found.values():
        if it["port"] is None:
            u = urlsplit(it["url"])
            it.update(nas=False, alive=None, title=it["label"] or (u.hostname + u.path).rstrip("/"))
        it.pop("label"), it.pop("port"), it.pop("tail")
        out.append(it)
    return sorted(out, key=lambda it: -it["created"])
