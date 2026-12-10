// Makieta Tatr obok wykazu TKT (sekcja #postep).
// Wykaz rysuje js/main.js; ten moduł łączy go z makietą z js/atlas-scene.js.
// Gdy WebGL lub three.js się nie wczytają, wykaz działa sam.

const data = window.TKT;
const mapRoot = document.querySelector("[data-atlas]");
const list = document.querySelector("#summits-list");

if (data && mapRoot && list) {
  const { places, completedPlaces } = data;
  const people = ["mateusz", "artur"];
  const firstNames = { mateusz: "Mateusz", artur: "Artur" };

  const canvasHost = mapRoot.querySelector("[data-atlas-canvas]");
  const status = mapRoot.querySelector("[data-atlas-status]");
  const resetButton = mapRoot.querySelector("[data-atlas-reset]");
  const trailsButton = mapRoot.querySelector("[data-atlas-trails]");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const placeById = new Map(places.map((place) => [place.id, place]));
  const whoReached = (id) => people.filter((person) => completedPlaces[person].has(id));

  const describe = (id) => {
    const place = placeById.get(id);
    const who = whoReached(id).map((person) => firstNames[person]);
    return {
      name: place.name,
      height: place.height,
      who: who.length === 0
        ? "jeszcze przed nami"
        : `${who.length === 1 ? "zdobył" : "zdobyli"}: ${who.join(" i ")}`,
    };
  };

  let atlas = null;
  let selectedId = null;
  let hoveredId = null;
  let visibleIds = null;

  // Na komputerze wykaz przewija się we własnej kolumnie obok makiety.
  function revealInList(id) {
    const row = list.querySelector(`li[data-place-id="${id}"]`);
    if (!row || list.scrollHeight <= list.clientHeight + 1) return;
    const top = row.offsetTop - list.offsetTop;
    if (top >= list.scrollTop + 40 && top + row.offsetHeight <= list.scrollTop + list.clientHeight) return;
    list.scrollTo({
      top: top - list.clientHeight / 2 + row.offsetHeight / 2,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }

  function paintRows() {
    list.querySelectorAll("li[data-place-id]").forEach((row) => {
      const id = Number(row.dataset.placeId);
      row.classList.toggle("is-selected", id === selectedId);
      row.classList.toggle("is-hovered", id === hoveredId);
    });
  }

  // Nazwa miejsca w tabeli staje się przyciskiem „pokaż na makiecie”.
  function enhanceRows() {
    if (!atlas) return;
    list.querySelectorAll("li[data-place-id] span.place-name").forEach((name) => {
      const place = placeById.get(Number(name.closest("li").dataset.placeId));
      const button = document.createElement("button");
      button.type = "button";
      button.className = "place-name place-locate";
      button.textContent = name.textContent;
      button.setAttribute("aria-label", `${place.name}, ${place.height} m — pokaż na makiecie`);
      name.replaceWith(button);
    });
    paintRows();
  }

  function scrollMapIntoView() {
    const rect = mapRoot.getBoundingClientRect();
    const header = document.querySelector(".site-header")?.offsetHeight ?? 0;
    if (rect.top >= header && rect.bottom <= window.innerHeight) return;
    window.scrollTo({
      top: window.scrollY + rect.top - header - 16,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }

  function selectFromTable(id) {
    if (selectedId === id) {
      selectedId = null;
      atlas.reset();
    } else {
      selectedId = id;
      atlas.select(id);
      scrollMapIntoView();
    }
    paintRows();
  }

  list.addEventListener("click", (event) => {
    const row = event.target.closest("li[data-place-id]");
    if (!row || !atlas) return;
    selectFromTable(Number(row.dataset.placeId));
  });

  list.addEventListener("mouseover", (event) => {
    const row = event.target.closest("li[data-place-id]");
    const id = row ? Number(row.dataset.placeId) : null;
    if (id === hoveredId) return;
    hoveredId = id;
    atlas?.hover(id);
  });

  list.addEventListener("mouseleave", () => {
    hoveredId = null;
    atlas?.hover(null);
  });

  // Wyszukiwarka i filtry tabeli przygaszają też flagi na makiecie.
  document.addEventListener("tkt:table-rendered", (event) => {
    visibleIds = event.detail.filtered ? new Set(event.detail.ids) : null;
    atlas?.setVisible(visibleIds);
    enhanceRows();
  });

  // --- makieta: wczytywana dopiero, gdy wykaz zbliża się do ekranu ---
  function webglAvailable() {
    try {
      return Boolean(document.createElement("canvas").getContext("webgl2"));
    } catch {
      return false;
    }
  }

  async function loadAtlas() {
    const { createAtlas } = await import("./atlas-scene.js");
    atlas = await createAtlas({
      container: canvasHost,
      places,
      whoReached,
      describe,
      onSelect: (id) => {
        selectedId = id;
        paintRows();
        if (id != null) revealInList(id);
      },
      onHover: (id) => {
        hoveredId = id;
        paintRows();
      },
    });

    atlas.bindResetButton(resetButton);
    resetButton.addEventListener("click", () => {
      selectedId = null;
      paintRows();
    });

    if (atlas.hasTrails) {
      trailsButton.hidden = false;
      trailsButton.addEventListener("click", () => {
        const visible = trailsButton.getAttribute("aria-pressed") !== "true";
        trailsButton.setAttribute("aria-pressed", String(visible));
        atlas.setTrailsVisible(visible);
      });
    }

    if (visibleIds) atlas.setVisible(visibleIds);
    status.remove();
    enhanceRows();
  }

  if (!webglAvailable()) {
    status.textContent = "Ta przeglądarka nie wyświetli makiety 3D. Wykaz obok działa normalnie.";
  } else {
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        loadAtlas().catch((error) => {
          console.error(error);
          status.textContent = "Nie udało się wczytać makiety. Wykaz obok działa normalnie.";
        });
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(mapRoot);
  }
}
