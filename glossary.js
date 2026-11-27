/* Pedala training-abbreviations glossary: a classic script (UMD for Node tests).
   One keyed data source for the Progress glossary and a future History hover.
   English strings are i18n keys and are passed through PedalaI18n.t() at render time. */
(function(root, factory){
  const api = factory();
  if(typeof module === "object" && module.exports) module.exports = api;
  if(root) root.PedalaGlossary = api;
})(typeof window !== "undefined" ? window : globalThis, function(){
  "use strict";

  /* Every entry shows the same two-column value table; only the rows differ. */
  const table = {
    bandTitle: "Value table",
    valueHeader: "Value",
    bandHeader: "Interpretation"
  };

  const entries = [
    {
      key: "ATL",
      name: "Acute Training Load",
      desc: "Short-term training load: usually the weighted average TSS of the last 7 days. It indicates recent fatigue.",
      ...table,
      bands: [
        { value: "0–30", label: "Low load" },
        { value: "30–60", label: "Moderate load" },
        { value: "60–100", label: "High" },
        { value: "100+", label: "Very high" }
      ]
    },
    {
      key: "CTL",
      name: "Chronic Training Load",
      desc: "Long-term training load: usually the weighted average TSS of the last 42 days. One measure of fitness, or of the training capacity you have built up.",
      ...table,
      bands: [
        { value: "0–30", label: "Low fitness load" },
        { value: "30–60", label: "Moderate" },
        { value: "60–100", label: "High" },
        { value: "100+", label: "Very high" }
      ]
    },
    {
      key: "FTP",
      name: "Functional Threshold Power",
      desc: "The estimated maximum power (W) you can sustain for about an hour. It is the basis for the training zones and power-based training-load calculations.",
      ...table,
      bands: [
        { value: "1.5–2.0 W/kg", label: "Basic hobby level" },
        { value: "2.0–2.5 W/kg", label: "Regular rider" },
        { value: "2.5–3.0 W/kg", label: "Good amateur" },
        { value: "3.0–3.5 W/kg", label: "Trained amateur" }
      ]
    },
    {
      key: "HR Zone",
      name: "Heart Rate Zone",
      desc: "Heart rate zones define workout intensity relative to your maximum heart rate or lactate-threshold heart rate. They help you tell whether you are working in a recovery, endurance or intense range.",
      ...table,
      bands: [
        { value: "Z1", label: "Recovery" },
        { value: "Z2", label: "Endurance" },
        { value: "Z3", label: "Tempo" },
        { value: "Z4", label: "Threshold" },
        { value: "Z5", label: "VO2max" }
      ]
    },
    {
      key: "IF",
      name: "Intensity Factor",
      desc: "The intensity of a workout relative to FTP. It is calculated as NP / FTP. For example, 0.75 means the NP was 75% of FTP.",
      ...table,
      bands: [
        { value: "0.50–0.60", label: "Very easy" },
        { value: "0.60–0.75", label: "Easy" },
        { value: "0.75–0.85", label: "Moderate" },
        { value: "0.85–0.95", label: "Hard" },
        { value: "0.95–1.05", label: "Around threshold" },
        { value: "1.05+", label: "Very intense" }
      ]
    },
    {
      key: "NP",
      name: "Normalized Power",
      desc: "Normalized power takes the power fluctuations during a ride into account. It reflects the physiological load of a workout better than plain average power.",
      ...table,
      bands: [
        { value: "Relative to FTP", label: "Representative power for the workout's intensity" }
      ]
    },
    {
      key: "TSB",
      name: "Training Stress Balance",
      desc: "The difference between CTL and ATL (CTL − ATL). It estimates how fresh or tired you are right now. A positive value usually means you are fresher, a negative value means accumulated fatigue.",
      ...table,
      bands: [
        { value: "Above +10", label: "Fresh, rested" },
        { value: "0 to +10", label: "Fresh" },
        { value: "0 to -10", label: "Slight fatigue" },
        { value: "-10 to -30", label: "Significant fatigue" },
        { value: "Below -30", label: "High load" }
      ]
    },
    {
      key: "TSS",
      name: "Training Stress Score",
      desc: "The overall training-load score of a workout, taking intensity and duration into account. 100 TSS is roughly one hour of riding at FTP intensity.",
      ...table,
      bands: [
        { value: "0–50", label: "Easy workout" },
        { value: "50–100", label: "Moderate workout" },
        { value: "100–150", label: "Significant" },
        { value: "150–200", label: "High workout" },
        { value: "200+", label: "Very high workout" }
      ]
    },
    {
      key: "VO2Max",
      name: "Maximal Oxygen Uptake",
      desc: "Maximum oxygen uptake: the largest amount of oxygen your body can use per minute per kilogram of body weight. It is measured in ml/kg/min and is an important marker of aerobic capacity.",
      ...table,
      bands: [
        { value: "30–40", label: "Average" },
        { value: "40–50", label: "Good" },
        { value: "50–60", label: "Very good" },
        { value: "60+", label: "Outstanding" }
      ]
    }
  ];

  const byKey = Object.fromEntries(entries.map(entry => [entry.key, entry]));

  const t = (s, vars) => PedalaI18n.t(s, vars);
  const slug = key => key.replace(/[^A-Za-z0-9]+/g, "-");

  /* Build every panel at startup so each English string reaches t() during the ?i18n=keys walk.
     Selection only toggles aria-selected and hidden. */
  function render(root){
    if(!root) return;
    const list = root.querySelector("#glossary-list");
    const detail = root.querySelector("#glossary-detail");
    const caveat = root.querySelector("#glossary-caveat");
    if(!list || !detail) return;
    list.textContent = "";
    detail.textContent = "";
    const panels = new Map();

    entries.forEach((entry, i) => {
      const id = slug(entry.key);
      const button = document.createElement("button");
      button.type = "button";
      button.id = "glossary-tab-" + id;
      button.setAttribute("role", "tab");
      button.setAttribute("aria-controls", "glossary-panel-" + id);
      button.setAttribute("aria-selected", i === 0 ? "true" : "false");
      button.textContent = entry.key;
      list.append(button);

      const panel = document.createElement("div");
      panel.id = "glossary-panel-" + id;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", button.id);
      panel.hidden = i !== 0;

      const name = document.createElement("h3");
      name.textContent = t(entry.name);
      const desc = document.createElement("p");
      desc.className = "note";
      desc.textContent = t(entry.desc);
      panel.append(name, desc);

      if(entry.bands && entry.bands.length){
        const bandTitle = document.createElement("h4");
        bandTitle.textContent = t(entry.bandTitle);
        const wrap = document.createElement("div");
        wrap.className = "laps-wrap";
        const table = document.createElement("table");
        table.className = "laps";
        const head = table.createTHead().insertRow();
        for(const heading of [t(entry.valueHeader), t(entry.bandHeader)]){
          const th = document.createElement("th");
          th.textContent = heading;
          head.append(th);
        }
        const body = table.createTBody();
        for(const band of entry.bands){
          const row = body.insertRow();
          row.insertCell().textContent = t(band.value);
          row.insertCell().textContent = t(band.label);
        }
        wrap.append(table);
        panel.append(bandTitle, wrap);
      }

      detail.append(panel);
      panels.set(entry.key, panel);
      button.addEventListener("click", () => select(entry.key));
    });

    function select(key){
      const entry = byKey[key];
      for(const e of entries){
        const chosen = e.key === key;
        list.querySelector("#glossary-tab-" + slug(e.key)).setAttribute("aria-selected", chosen ? "true" : "false");
        panels.get(e.key).hidden = !chosen;
      }
      if(caveat) caveat.hidden = !(entry && entry.bands && entry.bands.length);
    }

    select(entries[0].key);
  }

  return { entries, byKey, render };
});
