# Turystyczna Korona Tatr

Statyczna strona służąca do dokumentowania postępów Mateusza Kosowskiego i
Artura Urbaniaka w zdobywaniu Turystycznej Korony Tatr.

## Założenia projektu

Aby ograniczyć koszty, projekt korzysta z bezpłatnego hostingu obsługującego
wyłącznie statyczne pliki HTML, CSS i JavaScript. Nie ma backendu ani bazy
danych — wszystkie informacje są przechowywane w plikach projektu i
uporządkowanych katalogach. Wprowadzając zmiany, zachowuj istniejącą strukturę,
nazewnictwo i stylistykę.

# Instrukcja - Dodawanie nowego wejścia

Wszystkie dane wejść są w jednym miejscu: `js/main.js`. Strona główna, profile,
wykaz 60 miejsc, flagi na makiecie i statystyki liczą się z nich same, więc
liczb ani procentów nie wpisuje się ręcznie w HTML.

Dodając kolejny szczyt lub przełęcz:

1. Upewnij się, że masz wszystkie potrzebne dane: uczestnika, numer miejsca z
   wykazu PTT (lista `places` w `js/main.js`), datę zdobycia, przebieg trasy,
   czas podejścia, dystans, sumę podejść oraz sumę zejść po drodze. Statystyki
   dotyczą tylko podejścia — od startu do szczytu, bez powrotu. Nie zgaduj
   brakujących informacji.
2. Zdjęcia:
   - tylko kwadratowe `.webp` (`1:1`), w katalogu uczestnika i miejsca, np.
     `assets/MK/Giewont/1.webp`, `2.webp`… (`MK` — Mateusz, `AU` — Artur);
   - potem uruchom z katalogu projektu `py tools/build-thumbs.py`: zmniejszy
     zdjęcia większe niż 2560 px i zrobi miniatury do kafelków galerii
     (podkatalog `miniatury`). Bez miniatur kafelki się nie wczytają.
3. W `js/main.js`:
   - dopisz numer miejsca do `completedPlaces` danej osoby — to oznacza je jako
     zdobyte w wykazie, w pieczątkach, na makiecie (flaga w kolorze osoby) i
     przelicza postęp, procent i brakujące do odznaki miejsca;
   - dodaj wpis w `profileEntries` danej osoby pod tym samym numerem, na wzór
     istniejących: `date` (`RRRR-MM-DD`), `page`, `route` i `photos`;
   - gdy tego samego dnia zdobyto kilka miejsc, dodaj `dayOrder` (1, 2, …) w
     kolejności zdobycia — od tego zależy kolejność w dzienniku na profilu i
     „ostatnie wejście” na stronie głównej;
   - `route.label` zapisuj jako `Start → zielony szlak → Miejsce → czerwony
     szlak przez … → Cel`. Kolor szlaku zaczynaj od `czerwony`, `niebieski`,
     `zielony`, `żółty` lub `czarny` — wtedy odcinek jest wyświetlany jako
     szlak, a reszta jako miejsca. `duration` w formacie `H:MM h`,
     `distanceKm`, `ascentM`, `descentM` jako liczby; nieznane wartości
     zostaw jako `null`. `mapUrl` (link do Mapy Turystycznej) jest opcjonalny;
   - w `photos` każde zdjęcie ma `src`, `width` i `height` (rzeczywiste, po
     uruchomieniu `build-thumbs.py`), rzeczowy opis alternatywny `alt` i krótki
     podpis `caption`.
4. Utwórz podstronę wpisu, kopiując katalog istniejącego wpisu tej samej osoby
   do `entries/<uczestnik>/<miejsce>/index.html` (ta sama nazwa co w `page`).
   Zmień w niej `<title>`, `data-entry-person` i `data-entry-place` w `<main>`,
   linię „Wyprawa … · punkt N” oraz wartości widoczne bez JavaScriptu (nazwa,
   wysokość, kraj, data, opis trasy, liczba zdjęć). Skrypt i tak nadpisze je
   danymi z `js/main.js`, galerię zbuduje sam.
5. Jeśli jedna wyprawa obejmuje kilka punktów, zapisuj parametry dojścia od
   wspólnego startu do danego szczytu, gdy są dostępne. Jeśli masz tylko dane
   całej wyprawy, wyraźnie to zaznacz — nie dziel ich szacunkowo między
   szczyty. Do czasu dodania zdjęć zostaw `photos` puste: wpis pokaże komunikat
   o oczekującej galerii.
6. Nie trzeba ręcznie zmieniać: kafelków uczestników na stronie głównej,
   statystyk i dziennika na profilach, wykazu 60 miejsc, pieczątek ani makiety.
   Położenie wszystkich 60 miejsc na makiecie jest już zapisane w
   `js/atlas-scene.js` (`COORDS`).
7. Na końcu sprawdź lokalnie (`py tools/serve.py`, potem
   `http://localhost:5180/`): kafelek i „ostatnie wejście” na stronie głównej,
   zaznaczenie w wykazie i flagę na makiecie, statystyki i kolejność w
   dzienniku na profilu, podstronę wpisu z galerią i pełnoekranowym podglądem
   — w widoku desktopowym i mobilnym.
