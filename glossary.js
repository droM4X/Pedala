/* Pedala training-abbreviations glossary: a classic script (UMD for Node tests).
   One keyed data source for the Progress glossary and a future History hover.
   English strings are i18n keys and are passed through PedalaI18n.t() at render time. */
(function(root, factory){
  const api = factory();
  if(typeof module === "object" && module.exports) module.exports = api;
  if(root) root.PedalaGlossary = api;
})(typeof window !== "undefined" ? window : globalThis, function(){
  "use strict";

  const entries = [
    {
      key: "ATL",
      name: "Acute Training Load",
      desc: "Acute Training Load is the short-term training load: your average daily TSS over the last 7 days. It is often called fatigue, because a hard week pushes it up quickly. A sudden rise means you have taken on a lot of work."
    },
    {
      key: "CTL",
      name: "Chronic Training Load",
      desc: "Chronic Training Load is the long-term training load: your average daily TSS over the last 42 days. It is often called fitness, because it rises slowly as consistent training adds up. A drop means you have been training less than usual."
    },
    {
      key: "FTP",
      name: "Functional Threshold Power",
      desc: "Functional Threshold Power is the highest power you can hold for about an hour without fading. Workouts use it as the reference: a target of 100% of FTP is roughly your one-hour pace. A higher FTP means more power at the same effort."
    },
    {
      key: "HR zone",
      name: "Heart Rate Zone",
      desc: "A heart rate zone is a range of heart rates, usually a percentage of your maximum heart rate. Pedala uses five zones, from easy recovery up to hard efforts. Training in a zone keeps the effort in the range that session is meant to work."
    },
    {
      key: "IF",
      name: "Intensity Factor",
      desc: "Intensity Factor is the ratio of your normalized power for a ride to your functional threshold power (FTP). It describes how hard the effort was compared with what you could sustain for one hour: 1.00 means you rode at FTP. IF is one number for the whole session, so it tells you more about overall difficulty than about any single moment.",
      bandTitle: "How to read IF values",
      bandHeader: "Training load",
      bands: [
        { lo: 0.50, hi: 0.60, label: "Very easy, recovery" },
        { lo: 0.60, hi: 0.75, label: "Easy endurance" },
        { lo: 0.75, hi: 0.85, label: "Moderate, tempo" },
        { lo: 0.85, hi: 0.95, label: "Hard" },
        { lo: 0.95, hi: 1.05, label: "Around threshold" },
        { lo: 1.05, hi: 1.15, label: "Very intense" },
        { lo: 1.15, hi: null, label: "Short, very intense effort" }
      ]
    },
    {
      key: "NP",
      name: "Normalized Power",
      desc: "Normalized Power is an adjusted average power that gives more weight to hard surges than a plain average. Two rides with the same average power can have different normalized power if one of them was more variable. It is used for IF and TSS because it reflects the physiological cost of the effort."
    },
    {
      key: "TSB",
      name: "Training Stress Balance",
      desc: "Training Stress Balance is your form: fitness (CTL) minus fatigue (ATL). A positive value means you are fresher than your recent training load, a negative one means you are carrying fatigue. It is a guide, not a verdict: how you feel matters too."
    },
    {
      key: "TSS",
      name: "Training Stress Score",
      desc: "Training Stress Score estimates the training load of a ride from its duration and intensity. One hour at FTP is 100 TSS; an easier or shorter ride scores less, a harder or longer one more. It lets rides of different lengths and intensities be added up and compared."
    },
    {
      key: "VO2max",
      name: "VO2max",
      desc: "VO2max is the maximum amount of oxygen your body can take up and use per minute, usually given in millilitres per kilogram per minute. It is a broad measure of aerobic capacity: a higher value means more oxygen reaches the working muscles. It is set largely by training and genetics, and it limits how much power you can produce for several minutes."
    }
  ];

  const byKey = Object.fromEntries(entries.map(entry => [entry.key, entry]));

  const t = (s, vars) => PedalaI18n.t(s, vars);
  const num = n => PedalaI18n.tnum(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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
        for(const heading of [entry.key, t(entry.bandHeader)]){
          const th = document.createElement("th");
          th.textContent = heading;
          head.append(th);
        }
        const body = table.createTBody();
        for(const band of entry.bands){
          const row = body.insertRow();
          row.insertCell().textContent = num(band.lo) + (band.hi === null ? "+" : "\u2013" + num(band.hi));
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
