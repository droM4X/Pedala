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

  /* Task 2 fills the Progress section from this data. */
  function render(root){}

  return { entries, byKey, render };
});
