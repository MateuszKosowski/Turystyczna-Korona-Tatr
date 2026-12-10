// Strona główna: wykaz 60 miejsc połączony z makietą (js/atlas-scene.js).
// Wykaz działa także wtedy, gdy WebGL lub three.js się nie wczytają.

const data = window.TKT;
const list = document.querySelector("[data-register]");

if (data && list) {
  const { places, completedPlaces, profileEntries, countryNames, personNames, normalizeText } = data;
  const people = ["mateusz", "artur"];
  const firstNames = { mateusz: "Mateusz", artur: "Artur" };

  const searchInput = document.querySelector("#place-search");
  const stateButtons = [...document.querySelectorAll("[data-state]")];
  const resultCount = document.querySelector("#result-count");
  const mapRoot = document.querySelector("[data-atlas]");
  const canvasHost = document.querySelector("[data-atlas-canvas]");
  const status = document.querySelector("[data-atlas-status]");

  const sortedPlaces = [...places].sort((a, b) => b.height - a.height || a.id - b.id);
  const placeById = new Map(places.map((place) => [place.id, place]));
  const whoReached = (id) => people.filter((person) => completedPlaces[person].has(id));

  const describe = (id) => {
    const place = placeById.get(id);
    const who = whoReached(id).map((person) => firstNames[person]);
    return {
      name: place.name,
      height: place.height,
      who: who.length ? `zdobyli: ${who.join(" i ")}` : "jeszcze przed nami",
    };
  };

  let atlas = null;
  let activeState = "all";
  let selectedId = null;
  const rows = new Map();

  function createMark(person, place) {
    const reached = completedPlaces[person].has(place.id);
    const entry = profileEntries[person]?.[place.id];
    const color = person === "mateusz" ? "red" : "blue";
    const mark = document.createElement("i");
    mark.className = reached ? `mark mark--${color}` : "mark mark--empty";
    mark.setAttribute("aria-hidden", "true");

    let holder;
    if (reached && entry?.page) {
      holder = document.createElement("a");
      holder.href = entry.page;
      holder.title = `${firstNames[person]}: wpis z wejścia`;
      holder.setAttribute("aria-label", `${personNames[person]}: wpis z wejścia na ${place.name}`);
    } else {
      holder = document.createElement("span");
      const text = document.createElement("span");
      text.className = "sr-only";
      text.textContent = `${personNames[person]}: ${reached ? "zdobyty" : "jeszcze nie"}`;
      holder.append(text);
      if (reached) holder.title = `${firstNames[person]}: zdobyty`;
    }
    holder.prepend(mark);
    return holder;
  }

  function createRow(place) {
    const item = document.createElement("li");
    item.className = "place";
    item.dataset.id = String(place.id);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "place-select";
    button.setAttribute("aria-label", `${place.name}, ${place.height} m — pokaż na makiecie`);

    const height = document.createElement("span");
    height.className = "place-height";
    height.textContent = place.height;

    const name = document.createElement("span");
    name.className = "place-name";
    name.textContent = place.name;
    const meta = document.createElement("span");
    meta.className = "place-meta";
    const kind = place.type === "przelecz" ? ", przełęcz" : "";
    meta.textContent = `nr ${place.id}, ${countryNames[place.country]}${kind}`;
    name.append(meta);

    button.append(height, name);
    button.addEventListener("click", () => selectPlace(place.id, { fromList: true }));

    const marks = document.createElement("div");
    marks.className = "place-marks";
    people.forEach((person) => marks.append(createMark(person, place)));

    item.append(button, marks);
    item.addEventListener("mouseenter", () => atlas?.hover(place.id));
    item.addEventListener("mouseleave", () => atlas?.hover(null));

    if (whoReached(place.id).length === 0) item.classList.add("is-dim");
    return item;
  }

  sortedPlaces.forEach((place) => rows.set(place.id, createRow(place)));

  function matches(place, term) {
    const reached = whoReached(place.id).length > 0;
    if (activeState === "done" && !reached) return false;
    if (activeState === "todo" && reached) return false;
    if (!term) return true;
    const text = normalizeText(
      `${place.name} ${place.height} ${countryNames[place.country]} ${place.type === "przelecz" ? "przełęcz" : "szczyt"}`,
    );
    return text.includes(term);
  }

  function render() {
    const term = normalizeText(searchInput.value.trim());
    const visible = sortedPlaces.filter((place) => matches(place, term));
    const fragment = document.createDocumentFragment();
    visible.forEach((place) => fragment.append(rows.get(place.id)));
    list.replaceChildren(fragment);

    if (visible.length === 0) {
      const empty = document.createElement("li");
      empty.className = "register-empty";
      const title = document.createElement("strong");
      title.textContent = "Brak takiego miejsca w wykazie";
      const hint = document.createElement("span");
      hint.textContent = "Sprawdź pisownię albo wybierz „Wszystkie”.";
      empty.append(title, hint);
      list.append(empty);
    }

    resultCount.textContent = visible.length === places.length
      ? `${places.length} miejsc`
      : `${visible.length} z ${places.length}`;

    const filtered = term || activeState !== "all";
    atlas?.setVisible(filtered ? new Set(visible.map((place) => place.id)) : null);
  }

  function highlightRow(id, { scroll = false } = {}) {
    rows.forEach((row, rowId) => row.classList.toggle("is-selected", rowId === id));
    const row = rows.get(id);
    if (scroll && row?.isConnected) {
      const rect = row.getBoundingClientRect();
      const mapBottom = mapRoot.getBoundingClientRect().bottom;
      const topLimit = window.innerWidth <= 960 ? mapBottom : 0;
      if (rect.top < topLimit || rect.bottom > window.innerHeight) {
        row.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
  }

  function selectPlace(id, { fromList = false } = {}) {
    selectedId = selectedId === id && fromList ? null : id;
    highlightRow(selectedId, { scroll: !fromList });
    if (atlas) {
      if (selectedId == null) atlas.reset();
      else atlas.select(selectedId);
    }
  }

  stateButtons.forEach((button) => {
    button.addEventListener("click", () => {
      activeState = button.dataset.state;
      stateButtons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
      render();
    });
  });

  searchInput.addEventListener("input", render);
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && searchInput.value) {
      searchInput.value = "";
      render();
    }
  });

  render();

  // --- makieta ---
  function webglAvailable() {
    try {
      const canvas = document.createElement("canvas");
      return Boolean(canvas.getContext("webgl2"));
    } catch {
      return false;
    }
  }

  if (!webglAvailable()) {
    status.textContent = "Ta przeglądarka nie wyświetli makiety 3D. Wykaz obok działa normalnie.";
  } else {
    import("./atlas-scene.js")
      .then(async ({ createAtlas }) => {
        atlas = await createAtlas({
          container: canvasHost,
          places,
          whoReached,
          describe,
          onSelect: (id) => {
            selectedId = id;
            highlightRow(id, { scroll: true });
          },
          onHover: (id) => {
            rows.forEach((row, rowId) => row.classList.toggle("is-hovered", rowId === id));
          },
        });
        const resetButton = document.querySelector("[data-atlas-reset]");
        atlas.bindResetButton(resetButton);
        resetButton.addEventListener("click", () => {
          selectedId = null;
          highlightRow(null);
        });

        const trailsButton = document.querySelector("[data-atlas-trails]");
        if (atlas.hasTrails) {
          trailsButton.hidden = false;
          trailsButton.addEventListener("click", () => {
            const visible = trailsButton.getAttribute("aria-pressed") !== "true";
            trailsButton.setAttribute("aria-pressed", String(visible));
            atlas.setTrailsVisible(visible);
          });
        }
        status.remove();
        render();
      })
      .catch((error) => {
        console.error(error);
        status.textContent = "Nie udało się wczytać makiety. Wykaz obok działa normalnie.";
      });
  }
}
