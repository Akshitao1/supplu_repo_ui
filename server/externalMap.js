/**
 * Maps the app's clean SOC major groups (internal taxonomy) to the messy
 * free-text MAJOR_GROUP strings used in the external (_EXT) tables.
 *
 * The external tables have no broad-occupation level and a non-SOC, dirty
 * category scheme (839 distinct values, many near-duplicates and job-title
 * fragments). We match by case-insensitive substring keywords per SOC major.
 * Matching is intentionally generous — external job boards are mostly
 * generalist, and the feature only needs to surface *names* of external
 * publishers used in roughly this category area.
 */

// Each SOC major -> keyword substrings (lowercased) that a matching external
// MAJOR_GROUP should contain.
const SOC_MAJOR_KEYWORDS = {
  "Architecture and Engineering Occupations": [
    "architect", "aeronaut", "aerospace", "avionic", "civil", "mechanical",
    "electrical & mechanical", "cad", "structural", "chemical & industrial",
    "design engineer", "engineering (design", "mechanical engineering",
  ],
  "Arts, Design, Entertainment, Sports, and Media Occupations": [
    "art", "design", "creative", "media", "entertainment", "music", "film",
    "cinema", "animation", "journalism", " pr", "public relations",
    "advertising", "visual", "graphic", " tv", "audio", "video", "fashion",
    "sports", "ux/ui", "ui/ux",
  ],
  "Building and Grounds Cleaning and Maintenance Occupations": [
    "clean", "janitor", "grounds", "facilities", "housekeep", "sanitation",
  ],
  "Business and Financial Operations Occupations": [
    "business", "finance", "financial", "account", "audit", "tax", "banking",
    "insurance", "procurement", "purchasing", "consult", "investment",
    "wealth", "risk management", "brokerage", "economics",
  ],
  "Community and Social Service Occupations": [
    "social", "community", "counsel", "nonprofit", "non-profit", "charity",
    "ngo", "fundrais", "youth", "child support", "rehabilitation",
  ],
  "Computer and Mathematical Occupations": [
    " it", "it ", "it&", "it/", "software", "developer", "development",
    "devops", "cloud", "cyber", "data ", "data&", "data science", "data analy",
    "network", "programm", "python", "java", "react", "web", "comput", "tech",
    " qa", "qa ", "testing", " ml ", " ai", "database", "systems analysis",
    "sap", "php", "mobile", "android", "ios", "mathematics", "golang", "ruby",
  ],
  "Construction and Extraction Occupations": [
    "construction", "renovation", "mining", "minning", "oil", "gas", "offshore",
    "drilling", "extraction", "civil construction",
  ],
  "Educational Instruction and Library Occupations": [
    "education", "teach", "tutor", "curriculum", "school", "academic",
    "e-learning", "library", "professor", "faculty", "childcare & education",
    "early childhood", "training",
  ],
  "Farming, Fishing, and Forestry Occupations": [
    "farm", "agricultur", "forestry", "livestock", "fisher", "horticulture",
    "animal", "veterinary",
  ],
  "Food Preparation and Serving Related Occupations": [
    "food", "culinary", "kitchen", "cook", "chef", "restaurant", "catering",
    "barista", "gastronomy", "horeca", "beverage", "hospitality",
  ],
  "Healthcare Practitioners and Technical Occupations": [
    "health", "medic", "nurse", "nursing", "clinical", "physician", "pharma",
    "dental", "therap", "biomed", "patient", "aesthetics", "allied health",
  ],
  "Healthcare Support Occupations": [
    "health", "care", "nurse", "nursing", "medic", "therap", "elder care",
    "supportive healthcare", "healthcare assist",
  ],
  "Installation, Maintenance, and Repair Occupations": [
    "install", "repair", "maintenance", "technician", "mechanic", "hvac",
    "field technician", "field support", "engine technician",
  ],
  "Legal Occupations": [
    "legal", " law", "law ", "attorney", "paralegal", "litigation",
    "compliance", "regulatory",
  ],
  "Life, Physical, and Social Science Occupations": [
    "science", "biology", "chemistry", "physics", "research", "r&d", "biotech",
    "environmental", "ecology", "natural science", "social science", "geology",
    "earthscience", "laboratory",
  ],
  "Management Occupations": [
    "management", "manager", "director", "executive", "c-suite", "leadership",
    "operations", "program manag", "project manag", "board", "top-management",
  ],
  "Military Specific Occupations": [
    "military", "armed forces", "defense", "uniformed", "security cleared",
  ],
  "Office and Administrative Support Occupations": [
    "admin", "secretarial", "clerical", "office", "executive assistant",
    "reception", "personnel", "data entry",
  ],
  "Personal Care and Service Occupations": [
    "beauty", "wellness", "hairdress", "cosmetic", "fitness", "recreation",
    "aesthetics", "personal care", "spa",
  ],
  "Production Occupations": [
    "manufactur", "production", "factory", "assembly", "industrial", "plant",
    "printing", "fmcg", "quality control", "quality assurance", "quality",
  ],
  "Protective Service Occupations": [
    "security", "safety", "protective", "guard", "law enforcement", "fire",
    "hse", "health and safety",
  ],
  "Sales and Related Occupations": [
    "sales", "retail", "commerce", "business development", "account executive",
    "merchandising", "e-commerce", "telemarketing", "commercial",
  ],
  "Transportation and Material Moving Occupations": [
    "transport", "driver", "logistic", "warehous", "delivery", "freight",
    "cargo", "truck", "courier", "fleet", "aviation", "pilot", "cabin crew",
    "flight", "airport", "ramp", "distribution", "supply chain", "loadmaster",
    "baggage",
  ],
};

/** Does an external MAJOR_GROUP string match a given internal SOC major? */
function externalMajorMatches(socMajor, externalMajor) {
  if (!externalMajor) return false;
  const kws = SOC_MAJOR_KEYWORDS[socMajor];
  if (!kws) return false;
  const hay = " " + String(externalMajor).toLowerCase() + " ";
  return kws.some((kw) => hay.includes(kw));
}

module.exports = { SOC_MAJOR_KEYWORDS, externalMajorMatches };
