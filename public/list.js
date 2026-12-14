// Preferred List («أصناف الليستة»): 2-level English pharmaceutical taxonomy, smart auto-classifier,
// and live manual category overrides stored in Firestore collection `list_cat` (or localStorage in ?demo=1).
import { auth, db, fs } from "./common.js";
import { onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const TAXONOMY = [
  { cat: "Pain Management (Analgesics)", subs: ["Oral Form", "Injection Form", "Suppository Form", "Topical Form", "Arthritis", "Vitamin D, K, Calcium & Magnesium"] },
  { cat: "Gastrointestinal (GIT)", subs: ["PPIs & Antacids", "Laxatives", "Anti-hemorrhoids", "Antispasmodics, Vomiting & Bloating", "Probiotics & Digestion"] },
  { cat: "Anti-Microbials", subs: ["Injectable Form", "Oral Solid Form", "Oral Liquid Form"] },
  { cat: "Sexual Health & Wellness", subs: ["Tadalafil", "Sildenafil", "Vardenafil", "Oral Delaying Tablets", "Topical", "Condoms", "Lubes", "Honey & Royal Jelly", "Men's Health & Fertility"] },
  { cat: "Respiratory", subs: ["Lozenges", "Cough Products", "Saline Nasal Spray", "Corticosteroid Nasal Spray", "Antihistamines", "Vitamin C & Immunity"] },
  { cat: "Derma", subs: ["Moisturizers & Emollients", "Skin Lightening & Acne Treatments", "Antimicrobials", "Wound & Burn Healing", "Antiseptics & Disinfectants", "Cleansers", "Sunscreens"] },
  { cat: "Women's Health", subs: ["Fertility", "Vaginitis"] },
  { cat: "Oral Care", subs: ["Mouth Washes", "Toothpastes", "Oral Ulcer"] },
  { cat: "CNS", subs: ["Rx", "Sleep & Relaxation Supplements", "Omega & Fish Oil", "Ginkgo & Brain Health"] },
  { cat: "Eye Care", subs: ["Lubricating / Artificial Tears", "Allergy & Anti-inflammatory", "Antibiotic Drops"] },
  { cat: "Miscellaneous Supplements", subs: ["Iron & Anemia", "Urinary Tract & Kidney", "Multivitamins & General Health", "Antioxidants & CoQ10", "Weight Management & Others"] },
  { cat: "Hair Care", subs: ["Oral Supplements", "Hair Loss & Growth (Topical)", "Daily Care", "Anti-Dandruff & Lice"] },
  { cat: "Baby Care", subs: ["Milk", "Diapers"] },
  { cat: "Body Care", subs: ["Body Wash"] },
  { cat: "Beauty Derm", subs: ["General"] },
  { cat: "Others", subs: ["Uncategorized"] },
];

const CAT_ORDER = new Map(TAXONOMY.map((t, i) => [t.cat, i]));
const SUB_ORDER = new Map(TAXONOMY.map(t => [t.cat, new Map(t.subs.map((s, i) => [s, i]))]));

// Form detectors (generic pharmaceutical dosage forms)
const isInj = s => /\b(amp|ampoule|vial|inj|injection|prefilled|syringe|iv|im)\b|امبول|فيال|حقن/i.test(s);
const isSupp = s => /\b(supp|suppository|suppositories)\b|تحاميل|لبوس/i.test(s);
const isTop = s => /\b(gel|cream|crm|oint|ointment|lotion|balm|patch|patches|massage|spray|emulgel|rub|oil|foam)\b|كريم|جل|مرهم|لصق|بخاخ|مساج/i.test(s);
const isLiq = s => /\b(syrup|syr|susp|suspension|liquid|oral\s*drop|drops|solution|sol|elixir|sachet|powder)\b|شراب|معلق|نقط|فوار/i.test(s);

// Generic pharmaceutical rule engine (active ingredients, clinical classes & dosage forms; no company data)
const RULES = [
  // Baby Care
  [s => /\b(diaper|pampers|huggies|fine\s*baby|babyjoy|bambi|pants\s*no|حفايض|حفاض)\b/i.test(s), "Baby Care", "Diapers"],
  [s => /\b(infant\s*milk|formula|stage\s*[1234]|aptamil|nan\s*[123]|similac|bebelac|s-?26|novalac|pediasure|kabrita|bleamil|حليب\s*(اطفال|رضع)?)\b/i.test(s), "Baby Care", "Milk"],

  // Sexual Health & Wellness
  [s => /\b(tadalafil|cialis|snafi|herox|tada|erectafil|تادالافيل)\b/i.test(s), "Sexual Health & Wellness", "Tadalafil"],
  [s => /\b(sildenafil|viagra|sild|virecta|kamagra|سيلدينافيل)\b/i.test(s), "Sexual Health & Wellness", "Sildenafil"],
  [s => /\b(vardenafil|levitra|فاردينافيل)\b/i.test(s), "Sexual Health & Wellness", "Vardenafil"],
  [s => /\b(dapoxetine|priligy|joypox|delay\s*tab|دابوكستين)\b/i.test(s), "Sexual Health & Wellness", "Oral Delaying Tablets"],
  [s => /\b(condom|durex|trojan|واقي\s*ذكري)\b/i.test(s), "Sexual Health & Wellness", "Condoms"],
  [s => /\b(lubricant|lube|ky\s*gel|intimate\s*gel|مزلق)\b/i.test(s), "Sexual Health & Wellness", "Lubes"],
  [s => /\b(delay\s*(spray|cream|gel)|lidocaine\s*spray|desensitiz)\b/i.test(s), "Sexual Health & Wellness", "Topical"],
  [s => /\b(royal\s*jelly|honey|manuka|propolis|غذاء\s*ملكات|عسل)\b/i.test(s), "Sexual Health & Wellness", "Honey & Royal Jelly"],
  [s => /\b(maca|tribulus|ginseng|l-?arginine|proxeed|fertil\s*man|prostat|saw\s*palmetto|مقوي\s*للرجال)\b/i.test(s), "Sexual Health & Wellness", "Men's Health & Fertility"],

  // Oral Care
  [s => /\b(mouth\s*wash|mouthwash|gargle|listerine|tantum|oral\s*rinse|غسول\s*فم|مضمض)\b/i.test(s), "Oral Care", "Mouth Washes"],
  [s => /\b(toothpaste|tooth\s*paste|sensodyne|parodontax|colgate|elmex|biorepair|معجون\s*اسنان)\b/i.test(s), "Oral Care", "Toothpastes"],
  [s => /\b(oral\s*(gel|ulcer|paste)|aftamed|gengigel|miconaz\s*oral|daktarin\s*oral|قرح\s*الفم)\b/i.test(s), "Oral Care", "Oral Ulcer"],

  // Eye Care
  [s => /\b(artificial\s*tear|lubricat.*eye|systane|refresh\s*tear|hyabak|optive|blink|hylo|sodium\s*hyaluronate.*eye|tear\s*drop|قطرة\s*مرطب|جفاف\s*العين)\b/i.test(s), "Eye Care", "Lubricating / Artificial Tears"],
  [s => /\b(olopatadine|ketotifen.*eye|patanol|zaditen.*eye|fluorometholone|loteprednol|diclofenac.*eye|nepafenac|eye\s*(allergy|anti))\b/i.test(s), "Eye Care", "Allergy & Anti-inflammatory"],
  [s => /\b(tobramycin|moxifloxacin|ciprofloxacin|ofloxacin|gentamicin|fusidic.*eye|chloramphenicol|tobradex|vigamox).*(eye|ophth|drop|oint)\b|\b(eye\s*drop|ophth)\b/i.test(s), "Eye Care", "Antibiotic Drops"],

  // Women's Health
  [s => /\b(vaginal|vaginitis|intimate\s*wash|fem\s*wash|clotrimazole.*vag|miconazole.*vag|metronidazole.*vag|gyno|canesten|غسول\s*نسائي|مهبلي)\b/i.test(s), "Women's Health", "Vaginitis"],
  [s => /\b(inositol|myo-?inositol|folic|pregnacare|prenatal|materna|ovaboost|clomiphene|letrozole|ferti.*wom|حمل|خصوبة)\b/i.test(s), "Women's Health", "Fertility"],

  // Hair Care
  [s => /\b(anti-?dandruff|dandruff|ketoconazole\s*shamp|nizoral|lice|anti-?lice|nyda|paranix|قشرة|قمل)\b/i.test(s), "Hair Care", "Anti-Dandruff & Lice"],
  [s => /\b(minoxidil|hair\s*loss|anti-?hair\s*loss|hair\s*(amp|serum|lotion|tonic|spray)|anacaps\s*top|regaine|avogain|تساقط\s*الشعر)\b/i.test(s), "Hair Care", "Hair Loss & Growth (Topical)"],
  [s => /\b(biotin|priorin|pantogar|hair\s*(vit|skin|nail|cap|tab|gumm)|perfectil|nourkrin|فيتامين\s*شعر)\b/i.test(s), "Hair Care", "Oral Supplements"],
  [s => /\b(shampoo|conditioner|hair\s*(mask|oil|cream)|شامبو|بلسم\s*شعر)\b/i.test(s), "Hair Care", "Daily Care"],

  // Body Care
  [s => /\b(body\s*wash|shower\s*gel|bath\s*gel|غسول\s*جسم|شاور\s*جل)\b/i.test(s), "Body Care", "Body Wash"],

  // Derma
  [s => /\b(sunscreen|sun\s*block|sunblock|spf\s*\d|photoderm|anthelios|uv\s*protect|واقي\s*شمس)\b/i.test(s), "Derma", "Sunscreens"],
  [s => /\b(cleanser|face\s*wash|facial\s*wash|micellar|foaming\s*gel|غسول\s*(وجه|بشرة))\b/i.test(s), "Derma", "Cleansers"],
  [s => /\b(whitening|lightening|brightening|melasma|pigment|acne|adapalene|tretinoin|benzoyl\s*peroxide|azelaic|salicylic|niacinamide|retinol|تفتيح|حب\s*الشباب)\b/i.test(s), "Derma", "Skin Lightening & Acne Treatments"],
  [s => /\b(burn|wound|scar|mebo|bepanthen\s*plus|contractubex|cica|cicaplast|panthenol|حروق|جروح|ندبات)\b/i.test(s), "Derma", "Wound & Burn Healing"],
  [s => /\b(antiseptic|disinfectant|betadine|povidone|chlorhexidine|dettol|alcohol\s*swab|مطهر|معقم)\b/i.test(s), "Derma", "Antiseptics & Disinfectants"],
  [s => /\b(fusidic|fucidin|mupirocin|bactroban|clotrimazole|terbinafine|lamisil|ketoconazole|miconazole|acyclovir)\b/i.test(s) && isTop(s), "Derma", "Antimicrobials"],
  [s => /\b(moisturiz|emollient|hydrat|cetaphil|cerave|qv\s|eucerin|bioderma\s*atoderm|lipikar|urea\s*\d|مرطب\s*بشرة)\b/i.test(s), "Derma", "Moisturizers & Emollients"],

  // Respiratory
  [s => /\b(lozenge|strepsils|septolet|tantum\s*verde\s*loz|pastille|استحلاب|حلق)\b/i.test(s), "Respiratory", "Lozenges"],
  [s => /\b(mometasone|fluticasone|budesonide|triamcinolone|nasonex|avamys|flixonase|rhinocort).*(nasal|spray)\b/i.test(s), "Respiratory", "Corticosteroid Nasal Spray"],
  [s => /\b(saline|sea\s*water|seawater|otrivin\s*sal|physio|sinomarin|sterimar|marimer|nasal\s*(spray|drop|wash)|بخاخ\s*انف|ماء\s*بحر)\b/i.test(s), "Respiratory", "Saline Nasal Spray"],
  [s => /\b(cough|ivy|prospan|ambroxol|bromhexine|guaifenesin|dextromethorphan|acetylcysteine|mucus|expectorant|سعال|كحة|بلغم)\b/i.test(s), "Respiratory", "Cough Products"],
  [s => /\b(cetirizine|levocetirizine|loratadine|desloratadine|fexofenadine|bilastine|chlorpheniramine|zyrtec|aerius|telfast|claritine|حساسية)\b/i.test(s), "Respiratory", "Antihistamines"],
  [s => /\b(vitamin\s*c|vit\.?\s*c|ascorbic|ester-?c|echinacea|elderberry|sambucus|immunit|zinc\s*\+?\s*c|فيتامين\s*سي|مناعة)\b/i.test(s), "Respiratory", "Vitamin C & Immunity"],

  // Gastrointestinal (GIT)
  [s => /\b(omeprazole|esomeprazole|pantoprazole|lansoprazole|rabeprazole|dexlansoprazole|nexium|controloc|gaviscon|antacid|maalox|rennie|famotidine|حموضة|معدة)\b/i.test(s), "Gastrointestinal (GIT)", "PPIs & Antacids"],
  [s => /\b(lactulose|bisacodyl|senna|macrogol|movicol|duphalac|dulcolax|psyllium|fiber|laxative|امساك|ملين)\b/i.test(s), "Gastrointestinal (GIT)", "Laxatives"],
  [s => /\b(hemorrhoid|procto|daflon|diosmin|hesperidin|neo-?healar|بواسير)\b/i.test(s), "Gastrointestinal (GIT)", "Anti-hemorrhoids"],
  [s => /\b(probiotic|lactobacillus|saccharomyces|enterogermina|digest|enzyme|pancreatin|creon|بروبيوتيك|هضم)\b/i.test(s), "Gastrointestinal (GIT)", "Probiotics & Digestion"],
  [s => /\b(hyoscine|buscopan|mebeverine|duspatalin|trimebutine|simethicone|domperidone|ondansetron|metoclopramide|colona|spasm|bloating|مغص|قولون|انتفاخ|قيء)\b/i.test(s), "Gastrointestinal (GIT)", "Antispasmodics, Vomiting & Bloating"],

  // Pain Management (Analgesics) & Bone
  [s => /\b(glucosamine|chondroitin|msm|collagen.*joint|uc-?ii|diacerein|arthritis|joint\s*care|مفاصل|غضاريف)\b/i.test(s), "Pain Management (Analgesics)", "Arthritis"],
  [s => /\b(vitamin\s*d|vit\.?\s*d3?|cholecalciferol|calcium|osteocare|caltrate|magnesium|vit\s*k2|فيتامين\s*د|كالسيوم|ماغنيسيوم)\b/i.test(s), "Pain Management (Analgesics)", "Vitamin D, K, Calcium & Magnesium"],
  [s => /\b(paracetamol|acetaminophen|panadol|adol|fevadol|tylenol|panadrex|ibuprofen|brufen|nurofen|sapofen|diclofenac|voltaren|cataflam|rofenac|rapidus|diclomax|emifenac|rumafen|celecoxib|celect|etoricoxib|argenta|meloxicam|moven|ketoprofen|naproxen|dexketoprofen|lornoxicam|thiotacid|thioctic|tizanidine|orphenadrine|muscadol|relax|massage|analges|pain|مسكن|الم)\b/i.test(s),
    "Pain Management (Analgesics)", s => isInj(s) ? "Injection Form" : isSupp(s) ? "Suppository Form" : isTop(s) ? "Topical Form" : "Oral Form"],

  // Anti-Microbials
  [s => /\b(amoxicillin|augmentin|clavulan|azithromycin|zithromax|clarithromycin|cefixime|cefuroxime|cefdinir|ceftriaxone|cephalexin|cefadroxil|ciprofloxacin|levofloxacin|moxifloxacin|doxycycline|metronidazole|flagyl|clindamycin|nitrofurantoin|linezolid|meropenem|fluconazole|itraconazole|oseltamivir|مضاد\s*حيوي)\b/i.test(s),
    "Anti-Microbials", s => isInj(s) ? "Injectable Form" : isLiq(s) ? "Oral Liquid Form" : "Oral Solid Form"],

  // CNS
  [s => /\b(melatonin|valerian|ashwagandha|l-?theanine|passiflora|sleep|calm|relax.*night|ميلاتونين|نوم)\b/i.test(s), "CNS", "Sleep & Relaxation Supplements"],
  [s => /\b(omega|fish\s*oil|epa|dha|cod\s*liver|krill|اوميجا|زيت\s*سمك)\b/i.test(s), "CNS", "Omega & Fish Oil"],
  [s => /\b(ginkgo|biloba|bacopa|phosphatidyl|brain|memory|جينكو|ذاكرة)\b/i.test(s), "CNS", "Ginkgo & Brain Health"],
  [s => /\b(escitalopram|sertraline|fluoxetine|paroxetine|duloxetine|venlafaxine|pregabalin|gabapentin|levetiracetam|carbamazepine|betahistine|betaserc|sumatriptan|amitriptyline|olanzapine|quetiapine)\b/i.test(s), "CNS", "Rx"],

  // Miscellaneous Supplements
  [s => /\b(iron|ferrous|feroglobin|ferose|ferritin|heme|anemia|حديد|انيميا)\b/i.test(s), "Miscellaneous Supplements", "Iron & Anemia"],
  [s => /\b(cranberry|uro|urinary|kidney|rowatinex|uralyt|citrate|cyston|كلى|مسالك)\b/i.test(s), "Miscellaneous Supplements", "Urinary Tract & Kidney"],
  [s => /\b(coq10|coenzyme|ubiquinol|glutathione|astaxanthin|resveratrol|alpha\s*lipoic|antioxidant|مضاد\s*اكسدة)\b/i.test(s), "Miscellaneous Supplements", "Antioxidants & CoQ10"],
  [s => /\b(orlistat|xenical|slim|weight|garcinia|green\s*tea|l-?carnitine|cla|keto|appetite|تخسيس|تنحيف)\b/i.test(s), "Miscellaneous Supplements", "Weight Management & Others"],
  [s => /\b(multivitamin|centrum|wellman|wellwoman|pharmaton|supradyn|b-?complex|neurobion|vitamin\s*b|vit\s*e|zinc|selenium|ملتي\s*فيتامين|فيتامينات)\b/i.test(s), "Miscellaneous Supplements", "Multivitamins & General Health"],
];

export function classify(code, name, icpCat, overrides) {
  const cKey = String(code ?? "").trim();
  const ov = overrides && overrides[cKey];
  if (ov && ov.cat) return { cat: ov.cat, sub: ov.sub || "General", manual: true };
  const text = String(name || "");
  for (const [test, cat, sub] of RULES) {
    if (test(text)) return { cat, sub: typeof sub === "function" ? sub(text) : sub, manual: false };
  }
  const ic = String(icpCat || "").trim();
  if (ic === "حليب") return { cat: "Baby Care", sub: "Milk", manual: false };
  if (ic === "حفايض") return { cat: "Baby Care", sub: "Diapers", manual: false };
  if (ic === "تجميل") return { cat: "Beauty Derm", sub: "General", manual: false };
  return { cat: "Others", sub: "Uncategorized", manual: false };
}

export const catRank = cat => CAT_ORDER.has(cat) ? CAT_ORDER.get(cat) : 999;
export const subRank = (cat, sub) => {
  const m = SUB_ORDER.get(cat);
  return m && m.has(sub) ? m.get(sub) : 999;
};

// ---------- storage for manual category overrides (`list_cat/{code}`) ----------
const DK = "eb_demo_list_cat";
const dLoad = () => { try { return JSON.parse(localStorage.getItem(DK)) || {}; } catch (e) { return {}; } };
const dSave = o => { try { localStorage.setItem(DK, JSON.stringify(o)); } catch (e) {} dispatchEvent(new Event("eb_list_cat")); };

const DEMO = {
  watchOverrides(cb) {
    const go = () => cb(dLoad());
    addEventListener("eb_list_cat", go); addEventListener("storage", go); setTimeout(go);
    return () => { removeEventListener("eb_list_cat", go); removeEventListener("storage", go); };
  },
  async saveOverride(code, cat, sub, byName) {
    const o = dLoad();
    o[String(code).trim()] = { cat: String(cat).trim().slice(0, 80), sub: String(sub || "").trim().slice(0, 80), byName: String(byName || "").slice(0, 80), at: Date.now() };
    dSave(o);
  },
  async clearOverride(code) {
    const o = dLoad();
    delete o[String(code).trim()];
    dSave(o);
  },
};

const safeId = code => String(code || "").trim().replace(/[\/.#$\[\]]/g, "_").slice(0, 60);
const LIVE = {
  watchOverrides(cb) {
    return onSnapshot(fs.collection(db, "list_cat"), s => {
      const m = {};
      for (const d of s.docs) { const x = d.data(); m[x.code || d.id] = { cat: x.cat || "", sub: x.sub || "" }; }
      cb(m);
    }, () => cb({}));
  },
  async saveOverride(code, cat, sub, byName) {
    const u = auth.currentUser; if (!u) throw new Error("no user");
    const c = String(code || "").trim().slice(0, 40);
    await fs.setDoc(fs.doc(db, "list_cat", safeId(c)), {
      code: c, cat: String(cat || "").trim().slice(0, 80), sub: String(sub || "").trim().slice(0, 80),
      by: u.uid, byName: String(byName || "").slice(0, 80), at: fs.serverTimestamp()
    });
  },
  async clearOverride(code) {
    const u = auth.currentUser; if (!u) throw new Error("no user");
    await fs.deleteDoc(fs.doc(db, "list_cat", safeId(code)));
  },
};

const store = window.EB_DEMO ? DEMO : LIVE;
window.EB_LIST = { TAXONOMY, classify, catRank, subRank, ...store };
