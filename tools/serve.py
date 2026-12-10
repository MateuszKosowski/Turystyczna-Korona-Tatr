"""Lokalny podgląd strony bez starych plików w pamięci przeglądarki.

Zwykłe `python -m http.server` nie mówi przeglądarce, jak długo trzymać pliki,
więc po zmianach potrafi ona pokazywać stare wersje — zwłaszcza makiety,
którą js/atlas.js wczytuje dopiero po przewinięciu do wykazu (Ctrl+F5 jej
wtedy nie odświeża). Ten serwer:

- każe sprawdzać każdy plik przy każdym użyciu (Cache-Control: no-cache),
- słucha na obu adresach localhost (IPv4 i IPv6).

Uruchomienie z katalogu projektu:  py tools/serve.py  [port, domyślnie 5180]
Tylko do pracy lokalnej — na hostingu (np. Cloudflare Pages) niepotrzebny.
"""

import socket
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class NoCacheHandler(SimpleHTTPRequestHandler):
    # HTTP/1.0 zamyka połączenie po każdym pliku, a Windows przy takim
    # zamknięciu potrafi uciąć końcówkę odpowiedzi (niepełne zdjęcia w galerii).
    # HTTP/1.1 trzyma połączenie otwarte i wysyła Content-Length.
    protocol_version = "HTTP/1.1"

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


class Server(ThreadingHTTPServer):
    # Domyślna kolejka (5 połączeń) to za mało: przeglądarka otwiera naraz
    # kilka połączeń, a nadmiarowe Windows zrywa (ERR_CONNECTION_RESET).
    request_queue_size = 128


class IPv6Server(Server):
    address_family = socket.AF_INET6


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5180
    handler = partial(NoCacheHandler, directory=str(ROOT))
    # „localhost” to w przeglądarce najpierw ::1, potem 127.0.0.1. Słuchamy na
    # obu — inaczej Windows przez ~2 s czeka na nieudane połączenie po IPv6.
    servers = [Server(("127.0.0.1", port), handler)]
    try:
        servers.append(IPv6Server(("::1", port), handler))
    except OSError:
        pass
    for server in servers[1:]:
        threading.Thread(target=server.serve_forever, daemon=True).start()
    print(f"Podgląd: http://localhost:{port}/  (Ctrl+C kończy)")
    try:
        servers[0].serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        for server in servers[1:]:
            server.shutdown()
        for server in servers:
            server.server_close()


if __name__ == "__main__":
    main()
