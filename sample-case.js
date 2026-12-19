/* Sample case for Claimscape.
   Every patent record below is invented for demonstration. The ids (S-1001 ...),
   assignees and texts do not refer to real patents or real companies.
   Replace them by importing a CSV/JSON export or by running a live search. */
(function (root) {
  const SAMPLE = {
    sample: true,
    invention: {
      title: "Module-level thermal runaway early-warning unit",
      summary:
        "A sensing and control unit fitted inside each EV battery module enclosure that houses the cells. It watches for electrolyte vent gas, " +
        "compares each cell's heating rate with its neighbours, tracks single-frequency impedance, fuses the three " +
        "signals in an on-module classifier and, when the fused score crosses a threshold, acts before a runaway: it isolates the module, opens a valve on the pack's coolant circuit to divert coolant to it " +
        "and tells the vehicle how many minutes remain.",
      features: [
        "A metal-oxide gas sensor inside the battery module detecting hydrogen or carbon monoxide released by electrolyte venting",
        "Temperature sensors measuring the rate of temperature rise of each cell relative to neighbouring cells",
        "Single-frequency electrochemical impedance measurement of each cell during operation",
        "An on-module processor fusing the gas, temperature-rate and impedance signals in a trained classifier",
        "Opening a module contactor to isolate the faulty module before thermal runaway",
        "Diverting coolant flow to the faulty module on detection",
        "Reporting an estimated time remaining before thermal runaway to the vehicle controller"
      ],
      type: "product",          // product | process | software | composition | design
      detectability: "visible",  // visible | partial | hidden  (can a rival's use be seen from their product?)
      entity: "startup",         // individual | startup | msme | large | academic
      markets: ["IN", "EP"],
      secrets: "the trained classifier weights, thresholds and training data",
      tmClasses: "Classes 9 and 12 for a battery safety product.",
      launch: "2027-09-01",
      budget: 1200000,           // INR available for protection over 3 years
      value: { base: 1200, growth: 18, royalty: 3, share: 15, discount: 14, years: 12 }
    },
    // Analyst review: a person checked these matches and overruled the word-matching score.
    overrides: {
      disclose: { "S-1008|F7": 0 },
      read: {},
      notes: { "S-1008|F7": "Remaining useful life before capacity fade is a different quantity from time left before thermal runaway." }
    },
    lexicon: {
      "carbon monoxide": "co_gas",
      "h2": "hydrogen",
      "off-gas": "vent",
      "vent gas": "vent",
      "venting": "vent",
      "electrochemical impedance spectroscopy": "impedance",
      "eis": "impedance",
      "machine learning classifier": "classifier",
      "machine learning": "classifier",
      "trained model": "classifier",
      "neural network": "classifier",
      "disconnect": "isolate",
      "disconnecting": "isolate",
      "cut off": "isolate",
      "overheating": "overheat",
      "microcontroller": "controller",
      "processor": "controller",
      "battery management system": "bms"
    },
    patents: [
      { id: "S-1001", title: "Battery pack with hydrogen detection and automatic disconnection", assignee: "Kestrel Cells", filed: "2017-05-02", status: "granted", jur: ["IN", "US", "EP", "CN"], cites: 64, family: 9, cpc: "H01M10/48",
        abstract: "A battery pack includes a hydrogen gas sensor within the pack enclosure. A controller compares the hydrogen concentration with a threshold and opens a contactor to disconnect the cells when the threshold is exceeded, limiting the spread of thermal runaway.",
        claim: ["a battery enclosure housing a plurality of battery cells", "a gas sensor inside the enclosure detecting hydrogen released by a venting cell", "a controller comparing the hydrogen concentration with a threshold", "opening a contactor to isolate the battery cells when the threshold is exceeded"] },
      { id: "S-1002", title: "Cell temperature rise-rate monitor", assignee: "Northmere Energy", filed: "2004-02-11", status: "granted", jur: ["US", "EP"], cites: 88, family: 6, cpc: "H01M10/48",
        abstract: "Each cell carries a temperature sensor. The rate of temperature rise of each cell is compared with that of neighbouring cells and a warning is generated when one cell heats faster than its neighbours.",
        claim: ["temperature sensors on each battery cell", "computing the rate of temperature rise of each cell", "comparing the rate of each cell with the rate of neighbouring cells", "generating a warning when a cell heats faster than its neighbours"] },
      { id: "S-1003", title: "Multi-sensor fusion for thermal runaway prediction", assignee: "Tarn Labs", filed: "2023-08-19", status: "pending", jur: ["US", "EP", "IN"], cites: 3, family: 4, cpc: "G01R31/367",
        abstract: "Gas and temperature signals from a battery module are fused by a machine learning classifier that predicts the onset of thermal runaway and alerts the vehicle controller.",
        claim: ["receiving gas sensor signals and cell temperature signals from a battery module", "a machine learning classifier fusing the gas and temperature signals", "predicting the onset of thermal runaway", "alerting the vehicle controller"] },
      { id: "S-1004", title: "Internal temperature estimation from single-frequency impedance", assignee: "Mizuchi Electric", filed: "2015-09-30", status: "granted", jur: ["US", "CN", "JP"], cites: 41, family: 5, cpc: "G01R31/389",
        abstract: "An alternating current at a single frequency is applied to a cell in operation. The electrochemical impedance phase is used to estimate the internal temperature of the cell.",
        claim: ["applying an alternating current at a single frequency to a battery cell", "measuring the electrochemical impedance of the cell during operation", "estimating the internal temperature of the cell from the impedance phase"] },
      { id: "S-1005", title: "Coolant diversion to an overheating battery module", assignee: "Halden Automotive", filed: "2019-11-05", status: "granted", jur: ["IN", "EP", "US"], cites: 12, family: 6, cpc: "H01M10/613",
        abstract: "Valves on a shared coolant circuit raise the coolant flow to a battery module that is detected as overheating, while lowering the flow to the other modules.",
        claim: ["a coolant circuit serving a plurality of battery modules", "valves controlling the coolant flow to each module", "detecting an overheating module", "increasing the coolant flow to the overheating module while reducing the flow to the other modules"] },
      { id: "S-1006", title: "Vent gas detection with a metal-oxide sensor", assignee: "Sorrel Power Systems", filed: "2012-06-18", status: "lapsed", jur: ["US", "EP"], cites: 37, family: 3, cpc: "G01N27/12",
        abstract: "A metal oxide semiconductor gas sensor placed in the vent duct of a battery pack detects carbon monoxide produced by electrolyte decomposition.",
        claim: ["a metal oxide semiconductor gas sensor", "positioned in a vent duct of a battery pack", "detecting carbon monoxide produced by electrolyte decomposition"] },
      { id: "S-1007", title: "Module-level monitoring unit with module isolation", assignee: "Arunodaya Mobility", filed: "2021-03-22", status: "granted", jur: ["IN"], cites: 6, family: 1, cpc: "H01M10/42",
        abstract: "A monitoring unit mounted on each battery module measures cell voltages and temperatures. A module processor detects a fault and opens a module contactor that isolates the faulty module from the pack.",
        claim: ["a monitoring unit mounted on each battery module", "measuring cell voltages and temperatures", "a module processor detecting a fault", "a module contactor isolating the faulty module from the pack"] },
      { id: "S-1008", title: "Remaining useful life estimation for lithium-ion cells", assignee: "Brightwater University", filed: "2020-01-14", status: "granted", jur: ["US", "EP"], cites: 29, family: 2, cpc: "G01R31/392",
        abstract: "The remaining useful life of a cell before capacity fade is estimated from its impedance history and reported to the vehicle controller.",
        claim: ["recording an impedance history of a battery cell", "estimating a remaining useful life before capacity fade", "reporting the estimate to a vehicle controller"] },
      { id: "S-1009", title: "Gas-triggered contactor control with sensor self-test", assignee: "Kestrel Cells", filed: "2024-02-07", status: "pending", jur: ["IN", "US", "EP"], cites: 0, family: 3, cpc: "H01M10/48",
        abstract: "A hydrogen sensor in a battery module is self-tested periodically; detected hydrogen opens a contactor.",
        claim: ["a hydrogen sensor in a battery module", "periodically self-testing the sensor", "opening a contactor when hydrogen is detected"] },
      { id: "S-1010", title: "Fire suppression aerosol for battery packs", assignee: "Velo Battery Co", filed: "2018-07-09", status: "granted", jur: ["CN", "US"], cites: 15, family: 2, cpc: "A62C3/16",
        abstract: "An aerosol generator inside the battery pack is triggered by a smoke detector and releases a fire suppressing aerosol.",
        claim: ["an aerosol generator in the battery pack", "triggered by a smoke detector", "releasing a fire suppressing aerosol"] },
      { id: "S-1011", title: "Phase-change barrier between battery cells", assignee: "Ostrava Thermal", filed: "2016-04-26", status: "granted", jur: ["EP"], cites: 22, family: 2, cpc: "H01M10/659",
        abstract: "Sheets of phase-change material placed between cells absorb heat from a failing cell and slow propagation to its neighbours.",
        claim: ["a phase change material sheet placed between adjacent cells", "absorbing heat released by a failing cell", "slowing heat propagation to neighbouring cells"] },
      { id: "S-1012", title: "Impedance spectroscopy for detecting lithium plating", assignee: "Mizuchi Electric", filed: "2022-10-03", status: "pending", jur: ["US", "EP", "JP", "IN"], cites: 1, family: 4, cpc: "G01R31/389",
        abstract: "An impedance spectrum across several frequencies reveals lithium plating; the charging current is then reduced.",
        claim: ["measuring an impedance spectrum across multiple frequencies", "detecting lithium plating from changes in the spectrum", "reducing the charging current"] },
      { id: "S-1013", title: "Cell balancing with temperature compensation", assignee: "Northmere Energy", filed: "2018-02-15", status: "granted", jur: ["IN", "EP", "US"], cites: 9, family: 5, cpc: "H02J7/00",
        abstract: "Passive balancing currents are adjusted for cell temperature so that hot cells are not loaded further.",
        claim: ["balancing the charge of series connected cells", "measuring the temperature of each cell", "lowering the balancing current of hotter cells"] },
      { id: "S-1014", title: "Pressure sensing of cell swelling for runaway warning", assignee: "Halden Automotive", filed: "2020-09-28", status: "granted", jur: ["EP", "US", "IN"], cites: 11, family: 4, cpc: "H01M10/48",
        abstract: "A pressure sensor between cells detects swelling and generates a thermal runaway warning.",
        claim: ["a pressure sensor placed between battery cells", "detecting swelling of a cell", "generating a thermal runaway warning"] },
      { id: "S-1015", title: "Wireless battery management with module processors", assignee: "Tarn Labs", filed: "2021-06-01", status: "granted", jur: ["US", "EP", "IN"], cites: 18, family: 5, cpc: "H01M10/42",
        abstract: "Module processors sample cell voltage and temperature and report fault flags wirelessly to a pack controller.",
        claim: ["module processors communicating wirelessly with a pack controller", "each module processor sampling cell voltage and temperature", "transmitting fault flags to the pack controller"] },
      { id: "S-1016", title: "Contactor control for battery fault isolation", assignee: "Sorrel Power Systems", filed: "2006-05-30", status: "granted", jur: ["US", "EP"], cites: 72, family: 7, cpc: "H01M10/44",
        abstract: "A pack controller opens a contactor to isolate a battery string when a fault is detected.",
        claim: ["a battery string connected through a contactor", "a pack controller detecting a fault", "opening the contactor to isolate the battery string"] },
      { id: "S-1017", title: "Optical fibre sensing of electrolyte vapour inside cells", assignee: "Brightwater University", filed: "2022-05-12", status: "pending", jur: ["US", "EP"], cites: 2, family: 2, cpc: "G01N21/77",
        abstract: "An optical fibre sensor inside a cell detects electrolyte vapour before the cell vents.",
        claim: ["an optical fibre sensor inside a battery cell", "detecting electrolyte vapour", "signalling an incipient venting event"] },
      { id: "S-1018", title: "Thermal runaway early warning from gas and impedance", assignee: "Arunodaya Mobility", filed: "2023-11-20", status: "pending", jur: ["IN"], cites: 0, family: 1, cpc: "H01M10/48",
        abstract: "A gas sensor in the battery module and a fixed-frequency impedance measurement of each cell are combined by a controller to detect early thermal runaway.",
        claim: ["a gas sensor in the battery module", "measuring the impedance of each cell at a fixed frequency", "a controller combining the gas signal and the impedance to detect early thermal runaway"] },
      { id: "S-1019", title: "Ceramic coated separator", assignee: "Velo Battery Co", filed: "2019-03-11", status: "granted", jur: ["CN", "US", "IN"], cites: 31, family: 6, cpc: "H01M50/449",
        abstract: "A polyolefin separator with an alumina coating resists shrinkage at high temperature.",
        claim: ["a polyolefin separator", "coated with alumina particles", "resisting shrinkage at high temperature"] },
      { id: "S-1020", title: "Vent channel for directing cell gases out of a pack", assignee: "Ostrava Thermal", filed: "2017-10-02", status: "granted", jur: ["EP", "US"], cites: 19, family: 3, cpc: "H01M50/30",
        abstract: "Vent gases released by a failing cell are guided through a channel and out of the pack away from the cabin.",
        claim: ["a vent channel in the battery pack", "guiding gases released by a failing cell", "exhausting the gases away from the cabin"] },
      { id: "S-1021", title: "Neighbour-cell temperature differential detection", assignee: "Mizuchi Electric", filed: "2013-08-05", status: "lapsed", jur: ["US", "JP"], cites: 24, family: 3, cpc: "H01M10/48",
        abstract: "A fault is flagged when the temperature of a cell exceeds the mean temperature of its neighbouring cells by a margin.",
        claim: ["measuring the temperature of each cell", "computing the mean temperature of neighbouring cells", "flagging a fault when a cell exceeds the neighbour mean by a margin"] },
      { id: "S-1022", title: "Predictive cooling with a battery digital twin", assignee: "Halden Automotive", filed: "2024-06-17", status: "pending", jur: ["EP", "US", "IN"], cites: 0, family: 3, cpc: "B60L58/26",
        abstract: "A digital twin of the battery predicts cell temperatures and pre-cools modules expected to overheat.",
        claim: ["a digital twin model of the battery", "predicting cell temperatures", "pre-cooling modules predicted to overheat"] },
      { id: "S-1023", title: "Battery module with integrated sensing flex circuit", assignee: "Kestrel Cells", filed: "2014-11-24", status: "granted", jur: ["US", "EP", "CN", "IN"], cites: 46, family: 8, cpc: "H01M50/50",
        abstract: "A flexible printed circuit carries voltage and temperature sense lines for every cell of a module.",
        claim: ["a flexible printed circuit spanning the battery module", "voltage sense lines to every cell", "temperature sensors mounted on the flexible circuit"] },
      { id: "S-1024", title: "Federated learning of battery fault models across a fleet", assignee: "Tarn Labs", filed: "2025-01-29", status: "pending", jur: ["US", "EP", "IN"], cites: 0, family: 3, cpc: "G06N20/00",
        abstract: "Vehicles train local fault classifiers and share model updates without sharing raw battery data.",
        claim: ["training a battery fault classifier on each vehicle", "sharing model updates with a server", "aggregating the updates into a fleet model"] },
      { id: "S-1025", title: "Hydrogen detection and ventilation for battery rooms", assignee: "Northmere Energy", filed: "2009-04-20", status: "granted", jur: ["US", "EP"], cites: 53, family: 4, cpc: "H01M10/52",
        abstract: "A hydrogen detector in a stationary battery room switches on a ventilation fan when the concentration exceeds a threshold.",
        claim: ["a hydrogen detector in a battery room", "comparing the hydrogen concentration with a threshold", "switching on a ventilation fan"] },
      { id: "S-1026", title: "Carbon monoxide sensor array for lithium battery off-gas", assignee: "Brightwater University", filed: "2016-08-30", status: "lapsed", jur: ["US"], cites: 33, family: 1, cpc: "G01N33/00",
        abstract: "An array of carbon monoxide sensors around a battery module detects off-gas from a venting lithium cell.",
        claim: ["an array of carbon monoxide sensors around a battery module", "detecting off-gas from a venting lithium cell"] },
      { id: "S-1027", title: "Liquid immersion cooling for battery modules", assignee: "Velo Battery Co", filed: "2022-01-18", status: "granted", jur: ["IN", "CN"], cites: 4, family: 2, cpc: "H01M10/6567",
        abstract: "Cells are immersed in a dielectric liquid that is pumped through a heat exchanger.",
        claim: ["battery cells immersed in a dielectric liquid", "pumping the liquid through a heat exchanger"] },
      { id: "S-1028", title: "Safety check for swapped battery packs", assignee: "Arunodaya Mobility", filed: "2020-12-07", status: "granted", jur: ["IN"], cites: 7, family: 1, cpc: "B60L53/80",
        abstract: "A swapping station reads the pack's stored fault log and cell temperatures before releasing it to a rider.",
        claim: ["a battery swapping station", "reading a stored fault log of a battery pack", "checking cell temperatures before releasing the pack"] }
    ]
  };
  if (typeof module !== "undefined" && module.exports) module.exports = SAMPLE;
  else root.CS_SAMPLE = SAMPLE;
})(this);
