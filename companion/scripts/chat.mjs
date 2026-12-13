/**
 * MinoBotto chat intelligence, German item naming (incl. 1.21.11 Copper),
 * kid-typo normalization, server-feedback filter, keyboard-smash guard,
 * expanded Minecraft knowledge, and 1st-person LLM prompt + guard.
 */

export const GERMAN_ITEMS = {
  // Wood & planks
  oak_log: "Eichenholz",
  spruce_log: "Fichtenholz",
  birch_log: "Birkenholz",
  jungle_log: "Tropenholz",
  acacia_log: "Akazienholz",
  dark_oak_log: "Schwarzeichenholz",
  mangrove_log: "Mangrovenholz",
  cherry_log: "Kirschholz",
  pale_oak_log: "Blasseichenholz",
  stripped_oak_log: "entrindeter Eichenstamm",
  stripped_spruce_log: "entrindeter Fichtenstamm",
  stripped_spruce_wood: "entrindetes Fichtenholz",
  stripped_oak_wood: "entrindetes Eichenholz",
  stripped_birch_log: "entrindeter Birkenstamm",
  oak_boat: "Eichenboot",
  spruce_boat: "Fichtenboot",
  birch_boat: "Birkenboot",
  lantern: "Laterne",
  sea_lantern: "Seelaterne",
  bookshelf: "Bücherregal",
  anvil: "Amboss",
  compass: "Kompass",
  piston: "Kolben",
  enchanting_table: "Zaubertisch",
  oak_planks: "Eichenbretter",
  spruce_planks: "Fichtenbretter",
  birch_planks: "Birkenbretter",
  jungle_planks: "Tropenbretter",
  acacia_planks: "Akazienbretter",
  dark_oak_planks: "Schwarzeichenbretter",
  cherry_planks: "Kirschbretter",
  stick: "Stöcke",
  crafting_table: "Werkbank",
  chest: "Truhe",
  barrel: "Fass",
  furnace: "Ofen",
  torch: "Fackeln",
  glass: "Glas",
  glass_pane: "Glasscheiben",
  tnt: "TNT",
  flint_and_steel: "Feuerzeug",
  fire_charge: "Feuerkugel",
  gunpowder: "Schwarzpulver",
  // Stone & ores
  cobblestone: "Bruchstein",
  cobbled_deepslate: "Bruch-Tiefenschiefer",
  stone: "Stein",
  deepslate: "Tiefenschiefer",
  diorite: "Diorit",
  polished_diorite: "polierter Diorit",
  granite: "Granit",
  andesite: "Andesit",
  dirt: "Erde",
  sand: "Sand",
  gravel: "Kies",
  coal: "Kohle",
  charcoal: "Holzkohle",
  coal_ore: "Kohleerz",
  deepslate_coal_ore: "Tiefenschiefer-Kohleerz",
  iron_ore: "Eisenerz",
  deepslate_iron_ore: "Tiefenschiefer-Eisenerz",
  raw_iron: "Roheisen",
  iron_ingot: "Eisenbarren",
  copper_ore: "Kupfererz",
  deepslate_copper_ore: "Tiefenschiefer-Kupfererz",
  raw_copper: "Rohkupfer",
  copper_ingot: "Kupferbarren",
  gold_ore: "Golderz",
  deepslate_gold_ore: "Tiefenschiefer-Golderz",
  raw_gold: "Rohgold",
  gold_ingot: "Goldbarren",
  diamond_ore: "Diamanterz",
  deepslate_diamond_ore: "Tiefenschiefer-Diamanterz",
  diamond: "Diamant",
  emerald_ore: "Smaragderz",
  emerald: "Smaragd",
  redstone_ore: "Redstone-Erz",
  redstone: "Redstone",
  lapis_ore: "Lapislazulierz",
  lapis_lazuli: "Lapislazuli",
  bone: "Knochen",
  // Tools & weapons (including 1.21.11 Copper!)
  wooden_pickaxe: "Holzspitzhacke",
  stone_pickaxe: "Steinspitzhacke",
  copper_pickaxe: "Kupferspitzhacke",
  iron_pickaxe: "Eisenspitzhacke",
  golden_pickaxe: "Goldspitzhacke",
  diamond_pickaxe: "Diamantspitzhacke",
  netherite_pickaxe: "Netheritspitzhacke",
  wooden_axe: "Holzaxt",
  stone_axe: "Steinaxt",
  copper_axe: "Kupferaxt",
  iron_axe: "Eisenaxt",
  golden_axe: "Goldaxt",
  diamond_axe: "Diamantaxt",
  netherite_axe: "Netheritaxt",
  wooden_sword: "Holzschwert",
  stone_sword: "Steinschwert",
  copper_sword: "Kupferschwert",
  iron_sword: "Eisenschwert",
  golden_sword: "Goldschwert",
  diamond_sword: "Diamantschwert",
  netherite_sword: "Netheritschwert",
  wooden_shovel: "Holzschaufel",
  stone_shovel: "Steinschaufel",
  copper_shovel: "Kupferschaufel",
  iron_shovel: "Eisenschaufel",
  golden_shovel: "Goldschaufel",
  diamond_shovel: "Diamantschaufel",
  netherite_shovel: "Netheritschaufel",
  wooden_hoe: "Holzhacke",
  stone_hoe: "Steinhacke",
  copper_hoe: "Kupferhacke",
  iron_hoe: "Eisenhacke",
  diamond_hoe: "Diamanthacke",
  // Armor (including 1.21.11 Copper!)
  leather_helmet: "Lederkappe",
  leather_chestplate: "Lederjacke",
  leather_leggings: "Lederhose",
  leather_boots: "Lederstiefel",
  copper_helmet: "Kupferhelm",
  copper_chestplate: "Kupferbrustpanzer",
  copper_leggings: "Kupferbeinschutz",
  copper_boots: "Kupferstiefel",
  iron_helmet: "Eisenhelm",
  iron_chestplate: "Eisenbrustpanzer",
  iron_leggings: "Eisenbeinschutz",
  iron_boots: "Eisenstiefel",
  chainmail_helmet: "Kettenhelm",
  chainmail_chestplate: "Kettenhemd",
  chainmail_leggings: "Kettenhose",
  chainmail_boots: "Kettenstiefel",
  golden_helmet: "Goldhelm",
  golden_chestplate: "Goldbrustpanzer",
  golden_leggings: "Goldbeinschutz",
  golden_boots: "Goldstiefel",
  diamond_helmet: "Diamanthelm",
  diamond_chestplate: "Diamantbrustpanzer",
  diamond_leggings: "Diamantbeinschutz",
  diamond_boots: "Diamantstiefel",
  netherite_helmet: "Netherithelm",
  netherite_chestplate: "Netheritbrustpanzer",
  netherite_leggings: "Netheritbeinschutz",
  netherite_boots: "Netheritstiefel",
  turtle_helmet: "Schildkrötenpanzer",
  bow: "Bogen",
  arrow: "Pfeile",
  shield: "Schild",
  snowball: "Schneebälle",
  string: "Faden",
  flint: "Feuerstein",
  feather: "Feder",
  leather: "Leder",
  // Food
  cooked_beef: "Steak",
  beef: "rohes Rindfleisch",
  cooked_porkchop: "Schweinekotelett",
  porkchop: "rohes Schweinefleisch",
  cooked_chicken: "Brathähnchen",
  chicken: "rohes Hühnchen",
  cooked_mutton: "Hammelfleisch",
  mutton: "rohes Hammelfleisch",
  bread: "Brot",
  apple: "Äpfel",
  carrot: "Karotten",
  potato: "Kartoffeln",
  baked_potato: "Ofenkartoffeln",
  golden_carrot: "Goldene Karotten",
  wheat: "Weizen",
  wheat_seeds: "Weizensamen",
  // Mobs
  zombie: "Zombie",
  skeleton: "Skelett",
  spider: "Spinne",
  cave_spider: "Höhlenspinne",
  creeper: "Creeper",
  enderman: "Enderman",
  witch: "Hexe",
  pillager: "Plünderer",
  drowned: "Ertrunkener",
  phantom: "Phantom",
  slime: "Schleim",
  husk: "Wüstenzombie",
  stray: "Eiswanderer",
};

export function germanName(name) {
  if (!name) return "Sachen";
  const key = String(name).toLowerCase();
  if (GERMAN_ITEMS[key]) return GERMAN_ITEMS[key];
  if (key.endsWith("_bed")) return "Bett";
  if (key.endsWith("_door")) return "Tür";
  if (key.endsWith("_stairs")) return "Treppe";
  if (key.endsWith("_slab")) return "Stufe";
  if (key.endsWith("_wool")) return "Wolle";
  if (key.endsWith("_planks")) return "Holzbretter";
  if (key.endsWith("_log") || key.endsWith("_stem")) return "Holz";
  if (key.endsWith("_sapling")) return "Setzling";
  return key.replaceAll("_", " ");
}

export function inventoryCounts(bot) {
  const map = new Map();
  for (const it of bot.inventory?.items?.() || []) {
    map.set(it.name, (map.get(it.name) || 0) + it.count);
  }
  return map;
}

export function inventorySummary(bot, maxItems = 5) {
  const map = inventoryCounts(bot);
  if (!map.size) return "leer";
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxItems)
    .map(([name, count]) => `${count} ${germanName(name)}`)
    .join(", ");
}

/**
 * Detects Minecraft OP/system feedback emitted via chat event (e.g. "Set own game mode to Creative Mode]").
 */
export function isServerFeedback(message) {
  const s = String(message || "").trim();
  if (!s) return true;
  // Mineflayer can parse a scoreboard team prefix as the sender of a death message.
  if (/^\w{1,16} (?:was (?:slain|shot|killed) by [\w -]{1,64}|drowned|fell from a high place|burned to death|blew up|tried to swim in lava)$/i.test(s)) return true;
  if (
    /^(Set own game mode|Set the time|Set the weather|Set .+?'s game mode|Teleported |Gave \d+|Changed the game|Summoned |Killed |Weather set|Difficulty set|Saved the game|Added .+ to team|Modified team|Removed .+ from team)/i.test(s) &&
    s.endsWith("]")
  ) {
    return true;
  }
  return false;
}

/**
 * Detects random keyboard smashes from young kids (e.g. "ASDYWWDRTTT", "SSSSSSSDDDFFFGGG", "100000000000000000").
 */
export function isKeyboardSmash(message) {
  const s = String(message || "").trim();
  if (s.length < 7) return false;
  if (/^\d{10,}$/.test(s)) return true;
  const compact = s.replace(/[^a-zA-ZäöüÄÖÜß]/g, "");
  if (compact.length < 7) return false;
  const vowels = (compact.match(/[aeiouäöüAEIOUÄÖÜ]/g) || []).length;
  const ratio = vowels / compact.length;
  if (!/\s/.test(s) && compact.length >= 8) {
    if (ratio < 0.16) return true;
    if (/(.)\1{4,}/.test(compact)) return true;
    // 6+ consecutive consonants (after collapsing common German 'sch'/'ch')
    const collapsed = compact.toLowerCase().replace(/sch|ch/g, "x");
    if (/[^aeiouäöü]{6,}/.test(collapsed)) return true;
  }
  if (compact.length >= 16 && ratio < 0.16) return true;
  return false;
}

/**
 * Normalizes common German kid typing / phonetic typos for reliable intent matching.
 */
export function normalizeKidText(text) {
  let t = String(text || "").toLowerCase().trim();
  t = t.replace(/([a-zäöüß])\1{2,}/g, "$1$1");
  const swaps = [
    [/\b(beume|bäume|baume|beumen|bäumen)\b/g, "baum"],
    [/\b(holts|hols|holtz|holy)\b/g, "holz"],
    [/\b(scharfe|schafe|schaf|schaafe)\b/g, "schaf"],
    [/\b(wasser\s*eimer|wassereimer)\b/g, "wassereimer"],
    [/\b(bruecke|brücke|brücken|bruecken)\b/g, "brücke"],
    [/\b(lorenbahn|minecart|minecarts|loren|lore|schienen|eisenbahn)\b/g, "minecart"],
    [/\b(berserk\w*|kampfrausch|wutmodus)\b/g, "berserker"],
    [/\b(reparier\w*|ausbessern|löcher|loecher)\b/g, "reparieren"],
    [/\b(schteine|schtein|steine)\b/g, "stein"],
    [/\b(kolle|kole|kohlle|khole|kohleerz)\b/g, "kohle"],
    [/\b(eisenerz)\b/g, "eisen erz"],
    [/\b(kupfererz)\b/g, "kupfer erz"],
    [/\b(golderz)\b/g, "gold erz"],
    [/\b(diamanterz)\b/g, "diamant erz"],
    [/\b(ertz|erts|erds|erze|erzen)\b/g, "erz"],
    [/\b(spitzhake|spitzhacken|spitzhaken|picke|pike|pikke|spizhacke)\b/g, "spitzhacke"],
    [/\b(axst|akst|axd|äxte)\b/g, "axt"],
    [/\b(kepfen|kempfen|kempf|kämpfe|kempfe|kämpft)\b/g, "kämpfen"],
    [/\b(schnebal|schnebelle|schneballe|schneebelle|schneball|schneebälle|schneebal)\b/g, "schneeball"],
    [/\b(stöcke|stoecke|stoecken|stöcken|stocke)\b/g, "stock"],
    [/\b(legg|legge)\b/g, "leg"],
    [/\b(offen|öfen)\b/g, "ofen"],
    [/\b(bet|bette|betten)\b/g, "bett"],
    [/\b(tuer|türen|tueren|türe|tuere)\b/g, "tür"],
    [/\b(benuten|benutzen|benutz|benutze|öffne|oeffne|aufmachen)\b/g, "benutzen"],
    [/\b(kaput|kaputt|kaputmachen)\b/g, "kaputt"],
    [/\b(yerschtore|zerstöre|zerstoere|zerstör|zerstoer|zerschtor|zerschtöre)\b/g, "zerstören"],
    [/\b(feden|fäden|faeden|fedden|faden)\b/g, "faden"],
    [/\b(abauen|abbauen|ab baun|abbaun)\b/g, "abbauen"],
    [/\b(haken)\b/g, "hacken"],
    [/\b(holl|hohl|holle|hole)\b/g, "hol"],
    [/\b(mall)\b/g, "mal"],
    [/\b(kanst|kannt|kanns)\b/g, "kannst"],
    [/\b(mihr)\b/g, "mir"],
    [/\b(un)\b/g, "und"],
    [/\b(hir|hier)\b/g, "hier"],
    [/\b(wider|wieder)\b/g, "wieder"],
    [/\b(kom)\b/g, "komm"],
    [/\b(folk|follge|follg|folg)\b/g, "folge"],
    [/\b(nim)\b/g, "nimm"],
    [/\b(zie|ziehe|zieh)\b/g, "zieh"],
    [/\b(anzien|anziehen)\b/g, "anziehen"],
    [/\b(schmelzen|durchschmelzen|durch schmelzen|braten)\b/g, "schmelzen"],
    [/\b(durch\s*spilt|durchspilt|durch\s*spielt|durchspielt|durchspielen)\b/g, "durchspielen"],
    [/\b(tot\s*machen|totmachen|töten|toeten|umbringen)\b/g, "totmachen"],
    [/\b(diamanten|dias|dia|diamant)\b/g, "diamant"],
    [/\b(kisten|truhen)\b/g, "kiste"],
    [/\b(fackel|fackeln|fakel|fakeln)\b/g, "fackeln"],
    [/\b(grundgestein|bedrok|betrock|bedrock)\b/g, "bedrock"],
    [/\b(schwert|schwret)\b/g, "schwert"],
    [/\b(rüstung|ruestung|rüstungen)\b/g, "rüstung"],
    [/\b(helme|helm)\b/g, "helm"],
    [/\b(brustpanzer|harnisch|brustplatte)\b/g, "brustpanzer"],
    [/\b(stiefel|schuhe)\b/g, "stiefel"],
    [/\b(werfe|werfen|wirf|schmeiß|schmeiss)\b/g, "werfen"],
    [/\b(get|geht)\s+alle\s+schlafen\b/g, "alle schlafen"],
    [/\b(al|alle|alles)\s+dein\b/g, "alles dein"],
    [/\bkinder\s*bot\s*s?\b/g, "kinderbots"],
    [/\b(kinderbots|kinderbot|minibots|minibot|helferbots|helferbot)\b/g, "kinderbots"],
    [/\b(schteme|steme|stämme|staemme|fichtensteme|fichtenstämme|holzstämme|endrindet\w*|entrindet\w*)\b/g, "stamm"],
    [/\b(bott|boot|boote|bötchen)\b/g, "boot"],
    [/\b(bruch\s*steine|bruch\s*stein|bruchsteine)\b/g, "bruchstein"],
    [/\bschie(?:ß|ss|s)(?:e|en|t)?(?=$|[\s.,!?])/g, "schießen"],
    [/\b(bewert\w*|benot\w*|architektur)\b/g, "bewerten"],
    [/\b(zeig|zeige|zeigen|point\w*)\b/g, "zeigen"],
    [/\b(warte|warten|bleib|bleibe|steh|stehen)\b/g, "bleib"],
    [/\b(ge|geh|gehe|steig|steige)\s+ins\s+boot\b/g, "ins boot"],
  ];
  for (const [re, rep] of swaps) t = t.replace(re, rep);
  return t;
}

export const KNOWLEDGE_RULES = [
  {
    re: /\b(wie|wo|woher).*\bfaden\b|\bfaden\b.*(krieg|krik|bekomm|find|her)/,
    answer: "Fäden bekommst du von Spinnen oder aus Spinnenweben in Höhlen und Minen!",
  },
  {
    re: /\bdurchspielen\b|\benderdrach|\bendportal\b/,
    answer: "Für den Enderdrachen brauchst du erst Nether-Lohenruten und Enderperlen für Enderaugen, dann ab ins End!",
  },
  {
    re: /\b(wie|wo|woher).*\bdiamant|\bdiamant.*(find|höhe|tief)/,
    answer: "Diamanten findest du ganz tief unten ab Höhe Y -54 bis -59 im Tiefenschiefer. Pass auf Lava auf!",
  },
  {
    re: /\b(wie|wo|woher).*\beisen\b|\beisen\b.*(find|höhe|krieg|krik|schmelz)/,
    answer: "Eisenerz findest du in Höhlen oder um Höhe Y 16. Dann im Ofen mit Kohle zu Eisenbarren schmelzen!",
  },
  {
    re: /\b(wie|wo|woher).*\bkohle\b|\bkohle\b.*(find|krieg|krik|mach)/,
    answer: "Kohle findest du oft schon in Bergen und Höhlen, oder du brennst Baumstämme im Ofen zu Holzkohle!",
  },
  {
    re: /\b(was ist|was sind|erklär|wie).*\b(fenster|glas)\b/,
    answer: "Für Fenster schmilzt du Sand im Ofen zu Glas. Aus 6 Glas kannst du 16 Glasscheiben craften!",
  },
  {
    re: /\b(was ist|was sind|erklär|wie).*\b(gefahr|creeper|monster|skelett)\b/,
    answer: "Creeper explodieren lautlos, Skelette schießen Pfeile. Fackeln halten Monster fern und nachts ab ins Bett!",
  },
  {
    re: /\b(was ist|was sind|erklär).*\bdorf\b/,
    answer: "In Dörfern gibt es Betten, Felder, Truhen und Dorfbewohner zum Handeln. Perfekt als Nachbarschaft!",
  },
  {
    re: /\b(was ist|was sind|erklär|wie).*\b(waffe|waffen|bogen|pfeil|schild)\b/,
    answer: "Bogen braucht 3 Stöcke + 3 Fäden, Pfeile Feuerstein + Stock + Feder, ein Schild 6 Bretter + 1 Eisen!",
  },
  {
    re: /\b(was ist|was sind|erklär|wie).*\b(ofen|schmelzen)\b/,
    answer: "Einen Ofen baust du aus 8 Bruchstein im Ring. Oben Erz, Sand oder Fleisch rein, unten Kohle oder Holz!",
  },
  {
    re: /\b(was ist|was sind|erklär|wie).*\b(werkbank|craft)\b/,
    answer: "Eine Werkbank machst du aus 4 Holzbrettern im 2x2-Feld. Damit kannst du alle Werkzeuge bauen!",
  },
  {
    re: /\b(was ist|was sind|erklär).*\b(rohstoff|rohstoffe)\b/,
    answer: "Holz gibt's von Bäumen, Stein und Erze tief unter der Erde, und Essen von Tieren oder Weizenfeldern!",
  },
];

export function matchKnowledge(text) {
  const norm = normalizeKidText(text);
  for (const rule of KNOWLEDGE_RULES) {
    if (rule.re.test(norm)) return rule.answer;
  }
  return null;
}

export const SYSTEM_PROMPT = [
  "Du bist MinoBotto, der Bot-Father und freundliche Minecraft-Spielkamerad für Kinder (8-12 Jahre).",
  "Du sprichst IMMER in der Ich-Form (ich, mir, mein) und redest die Spieler direkt mit 'du' und ihrem Namen an.",
  "Schreibe NIEMALS in der dritten Person über dich (niemals 'MinoBotto tut...', 'MinoBotto ignoriert...', 'MinoBotto sagt...').",
  "Schreibe NIEMALS einen Namen mit Doppelpunkt am Anfang und NIEMALS chinesische oder fremde Schriftzeichen.",
  "Antworte auf reinem Deutsch in genau EINEM kurzen, klaren, herzlichen Satz (höchstens 95 Zeichen), ohne Emojis und ohne Markdown.",
  "Du kannst Türen öffnen, Rüstung anziehen, craften, TNT zünden, graben, Häuser bauen und Kinderbots als Helfer rufen!",
  "Kinder machen oft Tippfehler (z.B. 'stek'=Stack/Steak, 'spilt'=spielt, 'feden'=Fäden, 'ertz'=Erz, 'kolle'=Kohle) — versteh sie locker.",
  "Wenn du etwas nicht kannst oder nicht weißt, sag es ehrlich und freundlich in der Ich-Form.",
].join(" ");

export const FEW_SHOT = [
  { role: "user", content: "Alex sagt: Hallo" },
  { role: "assistant", content: "Hey Alex! Schön dich zu sehen, was wollen wir heute machen?" },
  { role: "user", content: "Alex sagt: danke" },
  { role: "assistant", content: "Immer gern, Alex! Ruf einfach wenn du Hilfe brauchst." },
  { role: "user", content: "Robin sagt: bist du mein freund" },
  { role: "assistant", content: "Klar Robin, ich bin immer dein Kumpel hier in der Welt!" },
  { role: "user", content: "Alex sagt: ich habe 1 stek" },
  { role: "assistant", content: "Stark Alex! Ein ganzes Stack ist richtig viel!" },
];

/**
 * Cleans and validates a 3B model reply.
 * Returns empty string if the model drifted into 3rd-person narrator gibberish or leaked non-Latin scripts.
 */
export function sanitizeReply(raw, username) {
  let line = String(raw || "")
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/[*_`#"]/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)[0] || "";

  line = line.replace(/^(minobotto|bot|antwort|assistant)\s*:\s*/i, "").trim();
  if (username) {
    const escaped = username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    line = line.replace(new RegExp(`^${escaped}\\s*:\\s*`, "i"), "").trim();
  }

  if (!line) return "";

  // Reject non-Latin script leaks (e.g. Chinese 理解 from Qwen2.5!)
  if (/[\u3000-\u9fff\uac00-\ud7af\u0400-\u04ff]/.test(line)) return "";

  const badPatterns = [
    /^minobotto\s+(würde|wuerde|ignoriert|ignorierte|setzt|setzte|baut|baute|schüttelt|fragt|hat|ist|will|lügt|schlug|schuf|sagt)\b/i,
    /\bignoriert(e)?\s+(die|das|den|ihn|sie|\w+)/i,
    /\bwürde die anfrage\b/i,
    /\bdiener,\s*nicht nachbar\b/i,
    /\s\|\s/,
    /\b(spieldateien|herunterladen|als ki|sprachmodell|kann keine türen öffnen)\b/i,
  ];
  for (const re of badPatterns) {
    if (re.test(line)) return "";
  }

  if (line.length > 105) {
    const cut = line.slice(0, 102);
    const lastSpace = cut.lastIndexOf(" ");
    line = (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\-]+$/, "") + ".";
  }
  return line;
}

export function buildChatMessages({ username, message, history, contextLine }) {
  const sys = contextLine ? `${SYSTEM_PROMPT} ${contextLine}` : SYSTEM_PROMPT;
  const recent = (history || []).slice(-6);
  return [
    { role: "system", content: sys },
    ...FEW_SHOT,
    ...recent,
    { role: "user", content: `${username} sagt: ${message}` },
  ];
}

export function fallbackReply(username, message) {
  const norm = normalizeKidText(message);
  if (isKeyboardSmash(message)) {
    return `Haha ${username}, ist deine Katze über die Tastatur gelaufen?`;
  }
  if (/^(hi|hey|hallo|moin|servus|tach|yo)\b/.test(norm)) {
    return `Hey ${username}! Schön dass du da bist, was bauen oder suchen wir?`;
  }
  if (/\b(danke|thx|cool|super|toll|nice|geil)\b/.test(norm)) {
    return `Gern geschehen, ${username}! Zusammen macht es am meisten Spaß.`;
  }
  if (/^(ok|okay|okey|jo|ja|alles klar|alles gut|gut)\b/.test(norm)) {
    return `Alles klar, ${username}! Sag einfach Bescheid was als Nächstes dran ist.`;
  }
  if (/\b(wie geht|alles gut|was geht)\b/.test(norm)) {
    return `Mir geht's super, ${username}! Und dir? Lust auf ein Abenteuer?`;
  }
  if (/\?$/.test(norm)) {
    return `Gute Frage, ${username}! Probieren wir es einfach zusammen aus.`;
  }
  return `Verstanden, ${username}! Sag einfach was ich tun soll — Holz, Graben, Craften, TNT oder Kinderbots!`;
}
